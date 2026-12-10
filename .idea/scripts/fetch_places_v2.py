"""Explora place fetcher v2: several centres, more tags, retries, ready-to-review CSV.

Run:  python3 fetch_places_v2.py        (standard library only)
Output: places_v2.csv   (columns for manual correction included)
Data (c) OpenStreetMap contributors, ODbL - keep this credit visible on the website.
"""
import csv
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter

CAMPUS = (3.0644, 101.6006)  # distance_km is measured from here
CENTRES = [                   # (label, lat, lng, radius in metres) - edit freely
    ("Campus", 3.0644, 101.6006, 1500),
    ("Pyramid/Lagoon", 3.0722, 101.6075, 1200),
    ("SS15", 3.0765, 101.5880, 1200),
]
SERVERS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
UA = "ExploraStudentProject/0.2 (university course project)"  # add your email

TAGS = [  # key, regex of values
    ("amenity", "restaurant|cafe|fast_food|food_court|ice_cream|bar|pub|nightclub|cinema|theatre|karaoke_box|arcade|arts_centre"),
    ("leisure", "bowling_alley|amusement_arcade|escape_game|fitness_centre|sports_centre|ice_rink|water_park|trampoline_park|miniature_golf|swimming_pool|adventure_park|hackerspace"),
    ("shop", "bakery|pastry|confectionery|games|board_games|chocolate"),
    ("tourism", "attraction|theme_park|museum|zoo|aquarium|gallery"),
]
NAME_REGEX = "KTV|Karaoke|Bowling|Escape|Board ?Game|Trampoline|Lagoon|Ice ?Skat|Arcade|Paintball|Climb"

CATEGORY = {
    "restaurant": "Food", "fast_food": "Food", "food_court": "Food",
    "cafe": "Cafe", "ice_cream": "Dessert", "bakery": "Dessert", "pastry": "Dessert",
    "confectionery": "Dessert", "chocolate": "Dessert",
    "bar": "Nightlife", "pub": "Nightlife", "nightclub": "Nightlife",
    "cinema": "Entertainment", "theatre": "Entertainment", "karaoke_box": "Entertainment",
    "arcade": "Entertainment", "amusement_arcade": "Entertainment", "arts_centre": "Entertainment",
    "bowling_alley": "Entertainment", "escape_game": "Entertainment", "ice_rink": "Entertainment",
    "water_park": "Entertainment", "trampoline_park": "Entertainment", "miniature_golf": "Entertainment",
    "adventure_park": "Entertainment", "games": "Entertainment", "board_games": "Entertainment",
    "attraction": "Entertainment", "theme_park": "Entertainment", "museum": "Entertainment",
    "zoo": "Entertainment", "aquarium": "Entertainment", "gallery": "Entertainment",
    "fitness_centre": "Sports", "sports_centre": "Sports", "swimming_pool": "Sports",
    "hackerspace": "Other",
}
KNOWN_CHAINS = {
    "starbucks", "mcdonald's", "kfc", "domino's", "pizza hut", "burger king", "texas chicken",
    "subway", "taco bell", "marrybrown", "tealive", "chagee", "mixue", "luckin coffee",
    "zus coffee", "zus signature", "bingxue", "chatto", "allace", "oldtown white coffee",
    "haidilao hot pot", "din tai fung", "shake shack", "sushi king", "gsc", "tgv cinemas",
    "anytime fitness", "7-eleven", "99 speedmart", "kkmart",
}


def build_query():
    parts = []
    for _, lat, lng, r in CENTRES:
        for key, vals in TAGS:
            parts.append(f'nwr(around:{r},{lat},{lng})["{key}"~"^({vals})$"];')
        parts.append(f'nwr(around:{r},{lat},{lng})["name"~"{NAME_REGEX}",i];')
    return "[out:json][timeout:90];\n(\n" + "\n".join(parts) + "\n);\nout center tags;"


def fetch():
    body = urllib.parse.urlencode({"data": build_query()}).encode()
    for attempt in range(3):
        for url in SERVERS:
            try:
                req = urllib.request.Request(url, data=body, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=150) as r:
                    print("OK from", url)
                    return json.load(r)
            except Exception as e:  # 502, timeout, etc.
                print("failed:", url, e)
        wait = 20 * (attempt + 1)
        print(f"all servers failed, retrying in {wait}s ...")
        time.sleep(wait)
    sys.exit("Overpass is busy. Try again in a few minutes.")


def hav(a, b, c, d):
    p = math.pi / 180
    x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(x))


def address(t):
    parts = [
        " ".join(x for x in (t.get("addr:housenumber"), t.get("addr:street")) if x),
        t.get("addr:suburb") or t.get("addr:neighbourhood"),
        " ".join(x for x in (t.get("addr:postcode"), t.get("addr:city")) if x),
    ]
    return ", ".join(p for p in parts if p)


def category(t):
    for k in ("amenity", "leisure", "shop", "tourism"):
        v = t.get(k)
        if v in CATEGORY:
            return CATEGORY[v]
    return "Entertainment"  # matched only by name keyword (KTV, Bowling ...)


def main():
    data = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else fetch()
    seen, rows = set(), []
    for e in data["elements"]:
        t = e.get("tags", {})
        name = t.get("name") or t.get("name:en")
        lat = e.get("lat") or e.get("center", {}).get("lat")
        lng = e.get("lon") or e.get("center", {}).get("lon")
        oid = f"{e['type']}/{e['id']}"
        if not name or lat is None or oid in seen:
            continue
        seen.add(oid)
        rows.append({
            "name": name, "category": category(t), "lat": lat, "lng": lng,
            "distance_km": round(hav(*CAMPUS, lat, lng), 2),
            "address": address(t), "cuisine": t.get("cuisine", ""),
            "opening_hours": t.get("opening_hours", ""),
            "website": t.get("website") or t.get("contact:website") or "",
            "phone": t.get("phone") or t.get("contact:phone") or "",
            "maps_url": f"https://www.google.com/maps/search/?api=1&query={lat},{lng}",
            "price_level": "", "has_student_discount": "", "student_discount_note": "",
            "rating": "", "verified": "no", "osm_type_id": oid,
        })
    cnt = Counter(r["name"].lower() for r in rows)
    for r in rows:
        low = r["name"].lower()
        r["is_chain"] = "yes" if cnt[low] > 1 or any(low.startswith(c) for c in KNOWN_CHAINS) else "no"
        r["needs_address"] = "yes" if not r["address"] else "no"
    rows.sort(key=lambda r: (r["is_chain"] == "yes", r["distance_km"]))
    cols = ["name", "category", "distance_km", "is_chain", "needs_address", "address", "maps_url",
            "lat", "lng", "cuisine", "opening_hours", "website", "phone", "price_level",
            "has_student_discount", "student_discount_note", "rating", "verified", "osm_type_id"]
    with open("places_v2.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    print(f"Saved {len(rows)} places to places_v2.csv")
    for k, v in Counter(r["category"] for r in rows).most_common():
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main()
