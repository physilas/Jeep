# RUBICON – Beyond Limits

Ein Offroad-Fahrspiel als statische Progressive Web App mit weißem Wrangler, Vier-Rad-Kontaktmodell, Geländeuntersetzung, Achssperren, Stabilisator, Reifendruck und Offroad-Monitor.

**Spielen:** https://physilas.github.io/Jeep/

## Version 0.2.0

- 76 m natürliche Strecke: Felsgarten, Schlammsenke, Seitenhang und Felsrampe; keine Slalomtore. Neue Route verändert Felspositionen, Schlammtiefe und Seitenhang. Reset wiederholt die gleiche Route.
- Fahrzeuggeometrie: Felskontakt an Stoßfängern und Unterboden, entlastete Reifen, Traktionsverlust und Schäden. Physikalisch angenäherte Seitenneigung, seitliches Rutschen und Kippen.
- Schlamm: anhaltender Radschlupf gräbt lokal gespeicherte Rillen. Dosiertes Gas, weniger Reifendruck und Lenken an die Rutenseiten können helfen. Druck nur bei stehendem oder fast stehendem Fahrzeug einstellen (Offroad-Monitor oder Einstellungen).
- Bergung bei Stillstand durch Hindernis oder Umkippen: Rückkehr zum letzten sicheren Stand mit zusätzlichem Unterbodenschaden. Schäden und Rillen bleiben erhalten.
- Vergrößertes Lenkrad und vertikaler Gaspedalweg; Moduswahl bei niedriger Geschwindigkeit, Übergang zu/von 4L wird beim Abbremsen vorgemerkt. Separate Bremse und Ausrollen bleiben.
- Routenmonitor zeigt den erwarteten Radspurverlauf; Radlast und Höhenprofil bleiben verfügbar.

Schäden, Reifendruckwirkung und Bodenparameter sind spielerisch skalierte Näherungswerte, keine Jeep-Herstellerdaten und keine Anleitung zum realen Offroad-Fahren. Das Fahrzeugmodell ist nicht validiert. Der Zustand wird beim Neustart einer Route zurückgesetzt; eine persistente Garage, Winde und Audio folgen später.

## Lokal entwickeln

`python3 -m http.server 8000` im Repository-Ordner starten und http://localhost:8000 öffnen. Die PWA funktioniert ohne externe Laufzeit-Abhängigkeiten.

## Versionsupdates

Versionsnummer in `version.json`, `index.html`, `game.js` und Cache-Namen in `sw.js` aktualisieren. GitHub Pages veröffentlicht den Stand auf `main` automatisch. Die App prüft beim Öffnen, bei Rückkehr in die App und jede Minute die Version. Sobald eine neue Version verfügbar ist, erscheint der Update-Button.

Auf dem iPhone: In Safari öffnen, Teilen → Zum Home-Bildschirm.

## Tests

`node tests/physics.cjs` prüft Felskontakt ohne dominante Vollgasstrategie, Ausrollen, Bremsen, Lenkungsrichtung, Moduswechsel, Antriebsverspannung, Schlamm-Eingraben und Wiederbefreiung, Kippen und Bergung sowie vier vollständig befahrbare Routen.

`node tests/controls-render.cjs` prüft Eingaben, Reifendruck, Moduswechsel, alle drei Monitoransichten, Renderer an den Hindernissen und Wiederherstellung nach einem künstlichen Render-Fehler (DOM/Canvas-Mock).
