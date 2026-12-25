// Builds app/discovery/places.json.gz: where every US zip code and city is, so the app can work out distances
// on the user's computer and never has to send a zip code anywhere. Source: the US Census Bureau's public
// TIGERweb service (public domain). Run it again once in a while: node scripts/make-places.cjs
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');

const ROOT = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/', PAGE = 5000;
const STATES = { '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', 10: 'DE', 11: 'DC', 12: 'FL', 13: 'GA', 15: 'HI', 16: 'ID', 17: 'IL', 18: 'IN', 19: 'IA', 20: 'KS', 21: 'KY', 22: 'LA', 23: 'ME', 24: 'MD', 25: 'MA', 26: 'MI', 27: 'MN', 28: 'MS', 29: 'MO', 30: 'MT', 31: 'NE', 32: 'NV', 33: 'NH', 34: 'NJ', 35: 'NM', 36: 'NY', 37: 'NC', 38: 'ND', 39: 'OH', 40: 'OK', 41: 'OR', 42: 'PA', 44: 'RI', 45: 'SC', 46: 'SD', 47: 'TN', 48: 'TX', 49: 'UT', 50: 'VT', 51: 'VA', 53: 'WA', 54: 'WV', 55: 'WI', 56: 'WY', 72: 'PR' };
async function all(layer, fields, order) {
  const out = [];
  for (let at = 0; ; at += PAGE) {
    const u = `${ROOT}${layer}/query?where=1%3D1&outFields=${fields}&returnGeometry=false&orderByFields=${order}&resultOffset=${at}&resultRecordCount=${PAGE}&f=json`;
    let j; for (let i = 0; i < 4; i++) try { j = await (await fetch(u)).json(); if (j.features) break; } catch { await new Promise(r => setTimeout(r, 1500)); }
    if (!j?.features) throw new Error('No answer from the Census service: ' + JSON.stringify(j?.error || '').slice(0, 200));
    out.push(...j.features.map(f => f.attributes)); process.stdout.write(`${layer} ${out.length}\n`); if (!j.features.length || (!j.exceededTransferLimit && j.features.length < PAGE)) return out;
  }
}
const n = v => Math.round(Number(v) * 100); // two decimals: within about half a mile
(async () => {
  const [zips, cities, others] = await Promise.all([all('PUMA_TAD_TAZ_UGA_ZCTA/MapServer/1', 'ZCTA5,CENTLAT,CENTLON', 'ZCTA5'), all('Places_CouSub_ConCity_SubMCD/MapServer/4', 'BASENAME,STATE,CENTLAT,CENTLON', 'OBJECTID'), all('Places_CouSub_ConCity_SubMCD/MapServer/5', 'BASENAME,STATE,CENTLAT,CENTLON', 'OBJECTID')]);
  const zip = {}, city = {}; for (const z of zips) zip[z.ZCTA5] = [n(z.CENTLAT), n(z.CENTLON)];
  for (const c of [...others, ...cities]) { const st = STATES[c.STATE]; if (st) (city[st] ||= {})[c.BASENAME.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()] = [n(c.CENTLAT), n(c.CENTLON)]; } // a real city wins over an unincorporated place
  const file = path.join(__dirname, '..', 'app', 'discovery', 'places.json.gz'); fs.writeFileSync(file, gzipSync(JSON.stringify({ zip, city }), { level: 9 }));
  console.log(`${Object.keys(zip).length} zip codes, ${Object.values(city).reduce((a, x) => a + Object.keys(x).length, 0)} places, ${Math.round(fs.statSync(file).size / 1024)} KB`);
})().catch(e => { console.error(e.message); process.exit(1); });
