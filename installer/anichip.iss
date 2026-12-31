; Built by build.ps1, which puts everything to install in dist\app.
[Setup]
AppId={{6B0B6E0B-7C5D-4B0E-9C37-A1C41C8E5D21}
AppName=anichip
AppVersion={#Version}
AppPublisher=anichip
DefaultDirName={autopf}\anichip
; For the current user only, so it asks for no administrator password.
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
SetupIconFile=..\public\app.ico
UninstallDisplayIcon={app}\public\app.ico
UninstallDisplayName=anichip
OutputDir=..\dist
OutputBaseFilename=anichip-setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
; The server has no window to close; StopApp ends it.
CloseApplications=no

[Tasks]
Name: desktopicon; Description: "Create a desktop icon"

[Files]
Source: "..\dist\app\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
; conhost --headless runs Node without a terminal window.
Name: "{autoprograms}\anichip"; Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node.exe"" ""{app}\open.mjs"""; WorkingDir: "{app}"; IconFilename: "{app}\public\app.ico"
Name: "{autodesktop}\anichip"; Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node.exe"" ""{app}\open.mjs"""; WorkingDir: "{app}"; IconFilename: "{app}\public\app.ico"; Tasks: desktopicon

[Run]
Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node.exe"" ""{app}\open.mjs"""; WorkingDir: "{app}"; Description: "Open anichip"; Flags: postinstall nowait skipifsilent
; After an update asked for in the app (update.mjs), whose window is still open.
Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node.exe"" ""{app}\open.mjs"" --no-window"; WorkingDir: "{app}"; Flags: nowait; Check: IsUpdate

[UninstallDelete]
; mpv keeps its settings and cache here.
Type: filesandordirs; Name: "{app}\mpv"

[Code]
function IsUpdate: Boolean;
begin
  Result := ExpandConstant('{param:update|no}') = 'yes';
end;

// The server stays on after the window closes, and files in use cannot be replaced.
procedure StopApp;
var
  Service, Found, Process: Variant;
  I: Integer;
begin
  try
    Service := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Service.ConnectServer('.', 'root\cimv2');
    Found := Service.ExecQuery('SELECT * FROM Win32_Process WHERE Name = "node.exe" OR Name = "mpv.exe"');
    for I := 0 to Found.Count - 1 do begin
      Process := Found.ItemIndex(I);
      if VarIsNull(Process.ExecutablePath) then Continue;
      if (CompareText(Process.ExecutablePath, ExpandConstant('{app}\node.exe')) = 0) or
         (CompareText(Process.ExecutablePath, ExpandConstant('{app}\mpv\mpv.exe')) = 0) then
        Process.Terminate();
    end;
    Sleep(1000);
  except
    Log('StopApp: ' + GetExceptionMessage);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopApp;
  Result := '';
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usUninstall then StopApp;
end;
