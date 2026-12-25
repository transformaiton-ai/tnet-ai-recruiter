const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('recruiter', {
  call: async (name, ...args) => {
    const r = await ipcRenderer.invoke(name, ...args);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  },
  ask: (name, ...args) => ipcRenderer.invoke(name, ...args), // the whole answer, with the kind of a failure
  onState: fn => ipcRenderer.on('state', (_e, s) => fn(s)),
  on: (name, fn) => { if (['go', 'say', 'question', 'coach'].includes(name)) ipcRenderer.on(name, (_e, ...a) => fn(...a)); },
});

// TNet footer button: UPDATE TO LATEST. This isolated preload owns the button; page scripts never
// supply a download URL (see updater.cjs).
window.addEventListener('DOMContentLoaded', () => {
  const button = document.querySelector('#tnet-update');
  if (!button) return;
  let checking = false;
  async function check(manual) {
    if (checking) return;
    checking = true;
    const previous = button.textContent;
    if (manual) { button.disabled = true; button.textContent = 'CHECKING…'; }
    try {
      const version = await ipcRenderer.invoke('tnet:update', manual);
      button.textContent = version ? '↑ UPDATE TO ' + version : 'UPDATE TO LATEST';
      button.classList.toggle('has-update', !!version);
    } catch { button.textContent = previous; } finally { button.disabled = false; checking = false; }
  }
  button.addEventListener('click', () => check(true));
  setTimeout(() => check(false), 12000);
  setInterval(() => check(false), 86400000);
});
