# Stand der Jagd-App (27.12.2026, Version 1.62)

## Letzter Schritt
Munitionsdaten bereinigt (5 Einträge entfernt), Rechtetest bestanden (27.12.).

## Erledigt
- 27.12.: Munitionsdaten: 5 falsche oder unpassende Einträge entfernt, Rechtetest bestanden (Admin)
- 1.62 (27.12.): Versionsanzeige als 1.x
- V61 (27.12.): Wildkamera: Zeichen hinter dem Kürzel "AA" im Kameranamen ebenfalls entfernt (Admin)
- V60 (27.12.): Wildkamera: Vögel als "Vogel", Batterie-Kürzel "AA" im Kameranamen entfernt (Admin)
- V59 (27.12.): Drallrechner: Listen über 1000 Einträge vollständig, lange Quelladressen umbrechen (Admin)
- V58 (27.12.): Drallrechner: Top 10 und gespeicherte Munition (Admin)
- V57 (27.12.): Drallrechner: Auswahl von Waffe, Munition und Schalldämpfer (Admin)
- V56 (26.12.): Jagdplanung: lohnende Wildarten je Monat mit Jagdzeiten und Ansitzzeit
- V53 bis V55 (26.12.): Wildkamera: Ampel, Aussichten je Wildart, Ansitz-Rückmeldung, Wetter, Filter Reh- oder Damwild

## In Arbeit
- Nichts.

## Bekannte Fehler
- Wildkamera (27.12.): Fotos erscheinen teils erst Stunden später in der App (bemerkt bei DJBOCK und
  KRONENRIEDE). Ursache: Der Zeitplan der GitHub-Action (alle zwei Stunden) läuft unzuverlässig und
  lässt Läufe aus. Ein Start von Hand holt die Fotos nach. Anderer Auslöser noch offen.

## Als Nächstes
Reihenfolge noch nicht festgelegt.
- Meine Ausrüstung: Waffen, Optik, Schalldämpfer, Wärmebild, Munition, Sets und Einschießdaten (nur Admin).
  Entwurf fertig, Bau noch nicht freigegeben.
- Munition: fehlende Sorten ergänzen, RWS zuerst.

## Was die App kann
- Karte und Reviere, Reviergrenzen, Sitze, offline speichern
- Wind, Wetter, Dämmerung, Regenkarte, Nebel-Hinweis
- Strecke mit Foto, Standort, Teilen, Export
- Kirrung, Revieraufgaben, Drückjagdplanung
- Konten und Rollen
- Wildkamera mit Wildart-Erkennung (Admin)
- Jagdplanung nach Monat
- Drallrechner (Admin)

## Ideen / später
- Optik neu gestalten (neue Oberfläche "Lodenabend" ist laut git log umgesetzt, Commit 49558b5; klären, ob noch etwas fehlt)
- Windrichtungs-Sensor im Revier

## Kleine offene Punkte
- README fehlt
- Zoomen mit zwei Fingern ist gesperrt (maximum-scale=1)
