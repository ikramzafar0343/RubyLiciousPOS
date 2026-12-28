; Never install while a shift is open (ELE-24). The app keeps this small file in ProgramData during a shift, because
; the administrator who installs may be another Windows user than the one at the counter.
!macro customInit
  SetShellVarContext all
  ${If} ${FileExists} "$APPDATA\Ruby Licious POS\shift-is-open"
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "A shift is still open on this PC.$\r$\n$\r$\nClose the shift in the app first. Install now only if the app no longer opens.$\r$\n$\r$\nInstall now?" /SD IDNO IDYES goOn
    SetErrorLevel 3
    Quit
    goOn:
  ${EndIf}
!macroend
