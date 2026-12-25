// How far a job is from the user's zip code. Everything is worked out here, from a table that came with the
// app (scripts/make-places.cjs), so the zip code never leaves the computer.
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const STATES = 'alabama al,alaska ak,arizona az,arkansas ar,california ca,colorado co,connecticut ct,delaware de,district of columbia dc,florida fl,georgia ga,hawaii hi,idaho id,illinois il,indiana in,iowa ia,kansas ks,kentucky ky,louisiana la,maine me,maryland md,massachusetts ma,michigan mi,minnesota mn,mississippi ms,missouri mo,montana mt,nebraska ne,nevada nv,new hampshire nh,new jersey nj,new mexico nm,new york ny,north carolina nc,north dakota nd,ohio oh,oklahoma ok,oregon or,pennsylvania pa,rhode island ri,south carolina sc,south dakota sd,tennessee tn,texas tx,utah ut,vermont vt,virginia va,washington wa,west virginia wv,wisconsin wi,wyoming wy,puerto rico pr'.split(',').map(x => [x.slice(0, -3), x.slice(-2).toUpperCase()]), CODES = new Set(STATES.map(s => s[1]));
const NICK = { nyc: ['NY', 'new york'], 'new york city': ['NY', 'new york'], manhattan: ['NY', 'new york'], brooklyn: ['NY', 'new york'], 'san francisco bay area': ['CA', 'san francisco'], 'bay area': ['CA', 'san francisco'], 'silicon valley': ['CA', 'san jose'], 'washington dc': ['DC', 'washington'], dc: ['DC', 'washington'], 'los angeles metropolitan area': ['CA', 'los angeles'] };
let table;
const load = () => (table ||= JSON.parse(gunzipSync(fs.readFileSync(path.join(__dirname, 'places.json.gz'))).toString('utf8')));
const plain = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

const zipAt = zip => { const m = String(zip || '').match(/^\s*(\d{5})/); return (m && load().zip[m[1]]) || null; };
const stateOf = s => { const t = plain(s).replace(/ \d{5}$/, ''); return CODES.has(t.toUpperCase()) ? t.toUpperCase() : STATES.find(x => x[0] === t)?.[1] || null; };
// Every US place named in a job's location: "Austin, TX", "Denver, Colorado, United States", "Irvine, CA; Remote".
function placesAt(location) {
  const out = [], text = String(location || ''), t = load();
  for (const m of text.matchAll(/\b(\d{5})(?:-\d{4})?\b/g)) if (t.zip[m[1]]) out.push(t.zip[m[1]]); if (out.length) return out;
  for (const part of text.split(/;|\||\/| or | and |\n|•/i)) {
    const bits = part.replace(/\(.*?\)/g, ' ').split(/,| - |–/).map(x => x.trim()).filter(Boolean), nick = bits.map(b => NICK[plain(b).replace(/^greater /, '')]).find(Boolean); if (nick) { out.push(t.city[nick[0]][nick[1]]); continue; }
    for (let i = 1; i < bits.length; i++) { const st = stateOf(bits[i]), name = plain(bits[i - 1]).replace(/^(greater|downtown|hybrid|on site|onsite|remote|in) /, '').replace(/^saint /, 'st ').replace(/ (metro(politan)? area|area|metroplex)$/, ''), hit = st && (t.city[st]?.[name] || t.city[st]?.[name.replace(/^st /, 'saint ')] || t.city[st]?.[name + ' city']); if (hit) { out.push(hit); break; } }
  }
  return out.filter(Boolean);
}
function between([a, b], [c, d]) { const r = x => (x / 100) * Math.PI / 180, h = Math.sin((r(c) - r(a)) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin((r(d) - r(b)) / 2) ** 2; return 7917.5 * Math.asin(Math.sqrt(h)); }
// Miles to the nearest place the posting names, or null when that can't be told.
function miles(zip, location) { const from = zipAt(zip); if (!from) return null; const all = placesAt(location).map(p => between(from, p)); return all.length ? Math.round(Math.min(...all)) : null; }
// The city a zip code belongs to, as good as the table can tell: used to show the user what was understood.
function cityOf(zip) { const from = zipAt(zip); if (!from) return null; let best = null; for (const [st, cities] of Object.entries(load().city)) for (const [name, p] of Object.entries(cities)) { if (Math.abs(p[0] - from[0]) > 40 || Math.abs(p[1] - from[1]) > 50) continue; const d = between(from, p); if (!best || d < best.d) best = { d, name: name.replace(/\b\w/g, c => c.toUpperCase()), state: st }; } return best && best.d < 30 ? `${best.name}, ${best.state}` : null; }
module.exports = { miles, zipAt, placesAt, cityOf, between };
