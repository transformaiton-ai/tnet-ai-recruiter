// The small windows: the question popup, the coach, and the hidden page that turns a resume into a PDF.
const { BrowserWindow, screen, session } = require('electron');
const path = require('node:path');
const web = f => path.join(__dirname, 'web', f);

function guard(win) { win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault()); return win; }
const prefs = () => ({ preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false });

function popup(icon) {
  const { workArea: a } = screen.getPrimaryDisplay(), w = 420, h = 340;
  const win = guard(new BrowserWindow({ width: w, height: h, x: a.x + a.width - w - 18, y: a.y + a.height - h - 18, icon, title: 'Alo has a question', show: false, frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, backgroundColor: '#ffffff', roundedCorners: true, webPreferences: prefs() }));
  win.loadFile(web('popup.html')); return win;
}
function coach(icon) {
  // Wide and at the top in the middle, right under the camera: the eyes stay close to the interviewer.
  const { workArea: a } = screen.getPrimaryDisplay(), w = Math.min(860, a.width - 40), h = 320;
  const win = guard(new BrowserWindow({ width: w, height: h, x: Math.round(a.x + (a.width - w) / 2), y: a.y + 8, minWidth: 420, minHeight: 220, icon, title: 'Teleprompter', show: false, alwaysOnTop: true, backgroundColor: '#101820', webPreferences: { ...prefs(), partition: 'coach' } }));
  win.setMenuBarVisibility(false); win.loadFile(web('coach.html')); return win;
}
// The microphone is allowed for the app's own pages only. The computer's sound (the interviewer) is only
// handed to the coach window, and only while a session with consent runs.
function sound({ mainSession, consented }) {
  const own = (wc, perm, details) => perm === 'media' && /^file:/.test(wc?.getURL() || '') && !(details?.mediaTypes || []).includes('video');
  const allow = (ses, extra = () => false) => { ses.setPermissionRequestHandler((wc, perm, done, details) => done(own(wc, perm, details) || extra(wc, perm))); ses.setPermissionCheckHandler((wc, perm) => perm === 'media' || (extra(wc, perm))); };
  allow(mainSession); const ses = session.fromPartition('coach'); allow(ses, (_wc, perm) => perm === 'display-capture' && consented());
  ses.setDisplayMediaRequestHandler((request, done) => { if (!consented()) return done({}); require('electron').desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).then(s => done(s.length ? { video: s[0], audio: 'loopback' } : {}), () => done({})); void request; });
}
async function pdf(html) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, contextIsolation: true, partition: 'pdf' } });
  try { await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)); return await win.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, preferCSSPageSize: true, generateTaggedPDF: true }); } finally { win.destroy(); }
}
// Shows a window above the others without taking the keyboard. Windows can forget "always on top" for a
// window that was hidden, so it is set again every time.
function raise(win) { win.setAlwaysOnTop(true); win.showInactive(); win.moveTop(); }
module.exports = { popup, coach, sound, pdf, raise };
