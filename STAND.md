# Stand der Jagd-App (27.12.2026, Version 1.67)

## Letzter Schritt
1.67 (27.12.): Meine Ausrüstung: Einschießdaten je Set (nur Admin). Live, am Handy noch nicht ausprobiert.

## Erledigt
- 1.67 (27.12.): Einschießdaten je Set, mehrere Einträge, neuester oben, auch offline (Admin)
- 1.66 (27.12.): Munition per Auswahlliste (oder „nicht in der Liste“), Sets, „Im Drallrechner öffnen“ (Admin)
- 1.65 (27.12.): Auswahllisten, Drilling, 119 Zielfernrohre von Zeiss, Leica, Meopta, DDoptics aus Herstellerquellen (Admin)
- 1.64 (27.12.): Wildkamera: Aufräumen alter Bilder (Fehlauslöser 7 Tage, Menschen 14, Tiere 3 Monate, erledigte Mails 30), läuft vorerst nur als Testlauf (Admin)
- 1.63 (27.12.): „Drallrechner“ heißt jetzt „Meine Waffen“, neuer Reiter „Meine Ausrüstung“ (Admin)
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
- Keine offenen. Verspätete Wildkamera-Fotos: Seit 27.12. startet Supabase den Abruf stündlich
  (`wildkamera-ki/zeitplan.sql`), der GitHub-Zeitplan bleibt als Reserve. Teststart erfolgreich, der erste
  planmäßige Start ist noch nicht beobachtet.

## Als Nächstes
Reihenfolge noch nicht festgelegt.
- Wildkamera-Aufräumen scharf schalten (`--loeschen` in `wildart-erkennung.yml`), nach Ansicht des Testlaufs.
- Meine Ausrüstung am Handy ausprobieren (Version 1.67).
- Meine Ausrüstung 2c: Einschießdaten je Set (Felder noch bestätigen).
- Munition: fehlende Sorten ergänzen, RWS zuerst.

## Was die App kann
- Karte und Reviere, Reviergrenzen, Sitze, offline speichern
- Wind, Wetter, Dämmerung, Regenkarte, Nebel-Hinweis
- Strecke mit Foto, Standort, Teilen, Export
- Kirrung, Revieraufgaben, Drückjagdplanung
- Konten und Rollen
- Wildkamera mit Wildart-Erkennung (Admin)
- Jagdplanung nach Monat
- Meine Waffen: Ausrüstung und Drallrechner (Admin)

## Ideen / später
- Optik neu gestalten (neue Oberfläche "Lodenabend" ist laut git log umgesetzt, Commit 49558b5; klären, ob noch etwas fehlt)
- Windrichtungs-Sensor im Revier

## Kleine offene Punkte
- README fehlt
- Zoomen mit zwei Fingern ist gesperrt (maximum-scale=1)
