param(
  [string]$Root = "C:\Users\PD2106\Downloads\cutback-clone\cutback-clone",
  [string]$Port = "7860"
)

$api = Join-Path $Root "services\api"
if (!(Test-Path $api)) { throw "API folder not found: $api" }

# Prepend common CUDA 12.x bin directories for this session only.
$cudaRoot = "C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA"
if (Test-Path $cudaRoot) {
  $cudaBins = Get-ChildItem $cudaRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like "v12*" } |
    Sort-Object Name -Descending |
    ForEach-Object { Join-Path $_.FullName "bin" } |
    Where-Object { Test-Path $_ }
  foreach ($bin in $cudaBins) {
    if ($env:Path -notlike "*$bin*") { $env:Path = "$bin;$env:Path" }
  }
}

# Prepend common cuDNN bin directories for this session only.
foreach ($base in @("C:\Program Files\NVIDIA\CUDNN", "C:\Program Files\NVIDIA Corporation\CUDNN")) {
  if (Test-Path $base) {
    Get-ChildItem $base -Recurse -Directory -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -ieq "bin" } |
      ForEach-Object {
        if ($env:Path -notlike "*$($_.FullName)*") { $env:Path = "$($_.FullName);$env:Path" }
      }
  }
}

Remove-Item Env:\KOCUT_FORCE_CPU -ErrorAction SilentlyContinue
Remove-Item Env:\CUTBACK_FORCE_CPU -ErrorAction SilentlyContinue
$env:KOCUT_USE_GPU = "true"
$env:CUTBACK_USE_GPU = "true"
$env:KOCUT_WHISPER_DEVICE = "cuda"
$env:CUTBACK_WHISPER_DEVICE = "cuda"
$env:KOCUT_WHISPER_COMPUTE_TYPE = "float16"
$env:CUTBACK_WHISPER_COMPUTE_TYPE = "float16"
$env:HF_HUB_DISABLE_SYMLINKS_WARNING = "1"

Write-Host "[KoCut GPU] Starting API from $api on port $Port" -ForegroundColor Cyan
Write-Host "[KoCut GPU] Python:" -NoNewline
python --version
Write-Host "[KoCut GPU] CUDA DLL quick check:" -ForegroundColor Yellow
where.exe cublas64_12.dll 2>$null
where.exe cudnn64_9.dll 2>$null

Set-Location $api
python -m uvicorn app.main:app --host 127.0.0.1 --port $Port --reload
