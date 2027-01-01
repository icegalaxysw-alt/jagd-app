#!/usr/bin/env python3
"""Holt neue Wildkamera-Fotos aus einem eigenen IMAP-Postfach, liest Aufnahmezeit, Kameraname und
Temperatur aus dem eingebrannten Bildstreifen und legt alles in Supabase ab. Laeuft als Schritt der
GitHub-Action wildart-erkennung.yml.

Achtung: Das Repo und damit die Protokolle der Action sind oeffentlich. Deshalb hier nie Adressen,
Mailtexte, Kameranamen oder Fotopfade ausgeben, nur Anzahlen und Fehlerarten."""

import email
import email.policy
import email.utils
import hashlib
import html
import imaplib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

BUCKET = "kamera-fotos"
REVIER = "isenbuettel"
ABSENDER = "picture@secacam.email"
# Weitergeleitete Mails tragen einen anderen Absender, behalten aber den Betreff ("FW: New Photo"). Sie gelten
# nur, wenn von diesem Absender schon Fotos in der App sind. Andere bleiben ungelesen im Posteingang liegen.
BETREFF = "new photo"
ERLEDIGT = "Verarbeitet"
MAX_BYTES = 15_000_000
MIN_BYTES = 20_000  # kleinere Bilder sind Logos oder Signaturen
ENDUNG = {"image/jpeg": "jpg", "image/png": "png"}
# Secacam haengt das Foto nicht an, sondern verlinkt es. Nur von diesem Server wird geladen.
BILD_SERVER = "media.secacam.com"
BILD_LINK = re.compile(r"""https://media\.secacam\.com/getImage/[^\s"'<>)\]]+""")
# "Here's the new photo that came in at 20:37:42 UTC, on 26/12/2026."
EINGANG = re.compile(r"(\d{2}):(\d{2}):(\d{2})\s+UTC,?\s+on\s+(\d{2})/(\d{2})/(\d{4})")

# Die Kamera brennt die Ortszeit ein.
ORTSZEIT = ZoneInfo("Europe/Berlin")
# So weit darf die Zeit im Streifen vor bzw. nach dem Versand der Mail liegen. Sonst stimmt vermutlich
# die Kamera-Uhr nicht (z. B. Sommerzeit nicht umgestellt) und das Foto wird markiert.
MAX_VOR_VERSAND = timedelta(minutes=50)
MAX_NACH_VERSAND = timedelta(minutes=5)

DATUM = re.compile(r"(\d{2})[.,:](\d{2})[.,:](20\d{2})")
UHRZEIT = re.compile(r"(\d{2})[:.](\d{2})[:.](\d{2})(?!\d)")
TEMPERATUR = re.compile(r"([-\u2013\u2212]?\d{1,2})\s*(?:[°º˚]\s*C?|℃|C\b)")

_ocr = None


def streifen_texte(foto_bytes):
    """Texte im Streifen am unteren Bildrand als Liste (x-Mitte von 0 bis 1, Text), links nach rechts."""
    global _ocr
    import cv2
    import numpy as np

    if _ocr is None:
        from rapidocr import RapidOCR

        _ocr = RapidOCR()
    bild = cv2.imdecode(np.frombuffer(foto_bytes, np.uint8), cv2.IMREAD_COLOR)
    if bild is None:
        return []
    h, b = bild.shape[:2]
    streifen = bild[int(h * 0.95):, :]
    # Rand drumherum, sonst uebersieht die Erkennung Schrift direkt an der Kante.
    streifen = cv2.copyMakeBorder(streifen, 40, 40, 40, 40, cv2.BORDER_REPLICATE)
    ergebnis = _ocr(streifen)
    if ergebnis.txts is None:
        return []
    teile = [
        ((float(min(p[0] for p in box) + max(p[0] for p in box)) / 2 - 40) / b, text)
        for box, text in zip(ergebnis.boxes, ergebnis.txts)
    ]
    return sorted(teile)


def streifen_auswerten(teile):
    """Macht aus den Texten {zeit (UTC), kamera, temperatur}; was nicht lesbar ist, bleibt None."""
    alles = " ".join(t for _, t in teile)
    werte = {"zeit": None, "kamera": None, "temperatur": None}

    d = DATUM.search(alles)
    if d:
        u = UHRZEIT.search(alles, d.end())
        if u:
            try:
                ort = datetime(
                    int(d[3]), int(d[2]), int(d[1]), int(u[1]), int(u[2]), int(u[3]), tzinfo=ORTSZEIT
                )
                werte["zeit"] = ort.astimezone(timezone.utc)
            except ValueError:
                pass
        t = TEMPERATUR.search(alles[: d.start()])
        if t:
            werte["temperatur"] = int(re.sub("[\u2013\u2212]", "-", t[1]))

    # Der Kameraname steht zwischen dem Logo ganz links und den Symbolen (Strom, Akku, Mond).
    for x, text in teile:
        sauber = text.strip()
        if x < 0.1 or sauber.upper() == "ZEISS":
            continue
        if DATUM.search(sauber) or TEMPERATUR.search(sauber):
            break
        # Symbole liest die Erkennung teils als fremde Schriftzeichen, die fallen hier weg.
        sauber = re.sub(r"[^0-9A-Za-zÄÖÜäöüß .\-]", "", sauber).strip()
        if re.search(r"[A-Za-zÄÖÜäöüß]{2}", sauber):
            werte["kamera"] = sauber
            break
    return werte


def zeit_bestimmen(streifen_zeit, mail_zeit):
    """Gibt (Zeit, Quelle, pruefen) zurueck. Der Streifen gilt, die Mail ist Kontrolle und Notloesung."""
    if streifen_zeit is None:
        return mail_zeit, "mail", True
    if mail_zeit is None:
        return streifen_zeit, "streifen", False
    abstand = mail_zeit - streifen_zeit
    passt = -MAX_NACH_VERSAND <= abstand <= MAX_VOR_VERSAND
    return streifen_zeit, "streifen", not passt


def bildtyp(daten):
    if daten.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if daten.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    return None


def bild_laden(link):
    req = urllib.request.Request(link, headers={"User-Agent": "foto-abruf/1.0"})
    with urllib.request.urlopen(req, timeout=60) as antwort:
        if urllib.parse.urlsplit(antwort.url).hostname != BILD_SERVER:
            raise ValueError("Umleitung auf fremden Server")
        daten = antwort.read(MAX_BYTES + 1)
    typ = bildtyp(daten)
    if not typ or len(daten) > MAX_BYTES:
        raise ValueError("kein brauchbares Bild")
    return typ, daten


def mail_zerlegen(roh):
    m = email.message_from_bytes(roh, policy=email.policy.default)
    try:
        zeit = email.utils.parsedate_to_datetime(str(m["Date"]))
        zeit = zeit.replace(tzinfo=zeit.tzinfo or timezone.utc).astimezone(timezone.utc)
    except (TypeError, ValueError):
        zeit = None
    texte, links, fotos = [], [], []
    for t in m.walk():
        if t.get_content_type() in ("text/plain", "text/html"):
            inhalt = t.get_content()
            links += [html.unescape(x) for x in BILD_LINK.findall(inhalt)]
            if t.get_content_type() == "text/html":
                inhalt = re.sub(r"(?is)<(style|script|head).*?</\1>|<[^>]+>", " ", inhalt)
            inhalt = BILD_LINK.sub("", html.unescape(inhalt))
            texte.append(re.sub(r"\s+", " ", inhalt).strip())
        elif t.get_content_type() in ENDUNG:
            daten = t.get_payload(decode=True)
            if daten and MIN_BYTES <= len(daten) <= MAX_BYTES:
                fotos.append((t.get_content_type(), daten))
    text = max(texte, key=len, default="")
    # Die Eingangszeit im Text ist genauer als das Datum einer (evtl. spaeter) weitergeleiteten Mail.
    e = EINGANG.search(text)
    if e:
        std, minute, sek, tag, monat, jahr = map(int, e.groups())
        zeit = datetime(jahr, monat, tag, std, minute, sek, tzinfo=timezone.utc)
    return {
        "von": email.utils.parseaddr(str(m["From"] or ""))[1].lower(),
        "betreff": str(m["Subject"] or ""),
        "zeit": zeit,
        "text": text[:2000],
        "fotos": fotos,
        "links": list(dict.fromkeys(links)),
    }


def senden(pfad, daten, typ, extra):
    key = os.environ["SUPABASE_SERVICE_KEY"]
    req = urllib.request.Request(
        os.environ["SUPABASE_URL"].rstrip("/") + pfad,
        data=daten,
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": typ, **extra},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60):
        pass


def absender_bekannt(adresse, gemerkt):
    """Secacam selbst oder eine Adresse, von der schon Fotos gespeichert sind."""
    if adresse == ABSENDER:
        return True
    if not adresse:
        return False
    if adresse not in gemerkt:
        key = os.environ["SUPABASE_SERVICE_KEY"]
        abfrage = urllib.parse.urlencode({"select": "id", "rohdaten->>von": "eq." + adresse, "limit": 1})
        req = urllib.request.Request(
            os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/kamera_fotos?" + abfrage,
            headers={"apikey": key, "Authorization": f"Bearer {key}"},
        )
        with urllib.request.urlopen(req, timeout=60) as antwort:
            gemerkt[adresse] = bool(json.loads(antwort.read()))
    return gemerkt[adresse]


def foto_speichern(mail, typ, daten):
    # Feste Kennung je Foto: Auch wenn es zweimal ankommt, wird es nur einmal angelegt.
    foto_id = str(uuid.uuid5(uuid.NAMESPACE_URL, hashlib.sha256(daten).hexdigest()))
    werte = streifen_auswerten(streifen_texte(daten))
    zeit, quelle, pruefen = zeit_bestimmen(werte["zeit"], mail["zeit"])
    if zeit is None:
        zeit, quelle, pruefen = datetime.now(timezone.utc), "eingang", True

    pfad = f"{foto_id}.{ENDUNG[typ]}"
    senden(f"/storage/v1/object/{BUCKET}/{pfad}", daten, typ, {"x-upsert": "true"})
    zeile = {
        "id": foto_id,
        "revier": REVIER,
        "aufnahme_zeit": zeit.isoformat(),
        "foto_pfad": pfad,
        "rohdaten": {
            "von": mail["von"],
            "betreff": mail["betreff"],
            "text": mail["text"],
            "mail_zeit": mail["zeit"].isoformat() if mail["zeit"] else None,
            "zeit_quelle": quelle,
            "zeit_pruefen": pruefen,
            "kamera": werte["kamera"],
            "temperatur": werte["temperatur"],
        },
    }
    senden(
        "/rest/v1/kamera_fotos?on_conflict=id",
        json.dumps(zeile).encode("utf-8"),
        "application/json",
        {"Prefer": "resolution=ignore-duplicates,return=minimal"},
    )
    return pruefen


def wegraeumen(imap, uid):
    """Verschiebt eine fertige Mail in den Ordner fuer erledigte Mails."""
    for ordner in (ERLEDIGT, f"INBOX.{ERLEDIGT}", f"INBOX/{ERLEDIGT}"):
        if imap.uid("COPY", uid, ordner)[0] != "OK":
            imap.create(ordner)
            if imap.uid("COPY", uid, ordner)[0] != "OK":
                continue
        imap.uid("STORE", uid, "+FLAGS", r"(\Deleted)")
        return
    raise RuntimeError("Ordner fuer erledigte Mails laesst sich nicht anlegen")


def main():
    host = os.environ.get("IMAP_HOST") or "imap.strato.de"
    nutzer = os.environ.get("IMAP_USER")
    passwort = os.environ.get("IMAP_PASSWORT")
    if not nutzer or not passwort:
        print("Postfach noch nicht eingerichtet, uebersprungen.")
        return

    gespeichert = fraglich = uebersprungen = unbekannt = ohne_foto = fehler = 0
    gemerkt = {}
    with imaplib.IMAP4_SSL(host, timeout=60) as imap:
        imap.login(nutzer, passwort)
        imap.select("INBOX")
        uids = imap.uid("SEARCH", None, "UNDELETED")[1][0].split()
        for uid in uids:
            try:
                antwort = imap.uid("FETCH", uid, "(BODY.PEEK[])")[1]
                mail = mail_zerlegen(antwort[0][1])
                von_kamera = mail["von"] == ABSENDER or BETREFF in mail["betreff"].lower()
                if not von_kamera:
                    uebersprungen += 1  # bleibt im Posteingang liegen
                    continue
                if not absender_bekannt(mail["von"], gemerkt):
                    unbekannt += 1  # bleibt ebenfalls liegen
                    continue
                fotos = mail["fotos"] or [bild_laden(link) for link in mail["links"]]
                if not fotos:
                    ohne_foto += 1  # bleibt ebenfalls liegen
                    continue
                for typ, daten in fotos:
                    fraglich += foto_speichern(mail, typ, daten)
                    gespeichert += 1
                wegraeumen(imap, uid)
            except Exception as e:  # eine kaputte Mail darf die anderen nicht aufhalten
                fehler += 1
                status = f" {e.code}" if isinstance(e, urllib.error.HTTPError) else ""
                print(f"Fehler bei einer Mail: {type(e).__name__}{status}", file=sys.stderr)
        imap.expunge()

    print(
        f"{gespeichert} Fotos gespeichert (davon {fraglich} mit fraglicher Zeit), "
        f"{uebersprungen} andere Mails, {unbekannt} von unbekannten Absendern, {ohne_foto} Kamera-Mails ohne Foto, {fehler} Fehler."
    )
    if fehler:
        sys.exit(1)


if __name__ == "__main__":
    main()
