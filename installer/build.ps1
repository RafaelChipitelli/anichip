# Builds dist\anichip-setup.exe: anichip, Node and mpv in one installer.
# Needs Node, mpv and Inno Setup (scoop install mpv inno-setup). The C# compiler comes with Windows.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$app = "$root\dist\app"
$node = (Get-Command node.exe).Source
$mpv = "$(scoop prefix mpv)"
if (Test-Path $app) { Remove-Item $app -Recurse -Force }
New-Item -ItemType Directory -Force $app, "$app\mpv\portable_config", "$app\node_modules\hls.js\dist", "$app\licenses" | Out-Null

Copy-Item "$root\*.mjs", "$root\package.json", "$root\subtitle-lines.json", "$root\player.lua", $node $app
Copy-Item "$root\public" $app -Recurse
Copy-Item "$root\node_modules\hls.js\dist\hls.min.js" "$app\node_modules\hls.js\dist"
Copy-Item "$mpv\mpv.exe", "$mpv\vulkan-1.dll" "$app\mpv"
Copy-Item "$PSScriptRoot\mpv.conf" "$app\mpv\portable_config"

# The window: WebView2 from Microsoft, and anichip.exe made here.
$kitVersion = '1.0.4443.33'
$kitHash = 'A570CB0767DB31C525040C4F889AA32CEDBD71FF92D5FC2E0E98B85F9530D44B'
$kit = "$root\dist\webview2"
if (-not (Test-Path "$kit.zip") -or (Get-FileHash "$kit.zip").Hash -ne $kitHash) {
  Invoke-WebRequest "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/$kitVersion" -OutFile "$kit.zip"
  if ((Get-FileHash "$kit.zip").Hash -ne $kitHash) { throw 'The WebView2 package is not the expected one.' }
}
Expand-Archive "$kit.zip" $kit -Force
Copy-Item "$kit\lib\net462\Microsoft.Web.WebView2.Core.dll", "$kit\lib\net462\Microsoft.Web.WebView2.WinForms.dll", "$kit\runtimes\win-x64\native\WebView2Loader.dll" $app
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /optimize /platform:x64 /target:winexe "/out:$app\anichip.exe" `
  "/win32icon:$root\public\app.ico" "/win32manifest:$root\window\anichip.manifest" `
  "/r:$app\Microsoft.Web.WebView2.Core.dll" "/r:$app\Microsoft.Web.WebView2.WinForms.dll" /r:System.Windows.Forms.dll /r:System.Drawing.dll "$root\window\anichip.cs"
if ($LASTEXITCODE) { throw 'The window did not compile.' }

# The licenses ask to travel with the programs.
$version = (Get-Content "$root\package.json" -Raw | ConvertFrom-Json).version
$nodeVersion = & $node --version
$mpvVersion = (Get-Content "$mpv\manifest.json" -Raw | ConvertFrom-Json).version
Copy-Item "$root\LICENSE" "$app\licenses\anichip.txt"
Copy-Item "$root\node_modules\hls.js\LICENSE" "$app\licenses\hls.js.txt"
Copy-Item "$kit\LICENSE.txt" "$app\licenses\webview2.txt"
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$nodeVersion/LICENSE" -OutFile "$app\licenses\node.txt"
Invoke-WebRequest "https://raw.githubusercontent.com/mpv-player/mpv/v$mpvVersion/LICENSE.GPL" -OutFile "$app\licenses\mpv.txt"
Set-Content "$app\licenses\README.txt" @"
anichip $version (GPL-3.0) - source: https://github.com/RafaelChipitelli/anichip/tree/v$version

It comes with these programs, unchanged:
Node.js $nodeVersion - https://github.com/nodejs/node/tree/$nodeVersion
mpv $mpvVersion (GPL) - source: https://github.com/mpv-player/mpv/tree/v$mpvVersion
hls.js - https://github.com/video-dev/hls.js
Microsoft WebView2 SDK $kitVersion - https://www.nuget.org/packages/Microsoft.Web.WebView2/$kitVersion
"@

& "$(scoop prefix inno-setup)\ISCC.exe" /Qp "/DVersion=$version" "$PSScriptRoot\anichip.iss"
if ($LASTEXITCODE) { throw 'Inno Setup failed.' }
Get-Item "$root\dist\anichip-setup.exe"
