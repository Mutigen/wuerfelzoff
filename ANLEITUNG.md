# Würfelzoff

Würfel-Laufspiel für 2 bis 6 Personen an einem Gerät, in 3D, für iPad, Handy und Rechner.
Eigenes Spiel mit eigenem Namen und eigener Gestaltung. Die Spielart (Figuren herausbringen, um das Brett laufen, schlagen, ins Ziel bringen) ist überliefert und frei; Name und Aussehen eines Markenspiels wurden nicht übernommen.

## Sofort am Mac spielen

`Spiel starten.command` doppelklicken. Das Skript baut das Spiel, öffnet es im Browser und zeigt im Terminal die Adresse für Geräte im selben WLAN an.

Von Hand: `npm install`, dann `npm start` (nur dieser Rechner) oder `node build.mjs && node server.mjs --lan` (auch für das WLAN).

## Aufs iPad bringen, ohne Apple-Entwicklerkonto

Es gibt drei Wege. Für keinen braucht es ein bezahltes Entwicklerkonto.

### Weg A: Web-App über eine https-Adresse (empfohlen, dauerhaft)

1. Den Ordner `dist/` (oder `wuerfelzoff-web.zip`) auf einen beliebigen Webspace mit https legen. Es sind nur statische Dateien, es gibt keinen Server-Teil und keine Daten, die das Gerät verlassen.
2. Die Adresse am iPad in **Safari** öffnen.
3. Teilen-Symbol antippen, **„Zum Home-Bildschirm“** wählen.

Danach liegt Würfelzoff als eigenes Symbol auf dem Home-Bildschirm, startet im Vollbild und läuft ohne Internet. Es läuft nicht ab.
Dieser Schritt ist eine Veröffentlichung und noch nicht ausgeführt.

### Weg B: Web-App aus dem eigenen WLAN (sofort, nichts wird veröffentlicht)

1. Am Mac `Spiel starten.command` doppelklicken.
2. Die im Terminal angezeigte Adresse (`http://192.168.…:8377/`) am iPad in Safari öffnen.
3. Teilen-Symbol, „Zum Home-Bildschirm“.

Einschränkung: Ohne https hält das iPad das Spiel nicht selbst vor. Es läuft nur, solange der Mac an ist, das Skript läuft und beide Geräte im selben WLAN sind.

### Weg C: Echte App über Xcode mit kostenloser Apple-ID

1. `npm run ios` ausführen (baut das Spiel und legt es in das Xcode-Projekt).
2. `ios/App/App.xcodeproj` in Xcode öffnen.
3. In Xcode unter Settings → Accounts mit der eigenen Apple-ID anmelden.
4. Ziel „App“ → Signing & Capabilities → „Automatically manage signing“ → Team: der eigene Name („Personal Team“). Meldet Xcode, die Kennung sei vergeben, bei „Bundle Identifier“ `de.privat.wuerfelzoff` um ein eigenes Kürzel ergänzen.
5. iPad per Kabel anschließen, oben als Ziel wählen, auf ▶ drücken.
6. Am iPad einmalig: Einstellungen → Datenschutz & Sicherheit → Entwicklermodus einschalten; danach unter Allgemein → VPN & Geräteverwaltung der eigenen Apple-ID vertrauen.

Einschränkung: Mit kostenloser Apple-ID läuft die App 7 Tage, danach muss sie aus Xcode neu aufgespielt werden (Schritt 5). Der Spielstand bleibt dabei erhalten.
Stand der Prüfung: Das Xcode-Projekt ist angelegt und enthält den aktuellen Spielstand, Symbol und Startbild. Ein Probebau war in der Arbeitsumgebung nicht möglich, weil Xcode dort nicht in seine eigenen Ordner schreiben darf. Der erste Bau in Xcode ist also noch ungeprüft.

## Was das Spiel kann

- 2 bis 6 Personen an einem Gerät, jede Person wahlweise Mensch oder Computer
- Name, Avatar (40 zur Auswahl) und Farbe (8 zur Auswahl) je Person; der Avatar sitzt auf jeder Figur
- 3D-Brett, dessen Form der Personenzahl folgt: bis 4 Personen ein Quadrat, bei 5 ein Fünfeck, bei 6 ein Sechseck. Die Häuser liegen in den Ecken.
- Zielgassen als Treppen in der Spielerfarbe mit goldener Kante (freie Arme grau), in der Mitte ein Turm in der Form des Bretts mit einem Tor je Arm
- Der Würfelknopf erscheint am Haus der Person, die dran ist, und ist zu ihrer Tischseite gedreht. Ihr Haus leuchtet und pulsiert in ihrer Farbe.
- 3D-Würfel, der über das Brett springt; bei einer Sechs mit Funken und Freudensprung
- Drei Ansichten: schräg, Draufsicht, mitdrehend zur Person am Zug
- Hoch- und Querformat, Tablet und Handy
- Spielstand wird laufend gespeichert, „Weiterspielen“ auf der Startseite
- Klänge zu jedem Schritt (Holz auf der Laufbahn, Klangstab auf der Treppe) und zu jedem Ereignis: Rauskommen, Schlagen, Heimflug, Sperre entsteht und bricht, dreimal 6, Pusten, Bonusfelder, oberste Stufe oder Turm, fertig, Sieg. Zu jedem Ereignis gehört eine eigene Animation. Alles wird im Gerät erzeugt; der Ton-Schalter im Pause-Menü schaltet alles ab.
- Rangliste mit Zahl der Würfe, Sechsen und geschlagenen Figuren

## Regeln

Drei Einstellungen: **Klassisch** (deutsche Art), **Spanisch** (Parchís-Art) und **Eigene**. Unter „Alle Regeln einzeln einstellen“ lassen sich 23 Regeln umschalten und beide Arten mischen. Die vollständige Erklärung steht im Spiel unter „Spielregeln“; im Pause-Menü zeigt „Regeln dieser Partie“, was gerade gilt.

| Regel | Klassisch | Spanisch |
|---|---|---|
| Brett | 11 Felder je Arm | 17 Felder je Arm |
| Rauskommen | mit 6, Pflicht | mit 5, Pflicht |
| Startfeld räumen | Pflicht | nein |
| Drei Versuche | ja | nein |
| Die 6 | nochmal würfeln | nochmal würfeln; zählt 7, wenn alle Figuren draußen sind |
| Dreimal 6 | ohne Folgen | letzte Figur zurück, Zug endet |
| Sicherheitsfelder | keine | Startfelder und Sternfelder |
| Sperre aus zwei eigenen Figuren | nein | ja; bei 6 muss sie geöffnet werden |
| Schlagen | freiwillig | freiwillig, bringt 20 Felder |
| Ziel | 4 Einzelplätze, genauer Wurf | Gasse mit 7 Feldern und Ziel in der Mitte, genauer Wurf, bringt 10 Felder |

Zuschaltbar in beiden Arten: Doppelstart (stehen alle Figuren einer Person zu Hause und fällt der Wurf zum Rauskommen, kommen zwei Figuren zugleich aufs Startfeld), Schlagzwang, Pusten, Rauskommen mit 1 oder 6 bzw. 5 oder 6, nochmal würfeln nach dem Schlagen, eine Figur steht schon draußen, 2 bis 4 Figuren, Überspringen in der Zielgasse, Weiterspielen um die Plätze.

## Prüfungen

- `npm test`: 900 simulierte Partien über fünfzehn Regelmischungen und 2 bis 6 Personen, dazu gezielte Regelfälle (Sperre, dreimal 6, Bonus 20, drei Versuche, Startfeld, Doppelstart in allen Lagen) und die Brettgeometrie für Quadrat, Fünfeck und Sechseck. Bei jedem Schritt wird geprüft, dass kein Feld überfüllt ist und Speichern und Laden denselben Stand ergeben.
- `node test/flow.mjs` (bei laufendem `node server.mjs`): Bedienung im Browser mit Fingertipps für 6 Personen, Lage und Drehung des Würfelknopfs, Leuchten des Hauses, Ton an und aus, Doppelstart mit Speichern und Laden, dazu fünf komplette Partien bis zur Rangliste.
- `node test/shots.mjs` (bei laufendem `node server.mjs`): Aufnahmen in iPad-Größe quer und hochkant für 3, 4, 5 und 6 Personen und mit dem Würfelknopf an verschiedenen Tischseiten, nach `test/shots/`.

Geprüft wurde in Chrome ohne Grafikkarte. Auf einem echten iPad wurde noch nicht gespielt.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `src/engine.js` | Regelwerk und Computergegner, ohne Bildschirm lauffähig |
| `src/board.js` | Brettgeometrie (Quadrat, Fünfeck, Sechseck; Häuser in den Ecken, Treppen, Turm) |
| `src/scene.js` | 3D-Darstellung mit three.js |
| `src/main.js` | Menüs, Zugablauf, Speichern |
| `src/audio.js` | Klänge (Web Audio, im Gerät erzeugt) |
| `public/` | Seite, Gestaltung, Symbole |
| `dist/` | fertiges Spiel (entsteht durch `node build.mjs`) |
| `ios/` | Xcode-Projekt für Weg C |

## Herkunft des Materials

- Es wurden keine Bilder, Töne oder Schriften aus dem Netz geladen. Brett, Würfel und Figuren werden im Programm gezeichnet, die Töne im Gerät erzeugt, die App-Symbole von `tools/make_icons.py` erzeugt.
- Die Avatare sind Emoji aus der Schrift des jeweiligen Geräts.
- Programmbibliotheken aus npm: three.js (MIT), esbuild (MIT), Capacitor (MIT), puppeteer-core nur für die Prüfungen (Apache 2.0).
