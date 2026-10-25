#!/usr/bin/env bash
# Gideon (formerly Paddock): safe build + install. Run from Git Bash on the PC.
# App data stays in com.paddock.app on purpose: the identifier was kept so the boards carry over.
# Order follows CLAUDE.md "Install safety". Stops at the first failure.
set -euo pipefail
cd /c/Users/m.ahmed/paddock
VER=$(node -p "require('./src-tauri/tauri.conf.json').version")
U=$(cygpath "$USERPROFILE"); APP="$(cygpath "$APPDATA")/com.paddock.app"; BK="$U/.paddock"; STAMP=$(date +%Y%m%d-%H%M)

echo "== 1/7 Free memory (need ~3 GB; close AutoCAD LT / Brave if low)"
# PowerShell CIM queries hang on this machine under memory pressure; Node's free RAM is the gate.
FREE_MB=$(node -e "console.log(Math.round(require('os').freemem()/1048576))")
echo "   free RAM: $FREE_MB MB"
[ "$FREE_MB" -ge 3072 ] || { echo "   STOP: under 3 GB free. Close apps or reboot, then rerun."; exit 1; }

echo "== 2/7 Back up app data and boards to $BK"
mkdir -p "$BK"; cp -r "$APP" "$BK/appdata-$STAMP"
BEFORE=$(node -e "console.log(require(process.argv[1]).boards.length)" "$APP/boards.json")
echo "   boards before: $BEFORE  (backup: $BK/appdata-$STAMP)"

echo "== 3/7 Type-check and tests"; npx tsc --noEmit; npm test
echo "== 4/7 Build installer (takes a while)"; npx tauri build
SETUP="src-tauri/target/release/bundle/nsis/Gideon_${VER}_x64-setup.exe"; [ -f "$SETUP" ]

echo "== 5/7 Stop Gideon (and the old Paddock) and install silently (MSYS_NO_PATHCONV is required, see HANDOFF)"
taskkill //F //IM gideon.exe 2>/dev/null || true
taskkill //F //IM paddock.exe 2>/dev/null || true
MSYS_NO_PATHCONV=1 "$SETUP" /S /UPDATE

echo "== 6/7 Check boards survived"
AFTER=$(node -e "console.log(require(process.argv[1]).boards.length)" "$APP/boards.json" 2>/dev/null || echo MISSING)
echo "   boards after: $AFTER (before: $BEFORE)"
[ "$AFTER" = "$BEFORE" ] || { echo "   STOP: board count changed. Restore: cp -r \"$BK/appdata-$STAMP/.\" \"$APP/\""; exit 1; }

echo "== 7/7 Replace the Desktop installer"
rm -f "$U/Desktop/Paddock_"*"_x64-setup.exe" "$U/Desktop/Gideon_"*"_x64-setup.exe"; cp "$SETUP" "$U/Desktop/"
EXE="$(cygpath "$LOCALAPPDATA")/Gideon/gideon.exe"; [ -f "$EXE" ] || { echo "   STOP: $EXE not found"; ls "$(cygpath "$LOCALAPPDATA")/Gideon"; exit 1; }
echo "DONE. Launching Gideon. The old Paddock install is still there; uninstall it only after the boards check, without deleting app data."
(WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 "$EXE" >/dev/null 2>&1 &)
