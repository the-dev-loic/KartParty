#!/bin/sh
# Lancement sous macOS / Linux
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node.js n'est pas installé : https://nodejs.org (version LTS)"; exit 1; }
KP_OPEN=1 exec node --no-warnings server/server.mjs
