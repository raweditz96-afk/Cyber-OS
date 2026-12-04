import { state } from "./state.js";

let audioCtx = null;

export function beep(freq = 600, duration = 0.05, type = "sine", gainVal = 0.05) {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch {}
}

export const sfx = {
  ok: () => {
    beep(520, 0.08, "triangle", 0.07);
    setTimeout(() => beep(780, 0.14, "triangle", 0.07), 80);
  },
  err: () => beep(150, 0.2, "sawtooth", 0.06),
  scan: () => [320, 440, 580, 740].forEach((f, i) => setTimeout(() => beep(f, 0.06, "sine", 0.04), i * 60)),
  sonar: () => {
    beep(880, 0.06, "sine", 0.06);
    setTimeout(() => beep(1180, 0.09, "sine", 0.05), 65);
  },
  warn: () => beep(240, 0.09, "square", 0.04),
  tap: () => beep(700, 0.04, "sine", 0.05),
  msg: () => {
    beep(640, 0.05, "sine", 0.05);
    setTimeout(() => beep(880, 0.07, "sine", 0.05), 70);
  }
};
