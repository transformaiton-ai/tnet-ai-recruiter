/* Sound in, text out. Records 16 kHz mono, cuts it at pauses, and hands WAV pieces to the speech engine on this computer. */
const RATE = 16000;
function wav(parts) {
  const n = parts.reduce((s, p) => s + p.length, 0), b = new ArrayBuffer(44 + n * 2), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
  let o = 44; for (const p of parts) for (const x of p) { v.setInt16(o, Math.max(-1, Math.min(1, x)) * 32767, true); o += 2; } return b;
}
// onPiece(wav) is called at each pause (live use), or once at the end (record use, live: false).
class Ear {
  constructor({ stream, live = false, onPiece, onLevel = () => {} }) {
    this.stream = stream; this.live = live; this.onPiece = onPiece; this.parts = []; this.quiet = 0; this.voiced = 0; this.floor = 0.006;
    this.ctx = new AudioContext({ sampleRate: RATE }); this.src = this.ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())); this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    this.node.onaudioprocess = e => {
      if (this.held) return;
      const x = new Float32Array(e.inputBuffer.getChannelData(0)); let sum = 0; for (const s of x) sum += s * s; const level = Math.sqrt(sum / x.length), talk = level > Math.max(0.008, this.floor * 2.5); if (!talk) this.floor = this.floor * 0.95 + level * 0.05; onLevel(Math.min(1, level * 8));
      if (!this.live) { this.parts.push(x); this.voiced += talk ? 1 : 0; if (this.parts.length * 4096 > RATE * 300) this.stop(); return; }
      if (talk) { this.voiced++; this.quiet = 0; } else this.quiet++;
      this.parts.push(x); if (!this.voiced && this.parts.length > 2) this.parts.shift(); // keeps half a second before the first word
      const secs = this.parts.length * 4096 / RATE; if (this.voiced && ((this.quiet >= 3 && secs > 1) || secs > 12)) this.flush();
    };
    this.src.connect(this.node); this.node.connect(this.ctx.destination);
  }
  // While Alo speaks in the test, his own words must not count as the user's.
  hold(on) { this.held = on; this.parts = []; this.voiced = 0; this.quiet = 0; }
  flush() { const p = this.parts, v = this.voiced; this.parts = []; this.voiced = 0; this.quiet = 0; if (v >= 1 && p.length) this.onPiece(wav(p)); else if (!this.live) this.onPiece(null); }
  stop() { if (this.done) return; this.done = true; this.node.disconnect(); this.src.disconnect(); this.stream.getTracks().forEach(t => t.stop()); this.flush(); this.ctx.close(); }
}
const myVoice = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
// The computer's sound. The main program only allows it in the coach window while a session with consent runs.
async function theirVoice() { const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }); s.getVideoTracks().forEach(t => t.stop()); if (!s.getAudioTracks().length) throw new Error('This computer did not share its sound.'); return s; }
