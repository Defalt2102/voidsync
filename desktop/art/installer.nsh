; What src/explorer.js wrote into the registry goes with the program, but not when it's only updated.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\VoidSync.SendTo"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\VoidSync"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\VoidSync"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\VoidSync"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jfif\shell\VoidSync"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\VoidSync"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\VoidSync"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\VoidSync"
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\VoidSync"
  ${endIf}
!macroend
