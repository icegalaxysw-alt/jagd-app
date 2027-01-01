"""Loescht alte Wildkamera-Bilder und erledigte Mails, damit der Speicher nicht voll laeuft.

Ohne den Schalter --loeschen wird nur gezaehlt (Testlauf). Geloescht wird nur die Bilddatei; der Eintrag in
kamera_fotos bleibt fuer die Auswertungen und bekommt rohdaten.foto_geloescht = true.
Fotos ohne Wildart (noch nicht erkannt) bleiben immer. Alter = Zeit seit Eingang in der App.
Die Protokolle der Action sind oeffentlich, deshalb nur die Gesamtzahl ausgeben, nicht je Wildart.
"""
import imaplib
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

BUCKET = "kamera-fotos"
ERLEDIGT = "Verarbeitet"   # wie in foto_einlass.py
MAIL_TAGE = 30
ANDERE_TAGE = 90
FRISTEN = {"Fehlauslöser": 7, "Mensch": 14}   # alle anderen Wildarten: ANDERE_TAGE
MONATE = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def anfrage(methode, pfad, daten=None):
    key = os.environ["SUPABASE_SERVICE_KEY"]
    req = urllib.request.Request(
        os.environ["SUPABASE_URL"].rstrip("/") + pfad,
        data=None if daten is None else json.dumps(daten).encode("utf-8"),
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        method=methode,
    )
    with urllib.request.urlopen(req, timeout=60) as antwort:
        inhalt = antwort.read()
    return json.loads(inhalt) if inhalt else None


def filter_je_frist():
    """(Tage, Filter auf die Spalte wildart) je Gruppe."""
    for wildart, tage in FRISTEN.items():
        yield tage, "eq." + wildart
    # not.in laesst leere Wildarten von selbst aus.
    yield ANDERE_TAGE, "not.in.(" + ",".join(f'"{w}"' for w in FRISTEN) + ")"


def fotos_aufraeumen(loeschen, jetzt):
    summe = 0
    for tage, wildart in filter_je_frist():
        grenze = (jetzt - timedelta(days=tage)).strftime("%Y-%m-%dT%H:%M:%SZ")
        abfrage = urllib.parse.urlencode({
            "select": "id,foto_pfad,rohdaten",
            "wildart": wildart,
            "erstellt_am": "lt." + grenze,
            "rohdaten->>foto_geloescht": "is.null",
            "limit": 500,   # der Rest kommt beim naechsten Lauf
        })
        fotos = anfrage("GET", "/rest/v1/kamera_fotos?" + abfrage)
        if loeschen and fotos:
            # Erst die Datei, dann der Vermerk: Bricht es dazwischen ab, holt der naechste Lauf es nach.
            anfrage("DELETE", f"/storage/v1/object/{BUCKET}", {"prefixes": [f["foto_pfad"] for f in fotos]})
            for f in fotos:
                anfrage("PATCH", "/rest/v1/kamera_fotos?" + urllib.parse.urlencode({"id": "eq." + f["id"]}),
                        {"rohdaten": {**(f["rohdaten"] or {}), "foto_geloescht": True}})
        summe += len(fotos)
    print(f"{summe} Bilder {'geloescht' if loeschen else 'waeren faellig'}.")


def mails_aufraeumen(loeschen, jetzt):
    nutzer = os.environ.get("IMAP_USER")
    passwort = os.environ.get("IMAP_PASSWORT")
    if not nutzer or not passwort:
        return
    tag = jetzt - timedelta(days=MAIL_TAGE)
    grenze = f"{tag.day:02d}-{MONATE[tag.month - 1]}-{tag.year}"
    with imaplib.IMAP4_SSL(os.environ.get("IMAP_HOST") or "imap.strato.de", timeout=60) as imap:
        imap.login(nutzer, passwort)
        for ordner in (ERLEDIGT, f"INBOX.{ERLEDIGT}", f"INBOX/{ERLEDIGT}"):
            if imap.select(ordner, readonly=not loeschen)[0] == "OK":
                break
        else:
            print("Ordner fuer erledigte Mails nicht gefunden.")
            return
        uids = imap.uid("SEARCH", None, "BEFORE", grenze)[1][0].split()
        if loeschen and uids:
            imap.uid("STORE", b",".join(uids).decode(), "+FLAGS", r"(\Deleted)")
            imap.expunge()
        print(f"Mails (aelter als {MAIL_TAGE} Tage): {len(uids)} {'geloescht' if loeschen else 'waeren faellig'}.")


def main():
    loeschen = "--loeschen" in sys.argv[1:]
    jetzt = datetime.now(timezone.utc)
    if not loeschen:
        print("Testlauf: Es wird nichts geloescht.")
    fotos_aufraeumen(loeschen, jetzt)
    mails_aufraeumen(loeschen, jetzt)


if __name__ == "__main__":
    main()
