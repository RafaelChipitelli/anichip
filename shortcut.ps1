# Creates the anichip icon on the desktop. Run it again if this folder or Node moves.
$node = (Get-Command node.exe).Source
$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'anichip.lnk'))
# conhost --headless runs Node without a terminal window.
$link.TargetPath = "$env:WINDIR\System32\conhost.exe"
$link.Arguments = "--headless `"$node`" `"$PSScriptRoot\open.mjs`""
$link.WorkingDirectory = $PSScriptRoot
$link.IconLocation = "$PSScriptRoot\public\app.ico"
$link.Description = 'anichip'
$link.Save()
