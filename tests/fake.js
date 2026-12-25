// A stand-in for the AI in tests: answers by kind of job, and remembers what it was asked.
const { Brain } = require('../app/brain');
const { validate } = require('../app/schema');
function fakeBrain(answers, settings = {}) {
  const calls = [];
  const brain = new Brain({ settings: () => ({ plan: 'claude', model: 'best', effort: 'max', lightModel: 'same', ...settings }), think: async (_plan, o) => {
    calls.push(o);
    const a = typeof answers === 'function' ? answers(o) : answers[o.kind]; const v = typeof a === 'function' ? a(o, calls.filter(c => c.kind === o.kind).length) : a;
    if (v instanceof Error) throw v;
    if (v === undefined) throw new Error('The test has no answer for ' + o.kind);
    if (o.schema) { const wrong = validate(o.schema, v); if (wrong) throw new Error('Fake answer does not fit the schema: ' + wrong); return { data: v, text: '' }; }
    return { data: null, text: v };
  } });
  return Object.assign(brain, { calls });
}
// A confirmed example person, used by most tests and by Practice when the user has no profile yet.
function samProfile(store) { require('../app/practice/sample').seedProfile(store); return require('../app/profile/profile').verified(store); }
module.exports = { fakeBrain, samProfile };
