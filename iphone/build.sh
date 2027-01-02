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
widget=$app/PlugIns/widget.appex
mkdir -p "$widget"
compile() { # <module> <file> <options>; the simulator reads the app group from the program itself
  local group=()
  [ "$sdk" = iphonesimulator ] && group=(-Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker group.plist)
  xcrun -sdk "$sdk" swiftc -O -parse-as-library -target "$target" -module-name "$1" Shared.swift "${@:3}" ${group[@]+"${group[@]}"} -o "$2"
}
compile anichip "$app/anichip" App.swift
compile widget "$widget/widget" Widget.swift -application-extension -Xlinker -e -Xlinker _NSExtensionMain
# The pages and what is behind them are the ones of the PC; www/ has only what is different here.
cp -R ../public "$app/www"
cp ../{library,cache,mal,miruro,notes,provider,status,subtitles,sync,videos}.mjs ../subtitle-lines.json ../node_modules/hls.js/dist/hls.min.js "$app/www/"
cp -R www/. "$app/www/"
version=$(node -p "require('../package.json').version")
sed "s/PLATFORM/$platform/; s/VERSION/$version/" Info.plist > "$app/Info.plist"
sed "s/PLATFORM/$platform/; s/VERSION/$version/" Widget.plist > "$widget/Info.plist"
for scale in 2 3; do
  sips -z $((60 * scale)) $((60 * scale)) ../images/icon.png --out "$app/icon60x60@${scale}x.png" > /dev/null
done
for part in "$widget" "$app"; do codesign --force --sign - --entitlements group.plist "$part"; done
