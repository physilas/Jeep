# RUBICON – Beyond Limits

Ein Offroad-Fahrspiel als statische Progressive Web App mit weißem Wrangler, Vier-Rad-Kontaktmodell, Geländeuntersetzung, Achssperren, Stabilisator, Reifendruck und Offroad-Monitor.

**Spielen:** https://physilas.github.io/Jeep/

## Version 0.3.1 – Wildnis ohne Straßen

- Falkental und Steinpass sind vollständig straßenlose Regionen. Nur kleine natürliche Übergabe-/Startflächen bleiben; die sechs bisherigen Aufträge, ihre Koordinaten, Ausrüstung, Guthaben und der Spielstand bleiben erhalten. Training weiterhin separat.
- Natürliche Hangwellen, Feuchtmulden, offene Geröllflächen und feste Erde ersetzen die früheren Korridore. Deterministische Waldinseln haben echte Stammkollisionen und sichtbare Baumstandorte; eine alte Speicherposition innerhalb eines neu hinzugekommenen Stamms bleibt verlassbar.
- Originale fotografische Materialtexturen (Gras, Erde, Schlamm, Geröll), nahtarme Kanten, Mipmaps, anisotrope Filterung, Material- und Oberflächenbeleuchtung, verfeinertes Terrainraster, verzweigte Nadelbäume, Gras und verbesserte Schatten. Prozedurale Texturen und Standardgrafik bleiben als Fallback erhalten. Alle Assets werden offline gecacht.
- Hochauflösende Reliefkarte mit Höhenlinien (3 m), Nordpfeil, Maßstab, farbigen Oberflächen, tatsächlichen Baumpositionen sowie klaren Jeep-, Ziel- und Wegpunktsymbolen. Tippen plant, Ziehen verschiebt, Pinch oder +/− zoomt. „Jeep finden“ zentriert die eigene Position; „Gesamt“ zeigt die Region. Der kleine Pfeil im Kopf zeigt die direkte Zielrichtung relativ zur Fahrzeugfront.
- Routenlänge, Schlamm, Fels, Wald und maximale geschätzte Hangneigung helfen beim Abwägen der eigenen Fahrlinie. Keine vorgegebenen Straßen mehr.

## Version 0.3.0 – Expeditionen

- Zwei fest definierte, deterministische Regionen von je 500 × 500 m: **Falkental** und **Steinpass**. Der Steinpass wird nach zwei unterschiedlichen erfolgreich erledigten Aufträgen freigeschaltet. Die seitlichen Parcoursgrenzen gelten ausschließlich im weiterhin verfügbaren Training.
- Sechs Aufträge mit unterschiedlichen Zielen, Frachtmassen, Mindestzustand der Ladung und teils festen Fahrzeitlimits. Das Ziel ist ein räumlicher Zielkreis (5 m), in dem der Jeep zum Stillstand kommen muss.
- Karte mit realem Höhenfeld und Oberflächen, beliebigen Wegpunkten (bis 20), geschätzter Strecke, Fels-/Schlammanteil und Hangneigung. Die gestrichelte, halbtransparente Linie im Gelände ist freiwillig; eine Direktlinie ist keine Sicherheitsempfehlung. Wegpunkte müssen nicht abgefahren werden.
- Ein gemeinsames Terrainmodell für Reifenkontakt, Karte, WebGL-Kacheln und Canvas-Fallback. Gelände ist lokal gerendert; der äußerste Kartenrand besitzt einen natürlichen Geländerücken und eine begrenzte Weltgröße.
- Tatsächliche Frachtmasse beeinflusst Kräfte und Schwerpunkt. Schnelle Felskontakte, abrupte Neigung und Umkippen schädigen die Ladung. Auszahlung bei erfolgreicher Zustellung, Schäden bleiben bestehen.
- Lokaler Spielstand auf iPhone/Browser (automatisch während der Fahrt und beim Verlassen): Konto, erledigte Aufträge, aktive Mission, Position, Route, Fahrzeugschäden, Druck, Schaltung und bis zu 2.000 Schlammrillen der aktiven Fahrt.
- Werkstatt zwischen Einsätzen: Reparaturen und drei physikalisch wirksame Upgrade-Optionen (Mud-Terrain, Unterfahrschutz, Fahrwerkslift), die nach Kauf an- und abmontiert werden können. Bei ausgefallenem Antrieb kann der Notservice auf Rechnung erfolgen, damit ein negatives Guthaben den Spielstand nicht dauerhaft blockiert. Upgrades verändern bewusst nicht die fabrikmäßigen Referenzmaße des unveränderten Basismodells.
- Bei neuem Auftrag startet der Jeep an der Regionsbasis; keine Werkstatt-Fahrt oder Rückkehrpflicht in dieser ersten spielbaren Version. Dynamisches Wetter, Wasserphysik, Gebäudemodelle und Bergung anderer Fahrzeuge sind noch nicht implementiert.
- '☰' öffnet die Auftragsübersicht; 'Karte' öffnet den Routenplaner. Fortsetzen, Abbruch, Reparatur und Training sind getrennte Aktionen.

Tests: `node tests/expedition.cjs` fährt echte Aufträge über das Höhenfeld, prüft freie Bewegung, Wegpunkte, Freischaltung, Speichern, Ziel- und Frachtevaluation sowie die 3D-Geometrie der Welt.

## Version 0.2.7 – Kamerazoom

- In allen Kameramodi per Zwei-Finger-Geste oder mit den Plus-/Minus-Tasten zoomen (Mausrad auf Desktop). Der gewählte Zoom bleibt auch beim Wechsel der Kamera und nach einem Neustart der App erhalten.
- Zwei Finger in der Szene ändern nur den Zoom. Ein Finger rotiert wie bisher; Bremse, Gas und Lenkrad bleiben unabhängige Eingaben. Das Gelände wird bei weiter herausgezoomter Kamera im Canvas-Fallback und im WebGL-Renderer erweitert.
- Zoombereich 0,52–1,35 der ursprünglichen Ansicht; Fahrphysik und Fahrzeugmodell unverändert.

## Version 0.2.6 – Freie Sicht und Mehrfinger-Bedienung

- Kompakte Instrumentenleiste und Tipp zum Ein-/Ausblenden von Offroad-Monitor und Detailstatus; Kamerataste und Streckenhinweise außerhalb des Geländebildes.
- Per Wischgeste direkt in der Szene (horizontal frei um 360°, vertikal Neigung) oder über die Kamerataste in die Orbit-Ansicht wechseln. Kamera folgt weiter dem Jeep; Standardansicht zeigt die Strecke vor dem Fahrzeug stärker als die Orbit-Ansicht.
- Schaltfunktionen reagieren auf einzelne Pointer statt nur auf den primären Touch-Klick. D/R lässt sich bei gehaltener Bremse bereits während des Abbremsens anfordern und wird bei nahezu Stillstand eingelegt. Wenn die Bremse vorher gelöst wird, wird die Anforderung verworfen. 4L behält die bisherige sichere Umschaltgrenze und die Achssperren ihre Modus-Abhängigkeiten.
- Unveränderte Fahrzeuggeometrie und Strecken-/Fahrphysik außerhalb der Schaltlogik.

## Version 0.2.5 – Motorhaube und Frontprofil

Die Motorhaube und der Kühlergrill wurden nach dem [Seitenprofil eines serienmäßigen JL](https://www.alexandersmotorgroup.co.uk/jeep/new-cars/wrangler/) neu proportioniert. Die aus dem 3D-Mesh gemessene Distanz zwischen Windlauf und Kühlergrill beträgt rund 1,20 m (fotobasierte Näherung, kein Herstellermaß). Beide Renderer verwenden dieselbe verkürzte Haubengeometrie und angepasste vordere Kotflügel. Die Außenmaße, Achspositionen und Fahrphysik bleiben unverändert.

## Version 0.2.4 – Maßkalibrierung

Referenz ist der europäische **Jeep Wrangler Unlimited JL Rubicon 2.0 T-GDI, Vor-Facelift, Hardtop**. Die Herstellerwerte stammen aus dem [technischen Datenblatt FCA Deutschland, 05.01.2021](https://www.media.stellantis.com/uploads/de/model-document/210105_j_wrangler_jl_td-5ff588986ab60.pdf) und dem [europäischen Fahrerhandbuch 2019, S. 238](https://aftersales.fiat.com/eLumData/EN/57/685_WRANGLERJL/57_685_WRANGLERJL_19A.JL.926_EN_01_02.19_L_LG/57_685_WRANGLERJL_19A.JL.926_EN_01_02.19_L_LG.pdf#page=240). Die Breite inkl. Spiegel ist mit [ADAC 2.130 mm](https://www.adac.de/rund-ums-fahrzeug/autokatalog/marken-modelle/jeep/wrangler/jl/329448/) kalibriert.

| Hauptmaß | 0.2.3 | Referenz und 0.2.4 |
|---|---:|---:|
| Radstand | 2.980 mm | 3.008 mm |
| Spurweite vorn/hinten | 1.720 mm | 1.598 mm |
| Länge inkl. Reserverad | 4.808 mm | 4.882 mm |
| Karosseriebreite ohne Spiegel | 2.124 mm | 1.894 mm |
| Breite inkl. Außenspiegel | ca. 2.124 mm | 2.130 mm |
| Hardtop-Höhe auf flachem Boden | 1.876 mm | 1.848 mm |
| Reifen (nominale Geometrie) | 830 mm Durchmesser (Simulation) | 255/75 R17, 814,3 mm Durchmesser |
| Bodenfreiheit am Differenzial (Grafik) | ca. 290 mm | 252 mm |

Die Hauptmaße werden aus einem gemeinsamen Referenzobjekt in Spielphysik, Standard- und WebGL-Renderer verwendet. Die Hauptabmessungen der WebGL-Geometrie werden in automatischen Tests aus den tatsächlichen Mesh-Vertices nachgemessen. Der EU-spezifische vordere Stoßfänger ist länger; die Aufteilung in vorderen und hinteren Überhang sowie die Formen einzelner Karosserieteile sind angenähert, nicht aus Hersteller-CAD übernommen. Radlast-, Kipp- und Lenkformeln sind unverändert, verwenden jetzt aber den echten Radstand und die echte Spurweite. Die Anzeige „Bauchfrei“ bezieht sich auf das vereinfachte Unterboden-Kontaktmodell, nicht die minimale Gelände-Bodenfreiheit am Achsdifferenzial.

## Version 0.2.3

- Komplett neu konstruiertes, originales JL Unlimited Rubicon-Modell (Vor-Facelift): etwa 3 m Radstand, ca. 4,8 m Länge inkl. Reserverad und ca. 1,87 m Dachhöhe auf ebenem Boden. Proportionen orientieren sich an der serienmäßigen Fahrzeugform; Spurbreite und Reifenkontakte bleiben aus dem Simulationsmodell erhalten.
- Schmalere, modellierte Motorhaube, schräger Windschutzscheibenrahmen, weiße Türrahmen, echtes separates schwarzes Hardtop, offene Radkästen mit den geraden Rubicon-Fenderkronen, 17-Zoll-artige Felgen, Reifenprofil, detaillierte Front- und Heckgestaltung.
- Überarbeitetes Profil auch im Standard-Renderer. Kameras, Bedienung und komplette Fahrphysik bleiben unverändert.

## Version 0.2.2

- Neuer optionaler WebGL2-Renderer, detailreiches originales Wrangler JL Unlimited Modell mit schwarzem Hardtop, vier Türen, Reifenprofil, Felgen, Rundscheinwerfern, Kühlergrill, sichtbaren Achsen und Federn.
- Gelände mit feineren Höhenabstufungen, Beleuchtung und Echtzeitschatten, prozeduralen Oberflächen, Schlammspuren, Steinen, Gras und Bäumen. Höhe und Reifenkontakt beruhen weiterhin auf demselben Physikmodell.
- Grafikeinstellungen Auto (adaptive Auflösung), Detail (höhere Auflösung) und Standard (bisheriger Renderer). Bei fehlendem oder verlorenem WebGL-Kontext kann die Simulation auf Standardgrafik weiterlaufen.
- Keine externen Modelle oder Laufzeit-Abhängigkeiten; die bisherigen Fahrmechaniken bleiben unverändert.

## Version 0.2.1

- Neue natürliche, trockene Felskehre mit geometrischen Felswänden: fester Untergrund und kleine Kurvenradien machen offene Achsen und 2H vorteilhaft. Keine Tore und keine künstliche Fahrmodus-Pflicht.
- Reifenkontakt, Radlast und Untergrund bestimmen den seitlichen Schlupf bei gesperrten Achsen. Tatsächlicher Kurvenradius und seitliche Reibung verschlechtern sich bei der Vorderachssperre auf griffigem Boden; freihängende Räder vermindern diese Wirkung. Lenkwirkungsverlust, Verspannung und Verschleiß werden angezeigt.
- Ein getrennter Stabilisator vergrößert die Verschränkung, lässt die Karosserie aber stärker nach außen bzw. hangabwärts rollen. STABI AN/AUS wird explizit angezeigt.
- Route jetzt 92 m, Gewichtsverlagerung und individuelle Schlupfanzeige verbessert.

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

`node tests/geometry.cjs` vermisst die fertige Grafikgeometrie gegen die JL-Referenzmaße; prüft insbesondere Gesamtbreite ohne/mit Spiegeln, Gesamtlänge inkl. Reserverad, Dachhöhe und Reifengeometrie.

`node tests/physics.cjs` prüft Felskontakt ohne dominante Vollgasstrategie, Ausrollen, Bremsen, Lenkungsrichtung, Moduswechsel, Antriebsverspannung, Schlamm-Eingraben und Wiederbefreiung, Kippen und Bergung eine natürliche Felskehre im direkten Vergleich von 2H, 4L offen und 4L voll gesperrt, die Wirkung des Stabilisators, einen realen Traktionsvorteil der Achssperren bei Verschränkung sowie vier vollständig befahrbare Routen.

`node tests/controls-render.cjs` prüft Eingaben, Reifendruck, Moduswechsel, alle drei Monitoransichten, Renderer an den Hindernissen und Wiederherstellung nach einem künstlichen Render-Fehler (DOM/Canvas-Mock). Prüft auch WebGL-Moduswahl und automatischen Rückfall bei Kontextverlust.
