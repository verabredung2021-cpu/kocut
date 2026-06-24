param(
  [string]$Root = "C:\Users\PD2106\Downloads\cutback-clone\cutback-clone",
  [switch]$SkipInstall
)

$ErrorActionPreference = "Stop"

function Write-KoCut($msg) { Write-Host "[KoCut GPU] $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Warning "[KoCut GPU] $msg" }

$apiDir = Join-Path $Root "services\api"
if (!(Test-Path $apiDir)) { throw "API directory not found: $apiDir" }
Set-Location $apiDir
Write-KoCut "API dir: $apiDir"

# Prefer the active python. If a .venv exists, use it. Otherwise use python on PATH.
$venvPy = Join-Path $apiDir ".venv\Scripts\python.exe"
if (Test-Path $venvPy) {
  $py = $venvPy
} else {
  $cmd = Get-Command python -ErrorAction Stop
  $py = $cmd.Source
}
Write-KoCut "Python: $py"
& $py --version

if (-not $SkipInstall) {
  Write-KoCut "Installing/upgrading CUDA 12 runtime wheels and faster-whisper stack..."
  & $py -m pip install --upgrade pip wheel
  & $py -m pip install --upgrade faster-whisper ctranslate2 av numpy
  & $py -m pip install --upgrade nvidia-cublas-cu12 nvidia-cudnn-cu12 nvidia-cuda-runtime-cu12 nvidia-cuda-nvrtc-cu12
}

# Write a tiny Python helper that makes CUDA/CUDNN DLLs visible to Windows loader.
$coreDir = Join-Path $apiDir "app\core"
New-Item -ItemType Directory -Force -Path $coreDir | Out-Null
$helper = Join-Path $coreDir "gpu_dll_paths.py"
@'
from __future__ import annotations

import os
import site
import sys
import sysconfig
from pathlib import Path


def _candidate_site_packages() -> list[Path]:
    paths: list[str] = []
    try:
        p = sysconfig.get_paths().get("purelib")
        if p:
            paths.append(p)
    except Exception:
        pass
    for getter in (getattr(site, "getsitepackages", None), getattr(site, "getusersitepackages", None)):
        if getter is None:
            continue
        try:
            val = getter()
            if isinstance(val, str):
                paths.append(val)
            else:
                paths.extend(list(val))
        except Exception:
            pass
    # preserve order, remove duplicates
    out: list[Path] = []
    seen: set[str] = set()
    for p in paths:
        key = str(Path(p)).lower()
        if key not in seen:
            seen.add(key)
            out.append(Path(p))
    return out


def configure_nvidia_dll_paths() -> list[str]:
    """Expose NVIDIA pip-wheel DLL folders to Windows before CTranslate2 loads CUDA.

    This is safe on non-Windows and when the nvidia-* wheels are not installed.
    """
    if os.name != "nt":
        return []

    suffixes = [
        Path("nvidia") / "cublas" / "bin",
        Path("nvidia") / "cudnn" / "bin",
        Path("nvidia") / "cuda_runtime" / "bin",
        Path("nvidia") / "cuda_nvrtc" / "bin",
    ]
    added: list[str] = []
    for base in _candidate_site_packages():
        for suffix in suffixes:
            d = base / suffix
            if not d.exists():
                continue
            s = str(d)
            if s not in added:
                try:
                    os.add_dll_directory(s)  # Python 3.8+
                except Exception:
                    pass
                added.append(s)

    if added:
        old_path = os.environ.get("PATH", "")
        os.environ["PATH"] = os.pathsep.join(added + [old_path])
    return added
'@ | Set-Content -Encoding UTF8 $helper
Write-KoCut "Wrote $helper"

# Ensure helper runs before routes import faster-whisper.
$main = Join-Path $apiDir "app\main.py"
if (Test-Path $main) {
  $txt = Get-Content -Raw -Encoding UTF8 $main
  if ($txt -notmatch "configure_nvidia_dll_paths") {
    $prefix = "from app.core.gpu_dll_paths import configure_nvidia_dll_paths`r`nconfigure_nvidia_dll_paths()`r`n"
    Set-Content -Encoding UTF8 $main ($prefix + $txt)
    Write-KoCut "Patched app\main.py to configure NVIDIA DLL paths at startup."
  } else {
    Write-KoCut "app\main.py already configures NVIDIA DLL paths."
  }
}

# Create GPU start script that prepends paths for this process too.
$scriptsDir = Join-Path $Root "scripts"
New-Item -ItemType Directory -Force -Path $scriptsDir | Out-Null
$start = Join-Path $scriptsDir "start_kocut_api_gpu.ps1"
@'
param(
  [string]$Root = "C:\Users\PD2106\Downloads\cutback-clone\cutback-clone"
)
$ErrorActionPreference = "Stop"
$apiDir = Join-Path $Root "services\api"
Set-Location $apiDir
$venvPy = Join-Path $apiDir ".venv\Scripts\python.exe"
if (Test-Path $venvPy) { $py = $venvPy } else { $py = (Get-Command python -ErrorAction Stop).Source }

$site = & $py -c "import sysconfig; print(sysconfig.get_paths().get('purelib',''))"
$bins = @(
  (Join-Path $site "nvidia\cublas\bin"),
  (Join-Path $site "nvidia\cudnn\bin"),
  (Join-Path $site "nvidia\cuda_runtime\bin"),
  (Join-Path $site "nvidia\cuda_nvrtc\bin")
) | Where-Object { Test-Path $_ }
if ($bins.Count -gt 0) {
  $env:PATH = (($bins -join ';') + ';' + $env:PATH)
}

Remove-Item Env:KOCUT_FORCE_CPU -ErrorAction SilentlyContinue
Remove-Item Env:CUTBACK_FORCE_CPU -ErrorAction SilentlyContinue
$env:KOCUT_USE_GPU = "true"
$env:CUTBACK_USE_GPU = "true"
$env:KOCUT_WHISPER_DEVICE = "cuda"
$env:CUTBACK_WHISPER_DEVICE = "cuda"
$env:KOCUT_WHISPER_COMPUTE_TYPE = "float16"
$env:CUTBACK_WHISPER_COMPUTE_TYPE = "float16"

Write-Host "[KoCut GPU] Python: $py" -ForegroundColor Green
& $py --version
Write-Host "[KoCut GPU] NVIDIA DLL directories:" -ForegroundColor Green
$bins | ForEach-Object { Write-Host "  $_" }
Write-Host "[KoCut GPU] DLL probe:" -ForegroundColor Green
where.exe cublas64_12.dll 2>$null
where.exe cudnn64_9.dll 2>$null
where.exe cudnn_ops64_9.dll 2>$null

Write-Host "[KoCut GPU] Starting API on GPU..." -ForegroundColor Green
& $py -m uvicorn app.main:app --host 127.0.0.1 --port 7860 --reload
'@ | Set-Content -Encoding UTF8 $start
Write-KoCut "Wrote $start"

# Print DLL probe in this shell.
$site = & $py -c "import sysconfig; print(sysconfig.get_paths().get('purelib',''))"
$bins = @(
  (Join-Path $site "nvidia\cublas\bin"),
  (Join-Path $site "nvidia\cudnn\bin"),
  (Join-Path $site "nvidia\cuda_runtime\bin"),
  (Join-Path $site "nvidia\cuda_nvrtc\bin")
) | Where-Object { Test-Path $_ }
if ($bins.Count -gt 0) { $env:PATH = (($bins -join ';') + ';' + $env:PATH) }
Write-KoCut "Detected NVIDIA DLL dirs:"
$bins | ForEach-Object { Write-Host "  $_" }

Write-KoCut "Checking cublas/cudnn visibility:"
where.exe cublas64_12.dll 2>$null
if ($LASTEXITCODE -ne 0) { Write-Warn "cublas64_12.dll not found in PATH yet." }
where.exe cudnn64_9.dll 2>$null
where.exe cudnn_ops64_9.dll 2>$null

Write-KoCut "Done. Start KoCut GPU backend with:"
Write-Host "powershell -ExecutionPolicy Bypass -File `"$start`"" -ForegroundColor Cyan
