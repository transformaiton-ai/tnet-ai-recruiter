const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../app/store/db');

const make = () => fs.mkdtempSync(path.join(os.tmpdir(), 'recruiter-test-'));
const remove = dir => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });

function tempDir(t) { const dir = make(); t.after(() => remove(dir)); return dir; }

// One cleanup for both: Windows can't remove the folder while the database is still open.
function tempStore(t) {
  const store = new Store(make()), close = store.close.bind(store); let open = true;
  store.close = () => { if (open) { open = false; close(); } };
  t.after(() => { store.close(); remove(store.dir); });
  return store;
}
// For one test: the app acts as if this plan was bought.
function bought(t, id) { const plans = require('../app/plans'), was = plans.current; plans.current = () => ({ ...plans.TIERS[id], until: '2099-01-01' }); t.after(() => { plans.current = was; }); }
module.exports = { tempDir, tempStore, bought };
