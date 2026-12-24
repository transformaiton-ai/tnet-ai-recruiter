// Every setting the app knows, its default and the values it accepts. The page can only change these.
const { PLANS, EFFORTS } = require('./ai');

const oneOf = list => v => list.includes(v);
const bool = v => typeof v === 'boolean';
const text = max => v => typeof v === 'string' && v.length <= max;

const PLAN_TIERS = ['', 'Pro', 'Max', 'Ultra', 'Team', 'ChatGPT Plus', 'ChatGPT Pro', 'Other'];

const DEFS = {
  plan: ['claude', oneOf(Object.keys(PLANS))],
  model: ['best', v => typeof v === 'string' && /^[\w.:-]{1,60}$/.test(v)],
  effort: ['max', oneOf(EFFORTS)],
  planTier: ['', oneOf(PLAN_TIERS)],
  mode: ['live', oneOf(['live', 'practice'])],
  paused: [false, bool],
  startAtLogin: [false, bool],
  recruiterBrowserId: ['', text(200)],
  recruiterBrowserName: ['', text(200)],
};
// Kept by the app itself, never set from the page.
const INTERNAL = { installedWith: null, trayTipShown: false, practicePort: 0, probes: {}, chat: [] };

const all = store => Object.fromEntries(Object.entries(DEFS).map(([k, [d, ok]]) => { const v = store.setting(k, d); return [k, ok(v) ? v : d]; }));
const internal = (store, key) => store.setting(key, INTERNAL[key]);

function set(store, key, value) {
  if (!Object.hasOwn(DEFS, key)) throw new Error('Unknown setting.');
  if (!DEFS[key][1](value)) throw new Error('That value is not allowed for this setting.');
  store.saveSetting(key, value);
  return all(store);
}
function setInternal(store, key, value) {
  if (!Object.hasOwn(INTERNAL, key)) throw new Error('Unknown setting.');
  store.saveSetting(key, value);
}

module.exports = { all, set, internal, setInternal, PLAN_TIERS };
