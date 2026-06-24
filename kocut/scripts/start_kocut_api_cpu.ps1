$ErrorActionPreference = "Stop"
$api = Join-Path (Split-Path -Parent $PSScriptRoot) "services\api"
Set-Location $api
$env:KOCUT_FORCE_CPU = "1"
$env:CUTBACK_FORCE_CPU = "1"
$env:KOCUT_USE_GPU = "false"
$env:CUTBACK_USE_GPU = "false"
$env:KOCUT_WHISPER_COMPUTE_TYPE = "int8"
$env:CUTBACK_WHISPER_COMPUTE_TYPE = "int8"
python -m uvicorn app.main:app --host 127.0.0.1 --port 7860 --reload