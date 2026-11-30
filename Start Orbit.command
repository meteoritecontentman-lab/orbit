#!/bin/bash
# Double-click to start Orbit with your DeepSeek key (from server/.env)
# and open it in the browser. Close this window to stop the server.
cd "$(dirname "$0")" || exit 1

if [ ! -d node_modules ]; then
  echo "Installing (first run only)…"
  npm run setup || exit 1
fi

if [ ! -f client/dist/index.html ]; then
  echo "Building the app…"
  npm run build || exit 1
fi

if ! grep -q '^DEEPSEEK_API_KEY=sk-' server/.env 2>/dev/null; then
  echo
  echo "No DEEPSEEK_API_KEY found in server/.env"
  echo "Add this line to server/.env:"
  echo "  DEEPSEEK_API_KEY=sk-..."
  echo
  read -r -p "Press return to close."
  exit 1
fi

( sleep 2; open "http://localhost:8790" ) &
npm start
