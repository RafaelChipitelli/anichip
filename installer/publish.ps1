# Publishes the version in package.json: every installed copy offers it the next time it opens.
# Needs what build.ps1 needs, plus gh and the signing key in .data\update-key.pem.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$tag = "v$((Get-Content "$root\package.json" -Raw | ConvertFrom-Json).version)"
$repo = 'RafaelChipitelli/anichip-releases'
if ((gh release list --repo $repo --json tagName --jq '.[].tagName') -contains $tag) { throw "$tag is already published. Raise the version in package.json." }
& "$PSScriptRoot\build.ps1"
node "$PSScriptRoot\sign.mjs"
if ($LASTEXITCODE) { throw 'Signing failed.' }
gh release create $tag "$root\dist\anichip-setup.exe" "$root\dist\update.json" --repo $repo --title "anichip $tag" --notes 'Download anichip-setup.exe and open it. Windows 10 or 11, 64-bit.'
if ($LASTEXITCODE) { throw 'Publishing failed.' }
