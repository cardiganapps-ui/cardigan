#!/usr/bin/env bash
# Builds the generated iOS app for the simulator, launches it and checks it
# is still running. Catches what a compile can't: crashes at launch, such as
# a missing scene manifest with the iOS 27 SDK.
#
# Run from the repo root on macOS, after apply-ios-config.sh. No signing.
set -euo pipefail

TMP="${RUNNER_TEMP:-/tmp}"
OUT="$TMP/launch-check"
DERIVED="$TMP/SimDerivedData"
BUNDLE_ID="mx.cardigan.app"
mkdir -p "$OUT"

xcodebuild -version
command -v tesseract >/dev/null || HOMEBREW_NO_AUTO_UPDATE=1 brew install -q tesseract

# Newest iOS runtime that has an iPhone.
UDID=$(xcrun simctl list devices available --json | python3 -c '
import json, re, sys
best = None
for runtime, devices in json.load(sys.stdin)["devices"].items():
    m = re.search(r"iOS-(\d+)-(\d+)", runtime)
    phones = [d for d in devices if d["name"].startswith("iPhone")]
    if m and phones:
        version = (int(m[1]), int(m[2]))
        if best is None or version > best[0]:
            best = (version, phones[0])
if best is None:
    sys.exit("no iPhone simulator available")
print(best[1]["udid"])
print("Simulator: %s, iOS %d.%d" % (best[1]["name"], *best[0]), file=sys.stderr)
')

(cd ios/App && xcodebuild -project App.xcodeproj -scheme App \
  -configuration Release -destination "id=$UDID" \
  -derivedDataPath "$DERIVED" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY="" \
  -quiet build)

APP=$(find "$DERIVED/Build/Products" -maxdepth 2 -name "App.app" -type d | head -1)
[ -n "$APP" ] || { echo "::error::App.app not found"; exit 1; }
echo "Built with: $(/usr/libexec/PlistBuddy -c 'Print :DTSDKName' "$APP/Info.plist")"
plutil -p "$APP/Info.plist" | grep -A12 UIApplicationSceneManifest

xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP"

# Read the whole list first: `| grep -q` closes the pipe early, and pipefail
# then reports a running app as stopped.
running() {
  local list
  list=$(xcrun simctl spawn "$UDID" launchctl list)
  [[ "$list" == *"UIKitApplication:$BUNDLE_ID"* ]]
}
fail() {
  echo "::error::$1"
  xcrun simctl io "$UDID" screenshot "$OUT/failure.png" || true
  echo "── Text on the failing screen:"; tesseract "$OUT/failure.png" - --psm 11 2>/dev/null | grep -v '^[[:space:]]*$' || true
  find "$HOME/Library/Logs/DiagnosticReports" -name "App-*" -mmin -10 -exec cp {} "$OUT/" \; 2>/dev/null || true
  for f in "$OUT"/App-*; do [ -f "$f" ] && head -c 6000 "$f"; done
  exit 1
}

# The web app must have drawn something: a blank or splash-only screen has
# no lines of text beyond the clock and the logo. Apple's Vision framework
# would need no install, but it fails on GitHub's virtual Macs.
shows_app() {
  local text words
  text=$(tesseract "$1" - --psm 11 2>/dev/null | grep -v '^[[:space:]]*$' || true)
  words=$(echo "$text" | grep -oE '[[:alpha:]]{4,}' | wc -l | tr -d ' ')
  echo "── $(basename "$1"): $words words"; echo "$text"
  [ "$words" -ge 6 ]
}

xcrun simctl launch "$UDID" "$BUNDLE_ID"
sleep 25
running || fail "The app stopped running after launch"
xcrun simctl io "$UDID" screenshot "$OUT/1-launch.png"
shows_app "$OUT/1-launch.png" || fail "The app launched but did not show its first screen"

# Back to the home screen and in again (the badge and widget code path).
xcrun simctl launch "$UDID" com.apple.Preferences >/dev/null
sleep 4
xcrun simctl launch "$UDID" "$BUNDLE_ID" >/dev/null
sleep 6
running || fail "The app stopped running after returning to it"
xcrun simctl io "$UDID" screenshot "$OUT/2-return.png"
shows_app "$OUT/2-return.png" || fail "The app came back without its screen"

# Launched by a link instead of the icon: the scene gets the URL on connect.
# This is the Google sign-in return scheme, the only custom one we register.
xcrun simctl terminate "$UDID" "$BUNDLE_ID"
sleep 2
xcrun simctl openurl "$UDID" "com.googleusercontent.apps.17610829726-9vvfcimk2cbm9eupkaet7k04qlsr33c6:/launch-check"
sleep 15
xcrun simctl io "$UDID" screenshot "$OUT/3-link.png"
if running; then
  shows_app "$OUT/3-link.png" || fail "The app opened from a link but did not show its screen"
  echo "✓ opens from a link"
elif tesseract "$OUT/3-link.png" - --psm 11 2>/dev/null | grep -iE 'open (in|with)|cardigan.*\?'; then
  # iOS asks before opening a custom scheme, and simctl can't tap the button.
  # The app was never started, so this says nothing about it.
  echo "::notice::iOS asked to confirm the link, so opening from a link was not tested here"
else
  fail "The app is not running after being opened from a link"
fi

echo "✓ launches and returns from the background"
