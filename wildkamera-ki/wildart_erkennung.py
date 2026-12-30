#!/usr/bin/env python3
"""Ordnet neuen Wildkamera-Fotos (Tabelle kamera_fotos, Spalte wildart leer) per SpeciesNet
eine Wildart zu. Laeuft als GitHub-Action (.github/workflows/wildart-erkennung.yml), kein eigener
Server noetig. Siehe PLAN-Wildkamera.md fuer den Hintergrund.

Achtung: Die Protokolle der Action sind oeffentlich. Deshalb hier nie Kennungen, Fotopfade oder Wildarten
ausgeben, nur Anzahlen und Fehlerarten."""

import json
import os
import subprocess
import sys
import tempfile
import urllib.request
import urllib.error

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY = os.environ["SUPABASE_SERVICE_KEY"]
BUCKET = "kamera-fotos"

HEADERS = {
    "apikey": SERVICE_KEY,
    "Authorization": f"Bearer {SERVICE_KEY}",
}

# Grobe Zuordnung SpeciesNet-Klasse -> Wildart. SpeciesNet trennt die Taxonomie mit Semikolon
# (z.B. "...;mammalia;carnivora;mustelidae;meles;meles;eurasian badger"), deshalb hier ebenfalls
# Semikolon statt Leerzeichen bei zweiteiligen lateinischen Namen.
# Nach den ersten echten Fotos anhand von wildkamera-ki/rohdaten-beispiele.json nachschaerfen.
ARTEN = [
    ("capreolus", "Reh"),
    ("sus;scrofa", "Schwarzwild"),
    ("dama;dama", "Damwild"),
    ("vulpes", "Fuchs"),
    ("meles;meles", "Dachs"),
    ("martes", "Marder"),
    ("nyctereutes", "Marderhund"),
    ("procyon;lotor", "Waschbär"),
    ("lepus", "Hase"),
    ("leporidae", "Hase"),
    ("homo;sapiens", "Mensch"),
    ("vehicle", "Fahrzeug"),
    (";aves;", "Vogel"),  # jeder Vogel, egal welche Art
]


def api_get(path):
    req = urllib.request.Request(f"{SUPABASE_URL}{path}", headers=HEADERS)
    try:
        with urllib.request.urlopen(req) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        print(f"Supabase-Fehler: HTTP {e.code}", file=sys.stderr)
        raise


def api_patch(path, body):
    data = json.dumps(body).encode("utf-8")
    headers = {**HEADERS, "Content-Type": "application/json", "Prefer": "return=minimal"}
    req = urllib.request.Request(f"{SUPABASE_URL}{path}", data=data, headers=headers, method="PATCH")
    with urllib.request.urlopen(req):
        pass


def lade_foto(foto_pfad, ziel):
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{foto_pfad}"
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req) as r, open(ziel, "wb") as f:
        f.write(r.read())


# Im Revier gibt es von den Hirschartigen nur Reh und Damwild. SpeciesNet nennt trotz --country DEU
# manchmal fremde Hirsche (seine Laenderliste erlaubt z.B. den Maultierhirsch in Deutschland) oder nur
# die Familie "cervidae". Dann entscheiden die Einzelwerte fuer Reh und Damwild.
REH_ODER_DAM = "Reh- oder Damwild"
MIN_WERT = 0.25  # so sicher muss SpeciesNet bei Reh bzw. Damwild mindestens sein ...
MIN_ABSTAND = 3  # ... und so viel Mal sicherer als bei der anderen Art


def reh_oder_damwild(erkennung):
    roh = erkennung.get("raw_classifications") or {}
    reh = dam = 0.0
    for klasse, wert in zip(roh.get("classes", []), roh.get("scores", [])):
        if ";capreolus;" in klasse:
            reh += wert
        elif ";dama;" in klasse:
            dam += wert
    if reh >= MIN_WERT and reh >= MIN_ABSTAND * dam:
        return "Reh"
    if dam >= MIN_WERT and dam >= MIN_ABSTAND * reh:
        return "Damwild"
    return None


def wildart_aus_erkennung(erkennung):
    """Wildart fuer einen einzelnen Fund im Foto; None = Fund ist leer oder zu schwach."""
    k = ((erkennung.get("processed_classification") or {}).get("class") or "").lower()
    if not k or k.endswith(";blank"):
        return None
    for muster, wildart in ARTEN:
        if muster in k:
            return wildart
    if "cervidae" in k:
        return reh_oder_damwild(erkennung) or REH_ODER_DAM
    if "artiodactyla" in k:
        return reh_oder_damwild(erkennung) or "unbekannt"
    return "unbekannt"


def wildart_aus_foto(erkennungen):
    """Sicherster Fund mit klarer Wildart gewinnt, sonst der grobe Treffer, sonst "Vogel", sonst "unbekannt".
    Ohne brauchbaren Fund: Fehlausloeser (Wind, Aeste, ...)."""
    funde = sorted(erkennungen or [], key=lambda e: e.get("conf", 0), reverse=True)
    arten = [a for a in map(wildart_aus_erkennung, funde) if a]
    if not arten:
        return "Fehlauslöser"
    for art in arten:
        if art not in (REH_ODER_DAM, "Vogel", "unbekannt"):
            return art
    for art in (REH_ODER_DAM, "Vogel"):
        if art in arten:
            return art
    return "unbekannt"


def main():
    fotos = api_get("/rest/v1/kamera_fotos?wildart=is.null&select=id,foto_pfad&limit=50")
    if not fotos:
        print("Keine neuen Fotos ohne Wildart.")
        return

    with tempfile.TemporaryDirectory() as tmp:
        pfad_zu_id = {}
        for foto in fotos:
            dateiname = foto["id"] + os.path.splitext(foto["foto_pfad"])[1]
            ziel = os.path.join(tmp, dateiname)
            try:
                lade_foto(foto["foto_pfad"], ziel)
                pfad_zu_id[os.path.abspath(ziel)] = foto["id"]
            except urllib.error.HTTPError as e:
                print(f"Download fehlgeschlagen: HTTP {e.code}", file=sys.stderr)

        if not pfad_zu_id:
            print("Keine Fotos konnten geladen werden.")
            return

        predictions_json = os.path.join(tmp, "predictions.json")
        # --country DEU: Geofencing, damit nur in Deutschland vorkommende Arten infrage kommen
        # (ohne das wurde z.B. Reh oft als amerikanischer Weisswedelhirsch erkannt).
        subprocess.run(
            [sys.executable, "-m", "speciesnet.scripts.run_model",
             "--folders", tmp, "--predictions_json", predictions_json,
             "--country", "DEU", "--max_classifications_per_detection", "10"],
            check=True,
        )

        with open(predictions_json, encoding="utf-8") as f:
            ergebnis = json.load(f)

        eingeordnet = 0
        for eintrag in ergebnis.get("predictions", []):
            dateipfad = os.path.abspath(eintrag.get("filepath", ""))
            foto_id = pfad_zu_id.get(dateipfad)
            if not foto_id:
                continue
            detections = eintrag.get("detections") or []
            wildart = wildart_aus_foto(detections)
            # wildart=is.null: eine inzwischen von Hand gesetzte Wildart nie ueberschreiben.
            api_patch(f"/rest/v1/kamera_fotos?id=eq.{foto_id}&wildart=is.null", {"wildart": wildart})
            eingeordnet += 1
        print(f"{eingeordnet} Fotos eingeordnet.")


if __name__ == "__main__":
    main()
