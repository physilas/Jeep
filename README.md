# RUBICON – Beyond Limits

Ein Offroad-Fahrspiel als statische Progressive Web App mit weißem Wrangler, Vier-Rad-Kontaktmodell, Geländeuntersetzung, Achssperren, Stabilisator, Testparcours und Offroad-Monitor.

**Spielen:** https://physilas.github.io/Jeep/

## Lokal entwickeln

`python3 -m http.server 8000` im Repository-Ordner starten und http://localhost:8000 öffnen. Die PWA funktioniert ohne externe Laufzeit-Abhängigkeiten.

## Versionsupdates

Bei einer neuen Version die Versionsnummer in `version.json`, `index.html` und `game.js` sowie den Cache-Namen in `sw.js` aktualisieren. GitHub Pages veröffentlicht den Stand auf `main` automatisch. Die App prüft beim Öffnen, bei Rückkehr in die App und jede Minute die Version. Sobald eine neue Version verfügbar ist, erscheint der Update-Button.

Auf dem iPhone: In Safari öffnen, Teilen → Zum Home-Bildschirm.

Version 0.1.2: Rundes, drehbares Lenkrad mit Rückstellung, vertikaler federnder Gas-Slider, Bremspedal, klarere Hindernisse und Geländeprofil sowie getrennte Schäden an Verteilergetriebe, Achsen und Reifen. Der Zeichenfehler beim Eintritt des Slaloms in den Sichtbereich ist behoben; die Render-Schleife kann sich außerdem von Fehlern erholen. Prozedurales 3D-Modell und vereinfachte Fahrzeugphysik, kein validiertes Fahrzeugmodell.

## Physiktest

Mit `node tests/physics.cjs` werden Anfahrhindernis, Lenkungsrichtung, Ausrollen, aktive Bremse, Verspannung und Slalom-Schwierigkeit geprüft. Verschleiß und die Antriebsverspannung sind spielerisch skalierte Näherungswerte, keine Jeep-Herstellerdaten. Der Zustand wird nach jedem Parcours zurückgesetzt; eine persistente Garage ist noch nicht enthalten.

Mit `node tests/controls-render.cjs` werden Eingabe, alle drei Monitoransichten, Renderer an den Hindernissen und Wiederherstellung nach einem künstlichen Render-Fehler geprüft (DOM/Canvas-Mock).
