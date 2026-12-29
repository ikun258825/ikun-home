#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK directory}"
: "${JAVA_HOME:?Set JAVA_HOME to a JDK, version 17 or 21}"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$ANDROID_HOME/build-tools/${BUILD_TOOLS_VERSION:-35.0.0}"
JAR="$ANDROID_HOME/platforms/android-35/android.jar"
ROOT="$PWD"
A="$ROOT/android/app/src/main"
OUT="$ROOT/android/build"
WORK=$(mktemp -d "$OUT.XXXXXXXX")
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT" "$WORK"/{classes,gen,dex} .private
"$BT/aapt2" compile --dir "$A/res" -o "$WORK/res.zip"
"$BT/aapt2" link --manifest "$A/AndroidManifest.xml" -I "$JAR" -A "$ROOT/dist" \
    --java "$WORK/gen" -o "$WORK/unpacked.apk" "$WORK/res.zip"
mapfile -d '' sources < <(find "$A/java" "$WORK/gen" -name '*.java' -print0)
javac --release 11 -encoding UTF-8 -cp "$JAR" -d "$WORK/classes" "${sources[@]}"
jar --create --file "$WORK/app.jar" -C "$WORK/classes" .
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$WORK/dex" "$WORK/app.jar"
(cd "$WORK/dex"; zip -q -0 "$WORK/unpacked.apk" classes*.dex)
"$BT/zipalign" -f 4 "$WORK/unpacked.apk" "$WORK/aligned.apk"
if [[ ! -f .private/local.p12 ]]; then
  head -c 32 /dev/urandom | base64 > .private/password
  keytool -genkeypair -keystore .private/local.p12 -storepass:file .private/password \
    -alias local -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Kongdang Personal Android Build'
fi
"$BT/apksigner" sign --ks .private/local.p12 --ks-pass file:.private/password --ks-key-alias local \
    --v4-signing-enabled false --out "$OUT/PartTime.apk" "$WORK/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT/PartTime.apk"
"$BT/zipalign" -c 4 "$OUT/PartTime.apk"
ls -lh "$OUT/PartTime.apk"
