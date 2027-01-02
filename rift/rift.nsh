; Not called installer.nsh: then the one of the Windows program next door would be taken, which cleans up after that one.
; It's always installed for the one person using it, so nobody is asked for that or for an administrator. Only for the folder.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend
; The link the plugin for Sunbird opens, see src/pill.js, goes with the program.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\voidsync-rift"
  ${endIf}
!macroend
