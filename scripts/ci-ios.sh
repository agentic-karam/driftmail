#!/usr/bin/env bash
# CI iOS compile check: builds the Capacitor iOS app for the simulator, unsigned.
# Keeps the full xcodebuild log as an artifact and prints every compiler error, so a failure
# is diagnosable from the job log instead of being cut off by `tail`.
set -o pipefail
cd "$(dirname "$0")/../apps/web/ios/App"
LOG="${RUNNER_TEMP:-/tmp}/xcodebuild.log"
xcodebuild -workspace App.xcworkspace -scheme App -sdk iphonesimulator -configuration Debug \
  CODE_SIGNING_ALLOWED=NO build > "$LOG" 2>&1
code=$?
echo "xcodebuild exit $code; full log at $LOG"
grep -nE "error:|BUILD (SUCCEEDED|FAILED)" "$LOG" | head -60
if [ $code -ne 0 ]; then grep -nB2 -A6 " error: " "$LOG" | head -120; fi
exit $code
