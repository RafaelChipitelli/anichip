# Builds dist\anichip-setup.exe: anichip, Node and mpv in one installer.
# Needs Node, mpv and Inno Setup (scoop install mpv inno-setup).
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

# The licenses ask to travel with the programs.
$version = (Get-Content "$root\package.json" -Raw | ConvertFrom-Json).version
$nodeVersion = & $node --version
$mpvVersion = (Get-Content "$mpv\manifest.json" -Raw | ConvertFrom-Json).version
Copy-Item "$root\LICENSE" "$app\licenses\anichip.txt"
Copy-Item "$root\node_modules\hls.js\LICENSE" "$app\licenses\hls.js.txt"
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$nodeVersion/LICENSE" -OutFile "$app\licenses\node.txt"
Invoke-WebRequest "https://raw.githubusercontent.com/mpv-player/mpv/v$mpvVersion/LICENSE.GPL" -OutFile "$app\licenses\mpv.txt"
Set-Content "$app\licenses\README.txt" @"
anichip $version (GPL-3.0) - source: https://github.com/RafaelChipitelli/anichip/tree/v$version

It comes with these programs, unchanged:
Node.js $nodeVersion - https://github.com/nodejs/node/tree/$nodeVersion
mpv $mpvVersion (GPL) - source: https://github.com/mpv-player/mpv/tree/v$mpvVersion
hls.js - https://github.com/video-dev/hls.js
"@

& "$(scoop prefix inno-setup)\ISCC.exe" /Qp "/DVersion=$version" "$PSScriptRoot\anichip.iss"
if ($LASTEXITCODE) { throw 'Inno Setup failed.' }
Get-Item "$root\dist\anichip-setup.exe"
