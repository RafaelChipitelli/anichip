# Publishes the version in package.json: every installed copy offers it the next time it opens.
# Needs what build.ps1 needs, plus gh and the signing key in .data\update-key.pem. The iPhone app is made
# by GitHub from the last commit, so push it first and wait for "iPhone app" to finish.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$tag = "v$((Get-Content "$root\package.json" -Raw | ConvertFrom-Json).version)"
$repo = 'RafaelChipitelli/anichip'
if ((gh release list --repo $repo --json tagName --jq '.[].tagName') -contains $tag) { throw "$tag is already published. Raise the version in package.json." }
$run = gh run list --repo $repo --workflow iphone.yml --commit (git -C $root rev-parse HEAD) --status success --limit 1 --json databaseId --jq '.[0].databaseId'
if (-not $run) { throw 'GitHub has not finished the iPhone app of this commit.' }
Remove-Item "$root\dist\anichip.ipa", "$root\dist\anichip-iphone.json" -ErrorAction SilentlyContinue
gh run download $run --repo $repo --name ipa --dir "$root\dist"
if ($LASTEXITCODE) { throw 'The iPhone app did not download.' }
& "$PSScriptRoot\build.ps1"
node "$PSScriptRoot\sign.mjs"
if ($LASTEXITCODE) { throw 'Signing failed.' }
gh release create $tag "$root\dist\anichip-setup.exe" "$root\dist\update.json" "$root\dist\anichip.ipa" "$root\dist\anichip-iphone.json" --repo $repo --title "anichip $tag" --notes 'Download anichip-setup.exe and open it. Windows 10 or 11, 64-bit.'
if ($LASTEXITCODE) { throw 'Publishing failed.' }
