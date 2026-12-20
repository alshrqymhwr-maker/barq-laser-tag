#!/data/data/com.termux/files/usr/bin/sh
# Run the WiFi game server on an Android phone with Termux (pkg install nodejs).
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
[ -f dist/index.html ] || npm run build
npm start
