; The tray server starts with Windows and must be stopped before its file is replaced.
!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec 'taskkill /F /IM lcd-studio-server.exe'
  Pop $0
  Sleep 500
!macroend
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "LCD Studio" '"$INSTDIR\lcd-studio-server.exe"'
  Exec '"$INSTDIR\lcd-studio-server.exe"'
!macroend
!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /F /IM lcd-studio-server.exe'
  Pop $0
  Sleep 500
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "LCD Studio"
!macroend
