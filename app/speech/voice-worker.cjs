// Runs the voice engine in a process of its own: voice-worker.cjs <folder> <threads>. Gets sentences, sends sound.
const fs = require('node:fs');
const path = require('node:path');
const { sounds, dictionary } = require('./aloud');
const [home, threads] = process.argv.slice(2), at = f => path.join(home, f), words = {};
let engine, tts;
process.on('message', m => {
  try {
    engine ||= require(at('engine/sherpa-onnx.node'));
    tts ||= engine.createOfflineTts({ model: { kokoro: { model: at('model.onnx'), voices: at('voices.bin'), tokens: at('tokens.txt'), lexicon: at('lexicon-us-en.txt') }, numThreads: Number(threads) || 2, debug: false, provider: 'cpu' }, maxNumSentences: 1 });
    const from = m.british ? 'gb' : 'us', lex = words[from] ||= dictionary(fs.readFileSync(at(`lexicon-${from}-en.txt`), 'utf8')), lines = sounds(m.text, lex); if (!lines.length) throw new Error('There is nothing to say.');
    const r = engine.offlineTtsGenerateWithConfig(tts, { text: m.text, enableExternalBuffer: false, generationConfig: { sid: m.voice, speed: m.speed || 1, phonemeCodepoints: lines.map(l => [...l].map(c => c.codePointAt(0))) } });
    process.send({ id: m.id, rate: r.sampleRate, samples: new Float32Array(r.samples) });
  } catch (e) { process.send({ id: m.id, error: String(e?.message || e) }); }
});
process.on('disconnect', () => process.exit(0));
