// Builds the detailed Sunway map from OpenStreetMap data.
//
//   node .idea/scripts/build_map_geo.mjs
//
// Input:  .idea/data/raw/osm_sunway.json (Overpass "out geom" result; see its
//         "source" field). Map data (c) OpenStreetMap contributors, ODbL.
// Output: web/data/hubs.js    – the four live Explora hubs (small, always loaded)
//         web/data/mapgeo.js  – roads, buildings, water, labels (loaded with the map)
//
// Coordinates use the same projection as web/js/map.js:
//   x = (lng - 101.577) * 25000,  y = (3.088 - lat) * 25000   (1 unit ≈ 4.45 m)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = JSON.parse(fs.readFileSync(path.join(ROOT, '.idea/data/raw/osm_sunway.json'), 'utf8'));
const K = 25000, LAT0 = 3.088, LNG0 = 101.577;
const px = (lat, lng) => [(lng - LNG0) * K, (LAT0 - lat) * K];

// The area Explora covers for now (pan limits on the map), in lat/lng.
const BOUNDS = { s: 3.0605, n: 3.0760, w: 101.5965, e: 101.6125 };

// ---------------------------------------------------------------- geometry
const elements = RAW.elements;
const byKey = new Map(elements.map(e => [e.type + e.id, e]));
const key = (p) => p.lat.toFixed(7) + ',' + p.lon.toFixed(7);
function rings(e) {
  if (e.type === 'way') return e.geometry ? [e.geometry] : [];
  // multipolygon: stitch "outer" member ways into closed rings
  const parts = (e.members || []).filter(m => m.role !== 'inner' && m.geometry && m.geometry.length > 1).map(m => m.geometry.slice());
  const out = [];
  while (parts.length) {
    let ring = parts.shift();
    let grew = true;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && grew) {
      grew = false;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i], end = key(ring[ring.length - 1]);
        if (key(p[0]) === end) ring = ring.concat(p.slice(1));
        else if (key(p[p.length - 1]) === end) ring = ring.concat(p.slice(0, -1).reverse());
        else continue;
        parts.splice(i, 1); grew = true; break;
      }
    }
    out.push(ring);
  }
  return out;
}
const toXY = ring => ring.map(p => px(p.lat, p.lon));
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      // closed rings start and end on the same point: use plain distance then
      const d = len < 1e-12 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const area = pts => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const r1 = v => Math.round(v * 10) / 10;
function pathD(pts, closed) {
  if (pts.length < 2) return '';
  let [x, y] = pts[0].map(r1);
  let d = `M${x} ${y}`;
  for (let i = 1; i < pts.length - (closed ? 1 : 0); i++) {
    const nx = r1(pts[i][0]), ny = r1(pts[i][1]);
    const dx = r1(nx - x), dy = r1(ny - y);
    if (!dx && !dy) continue;
    d += `l${dx} ${dy}`.replace(/ -/g, '-');
    x = nx; y = ny;
  }
  return d + (closed ? 'z' : '');
}
// rough bbox clip: drop features entirely outside the drawn area (with margin)
const DRAW = (() => { const [x0, y0] = px(BOUNDS.n + 0.004, BOUNDS.w - 0.004), [x1, y1] = px(BOUNDS.s - 0.004, BOUNDS.e + 0.004); return { x0, y0, x1, y1 }; })();
const inDraw = pts => pts.some(([x, y]) => x >= DRAW.x0 && x <= DRAW.x1 && y >= DRAW.y0 && y <= DRAW.y1);

// ---------------------------------------------------------------- classify
const layers = { landRes: [], landCom: [], green: [], campus: [], park: [], parking: [], water: [], building: [], buildingTall: [] };
const roads = { motorway: [], major: [], minor: [], service: [], foot: [], brt: [] };
const ROAD = {
  motorway: 'motorway', motorway_link: 'motorway', trunk: 'motorway', trunk_link: 'motorway',
  primary: 'major', primary_link: 'major', secondary: 'major', secondary_link: 'major',
  tertiary: 'minor', tertiary_link: 'minor', unclassified: 'minor', residential: 'minor', living_street: 'minor',
  service: 'service', footway: 'foot', path: 'foot', pedestrian: 'foot', cycleway: 'foot', steps: 'foot',
  bus_guideway: 'brt',
};
const roadNames = {}; // name -> [{cls, pts}]
for (const e of elements) {
  const t = e.tags || {};
  if (t.highway) {
    const cls = ROAD[t.highway];
    if (!cls || !e.geometry) continue;
    if (t.highway === 'service' && /parking_aisle|drive-through/.test(t.service || '')) continue;
    const pts = toXY(e.geometry);
    if (!inDraw(pts)) continue;
    roads[cls].push(pathD(simplify(pts, cls === 'foot' || cls === 'service' ? 0.5 : 0.3), false));
    if (t.name && (cls === 'major' || cls === 'minor' || cls === 'motorway')) (roadNames[t.name] = roadNames[t.name] || []).push({ cls, pts });
    continue;
  }
  let layer = null;
  if (t.building) {
    const lv = +(t['building:levels'] || 0);
    layer = lv >= 12 ? 'buildingTall' : 'building';
  } else if (t.natural === 'water' || t.leisure === 'swimming_pool' || t.water) layer = 'water';
  else if (/^(park|garden|pitch|playground|recreation_ground|golf_course)$/.test(t.leisure || '') || /^(grass|forest|plant_nursery|recreation_ground|meadow|village_green)$/.test(t.landuse || '') || t.natural === 'wood') layer = 'green';
  else if (t.tourism === 'theme_park' || t.leisure === 'water_park' || t.leisure === 'resort') layer = 'park';
  else if (/^(university|college|school|hospital)$/.test(t.amenity || '')) layer = 'campus';
  else if (t.amenity === 'parking') layer = 'parking';
  else if (t.landuse === 'residential') layer = 'landRes';
  else if (/^(commercial|retail|industrial|construction|religious)$/.test(t.landuse || '')) layer = 'landCom';
  if (!layer) continue;
  for (const ring of rings(e)) {
    let pts = toXY(ring);
    if (!inDraw(pts)) continue;
    pts = simplify(pts, layer.startsWith('building') ? 0.35 : 0.6);
    if (pts.length < 3) continue;
    if (layer.startsWith('building') && area(pts) < 2.5) continue; // < ~50 m², kiosks and sheds
    layers[layer].push({ d: pathD(pts, true), a: area(pts) });
  }
}

// ---------------------------------------------------------------- hubs
const HUBS = [
  { id: 'pyramid', name: 'Sunway Pyramid', short: 'Pyramid', els: ['way133076254', 'way541594072', 'way221195036'], buffer: 30 },
  { id: 'square', name: 'Sunway Square', short: 'Square', els: ['relation20105168'], buffer: 25 },
  { id: 'geo', name: 'Sunway Geo Avenue', short: 'Geo', els: ['way428126743'], buffer: 30 },
  { id: 'monash', name: 'Monash University Malaysia', short: 'Monash', els: ['way210994247'], buffer: 15 },
];
const hubsOut = [], hubsGeo = [];
for (const h of HUBS) {
  const polys = [];
  for (const k of h.els) {
    const e = byKey.get(k);
    if (!e) throw new Error('missing hub element ' + k);
    for (const ring of rings(e)) polys.push(ring);
  }
  // centroid of the largest ring
  const big = polys.map(toXY).sort((a, b) => area(b) - area(a))[0];
  let cx = 0, cy = 0; big.forEach(([x, y]) => { cx += x; cy += y; }); cx /= big.length; cy /= big.length;
  const lat = LAT0 - cy / K, lng = cx / K + LNG0;
  hubsOut.push({
    id: h.id, name: h.name, short: h.short, buffer: h.buffer,
    lat: +lat.toFixed(6), lng: +lng.toFixed(6),
    polys: polys.map(r => simplify(r.map(p => [p.lat, p.lon]), 0.000015).map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)])),
  });
  const allXY = polys.flatMap(toXY);
  const top = Math.min(...allXY.map(p => p[1])), bottom = Math.max(...allXY.map(p => p[1]));
  hubsGeo.push({ id: h.id, d: polys.map(r => pathD(simplify(toXY(r), 0.3), true)).join(''), x: r1(cx), y: r1(cy), top: r1(top), bottom: r1(bottom) });
}

// ---------------------------------------------------------------- labels
const labels = [];
const segLen = pts => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
for (const [name, ways] of Object.entries(roadNames)) {
  if (/^Lebuhraya/.test(name) && !/Damansara|Baru Pantai/.test(name)) continue;
  // label the longest way of each name at its midpoint, inside the bounds
  const w = ways.filter(x => inDraw(x.pts)).sort((a, b) => segLen(b.pts) - segLen(a.pts))[0];
  if (!w) continue;
  const L = segLen(w.pts);
  if (L < (w.cls === 'minor' ? 45 : 30)) continue;
  let acc = 0;
  for (let i = 1; i < w.pts.length; i++) {
    const [ax, ay] = w.pts[i - 1], [bx, by] = w.pts[i];
    const s = Math.hypot(bx - ax, by - ay);
    if (acc + s >= L / 2) {
      const t = (L / 2 - acc) / s;
      let ang = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
      if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      const short = name.replace(/^Lebuhraya Damansara–Puchong$/, 'LDP').replace(/^Lebuhraya Baru Pantai$/, 'NPE · New Pantai Expressway');
      labels.push({ x: r1(ax + (bx - ax) * t), y: r1(ay + (by - ay) * t), a: Math.round(ang), t: short, k: w.cls === 'minor' ? 'road-minor' : 'road' });
      break;
    }
    acc += s;
  }
}
const named = (nameRe, k, text) => {
  const e = elements.find(x => x.tags && nameRe.test(x.tags.name || '') && (x.geometry || x.members));
  if (!e) return;
  const pts = toXY(rings(e)[0]);
  let cx = 0, cy = 0; pts.forEach(([x, y]) => { cx += x; cy += y; });
  labels.push({ x: r1(cx / pts.length), y: r1(cy / pts.length), a: 0, t: text || e.tags.name, k });
};
named(/^Sunway Lagoon$/, 'poi', 'Sunway Lagoon');
named(/^Sunway Medical Centre$/, 'poi');
named(/^Sunway Resort Hotel/, 'poi', 'Sunway Resort');
named(/^Sunway Campus$/, 'poi', 'Sunway University');
named(/^Menara Sunway$/, 'poi');
named(/^BayRocks/, 'poi-soft', 'BayRocks');
named(/^Sunway Geo Lake Residences$/, 'poi-soft', 'Geo Lake');
for (const [re, t] of [[/^PJS 7$/, 'PJS 7'], [/^PJS 9$/, 'PJS 9'], [/^PJS 11$/, 'PJS 11'], [/^USJ 1$/, 'USJ 1'], [/^SS 13$/, 'SS 13'], [/^SS 12$/, 'SS 12']]) named(re, 'district', t);

// BRT stations (Sunway Line), from the station buildings
const brt = [];
for (const [re, name] of [[/^SB2 /, 'BRT Mentari'], [/^SB3 /, 'BRT Sunway Lagoon'], [/^SB4 /, 'BRT SunMed'], [/^SB5 /, 'BRT SunU–Monash'], [/^SB6 /, 'BRT South Quay–USJ 1']]) {
  const e = elements.find(x => x.tags && x.tags.building && re.test(x.tags.name || '') && x.geometry);
  if (!e) continue;
  const g = e.geometry;
  const lat = g.reduce((s, p) => s + p.lat, 0) / g.length, lng = g.reduce((s, p) => s + p.lon, 0) / g.length;
  brt.push({ name, lat: +lat.toFixed(6), lng: +lng.toFixed(6) });
}

// ---------------------------------------------------------------- write
const join = arr => arr.map(x => (typeof x === 'string' ? x : x.d)).join('');
const [bx0, by0] = px(BOUNDS.n, BOUNDS.w), [bx1, by1] = px(BOUNDS.s, BOUNDS.e);
const geo = {
  bounds: { x0: r1(bx0), y0: r1(by0), x1: r1(bx1), y1: r1(by1) },
  draw: { x0: r1(DRAW.x0), y0: r1(DRAW.y0), x1: r1(DRAW.x1), y1: r1(DRAW.y1) },
  fill: Object.fromEntries(Object.entries(layers).map(([k, v]) => [k, join(v)])),
  roads: Object.fromEntries(Object.entries(roads).map(([k, v]) => [k, v.join('')])),
  hubs: hubsGeo,
  labels,
};
const banner = '// Generated by .idea/scripts/build_map_geo.mjs from OpenStreetMap data. Do not edit by hand.\n// Map data (c) OpenStreetMap contributors, available under the Open Database Licence (ODbL).\n';
fs.writeFileSync(path.join(ROOT, 'web/data/mapgeo.js'), banner + 'window.EXPLORA_MAPGEO = ' + JSON.stringify(geo) + ';\n');
fs.writeFileSync(path.join(ROOT, 'web/data/hubs.js'), banner +
  '// The four areas where Explora is live. Places elsewhere show as "coming soon".\n' +
  'window.EXPLORA_HUBS = ' + JSON.stringify({ bounds: BOUNDS, hubs: hubsOut, brt }, null, 0) + ';\n');

// report
const kb = f => (fs.statSync(path.join(ROOT, f)).size / 1024).toFixed(0) + ' KB';
console.log('mapgeo.js', kb('web/data/mapgeo.js'), '· hubs.js', kb('web/data/hubs.js'));
console.log('buildings', layers.building.length + layers.buildingTall.length, 'roads', Object.values(roads).reduce((s, v) => s + v.length, 0), 'labels', labels.length, 'brt', brt.length);
