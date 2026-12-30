#!/bin/sh
# Builds a signed APK. Needs: apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java, and a JDK.
# KEYSTORE and KEYPASS point to the signing key. It is never stored in this repository. Updates must use the same key.
set -e
cd "$(dirname "$0")"; J=/usr/lib/android-sdk/platforms/android-23/android.jar; B=$(mktemp -d); mkdir "$B/c" "$B/gen"
aapt package -f -m -0 arsc -M AndroidManifest.xml -S res -I "$J" -J "$B/gen" -F "$B/a.apk"
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$J" -d "$B/c" $(find src "$B/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output="$B/classes.dex" "$B/c"
(cd "$B" && aapt add a.apk classes.dex >/dev/null)
zipalign -f -p 4 "$B/a.apk" "$B/b.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass "file:$KEYPASS" --out "${1:-card-scanner.apk}" "$B/b.apk"
rm -rf "$B"
