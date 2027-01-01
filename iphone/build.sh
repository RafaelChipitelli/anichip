#!/bin/bash
# Makes anichip.app from App.swift and www/, with no Xcode project: build.sh <iphoneos|iphonesimulator> <folder>
set -euo pipefail
cd "$(dirname "$0")"
sdk=$1 app=$2/anichip.app
case $sdk in
  iphoneos) target=arm64-apple-ios17.4 platform=iPhoneOS ;;
  iphonesimulator) target=$(uname -m)-apple-ios17.4-simulator platform=iPhoneSimulator ;;
esac
mkdir -p "$app"
xcrun -sdk "$sdk" swiftc -O -parse-as-library -target "$target" App.swift -o "$app/anichip"
# The pages and what is behind them are the ones of the PC; www/ has only what is different here.
cp -R ../public "$app/www"
cp ../{library,cache,mal,miruro,notes,provider,status,subtitles,sync,videos}.mjs ../subtitle-lines.json ../node_modules/hls.js/dist/hls.min.js "$app/www/"
cp -R www/. "$app/www/"
version=$(node -p "require('../package.json').version")
sed "s/PLATFORM/$platform/; s/VERSION/$version/" Info.plist > "$app/Info.plist"
for scale in 2 3; do
  sips -z $((60 * scale)) $((60 * scale)) ../images/icon.png --out "$app/icon60x60@${scale}x.png" > /dev/null
done
codesign --force --sign - "$app"
