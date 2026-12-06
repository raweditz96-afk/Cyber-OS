import { dom, state, clearActiveMinigame } from "../core/state.js";
import { beep, sfx } from "../core/audio.js";
import { print } from "../terminal/terminal.js";
import { addPenalty } from "../core/trace.js";
import { unlockBadge } from "../rewards/rewards.js";

export function launchHexMinigame(onSuccess) {
  clearActiveMinigame();
  const pool = ["1C", "55", "BD", "E9", "7A", "FF", "3D", "90", "A4", "C2", "0F", "88"];
  const gridCodes = Array.from({ length: 16 }, () => pool[Math.floor(Math.random() * pool.length)]);

  const indices = [];
  while (indices.length < 3) {
    const r = Math.floor(Math.random() * 16);
    if (!indices.includes(r)) indices.push(r);
  }
  const targetSeq = indices.map(idx => gridCodes[idx]);
  let step = 0;
  let timeLeft = 14;
  let misses = 0;
  const startTime = Date.now();

  const box = document.createElement("div");
  box.className = "mini-box";
  box.innerHTML = `
    <div class="mini-header">
      <div class="hex-seq">MATCH: ${targetSeq.map((c, i) => `<span id="hseq_${i}">${c}</span>`).join("")}</div>
      <strong id="hexTimer">${timeLeft}s</strong>
    </div>
    <div class="hex-grid"></div>
  `;
  const gridEl = box.querySelector(".hex-grid");
  const timerEl = box.querySelector("#hexTimer");

  const timerId = setInterval(() => {
    timeLeft--;
    timerEl.textContent = timeLeft + "s";
    if (timeLeft <= 0) {
      clearActiveMinigame();
      timerEl.textContent = "TIMEOUT";
      sfx.err();
      addPenalty(25);
      print("Hex breach timed out! Run 'breach' to retry.", "error-line");
    }
  }, 1000);

  state.activeMiniCleanup = () => clearInterval(timerId);

  gridCodes.forEach(code => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "hex-cell";
    cell.textContent = code;
    cell.addEventListener("click", () => {
      if (!state.activeMiniCleanup) return;
      if (code === targetSeq[step]) {
        sfx.tap();
        cell.classList.add("used");
        const badge = box.querySelector(`#hseq_${step}`);
        if (badge) badge.classList.add("matched");
        step++;
        if (step >= targetSeq.length) {
          clearActiveMinigame();
          timerEl.textContent = "CRACKED";
          if (misses === 0 && Date.now() - startTime < 6000) unlockBadge("hex_surgeon");
          print("HEX MATRIX BYPASSED!", "success-line");
          onSuccess();
        }
      } else {
        misses++;
        sfx.err();
        cell.classList.add("bad");
        setTimeout(() => cell.classList.remove("bad"), 300);
        addPenalty(15);
        print("Wrong hex byte! (+trace)", "error-line", true);
      }
    });
    gridEl.appendChild(cell);
  });

  dom.terminal.appendChild(box);
  dom.terminal.scrollTop = dom.terminal.scrollHeight;
}

export function launchTunerMinigame(onSuccess) {
  clearActiveMinigame();
  const targetFreq = Math.floor(Math.random() * 61) + 20;
  let currentFreq = 50;
  let attempts = 0;

  const box = document.createElement("div");
  box.className = "mini-box";
  box.innerHTML = `
    <div class="mini-header">
      <span>CARRIER FREQUENCY TUNER (ALIGN WAVES)</span>
      <strong id="syncLabel">SYNC: 0%</strong>
    </div>
    <canvas class="tuner-canvas" width="360" height="70"></canvas>
    <div class="tuner-controls">
      <button type="button" class="tuner-btn" id="freqDown">-</button>
      <input type="range" id="freqSlider" min="10" max="90" value="${currentFreq}">
      <button type="button" class="tuner-btn" id="freqUp">+</button>
      <button type="button" class="tuner-btn lock" id="freqLock">LOCK</button>
    </div>
  `;

  const canvas = box.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const slider = box.querySelector("#freqSlider");
  const syncLabel = box.querySelector("#syncLabel");
  let phase = 0;
  let animId = null;
  let lastWavePaint = 0;

  function renderWave(timestamp = 0) {
    if (document.hidden || timestamp - lastWavePaint < 33) {
      animId = requestAnimationFrame(renderWave);
      return;
    }
    lastWavePaint = timestamp;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#04080e";
    ctx.fillRect(0, 0, w, h);

    const diff = Math.abs(targetFreq - currentFreq);
    const sync = Math.max(0, Math.round(100 - diff * 2.5));
    syncLabel.textContent = `SYNC: ${sync}%`;
    syncLabel.style.color = diff <= 3 ? "#8cffc1" : "#ff365b";

    ctx.strokeStyle = "rgba(255, 197, 107, 0.7)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
      const y = h / 2 + Math.sin((x * 0.04) * (targetFreq / 40) + phase) * 22;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = diff <= 3 ? "#8cffc1" : "#ff365b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
      const y = h / 2 + Math.sin((x * 0.04) * (currentFreq / 40) + phase) * 22;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();

    phase += 0.08;
    animId = requestAnimationFrame(renderWave);
  }
  animId = requestAnimationFrame(renderWave);

  state.activeMiniCleanup = () => {
    if (animId) cancelAnimationFrame(animId);
  };

  function updateFreq(val) {
    currentFreq = Math.max(10, Math.min(90, Number(val)));
    slider.value = currentFreq;
    const diff = Math.abs(targetFreq - currentFreq);
    beep(300 + (90 - diff) * 6, 0.03, "sine", 0.03);
  }

  slider.addEventListener("input", () => updateFreq(slider.value));
  box.querySelector("#freqDown").addEventListener("click", () => updateFreq(currentFreq - 1));
  box.querySelector("#freqUp").addEventListener("click", () => updateFreq(currentFreq + 1));

  box.querySelector("#freqLock").addEventListener("click", () => {
    if (!state.activeMiniCleanup) return;
    attempts++;
    const diff = Math.abs(targetFreq - currentFreq);
    if (diff <= 3) {
      clearActiveMinigame();
      syncLabel.textContent = "LOCKED";
      if (attempts === 1) unlockBadge("freq_master");
      print("CARRIER SIGNAL LOCKED!", "success-line");
      onSuccess();
    } else {
      sfx.err();
      addPenalty(15);
      print(`Signal misaligned (off by ${diff} Hz). Align waves to >=92% sync!`, "error-line", true);
    }
  });

  dom.terminal.appendChild(box);
  dom.terminal.scrollTop = dom.terminal.scrollHeight;
}
