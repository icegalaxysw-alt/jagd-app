#!/usr/bin/env python3
"""Ordnet neuen Wildkamera-Fotos (Tabelle kamera_fotos, Spalte wildart leer) per SpeciesNet
eine Wildart zu. Laeuft als GitHub-Action (.github/workflows/wildart-erkennung.yml), kein eigener
Server noetig. Siehe PLAN-Wildkamera.md fuer den Hintergrund."""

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
    ("cervus;elaphus", "Rotwild"),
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
]


def api_get(path):
    req = urllib.request.Request(f"{SUPABASE_URL}{path}", headers=HEADERS)
    try:
        with urllib.request.urlopen(req) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        print(f"Supabase-Antwort: {e.read().decode('utf-8', 'replace')}", file=sys.stderr)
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


def wildart_aus_klasse(klasse):
    k = (klasse or "").lower()
    for muster, wildart in ARTEN:
        if muster in k:
            return wildart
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
                print(f"Download fehlgeschlagen fuer {foto['foto_pfad']}: {e}", file=sys.stderr)

        if not pfad_zu_id:
            print("Keine Fotos konnten geladen werden.")
            return

        predictions_json = os.path.join(tmp, "predictions.json")
        # --country DEU: Geofencing, damit nur in Deutschland vorkommende Arten infrage kommen
        # (ohne das wurde z.B. Reh oft als amerikanischer Weisswedelhirsch erkannt).
        subprocess.run(
            [sys.executable, "-m", "speciesnet.scripts.run_model",
             "--folders", tmp, "--predictions_json", predictions_json,
             "--country", "DEU"],
            check=True,
        )

        with open(predictions_json, encoding="utf-8") as f:
            ergebnis = json.load(f)

        for eintrag in ergebnis.get("predictions", []):
            dateipfad = os.path.abspath(eintrag.get("filepath", ""))
            foto_id = pfad_zu_id.get(dateipfad)
            if not foto_id:
                continue
            detections = eintrag.get("detections") or []
            klasse = None
            if detections:
                klasse = detections[0].get("processed_classification", {}).get("class")
            # Keine Erkennung (weder Tier noch Mensch/Fahrzeug) = Fehlausloeser (Wind, Aeste, ...).
            wildart = "Fehlauslöser" if not detections else wildart_aus_klasse(klasse)
            api_patch(f"/rest/v1/kamera_fotos?id=eq.{foto_id}", {"wildart": wildart})
            print(f"{foto_id}: {klasse!r} -> {wildart}")


if __name__ == "__main__":
    main()
