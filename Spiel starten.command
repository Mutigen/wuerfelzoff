#!/bin/bash
# Doppelklick: baut das Spiel und startet es für diesen Mac und für Geräte im selben WLAN (iPad, Handy).
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then echo "Node.js fehlt. Bitte von https://nodejs.org installieren."; read -r -p "Eingabetaste zum Schließen"; exit 1; fi
[ -d node_modules ] || npm install
node build.mjs || { read -r -p "Bauen fehlgeschlagen. Eingabetaste zum Schließen"; exit 1; }
(sleep 1; open "http://localhost:${PORT:-8377}/") &
node server.mjs --lan
