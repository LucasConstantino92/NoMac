; Ao desinstalar, oferece apagar também o Linux que o NoMac criou. Atualizar ou desinstalar em silêncio nunca apaga.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; tira a pasta dos comandos do terminal do Path da pessoa
    nsExec::Exec `powershell.exe -NoProfile -NonInteractive -Command "$$k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $$true); $$p = [string]$$k.GetValue('Path', '', 'DoNotExpandEnvironmentNames'); $$n = @($$p -split ';' | Where-Object { $$_ -ne '$INSTDIR\resources\app\terminal' }) -join ';'; if ($$n -ne $$p) { $$k.SetValue('Path', $$n, 'ExpandString') }"`
    Pop $0
    ${if} ${FileExists} "$LOCALAPPDATA\NoMac\linux\*.*"
      StrCpy $1 "Remove also the Linux system that NoMac created? It holds only downloaded tools and build copies; your projects stay."
      ${if} $LANGUAGE == 1046
        StrCpy $1 "Apagar também o Linux que o NoMac criou? Nele só há ferramentas baixadas e cópias de compilação; seus projetos continuam."
      ${endif}
      ${if} $LANGUAGE == 3082
        StrCpy $1 "¿Borrar también el Linux que creó NoMac? Solo tiene herramientas descargadas y copias de compilación; tus proyectos se conservan."
      ${endif}
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$1" /SD IDNO IDNO manter
        nsExec::Exec '"$WINDIR\Sysnative\wsl.exe" --unregister NoMac'
        Pop $0
        ${if} $0 == "error"
          nsExec::Exec '"$SYSDIR\wsl.exe" --unregister NoMac'
          Pop $0
        ${endif}
        RMDir "$LOCALAPPDATA\NoMac\linux"
        RMDir "$LOCALAPPDATA\NoMac"
      manter:
    ${endif}
  ${endif}
!macroend
