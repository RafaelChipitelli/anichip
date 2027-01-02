; Built by build.ps1, which puts everything to install in dist\app.
#define Id "{6B0B6E0B-7C5D-4B0E-9C37-A1C41C8E5D21}"
[Setup]
AppId={#StringChange(Id, "{", "{{")}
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
; Three steps: where to install, the copy, done. The first one shows even over an old version.
DisableDirPage=no
DisableReadyPage=yes
SetupIconFile=..\public\app.ico
UninstallDisplayIcon={app}\public\app.ico
UninstallDisplayName=anichip
OutputDir=..\dist
OutputBaseFilename=anichip-setup
Compression=lzma2/max
SolidCompression=yes
; The colors of the app (style.css). InitializeWizard places everything.
WizardStyle=modern dark hidebevels includetitlebar
WizardBackColor=#0b0b0c
WizardSizePercent=120,105
WizardImageFile=
WizardSmallImageFile=..\images\icon.png
WizardSmallImageBackColor=#141416
; StopApp ends the server and the window.
CloseApplications=no

[Messages]
SetupWindowTitle=Install %1
StatusExtractFiles=Copying files

[Files]
Source: "..\dist\app\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
; For the screens of the uninstaller.
Source: "..\images\icon.png"; DestDir: "{app}\public"; Flags: ignoreversion

[Icons]
; conhost --headless runs Node without a terminal window.
Name: "{autoprograms}\anichip"; Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node.exe"" ""{app}\open.mjs"""; WorkingDir: "{app}"; IconFilename: "{app}\public\app.ico"
Name: "{autodesktop}\anichip"; Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node.exe"" ""{app}\open.mjs"""; WorkingDir: "{app}"; IconFilename: "{app}\public\app.ico"; Check: WantsDesktopIcon

[Run]
Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node.exe"" ""{app}\open.mjs"""; WorkingDir: "{app}"; Description: "Open anichip"; Flags: postinstall nowait skipifsilent
; After an update from the app (ready.mjs). StopApp closed its window; one in a browser is still open.
Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node.exe"" ""{app}\open.mjs""{code:NoWindow}"; WorkingDir: "{app}"; Flags: nowait; Check: IsUpdate

[UninstallDelete]
; mpv keeps its settings and cache here.
Type: filesandordirs; Name: "{app}\mpv"
; The browser data of the window (open.mjs). The watch history next to it stays.
Type: filesandordirs; Name: "{localappdata}\anichip\browser"

[Code]
const
  SideWidth = 176;
  Pad = 28;
  // $BBGGRR
  PanelColor = $161414;
  TrackColor = $2F2A2A;
  TextColor = $F7F5F5;
  MutedColor = $9F9898;

var
  Title, Info, Percent: TLabel;
  Steps: array[1..3] of TLabel;
  DesktopIcon: TNewCheckBox;
  Track, Fill: TPanel;
  Installed: String; // the version that is already here, if any
  Goodbye: TSetupForm;

function AddLabel(Parent: TWinControl; Text: String; Left, Top, Width, Size, Color: Integer): TLabel;
begin
  Result := TLabel.Create(Parent);
  Result.Parent := Parent;
  Result.AutoSize := False;
  Result.WordWrap := True;
  Result.SetBounds(Left, Top, Width, ScaleY(Size * 4));
  Result.StyleElements := Result.StyleElements - [seFont];
  Result.Font.Size := Size;
  Result.Font.Color := Color;
  Result.Caption := Text;
end;

function AddPanel(Parent: TWinControl; Left, Top, Width, Height, Color: Integer): TPanel;
begin
  Result := TPanel.Create(Parent);
  Result.Parent := Parent;
  Result.SetBounds(Left, Top, Width, Height);
  Result.BevelOuter := bvNone;
  Result.StyleElements := [];
  Result.ParentBackground := False;
  Result.Color := Color;
end;

procedure OpenSource(Sender: TObject);
var
  Code: Integer;
begin
  ShellExec('open', 'https://github.com/RafaelChipitelli/anichip', '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

// The column on the left, in every window: what this is.
function AddSide(Form: TForm; Icon: TBitmapImage): TPanel;
var
  Link: TLabel;
begin
  Result := AddPanel(Form, 0, 0, ScaleX(SideWidth), Form.ClientHeight, PanelColor);
  Result.Anchors := [akLeft, akTop, akBottom];
  Icon.Parent := Result;
  Icon.Stretch := True;
  Icon.BackColor := PanelColor;
  Icon.SetBounds(ScaleX(24), ScaleY(28), ScaleX(64), ScaleY(64));
  AddLabel(Result, 'anichip', ScaleX(24), ScaleY(102), ScaleX(140), 14, TextColor).Font.Style := [fsBold];
  AddLabel(Result, 'Version {#Version}', ScaleX(24), ScaleY(130), ScaleX(140), 9, MutedColor);
  Link := AddLabel(Result, 'Source code on GitHub', ScaleX(24), Form.ClientHeight - ScaleY(36), ScaleX(150), 9, MutedColor);
  Link.Anchors := [akLeft, akBottom];
  Link.Font.Style := [fsUnderline];
  Link.Cursor := crHand;
  Link.OnClick := @OpenSource;
end;

function GetWindowLong(Wnd: HWND; Index: Integer): Longint; external 'GetWindowLongW@user32.dll stdcall';
function SetWindowLong(Wnd: HWND; Index, Value: Longint): Longint; external 'SetWindowLongW@user32.dll stdcall';

procedure InitializeWizard;
var
  Side: TPanel;
  X, W, I: Integer;
begin
  RegQueryStringValue(HKA, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{#Id}_is1', 'DisplayVersion', Installed);
  with WizardForm do begin
    // Inno Setup has no setting for this any more.
    BorderStyle := bsSizeable;
    // WS_EX_COMPOSITED: draws the window whole. Without it the texts blink while it is resized.
    SetWindowLong(Handle, -20, GetWindowLong(Handle, -20) or $02000000);
    Constraints.MinWidth := Width;
    Constraints.MinHeight := Height;
    Side := AddSide(WizardForm, WizardSmallBitmapImage);
    for I := 1 to 3 do
      Steps[I] := AddLabel(Side, '', ScaleX(24), ScaleY(150 + I * 28), ScaleX(140), 10, MutedColor);

    // The step itself, on the right.
    MainPanel.Visible := False;
    X := Side.Width + ScaleX(Pad);
    // Not Left and Width: inside "with" those are the window's own.
    W := ClientWidth - X - ScaleX(Pad);
    Title := AddLabel(InnerPage, '', X, ScaleY(28), W, 16, TextColor);
    Title.Font.Style := [fsBold];
    Info := AddLabel(InnerPage, '', X, ScaleY(66), W, 10, MutedColor);
    InnerNotebook.SetBounds(X, ScaleY(122), W, OuterNotebook.Height - ScaleY(122));

    SelectDirBitmapImage.Visible := False;
    SelectDirLabel.Visible := False;
    SelectDirBrowseLabel.Visible := False;
    AddLabel(SelectDirPage, 'Folder', 0, 0, W, 9, MutedColor);
    DirBrowseButton.SetBounds(W - DirBrowseButton.Width, ScaleY(21), DirBrowseButton.Width, DirBrowseButton.Height);
    DirBrowseButton.Anchors := [akTop, akRight];
    DirEdit.Anchors := [akLeft, akTop, akRight];
    DirEdit.SetBounds(0, ScaleY(22), DirBrowseButton.Left - ScaleX(8), DirEdit.Height);
    DiskSpaceLabel.Anchors := [akLeft, akTop];
    DiskSpaceLabel.SetBounds(0, ScaleY(54), W, DiskSpaceLabel.Height);
    DesktopIcon := TNewCheckBox.Create(WizardForm);
    DesktopIcon.Parent := SelectDirPage;
    DesktopIcon.SetBounds(0, ScaleY(88), W, ScaleY(20));
    DesktopIcon.Caption := 'Create a desktop icon';
    DesktopIcon.Checked := (Installed = '') or FileExists(ExpandConstant('{autodesktop}\anichip.lnk'));
    // Over an installed copy this updates or repairs it, in the same folder.
    if Installed <> '' then begin
      DirEdit.ReadOnly := True;
      DirBrowseButton.Visible := False;
      DirEdit.Width := W;
      DiskSpaceLabel.Visible := False;
      DesktopIcon.Top := ScaleY(60);
    end;

    // A thin bar like the ones of the app, in place of the green one.
    ProgressGauge.Visible := False;
    StatusLabel.SetBounds(0, 0, W - ScaleX(60), StatusLabel.Height);
    Percent := AddLabel(InstallingPage, '0%', W - ScaleX(60), 0, ScaleX(60), 9, TextColor);
    Percent.Alignment := taRightJustify;
    Percent.Anchors := [akTop, akRight];
    Track := AddPanel(InstallingPage, 0, ScaleY(26), W, ScaleY(4), TrackColor);
    Track.Anchors := [akLeft, akTop, akRight];
    Fill := AddPanel(Track, 0, 0, 0, Track.Height, TextColor);
    FilenameLabel.StyleElements := FilenameLabel.StyleElements - [seFont];
    FilenameLabel.Font.Color := MutedColor;
    FilenameLabel.Anchors := [akLeft, akTop, akRight];
    FilenameLabel.SetBounds(0, ScaleY(42), W, FilenameLabel.Height);

    FinishedHeadingLabel.Visible := False;
    FinishedLabel.Visible := False;
  end;
end;

procedure CurInstallProgressChanged(CurProgress, MaxProgress: Integer);
begin
  if MaxProgress <= 0 then Exit;
  Fill.Width := Track.Width * CurProgress div MaxProgress;
  Percent.Caption := IntToStr(100 * CurProgress div MaxProgress) + '%';
end;

function IsUpdate: Boolean;
begin
  Result := ExpandConstant('{param:update|no}') = 'yes';
end;

procedure CurPageChanged(CurPageID: Integer);
var
  Page: TNewNotebookPage;
  Step, I: Integer;
  Names: array[1..3] of String;
begin
  Names[1] := 'Location';
  Names[2] := 'Install';
  if Installed = '{#Version}' then
    Names[2] := 'Repair'
  else if Installed <> '' then
    Names[2] := 'Update';
  Names[3] := 'Done';
  Page := WizardForm.InnerPage;
  if CurPageID = wpFinished then begin
    Step := 3;
    Page := WizardForm.FinishedPage;
    Title.Caption := 'anichip is ready';
    Info.Caption := 'Find a show and click an episode. To remove anichip later, use Settings > Apps in Windows.';
    with WizardForm do begin
      NextButton.Left := CancelButton.Left;
      RunList.SetBounds(Title.Left, ScaleY(122), Title.Width, ScaleY(30));
    end;
  end else if CurPageID = wpSelectDir then begin
    Step := 1;
    Title.Caption := 'Where to install';
    Info.Caption := 'The usual folder is fine for most people. It needs no administrator password.';
    if Installed = '{#Version}' then begin
      Title.Caption := 'Repair anichip';
      Info.Caption := 'Version {#Version} is already here. This puts every file back in place. Your watch history stays.';
    end else if Installed <> '' then begin
      Title.Caption := 'Update anichip';
      Info.Caption := 'You have version ' + Installed + '. This changes it to {#Version}. Your watch history stays.';
    end;
    WizardForm.NextButton.Caption := Names[2];
    WizardForm.Caption := Names[2] + ' anichip {#Version}';
    WizardForm.ActiveControl := WizardForm.NextButton;
  end else begin
    Step := 2;
    Title.Caption := 'Installing';
    Info.Caption := 'The video player comes with it, so there is nothing else to install.';
    if Installed <> '' then begin
      Title.Caption := 'Copying the files';
      Info.Caption := 'If anichip was open, it closes now.';
    end;
    if IsUpdate then begin
      Title.Caption := 'Updating anichip';
      Info.Caption := 'Version {#Version} is going in. The app opens by itself in a few seconds.';
    end;
  end;
  Title.Parent := Page;
  Info.Parent := Page;
  for I := 1 to 3 do begin
    Steps[I].Caption := IntToStr(I) + '   ' + Names[I];
    Steps[I].Font.Color := MutedColor;
    Steps[I].Font.Style := [];
    if I = Step then begin
      Steps[I].Font.Color := TextColor;
      Steps[I].Font.Style := [fsBold];
    end;
  end;
end;

// An update does not bring back an icon that was deleted.
function WantsDesktopIcon: Boolean;
begin
  if IsUpdate then
    Result := FileExists(ExpandConstant('{autodesktop}\anichip.lnk'))
  else
    Result := DesktopIcon.Checked;
end;

var
  HadWindow: Boolean; // anichip.exe was open

function NoWindow(Param: String): String;
begin
  if HadWindow or (ExpandConstant('{param:window|no}') = 'yes') then Result := '' else Result := ' --no-window';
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
    Found := Service.ExecQuery('SELECT * FROM Win32_Process WHERE Name = "node.exe" OR Name = "mpv.exe" OR Name = "anichip.exe"');
    for I := 0 to Found.Count - 1 do begin
      Process := Found.ItemIndex(I);
      if VarIsNull(Process.ExecutablePath) then Continue;
      if (CompareText(Process.ExecutablePath, ExpandConstant('{app}\node.exe')) = 0) or
         (CompareText(Process.ExecutablePath, ExpandConstant('{app}\mpv\mpv.exe')) = 0) then
        Process.Terminate();
      if CompareText(Process.ExecutablePath, ExpandConstant('{app}\anichip.exe')) = 0 then begin
        HadWindow := True;
        Process.Terminate();
      end;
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

function AppIcon(Form: TForm): TBitmapImage;
var
  Name: String;
begin
  Result := TBitmapImage.Create(Form);
  Name := ExpandConstant('{app}\public\icon.png');
  if FileExists(Name) then Result.PngImage.LoadFromFile(Name);
end;

function GoodbyeForm(Heading, Text, Yes, No: String): TSetupForm;
var
  Side: TPanel;
  Button: TNewButton;
  X, W, I: Integer;
begin
  Result := CreateCustomForm(600, 378, True, True);
  Result.Caption := 'anichip';
  Side := AddSide(Result, AppIcon(Result));
  X := Side.Width + ScaleX(Pad);
  W := Result.ClientWidth - X - ScaleX(Pad);
  AddLabel(Result, Heading, X, ScaleY(28), W, 16, TextColor).Font.Style := [fsBold];
  AddLabel(Result, Text, X, ScaleY(66), W, 10, MutedColor).Height := ScaleY(120);
  X := Result.ClientWidth - ScaleX(10);
  for I := 1 to 2 do begin
    if (I = 1) and (No = '') then Continue;
    Button := TNewButton.Create(Result);
    Button.Parent := Result;
    X := X - ScaleX(80);
    Button.SetBounds(X, Result.ClientHeight - ScaleY(33), ScaleX(75), ScaleY(23));
    if I = 1 then begin
      Button.Caption := No;
      Button.ModalResult := mrCancel;
      Button.Cancel := True;
    end else begin
      Button.Caption := Yes;
      Button.ModalResult := mrOk;
      Button.Default := True;
    end;
  end;
end;

// Inno Setup asks and says goodbye in plain message boxes. This asks in its own window and starts
// the uninstaller again without those boxes; /VERYSILENT still shows nothing at all.
function InitializeUninstall: Boolean;
var
  Code: Integer;
  Form: TSetupForm;
begin
  Result := UninstallSilent;
  if Result then Exit;
  Form := GoodbyeForm('Remove anichip?', 'This takes the app and its video player off this computer.' + #13#10#13#10 +
    'Your watch history stays, so you can pick up where you stopped if you come back.', 'Remove', 'Keep it');
  if Form.ShowModal = mrOk then
    Exec(ExpandConstant('{uninstallexe}'), '/SILENT /goodbye=yes', '', SW_SHOWNORMAL, ewNoWait, Code);
  Form.Free;
end;

procedure InitializeUninstallProgressForm;
var
  X, W: Integer;
begin
  if ExpandConstant('{param:goodbye|no}') <> 'yes' then Exit;
  // Made now, while the icon is still there.
  Goodbye := GoodbyeForm('See you next season.', 'anichip is gone from this computer. Your watch history is still here, in case you come back for one more episode.', 'Close', '');
  with UninstallProgressForm do begin
    MainPanel.Visible := False;
    X := AddSide(UninstallProgressForm, AppIcon(UninstallProgressForm)).Width + ScaleX(Pad);
    W := ClientWidth - X - ScaleX(Pad);
    AddLabel(InnerPage, 'Removing anichip', X, ScaleY(28), W, 16, TextColor).Font.Style := [fsBold];
    AddLabel(InnerPage, 'This takes a few seconds.', X, ScaleY(66), W, 10, MutedColor);
    InnerNotebook.Visible := False;
  end;
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usUninstall then StopApp;
  if (Step = usDone) and (Goodbye <> nil) then Goodbye.ShowModal;
end;
