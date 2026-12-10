"""Clean the raw OpenStreetMap export.

Run from the repo root:  python3 scripts/clean_places.py
Input : data/raw/places_v2_raw.csv
Output: data/sources/places_osm_clean.csv

What it does
- drops roads, car parks, stations, apartments and residential pools matched only by name
- merges the Sunway Lagoon rides into one "Sunway Lagoon" row (listed in notes)
- removes duplicate nodes (same name and ~100 m)
- flags rows that look wrong or sit outside the core area in the notes column
"""
import csv
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "raw" / "places_v2_raw.csv"
DST = ROOT / "data" / "sources" / "places_osm_clean.csv"

BAD_NAME = re.compile(
    r"^(jalan|persiaran)\b|parking|metro/brt|apartments|condo|residence|^pool$|^hotel pool$|sunway lagoon club",
    re.I,
)
LAGOON_RIDES = {
    "scream park", "amusement park", "water park", "x park", "wildlife park",
    "nickelodeon lost lagoon", "gunung berapi", "flowrider", "kalahari kids", "lake kariba",
    "bungy trampoline", "g-force x", "paintball target shooting", "waterplexx 5d",
    "sunway lagoon surf beach", "sunway lagoon ampitheatre", "sb3 sunway lagoon",
}
MANUAL_NOTES = {  # name starts with -> note
    "鸡丝河粉": "category looks wrong (Cafe?)",
    "老清朝": "cuisine tagged barbecue, probably wrong",
}
CORE_KM = 2.5


def main():
    rows = list(csv.DictReader(open(SRC, encoding="utf-8-sig")))
    out, seen, rides = [], set(), []
    for r in rows:
        name = r["name"].lower()
        if BAD_NAME.search(r["name"]):
            continue
        if name in LAGOON_RIDES:
            rides.append(r["name"])
            continue
        key = (name, round(float(r["lat"]), 3), round(float(r["lng"]), 3))
        if key in seen:
            continue
        seen.add(key)
        r["notes"] = ""
        out.append(r)

    for r in out:
        if r["name"] == "Sunway Lagoon":
            r["notes"] = ("Contains: " + "; ".join(sorted(set(rides)))
                          + ". Check opening hours (OSM says We-Mo 10:00-23:00).")
            r["is_chain"] = "no"
        for prefix, note in MANUAL_NOTES.items():
            if r["name"].startswith(prefix):
                r["notes"] = note
        if float(r["distance_km"]) > CORE_KM or "Shah Alam" in r["address"]:
            r["notes"] = (r["notes"] + " outside core area").strip()

    fields = list(rows[0].keys()) + ["notes"]
    DST.parent.mkdir(parents=True, exist_ok=True)
    with open(DST, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(out)
    print(f"{len(rows)} raw rows -> {len(out)} kept ({len(rides)} Lagoon rides merged) -> {DST}")


if __name__ == "__main__":
    main()
