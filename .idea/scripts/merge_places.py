"""Merge the three sources into one table.

Run from the repo root:  python3 scripts/merge_places.py
Inputs : data/sources/places_osm_clean.csv
         data/sources/sunway_square_places.csv   (sunwaysquare.com directory)
         data/sources/sunway_geo_places.csv      (sunwaysuperapp.com.my merchants)
Output : data/places_merged.csv

Mall shops have no coordinates. If an OSM node with the same name sits inside the
Square/Geo area, its coordinates are copied onto the mall row and the OSM row is dropped
(the match is by name and position only, so check it).
"""
import csv
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "sources"
DST = ROOT / "data" / "places_merged.csv"

# rough box around Sunway Square / Geo, used only to match OSM nodes to mall rows
BOX = (3.0635, 3.0675, 101.6065, 101.6125)

COLS = ["name", "category", "area", "mall", "unit", "address", "maps_url", "lat", "lng",
        "distance_km", "is_chain", "cuisine", "opening_hours", "website", "phone",
        "price_level", "has_student_discount", "student_discount_note", "rating",
        "verified", "needs_coords", "category_check", "notes", "source", "osm_type_id"]


def read(name):
    return list(csv.DictReader(open(SRC / name, encoding="utf-8-sig")))


def row(**kw):
    return {c: kw.get(c, "") for c in COLS}


def in_box(r):
    return BOX[0] <= float(r["lat"]) <= BOX[1] and BOX[2] <= float(r["lng"]) <= BOX[3]


def main():
    out = []
    for r in read("places_osm_clean.csv"):
        out.append(row(name=r["name"], category=r["category"], area="OSM area",
                       address=r["address"], maps_url=r["maps_url"], lat=r["lat"], lng=r["lng"],
                       distance_km=r["distance_km"], is_chain=r["is_chain"], cuisine=r["cuisine"],
                       opening_hours=r["opening_hours"], website=r["website"], phone=r["phone"],
                       price_level=r["price_level"], has_student_discount=r["has_student_discount"],
                       student_discount_note=r["student_discount_note"], rating=r["rating"],
                       verified="no", needs_coords="no", notes=r.get("notes", ""),
                       source="OpenStreetMap", osm_type_id=r["osm_type_id"]))

    malls = []
    for fname, area in (("sunway_square_places.csv", "Sunway Square"),
                        ("sunway_geo_places.csv", "Sunway Geo Avenue")):
        for r in read(fname):
            q = urllib.parse.quote_plus(f"{r['name']} {r['mall']} Bandar Sunway")
            m = row(name=r["name"], category=r["category"], area=area, mall=r["mall"],
                    unit=r["unit"], address=r["address"],
                    maps_url=f"https://www.google.com/maps/search/?api=1&query={q}",
                    is_chain=r["is_chain"], verified="no", needs_coords="yes",
                    category_check=r["category_check"], notes=r.get("notes", ""),
                    source=r["source"])
            malls.append(m)

    drop = set()
    for i, o in enumerate(out):
        if not o["lat"] or not in_box(o):
            continue
        for m in malls:
            if m["name"].lower() == o["name"].lower() and not m["lat"]:
                m.update(lat=o["lat"], lng=o["lng"], distance_km=o["distance_km"],
                         osm_type_id=o["osm_type_id"], needs_coords="no")
                m["notes"] = (m["notes"] + " coords from OSM, check it is this mall").strip()
                drop.add(i)
                print("matched", o["name"], "->", m["area"])
                break
    out = [o for i, o in enumerate(out) if i not in drop] + malls

    out.sort(key=lambda r: (r["is_chain"] == "yes", r["category"], r["name"].lower()))
    for i, r in enumerate(out, 1):
        r["id"] = i
    with open(DST, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["id"] + COLS)
        w.writeheader()
        w.writerows(out)
    print(f"Saved {len(out)} places to {DST}")


if __name__ == "__main__":
    main()
