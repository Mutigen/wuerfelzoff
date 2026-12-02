#!/bin/bash
# Aufnahmen in mehreren Bildschirmgroessen (Server muss laufen: node server.mjs)
cd "$(dirname "$0")/.."
node test/shot.mjs a-ipad-quer-klassisch4 1180 820 "?demo=4&speed=5&human" 6000 "$1" &
node test/shot.mjs b-ipad-quer-spanisch6 1180 820 "?demo=6&rules=spanish&speed=5" 9000 &
node test/shot.mjs c-ipad-hoch-klassisch5 820 1180 "?demo=5&speed=5" 9000 &
node test/shot.mjs d-handy-hoch-klassisch4 390 844 "?demo=4&speed=5" 9000 &
node test/shot.mjs e-handy-quer-spanisch6 844 390 "?demo=6&rules=spanish&speed=5" 9000 &
node test/shot.mjs f-ipad-quer-klassisch6 1180 820 "?demo=6&speed=5&cam=top" 9000 &
wait
