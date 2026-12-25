// Times and time zones. Every time that goes out names its zone.
const ZONES = { pt: 'America/Los_Angeles', pst: 'America/Los_Angeles', pdt: 'America/Los_Angeles', pacific: 'America/Los_Angeles', mt: 'America/Denver', mst: 'America/Denver', mdt: 'America/Denver', mountain: 'America/Denver', ct: 'America/Chicago', cst: 'America/Chicago', cdt: 'America/Chicago', central: 'America/Chicago', et: 'America/New_York', est: 'America/New_York', edt: 'America/New_York', eastern: 'America/New_York', gmt: 'Europe/London', bst: 'Europe/London', utc: 'UTC', cet: 'Europe/Paris', cest: 'Europe/Paris', ist: 'Asia/Kolkata' };
const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const zoneFrom = text => { const t = String(text || '').trim(); if (!t) return null; try { if (t.includes('/')) { new Intl.DateTimeFormat('en-US', { timeZone: t }); return t; } } catch { return null; } if (/central europ/i.test(t)) return ZONES.cet; const m = t.toLowerCase().match(/[a-z]+/g) || []; return m.map(w => ZONES[w]).find(Boolean) || null; };
// "2026-01-06T10:00" in a zone, as an ISO time.
function zoned(local, tz) {
  const m = String(local).match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/); if (!m) return null;
  const want = Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5]); let guess = want;
  for (let i = 0; i < 3; i++) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(guess).map(x => [x.type, Number(x.value)])); guess += want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); }
  return new Date(guess).toISOString();
}
const zoneName = (iso, tz = here()) => new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longGeneric' }).formatToParts(new Date(iso)).find(p => p.type === 'timeZoneName')?.value.replace(/ Time$/, '') || tz;
const say = (iso, tz = here()) => `${new Date(iso).toLocaleString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' })}, ${new Date(iso).toLocaleString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })} ${zoneName(iso, tz)}`;

// Days when US offices are closed: nobody wants an interview proposed on them.
function holiday(d) {
  const m = d.getMonth() + 1, n = d.getDate(), w = d.getDay(), nth = Math.ceil(n / 7);
  return ['1-1', '6-19', '7-4', '12-24', '12-25'].includes(`${m}-${n}`) || (m === 5 && w === 1 && n > 24) || (m === 9 && w === 1 && nth === 1) || (m === 11 && ((w === 4 && nth === 4) || (w === 5 && n > 22 && n < 30)));
}

// Free times inside the user's interview hours, on different days where possible, with room around them.
function freeSlots({ busy = [], from = 9, to = 17, days = [1, 2, 3, 4, 5], buffer = 30, minutes = 45, count = 3, now = new Date(), horizon = 14, notice = 24 }) {
  const taken = busy.map(b => [Date.parse(b.start) - buffer * 60000, Date.parse(b.end) + buffer * 60000]), out = [], spare = [], first = +now + notice * 3600e3;
  for (let d = 0; d <= horizon; d++) {
    const day = new Date(now); day.setDate(day.getDate() + d); if (!days.includes(day.getDay()) || holiday(day)) continue;
    let one = 0;
    for (const start = [10, 14, 11, 15, 9, 13, 16, 12].filter(h => h >= from && h < to).concat(from < 9 ? [from] : []); start.length;) {
      const a = new Date(day); a.setHours(start.shift(), 0, 0, 0); const b = +a + minutes * 60000, end = new Date(day); end.setHours(to, 0, 0, 0);
      if (+a < first || b > +end || taken.some(([x, y]) => +a < y && b > x)) continue;
      (one++ ? spare : out).push({ start: a.toISOString(), end: new Date(b).toISOString() }); if (one > 1) break;
    }
    if (out.length >= count) break;
  }
  return out.concat(spare).slice(0, count).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
// Can the user make this time somebody else suggested? Inside their hours, nothing else around it, not too soon.
function fits(start, { busy = [], from = 9, to = 17, days = [1, 2, 3, 4, 5], buffer = 30, minutes = 45, now = Date.now(), notice = 3 }) {
  const a = Date.parse(start), b = a + minutes * 60000, d = new Date(a), open = new Date(a), shut = new Date(a); open.setHours(from, 0, 0, 0); shut.setHours(to, 0, 0, 0);
  return a >= +now + notice * 3600e3 && days.includes(d.getDay()) && a >= +open && b <= +shut && !busy.some(x => a < Date.parse(x.end) + buffer * 60000 && b > Date.parse(x.start) - buffer * 60000);
}
module.exports = { here, zoneFrom, zoned, zoneName, say, freeSlots, fits, holiday };
