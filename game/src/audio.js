// Synthesised WebAudio sounds for Moontrick: card swishes, a bid chime,
// trick bells and the win/loss stingers. No audio files, no network.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export const isMuted = () => muted;

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, { type = 'sine', dur = 0.18, gain = 0.12, delay = 0, slide = null } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function swish({ dur = 0.14, gain = 0.07, delay = 0 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(900, t0);
  filter.frequency.exponentialRampToValueAtTime(2400, t0 + dur);
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export const sounds = {
  deal() { swish({ dur: 0.1, gain: 0.05 }); },
  play() { swish({ dur: 0.16, gain: 0.09 }); tone(320, { type: 'triangle', dur: 0.1, gain: 0.05 }); },
  select() { tone(660, { type: 'triangle', dur: 0.07, gain: 0.05 }); },
  illegal() { tone(180, { type: 'square', dur: 0.12, gain: 0.045 }); },
  bid() { tone(523.25, { dur: 0.22, gain: 0.1 }); tone(783.99, { dur: 0.3, gain: 0.1, delay: 0.09 }); },
  trickWin() { tone(880, { dur: 0.2, gain: 0.1 }); tone(1174.66, { dur: 0.34, gain: 0.1, delay: 0.08 }); },
  trickLose() { tone(392, { type: 'triangle', dur: 0.24, gain: 0.09 }); tone(311, { type: 'triangle', dur: 0.34, gain: 0.09, delay: 0.1 }); },
  eclipse() { tone(1046.5, { dur: 0.5, gain: 0.11, slide: 261.6 }); swish({ dur: 0.4, gain: 0.06 }); },
  wild() { [659.25, 987.77, 1318.5].forEach((f, i) => tone(f, { dur: 0.26, gain: 0.09, delay: i * 0.07 })); },
  focus() { tone(1567.98, { dur: 0.16, gain: 0.07 }); },
  roundEnd() { [523.25, 659.25, 783.99].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.3, gain: 0.09, delay: i * 0.11 })); },
  win() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, { dur: 0.45, gain: 0.11, delay: i * 0.13 })); },
  lose() { [440, 415.3, 349.23, 261.63].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.5, gain: 0.1, delay: i * 0.17 })); },
};
