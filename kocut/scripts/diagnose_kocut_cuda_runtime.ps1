Write-Host "[KoCut] CUDA runtime diagnostic"
Write-Host "Python:"
python --version
where.exe python 2>$null
Write-Host ""
Write-Host "NVIDIA driver / GPU:"
try { nvidia-smi } catch { Write-Warning "nvidia-smi not found or NVIDIA driver unavailable." }
Write-Host ""
Write-Host "cuBLAS / cuDNN DLL visibility in PATH:"
where.exe cublas64_12.dll 2>$null
if ($LASTEXITCODE -ne 0) { Write-Warning "cublas64_12.dll not found in PATH" }
where.exe cudnn64_8.dll 2>$null
if ($LASTEXITCODE -ne 0) { Write-Warning "cudnn64_8.dll not found in PATH" }
where.exe cudnn64_9.dll 2>$null
if ($LASTEXITCODE -ne 0) { Write-Warning "cudnn64_9.dll not found in PATH" }
Write-Host ""
Write-Host "Common CUDA folders:"
Get-ChildItem "C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA" -ErrorAction SilentlyContinue | Select-Object FullName
