param(
  [string]$Root = "C:\Users\PD2106\Downloads\cutback-clone\cutback-clone",
  [string]$Python = "python"
)

$ErrorActionPreference = "Stop"

Write-Host "[KoCut GPU] Root: $Root"
$api = Join-Path $Root "services\api"
if (!(Test-Path $api)) { throw "services/api not found: $api" }

Set-Location $api

Write-Host "[KoCut GPU] Python executable:"
& $Python -c "import sys; print(sys.executable); print(sys.version)"

Write-Host "[KoCut GPU] Upgrading pip/wheel..."
& $Python -m pip install --upgrade pip wheel setuptools

Write-Host "[KoCut GPU] Installing CUDA 12 runtime libraries from NVIDIA Python wheels..."
& $Python -m pip install --upgrade nvidia-cuda-runtime-cu12 nvidia-cublas-cu12 nvidia-cudnn-cu12

$coreDir = Join-Path $api "app\core"
New-Item -ItemType Directory -Force -Path $coreDir | Out-Null
$gpuRuntime = Join-Path $coreDir "gpu_runtime.py"
@'
"""KoCut CUDA DLL path bootstrap for Windows.

CTranslate2/faster-whisper dynamically loads NVIDIA DLLs such as
cublas64_12.dll and cudnn64_9.dll. When NVIDIA libraries are installed through
pip wheels, Windows may not find those DLLs unless their package directories are
added with os.add_dll_directory() before the model is loaded.
"""
from __future__ import annotations

import glob
import os
import site
import sys
from pathlib import Path

_INITIALIZED = False
_DLL_DIRS: list[str] = []


def _candidate_roots() -> list[str]:
    roots: list[str] = []
    try:
        roots.extend(site.getsitepackages())
    except Exception:
        pass
    try:
        roots.append(site.getusersitepackages())
    except Exception:
        pass
    roots.extend(sys.path)
    # Preserve order while removing duplicates.
    out: list[str] = []
    seen: set[str] = set()
    for root in roots:
        if not root:
            continue
        root = os.path.abspath(root)
        if root not in seen and os.path.isdir(root):
            out.append(root)
            seen.add(root)
    return out


def setup_cuda_dll_directories() -> list[str]:
    global _INITIALIZED, _DLL_DIRS
    if _INITIALIZED:
        return list(_DLL_DIRS)

    dll_dirs: list[str] = []
    patterns = [
        "nvidia/*/bin",
        "nvidia/*/lib",
        "nvidia/*/lib/x64",
        "nvidia/*/*/bin",
        "nvidia/*/*/lib",
    ]
    for root in _candidate_roots():
        for pattern in patterns:
            for path in glob.glob(os.path.join(root, pattern)):
                if os.path.isdir(path):
                    dll_dirs.append(os.path.abspath(path))

    # Also include common system CUDA locations if installed with the NVIDIA installer.
    for path in glob.glob(r"C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA\v12*\bin"):
        if os.path.isdir(path):
            dll_dirs.append(os.path.abspath(path))
    for path in glob.glob(r"C:\Program Files\NVIDIA\CUDNN\v9*\bin"):
        if os.path.isdir(path):
            dll_dirs.append(os.path.abspath(path))

    # Prefer directories that actually contain CUDA/cuDNN DLLs.
    filtered: list[str] = []
    seen: set[str] = set()
    for path in dll_dirs:
        if path in seen:
            continue
        seen.add(path)
        try:
            names = {p.name.lower() for p in Path(path).glob("*.dll")}
        except Exception:
            names = set()
        if (
            "cublas64_12.dll" in names
            or "cublaslt64_12.dll" in names
            or "cudnn64_9.dll" in names
            or any(name.startswith("cudnn") and name.endswith(".dll") for name in names)
        ):
            filtered.append(path)

    # Register with Windows DLL loader and PATH.
    for path in filtered:
        if hasattr(os, "add_dll_directory"):
            try:
                os.add_dll_directory(path)
            except Exception:
                pass
    if filtered:
        current_path = os.environ.get("PATH", "")
        os.environ["PATH"] = os.pathsep.join(filtered + [current_path])

    _DLL_DIRS = filtered
    _INITIALIZED = True
    if filtered:
        print("[KoCut] CUDA DLL directories:", filtered)
    else:
        print("[KoCut] WARNING: no CUDA DLL directories found")
    return list(filtered)
'@ | Set-Content -Encoding UTF8 $gpuRuntime
Write-Host "[KoCut GPU] Wrote $gpuRuntime"

$main = Join-Path $api "app\main.py"
if (!(Test-Path $main)) { throw "main.py not found: $main" }
$mainText = Get-Content -Raw -Encoding UTF8 $main
if ($mainText -notmatch "setup_cuda_dll_directories") {
  $bootstrap = @'
# KoCut CUDA DLL bootstrap must run before faster-whisper/CTranslate2 loads CUDA libraries.
try:
    from app.core.gpu_runtime import setup_cuda_dll_directories
    setup_cuda_dll_directories()
except Exception as _kocut_cuda_setup_error:
    print("[KoCut] CUDA DLL bootstrap warning:", _kocut_cuda_setup_error)

'@
  Set-Content -Encoding UTF8 $main -Value ($bootstrap + $mainText)
  Write-Host "[KoCut GPU] Patched app/main.py"
} else {
  Write-Host "[KoCut GPU] app/main.py already contains CUDA bootstrap"
}

$scriptsDir = Join-Path $Root "scripts"
New-Item -ItemType Directory -Force -Path $scriptsDir | Out-Null
$startGpu = Join-Path $scriptsDir "start_kocut_api_gpu.ps1"
@"
`$ErrorActionPreference = "Stop"
cd "$api"
# Force GPU mode. Remove old CPU fallback env vars from the current PowerShell session.
Remove-Item Env:KOCUT_FORCE_CPU -ErrorAction SilentlyContinue
Remove-Item Env:CUTBACK_FORCE_CPU -ErrorAction SilentlyContinue
`$env:KOCUT_USE_GPU="true"
`$env:CUTBACK_USE_GPU="true"
`$env:KOCUT_WHISPER_DEVICE="cuda"
`$env:CUTBACK_WHISPER_DEVICE="cuda"
`$env:KOCUT_WHISPER_COMPUTE_TYPE="float16"
`$env:CUTBACK_WHISPER_COMPUTE_TYPE="float16"
`$env:HF_HUB_DISABLE_SYMLINKS_WARNING="1"
$Python -m uvicorn app.main:app --host 127.0.0.1 --port 7860 --reload
"@ | Set-Content -Encoding UTF8 $startGpu
Write-Host "[KoCut GPU] Wrote $startGpu"

$checkPy = Join-Path $scriptsDir "check_kocut_gpu.py"
@'
from __future__ import annotations

import sys
import numpy as np

try:
    from app.core.gpu_runtime import setup_cuda_dll_directories
    dirs = setup_cuda_dll_directories()
    print("CUDA DLL dirs:", dirs)
except Exception as exc:
    print("CUDA DLL bootstrap failed:", repr(exc))
    raise

from faster_whisper import WhisperModel

print("Python:", sys.executable)
print("Loading tiny model on CUDA...")
model = WhisperModel("tiny", device="cuda", compute_type="float16")
audio = np.zeros(16000, dtype=np.float32)
segments, info = model.transcribe(audio, language="ko", vad_filter=False, beam_size=1)
segments = list(segments)
print("GPU faster-whisper OK. language=", getattr(info, "language", None), "segments=", len(segments))
'@ | Set-Content -Encoding UTF8 $checkPy
Write-Host "[KoCut GPU] Wrote $checkPy"

Write-Host "[KoCut GPU] Running syntax check..."
& $Python -m py_compile $gpuRuntime $main $checkPy

Write-Host "[KoCut GPU] Done. Next:"
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$startGpu`""
Write-Host "  Then, in another shell: cd `"$api`"; $Python ..\..\scripts\check_kocut_gpu.py"
