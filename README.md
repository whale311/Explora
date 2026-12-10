# Explora

A Malaysian Dianping-style guide for international students near Sunway: food, drinks and things to do, with filters for category, price, distance, student discount and rating.

This repository currently holds the place data and the scripts that build it. The web app is not here yet.

## Layout

```
data/
  places_merged.csv        final working table (edit copy in a spreadsheet, export back here)
  raw/places_v2_raw.csv    one dated snapshot of the OpenStreetMap export
  sources/                 cleaned OSM rows + the Sunway Square and Sunway Geo Avenue lists
scripts/
  fetch_places.py          pulls places from OpenStreetMap (Overpass API)
  clean_places.py          drops roads/car parks, merges the Sunway Lagoon rides, removes duplicates
  merge_places.py          merges OSM + Sunway Square + Sunway Geo Avenue into places_merged.csv
```

## Rebuild the data

Needs Python 3 only (standard library).

```bash
python3 scripts/fetch_places.py    # optional, needs internet; overwrites data/raw/places_v2_raw.csv
python3 scripts/clean_places.py
python3 scripts/merge_places.py
```

Edit the `CENTRES` list at the top of `fetch_places.py` to change the search areas.
Put your contact email in `UA` before running it.

## Data sources and credit

- OpenStreetMap, (c) OpenStreetMap contributors, ODbL. The credit must stay visible on the website.
- Sunway Square tenants: sunwaysquare.com mall directory (names and unit numbers only), checked 2026-12-10.
- Sunway Geo Avenue tenants: sunwaysuperapp.com.my merchants page (names and unit numbers only), checked 2026-12-10.

## Known gaps

- Every row is `verified = no` until a teammate checks it.
- Price level, student discount and rating are empty and must be filled by hand.
- Mall shops have no coordinates (`needs_coords = yes`); use the mall point at first.
- Categories for mall shops were guessed from names; rows with `category_check` need a look.
- OSM has no bowling, KTV or escape rooms here, and Sunway Pyramid is only partly covered.
- Category and chain flags are best guesses.

## Working as a team

Do manual checking in a shared spreadsheet, then export the CSV and let one person commit it. Editing the CSV directly from several computers causes merge conflicts.
Never commit keys or passwords. Put them in `.env` (already ignored).
