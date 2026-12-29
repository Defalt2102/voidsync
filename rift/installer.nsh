; Without this file, the one of the Windows program next door would be taken.
; It's always installed for the one person using it, so nobody is asked for that or for an administrator. Only for the folder.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend
