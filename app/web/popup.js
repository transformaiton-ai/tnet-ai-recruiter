/* The question window. One question at a time, always on top. */
const $ = s => document.querySelector(s), { call, on } = window.recruiter; let q = null;
function show(x) {
  if (!x || x.id === q?.id) return; q = x; $('#about').textContent = x.job_title ? `For ${x.job_title} at ${x.company}` : 'For a reply to a recruiter'; $('#question').textContent = x.question; $('#error').textContent = ''; $('#once').checked = false;
  const box = $('#answer'), choices = x.options || (x.field_type === 'yesno' ? ['Yes', 'No'] : null); box.replaceChildren(); $('#send').hidden = false;
  if (choices && choices.length <= 5) { $('#send').hidden = true; const d = document.createElement('div'); d.className = 'picks'; for (const c of choices) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = c; b.onclick = () => send(c); d.append(b); } box.append(d); return; }
  const el = document.createElement(choices ? 'select' : x.field_type === 'number' ? 'input' : 'textarea'); el.id = 'value'; el.setAttribute('aria-labelledby', 'question'); if (choices) for (const c of ['', ...choices]) { const o = document.createElement('option'); o.textContent = c; el.append(o); } else if (x.field_type !== 'number') el.rows = 3; box.append(el);
}
async function send(v) { try { $('#send').disabled = true; const id = q.id; await call('popup:answer', id, v, $('#once').checked ? 'job' : 'all'); if (q.id === id) q = null; const next = await call('popup:get'); if (next) show(next); } catch (e) { $('#error').textContent = e.message; } finally { $('#send').disabled = false; } }
$('#form').onsubmit = e => { e.preventDefault(); send($('#value')?.value || ''); }; $('#later').onclick = $('#skip').onclick = () => { q = null; call('popup:later'); };
on('question', show); call('popup:get').then(show);
