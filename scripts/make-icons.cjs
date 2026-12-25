// Draws the app and tray icons. Run with the shared TNet runtime:
//   ~/.transformaiton/runtime/electron-v45.6.0-win32-x64/electron.exe scripts/make-icons.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const out = path.join(__dirname, '..', 'app', 'build');
// A briefcase with a check: hired. The tray version drops the frame so it stays clear at 16 pixels.
const art = (size, tray) => { const body = tray ? '#2f8fca' : '#fff', check = tray ? '#fff' : '#1a6fa8'; return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9def7"/><stop offset="1" stop-color="#57b2e4"/></linearGradient></defs>${tray ? '' : '<rect width="64" height="64" rx="15" fill="url(#g)"/>'}
<g transform="${tray ? 'translate(-9.6 -10.6) scale(1.3)' : ''}"><path d="M24 22v-4a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v4" fill="none" stroke="${body}" stroke-width="4.6"/><rect x="11" y="21" width="42" height="30" rx="6.5" fill="${body}"/><path d="m23 36 6.5 6.5L42 30" fill="none" stroke="${check}" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`; };
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ size, png }, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = size % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(at, o + 12); at += png.length; });
  return Buffer.concat([head, ...images.map(i => i.png)]);
}
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('data:text/html,<p>');
  const draw = async (size, tray) => ({ size, png: Buffer.from((await w.webContents.executeJavaScript(`new Promise((ok,no)=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=c.height=${size};c.getContext('2d').drawImage(i,0,0);ok(c.toDataURL('image/png'))};i.onerror=()=>no(Error('svg'));i.src='data:image/svg+xml;base64,'+btoa(${JSON.stringify(art(size, tray))})})`)).split(',')[1], 'base64') });
  const all = async (sizes, tray) => { const r = []; for (const s of sizes) r.push(await draw(s, tray)); return r; };
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'icon.png'), (await draw(512)).png);
  fs.writeFileSync(path.join(out, 'icon.ico'), ico(await all([16, 24, 32, 48, 64, 256])));
  fs.writeFileSync(path.join(out, 'tray.png'), (await draw(64, true)).png);
  fs.writeFileSync(path.join(out, 'tray.ico'), ico(await all([16, 20, 24, 32, 48], true)));
  app.exit(0);
}).catch(e => { console.error(e); app.exit(1); });
