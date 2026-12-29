#!/usr/bin/env bash
# Build a separate local test sender. No install, app data reset or network requests.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
root="$PWD"
mkdir -p android/build .private/share-fixture
work=$(mktemp -d "$root/android/build/fixture.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"/{android/app/src,tools,dist}
cp -R tests/android-share "$work/android/app/src/main"
cp tools/apk.sh "$work/tools/apk.sh"
cp examples/微信格式示例.zip "$work/dist/sample.zip"
cp examples/薪资示例.zip "$work/dist/wages.zip"
ln -s "$root/.private/share-fixture" "$work/.private"
bash "$work/tools/apk.sh"
cp "$work/android/build/PartTime.apk" "$root/android/build/ShareFixture.apk"
printf 'Sample sender ready · %s\n' "$root/android/build/ShareFixture.apk"
