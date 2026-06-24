param(
  [string]$Root = "C:\Users\PD2106\Downloads\cutback-clone\cutback-clone"
)

Write-Host "[KoCut GPU] Root: $Root" -ForegroundColor Cyan

function Find-Exe($name) {
  try { return (Get-Command $name -ErrorAction Stop).Source } catch { return $null }
}

function Find-DllInPath($dll) {
  $found = @()
  foreach ($p in ($env:Path -split ';')) {
    if ([string]::IsNullOrWhiteSpace($p)) { continue }
    $candidate = Join-Path $p $dll
    if (Test-Path $candidate) { $found += $candidate }
  }
  return $found
}

function Find-DllCommon($dll) {
  $roots = @(
    "C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA",
    "C:\Program Files\NVIDIA\CUDNN",
    "$env:USERPROFILE\Downloads",
    "$env:LOCALAPPDATA\Programs",
    "$env:APPDATA\Python"
  ) | Where-Object { $_ -and (Test-Path $_) }
  $found = @()
  foreach ($r in $roots) {
    try { $found += Get-ChildItem $r -Recurse -Filter $dll -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName } catch {}
  }
  return $found | Select-Object -Unique
}

Write-Host "`n== NVIDIA ==" -ForegroundColor Yellow
$nvidiaSmi = Find-Exe "nvidia-smi.exe"
if ($nvidiaSmi) {
  Write-Host "nvidia-smi: $nvidiaSmi" -ForegroundColor Green
  & $nvidiaSmi
} else {
  Write-Host "nvidia-smi not found. Install/update NVIDIA driver first." -ForegroundColor Red
}

Write-Host "`n== Python ==" -ForegroundColor Yellow
$python = Find-Exe "python.exe"
Write-Host "python: $python"
python --version

Write-Host "`n== DLLs in PATH ==" -ForegroundColor Yellow
foreach ($dll in @("cublas64_12.dll", "cudnn64_9.dll", "cudnn_ops64_9.dll")) {
  $inPath = Find-DllInPath $dll
  if ($inPath.Count -gt 0) {
    Write-Host "$dll in PATH:" -ForegroundColor Green
    $inPath | ForEach-Object { Write-Host "  $_" }
  } else {
    Write-Host "$dll not found in PATH" -ForegroundColor Red
    $common = Find-DllCommon $dll
    if ($common.Count -gt 0) {
      Write-Host "  Found elsewhere:" -ForegroundColor Yellow
      $common | Select-Object -First 10 | ForEach-Object { Write-Host "  $_" }
    }
  }
}

Write-Host "`n== Python package GPU test ==" -ForegroundColor Yellow
$test = @'
import sys
print("python_exe=", sys.executable)
try:
    import ctranslate2
    print("ctranslate2=", ctranslate2.__version__)
    try:
        print("cuda_device_count=", ctranslate2.get_cuda_device_count())
    except Exception as e:
        print("cuda_device_count_error=", repr(e))
except Exception as e:
    print("ctranslate2_import_error=", repr(e))
try:
    import faster_whisper
    print("faster_whisper_ok=", True)
except Exception as e:
    print("faster_whisper_import_error=", repr(e))
try:
    from faster_whisper import WhisperModel
    model = WhisperModel("turbo", device="cuda", compute_type="float16")
    print("WhisperModel_cuda_float16_load=OK")
except Exception as e:
    print("WhisperModel_cuda_float16_load_error=", repr(e))
'@
$test | python

Write-Host "`n== Summary ==" -ForegroundColor Yellow
Write-Host "If cublas64_12.dll is missing: install CUDA Toolkit 12.x, not CUDA 13." -ForegroundColor White
Write-Host "If cudnn64_9.dll is missing: install cuDNN 9 for CUDA 12 and make its bin folder available in PATH." -ForegroundColor White
Write-Host "After changing PATH/CUDA/cuDNN, close and reopen PowerShell and restart Premiere/KoCut." -ForegroundColor White
