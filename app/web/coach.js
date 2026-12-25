/* The teleprompter: listens, sends pieces of sound to the speech engine on this computer, shows short cues. */
const $ = s => document.querySelector(s), { call, on } = window.recruiter; let frozen = false, mode = 'notes', started = Date.now(); const ears = [];
function draw(v) {
  if (!v?.running) return; mode = v.mode; started = Date.parse(v.startedAt); $('#mode').textContent = mode === 'coach' ? 'Teleprompter' : 'Notes'; $('#help').hidden = $('#freeze').hidden = mode !== 'coach'; $('#said').textContent = v.lines.slice(-2).map(l => `${l.who === 'you' ? 'You' : 'Interviewer'}: ${l.text.slice(-160)}`).join('\n');
  if (frozen) return; const c = v.cue; $('#question').textContent = c ? c.question : ''; $('#lines').replaceChildren(...(c?.lines || []).map(t => Object.assign(document.createElement('li'), { textContent: t }))); $('#status').textContent = c ? (c.lines.length ? '' : 'Thinking…') : mode === 'coach' ? 'Listening. When they ask you something, what to say shows up here.' : 'Writing down what you say. Only your own voice.';
}
// The size of the text, kept while the app runs.
let size = Number(localStorage.getItem('size')) || 28; const setSize = n => { size = Math.max(18, Math.min(52, n)); localStorage.setItem('size', size); document.body.style.setProperty('--cue', size + 'px'); }; setSize(size); $('#smaller').onclick = () => setSize(size - 3); $('#bigger').onclick = () => setSize(size + 3);
const freeze = () => { frozen = !frozen; $('#freeze').setAttribute('aria-pressed', String(frozen)); $('#freeze').textContent = frozen ? 'Go on' : 'Hold'; if (!frozen) call('coach:view').then(draw); };
function listen(who, stream) { const el = $('#' + who); ears.push(new Ear({ stream, live: true, onLevel: l => { el.style.height = Math.round(4 + l * 18) + 'px'; }, onPiece: async w => { if (!w) return; try { const t = await call('speech:text', w); if (t) await call('coach:heard', who, t); } catch (e) { $('#status').textContent = e.message; } } })); }
async function start() {
  const v = await call('coach:view'); draw(v); $('#keys').textContent = mode === 'coach' ? `${v.keys.hide} hides or shows this window, ${v.keys.freeze} holds a cue, ${v.keys.help} asks for help.` : `${v.keys.hide} hides or shows this window.`;
  try { listen('you', await myVoice()); } catch (e) { $('#status').textContent = 'The microphone did not start. Allow it in your computer’s privacy settings. ' + e.message; }
  if (mode === 'coach') try { listen('them', await theirVoice()); } catch (e) { $('#status').textContent = 'I can’t hear the computer’s sound, so there will be no cues. ' + e.message; } else $('#them').hidden = true;
}
$('#stop').onclick = async () => { ears.forEach(e => e.stop()); await new Promise(r => setTimeout(r, 900)); call('coach:stop'); }; $('#freeze').onclick = freeze; $('#hide').onclick = () => call('coach:hide'); $('#help').onclick = () => call('coach:help');
on('coach', (kind, v) => { if (kind === 'freeze') return freeze(); if (kind === 'problem') { $('#status').textContent = v; return; } draw(v); });
setInterval(() => { const s = Math.floor((Date.now() - started) / 1000); $('#clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 1000);
start().catch(e => { $('#status').textContent = e.message; });
