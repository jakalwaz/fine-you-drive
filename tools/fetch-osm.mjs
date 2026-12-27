// The late-again folder already has streets and buildings. This adds the small things beside the road.
import { existsSync, writeFileSync } from 'node:fs';
const FILE = new URL('../raw/roadside.json', import.meta.url);
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const BOX = '42.974,-81.292,43.022,-81.236';
const QUERY = `[out:json][timeout:120][bbox:${BOX}];(node[highway~"^(traffic_signals|crossing|street_lamp)$"];way["building:part"];way[highway=service][service!=parking_aisle];way[amenity=parking];node[shop][name];node[amenity~"^(bar|pub|cafe|restaurant|fast_food)$"][name];nwr[tourism~"^(artwork|attraction|museum)$"][name];nwr[amenity=place_of_worship][name];);out geom;`;
if (!existsSync(FILE)) {
  let json = null;
  for (let i = 0; i < 6 && !json; i++) {
    try {
      const res = await fetch(HOSTS[i % 2], { method: 'POST', headers: { 'user-agent': 'fine-you-drive/0.1 (hobby game)', 'content-type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(QUERY)}`, signal: AbortSignal.timeout(150_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      json = await res.json();
      if (json.remark) { json = null; throw new Error('timed out on their side'); }
    } catch (error) { process.stdout.write(`retrying: ${error.message}\n`); await new Promise((r) => setTimeout(r, 4000 * (i + 1))); }
  }
  if (!json) throw new Error('OpenStreetMap would not answer; run this again later');
  writeFileSync(FILE, JSON.stringify(json));
}
process.stdout.write('roadside ready\n');
