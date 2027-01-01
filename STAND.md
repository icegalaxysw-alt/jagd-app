# Stand der Jagd-App (01.01.2027, Version 1.95)

## Letzter Schritt
1.95 (01.01.): Kassenbuch, neues Revier: Beispiel im Eingabefeld ist jetzt „z. B. Isenbüttel“. Tests bestanden,
Veröffentlicht ohne Update-Eintrag.

Davor:
1.94 (01.01.): Kassenbuch für alle Freigeschalteten, jeder nur das eigene (Datenbankregeln schon umgestellt,
`datenbank/kassenbuch.sql`). Rechtetest 7 von 7 und Tests bestanden. Veröffentlicht mit Update-Eintrag, mit dem Testkonto noch nicht probiert.

Davor:
1.93 (01.01.): Abschuss-Formular mit Datum und Uhrzeit (neu: jetzt vorausgefüllt, beim Bearbeiten änderbar, nicht in der
Zukunft). Probe im Rechner-Browser und Tests bestanden. Veröffentlicht ohne Update-Eintrag.

Davor:
1.92 (01.01.): Beim Bearbeiten aus der Strecke lag das Formular hinter der Liste; jetzt davor. Im Browser geprüft,
Tests bestanden. Veröffentlicht ohne Update-Eintrag.

Davor:
1.91 (01.01.): Rückmeldung beim Speichern. Die Bestätigung liegt jetzt über allen Fenstern (vorher dahinter, unsichtbar).
Kassenbuch: eingetippte Preise gehen beim Abgleich nicht mehr verloren (im Rechner-Browser nachgestellt und geprüft).
Abschuss, Revierbuch, Preisliste, Sitz-Beobachtung und Offline-Speichern schließen nach Erfolg; bei Fehler bleibt alles offen.
Probe im Rechner-Browser bestanden, am Handy noch nicht. Veröffentlicht ohne Update-Eintrag (live geprüft).

Davor:
1.90 (01.01.): Strecke in der Cloud, für alle Mitglieder, jeder sieht nur die eigene. Vorhandene Abschüsse lädt das Gerät selbst hoch, Fotos
kommen mit, offline wie bisher (Tabelle `strecke`, Speicher `strecke-fotos`, `datenbank/strecke.sql`). Probe im Rechner-Browser bestanden, Rechtetest 9 von 9 bestanden.
Veröffentlicht ohne Update-Eintrag. Noch offen: Probe am Handy.

Davor:
1.89 (01.01.): Kassenbuch (nur Admin): Seiten Kosten und Einnahmen je Jagdjahr, Belegfoto, PDF und CSV, getrennt nach eigenen Revieren und Allgemein, je Revier eine
eigene Preisliste für Wildbret ans Revier. Abschüsse lassen sich einem Revier zuordnen (Eintrag entsteht von selbst);
in Revieren mit „reingeschossen“ (Barnbruch) zählen sie im Reiter „Guthaben“ gegen die Jagderlaubnis (`kassenbuch.js`, Test `kassenbuch-test.js`, `datenbank/kassenbuch.sql`; Tabellen
`kassenbuch`, Speicher `belege`). Jeder hat sein eigenes Kassenbuch; 
Rechtetest und Probe im Rechner-Browser bestanden, am Handy noch nicht ausprobiert.

Davor:
01.01.: Alle bisherigen Funktionen am Handy ausprobiert, alles geht.

Davor:
1.88 (01.01.): Rezepte: Suchfeld entfernt, Kategorien gleich aufgeklappt.

Davor:
1.87 (01.01.): Rezepte: Kilo aus dem Wildbret-Lager (passend zu Wildart und Verwendung, von Hand änderbar) und Knopf
zum Entnehmen. Mit nachgestelltem Lager geprüft.

Davor:
1.86 (01.01.): Rezepte: zwei eigene Mettwurst-Rezepte (Reh 60/40, Wildschwein 70/30, ohne Starterkulturen) in der
Datenbank; ohne Buchseite wird eine eigene Quellenangabe angezeigt.

Davor:
1.85 (01.01.): Aufgaben: „Zuständig“ zeigt nur die Mitglieder des eigenen Reviers (betraf nur den Haupt-Admin).

Davor:
1.84 (01.01.): Rezepte: Knopf „Als PDF teilen“ mit den gerechneten Mengen und Kästchen zum Abhaken
(`rezepte-pdf.js`, ohne Netz).

Davor:
1.83 (01.01.): Wildbret-Lager (vorher Wurstfleisch-Lager, nur Admin): Aufkleber-Erkennung wieder entfernt, Ente und Gans
hinter „⋯“.

Davor:
1.82 (01.01.): Rezepte mit Mengenrechner unter Ausrüstung (nur Admin). Die Rezepte liegen nur in der Datenbank
(Tabelle `rezepte`, nur für den Admin lesbar), nicht im Code.

Davor:
1.81 (01.01.): Wurstfleisch-Lager (vorher Mettwurst-Lager, nur Admin): Filter nach Wildart, Verwendung Mettwurst,
Bratwurst oder Pfefferbeißer, am Eintrag umstellbar. Ältere Einträge zählen als Mettwurst.

Davor:
1.80 (01.01.): Mettwurst-Lager (nur Admin): kg je Wildart, Einfrieren und Entnehmen, Aufkleber mit der Kamera lesen
(`mettwurst.js`, `mettwurst-lesen.js`, Test `mettwurst-test.js`; Tabelle `mettwurst`, nur eigene Zeilen).
Mit nachgeahmter Handschrift getestet.

Davor:
1.79 (01.01.): Neuer Menüeintrag „Jagdzeiten“ (Mehr → Jagd): alle Jagdzeiten Niedersachsen, Stand 06.10.2026, mit
„offen/Schonzeit“ für heute (`jagdzeiten.js`, Test `jagdzeiten-test.js`).

Davor:
1.78 (30.12.): Hundeausbildung: Gelegte Fährten erscheinen automatisch bei allen Mitgliedern des Reviers („Fährten im
Revier“), jeder kann sie nacharbeiten, das Ergebnis sieht auch, wer sie gelegt hat. Datenbankfunktion
`faehrten_im_revier` (`datenbank/faehrten-revier.sql`) ist angelegt, Rechtetest bestanden.

Davor: Absicherungen (27./28.12., App-Version unverändert): Paketversionen und Actions der Wildart-Erkennung festgelegt
(Lauf erfolgreich); Kamerafotos im Speicher folgen jetzt dem Revier (mit zurückgerolltem Rechtetest geprüft); Rechte
nachgeschärft; alte Edge Function `foto-einlass` entfernt; Passwörter mindestens 10 Zeichen mit Buchstaben und Zahlen.
Am Handy getestet (28.12.), alles bestanden: Ab- und Anmelden, Wildkamera-Fotos, Hundeausbildung speichern.

Davor: 1.77 (27.12.): Module entkoppelt (fällt eines aus, laufen die anderen weiter), beim Abmelden Hinweis auf Daten, die nur auf
dem Gerät liegen, mit Export der Strecke. Neuer Test `ausfall-test.js`.

Davor: 1.76 (27.12.): Revierbuch; Wind und Temperatur an den Ansitz-Beobachtungen.

Davor: 1.75 (27.12.): Hundeausbildung, Menü „Mehr“ in Gruppen, versteckte Menüeinträge wirklich versteckt.

Davor: 1.72 (27.12.): Witterungskegel neu (nur Richtung), Waldhinweis (50 m), eigene Beobachtungen je Sitz (30°, nur auf
dem Gerät), neue Windpfeile, Hinweis hinter ⓘ.

## Erledigt
- 1.94 (01.01.): Kassenbuch für alle Mitglieder
- 1.93 (01.01.): Datum und Uhrzeit beim Abschuss
- 1.92 (01.01.): Bearbeiten-Formular liegt vor der Strecke-Liste
- 1.91 (01.01.): Nach dem Speichern schließt das Formular, Bestätigung sichtbar
- 1.90 (01.01.): Strecke in der Cloud (jeder nur die eigene)
- 1.89 (01.01.): Kassenbuch (Admin)
- 1.88 (01.01.): Rezepte ohne Suchfeld, aufgeklappt (Admin)
- 1.87 (01.01.): Rezepte mit Wildbret-Lager verbunden (Admin)
- 1.86 (01.01.): Zwei Mettwurst-Rezepte (Admin)
- 1.84 (01.01.): Rezepte als PDF teilen (Admin)
- 1.83 (01.01.): Wildbret-Lager: Ente und Gans, Aufkleber-Erkennung entfernt (Admin)
- 1.82 (01.01.): Rezepte mit Mengenrechner (Admin)
- 1.81 (01.01.): Wurstfleisch-Lager: Wildart-Filter, drei Verwendungen (Admin)
- 1.80 (01.01.): Mettwurst-Lager mit Aufkleber-Erkennung (Admin)
- 1.78 (30.12.): Hundeausbildung: Fährten im Revier gemeinsam nacharbeiten
- 27./28.12.: Absicherungen (feste Paketversionen, Kamerafotos je Revier, Rechte, Passwortregeln, alte Edge Function entfernt)
- 1.77 (27.12.): Module entkoppelt, `ausfall-test.js`, Hinweis und Strecken-Export beim Abmelden
- 1.76 (27.12.): Revierbuch (Tabelle `revierbuch`, nur eigene Zeilen); Wind und Temperatur an den Ansitz-Beobachtungen
- 1.75 (27.12.): Hundeausbildung, Menü „Mehr“ in Gruppen, versteckte Menüeinträge wirklich versteckt
- 1.74 (27.12.): private Ansitzplanung (nur freigeschaltetes Konto)
- 1.73 (27.12.): Wort „unsicher“ am Witterungskegel entfernt
- 1.72 (27.12.): Witterungskegel, Waldhinweis, Beobachtungen, Windpfeile
- 1.71 (27.12.): Einschießen: eigene Symbole (Admin)
- 1.70 (27.12.): Einschießen: neue Beschriftungen, Startseite und Klickwerte neu geordnet (Admin)
- 1.69 (27.12.): Admin-Einträge aus den Updates entfernt
- 1.68 (27.12.): Einschießen: Klick-Rechner, Scheibe, Flugbahn, Trefferfoto (Admin)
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
- Wildkamera-Aufräumen: seit 01.01. scharf, Fristen Fehlauslöser 2 Tage, Mensch 2, sonst 14, erledigte Mails 2; Lauf ansehen.
- Munition: RWS aus den vorhandenen Händlerdaten ist für die App-Kaliber vollständig (01.01.); mehr nur mit aktuellem RWS-Katalog.

## Was die App kann
- Karte und Reviere, Reviergrenzen, Sitze, offline speichern
- Wind, Wetter, Dämmerung, Regenkarte, Nebel-Hinweis
- Strecke mit Foto, Standort, Teilen, Export; in der Cloud, jeder nur die eigene
- Kirrung, Revieraufgaben, Drückjagdplanung
- Konten und Rollen
- Wildkamera mit Wildart-Erkennung (Admin)
- Jagdplanung nach Monat
- Meine Waffen: Ausrüstung und Drallrechner (Admin)
- Einschießen: Klick-Rechner, Scheibe, Flugbahn, Trefferfoto (Admin)
- Hundeausbildung, gelegte Fährten für alle Mitglieder des Reviers
- Revierbuch: Sichtungen und Notizen mit Ort, Wind und Temperatur, auch offline
- Wildbret-Lager: eingefrorenes Wildbret je Wildart und Verwendung (Admin)
- Rezepte mit Mengenrechner (Admin)
- Private Ansitzplanung (nur freigeschaltetes Konto)
- Kassenbuch: Kosten und Einnahmen je Jagdjahr, jeder nur das eigene

## Ideen / später

## Verworfen
- 01.01.: Aufkleber per Foto auslesen (bringt im Gebrauch nichts)
- 27.12.: Schutz vor geleakten Passwörtern bei Supabase (kostenpflichtig, alles bleibt kostenlos)
- 27.12.: Windrichtungs-Sensor im Revier (zu teuer)

## Kleine offene Punkte
- README fehlt
- Zoomen mit zwei Fingern ist gesperrt (maximum-scale=1)
