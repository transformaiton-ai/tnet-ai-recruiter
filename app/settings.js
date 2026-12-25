// Every setting the app knows, its default and the values it accepts. The page can only change these.
const { PLANS, EFFORTS } = require('./ai');

const oneOf = list => v => list.includes(v);
const bool = v => typeof v === 'boolean';
const text = max => v => typeof v === 'string' && v.length <= max;
const int = (min, max) => v => Number.isInteger(v) && v >= min && v <= max;
const some = list => v => Array.isArray(v) && v.length <= list.length && v.every(x => list.includes(x));
const modelName = v => typeof v === 'string' && /^[\w.:-]{1,60}$/.test(v);

const PLAN_TIERS = ['', 'Pro', 'Max', 'Ultra', 'Team', 'ChatGPT Plus', 'ChatGPT Pro', 'Other'];
// The only kinds of mail that may ever go out without the user pressing Approve (SPEC D8).
const AUTO_SEND = ['scheduling', 'send_resume', 'thank_you', 'follow_up'];
const DAYS = [0, 1, 2, 3, 4, 5, 6];

const DEFS = {
  plan: ['claude', oneOf(Object.keys(PLANS))],
  model: ['best', modelName],
  effort: ['max', oneOf(EFFORTS)],
  lightModel: ['same', modelName],
  planTier: ['', oneOf(PLAN_TIERS)],
  mode: ['live', oneOf(['live', 'practice'])],
  paused: [false, bool],
  startAtLogin: [false, bool],
  // resumes
  creativity: ['balanced', oneOf(['conservative', 'balanced', 'bold'])],
  template: ['classic', oneOf(['classic', 'modern', 'compact'])],
  secondCheck: [true, bool],
  coverLetters: ['asked', oneOf(['asked', 'always', 'never'])],
  // job hunt
  huntEvery: [24, oneOf([0, 1, 3, 24])], // new jobs every day
  huntDays: [21, int(1, 90)],
  skipAgencies: [false, bool],
  // applying
  autopilot: [false, bool],
  applyMode: ['review', oneOf(['review', 'after5', 'auto'])],
  quota: [10, int(1, 40)], // never more than the plan allows: plans.js
  applyIn: ['chrome', oneOf(['chrome', 'window'])], // the user's own Chrome, or a window of this app
  chromeDevice: ['', text(80)],
  dnd: [false, bool], // Do not disturb: questions wait until the whole list is done
  tailor: [true, bool], // a resume written for each job, or the main one for all
  standingAnswers: [false, bool], // saved work-permit, visa and voluntary answers go in without asking each time
  truthBoxes: [false, bool], // Alo may tick "I certify this is true". Only that: apply/truth.js
  minFit: [70, int(0, 100)],
  hoursFrom: [8, int(0, 23)],
  hoursTo: [20, int(1, 24)],
  workDays: [[1, 2, 3, 4, 5], some(DAYS)],
  answerMinutes: [15, int(1, 240)],
  whenSilent: ['later', oneOf(['later', 'wait'])],
  // voice and alerts
  voice: [true, bool],
  voiceName: ['', text(200)],
  voiceVolume: [80, int(0, 100)],
  quietFrom: [21, int(0, 23)],
  quietTo: [8, int(0, 23)],
  sttModel: ['base', oneOf(['base', 'small'])],
  // inbox and calendar
  mailServer: ['', text(120)],
  mailAddress: ['', text(200)],
  calServer: ['', text(120)],
  inboxEvery: [0, oneOf([0, 30, 60, 180])],
  autoSend: [[], some(AUTO_SEND)],
  meetFrom: [9, int(0, 23)],
  meetTo: [17, int(1, 24)],
  meetDays: [[1, 2, 3, 4, 5], some(DAYS)],
  bufferMinutes: [30, int(0, 120)],
  prepMinutes: [60, int(30, 120)],
  // coach
  coachModel: ['claude-sonnet-5-6', modelName],
  weeklyReport: [true, bool],
};
// Kept by the app itself, never set from the page.
const INTERNAL = { installedWith: null, trayTipShown: false, practicePort: 0, probes: {}, chat: [], blsCache: {}, lastRuns: {}, siteStops: {}, limitUntil: '', planCode: '', batch: null, lastBatch: null };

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

module.exports = { all, set, internal, setInternal, PLAN_TIERS, AUTO_SEND };
