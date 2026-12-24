// Asks each installed plan one tiny question. Uses a little of the plan, so it is not part of npm test.
const ai = require('../app/ai');
(async () => {
  const plans = Object.keys(ai.PLANS).filter(p => ai.findBin(p));
  if (!plans.length) { console.log('No AI plan tool is installed here.'); process.exitCode = 1; }
  const done = await Promise.allSettled(plans.map(p => ai.test(p, { model: 'best' })));
  done.forEach((d, i) => { if (d.status === 'fulfilled') console.log(`ok   ${d.value.label}: ${d.value.model} in ${d.value.seconds}s ${d.value.note}`); else { process.exitCode = 1; console.log(`FAIL ${ai.PLANS[plans[i]].label}: ${d.reason.message}`); } });
})();
