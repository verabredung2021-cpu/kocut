; FILE: electron/installer.nsh
; Custom NSIS installer hooks for Cutback Clone
; Runs after Electron's NSIS default script

!macro customInstall
  ; 1. Copy CEP extension to Adobe CEP extensions folder
  DetailPrint "Installing Premiere Pro extension..."
  SetOutPath "$APPDATA\Adobe\CEP\extensions\com.cutback.clone"
  File /r "${BUILD_RESOURCES_DIR}\extension\*"
  
  ; 2. Enable CEP PlayerDebugMode (dev builds only; remove for production signing)
  ; WriteRegStr HKCU "Software\Adobe\CSXS.11" "PlayerDebugMode" "1"

  ; 3. Set backend URL env var for CEP panel
  WriteRegStr HKCU "Environment" "CUTBACK_API_URL" "http://127.0.0.1:7860"

  ; 4. Add to startup (optional — user can disable in Task Manager)
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" \
    "CutbackTray" '"$INSTDIR\Cutback.exe"'

  DetailPrint "Cutback installation complete."
!macroend

!macro customUnInstall
  ; Remove CEP extension
  RMDir /r "$APPDATA\Adobe\CEP\extensions\com.cutback.clone"
  
  ; Remove startup entry
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "CutbackTray"

  ; Remove env var
  DeleteRegValue HKCU "Environment" "CUTBACK_API_URL"
!macroend

!macro customHeader
  ; Show model download notice
  !define MUI_FINISHPAGE_RUN_TEXT "Cutback를 시작하고 AI 모델 다운로드"
  !define MUI_FINISHPAGE_RUN "$INSTDIR\Cutback.exe"
!macroend
