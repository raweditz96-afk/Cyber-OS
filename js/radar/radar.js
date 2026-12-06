import { dom, state, save } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { print } from "../terminal/terminal.js";
import { addPenalty } from "../core/trace.js";
import { unlockBadge } from "../rewards/rewards.js";
import { switchTab, hudHooks } from "../ui/hud.js";

let radarAngle = 0;
let radarLastPaint = 0;
let radarFrameId = 0;
let logicalW = 440;
let logicalH = 220;
let currentDpr = 1;
let radarVisible = false;

function getScopeMetrics() {
  const cx = logicalW / 2;
  const cy = logicalH / 2;
  const maxR = Math.max(36, Math.min(cx - 32, cy - 16));
  return { cx, cy, maxR };
}

function isRadarVisible() {
  if (document.hidden || !dom.radarCanvas) return false;
  const pane = document.getElementById("paneRadar");
  if (pane && window.getComputedStyle(pane).display === "none") return false;
  const rect = dom.radarCanvas.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function resizeRadarCanvas() {
  if (!dom.radarCanvas) return false;
  const rect = dom.radarCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  const nextW = Math.round(rect.width);
  const nextH = Math.round(rect.height);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(nextW * dpr);
  const targetH = Math.round(nextH * dpr);

  if (dom.radarCanvas.width !== targetW || dom.radarCanvas.height !== targetH) {
    const prevW = logicalW || nextW;
    const prevH = logicalH || nextH;
    dom.radarCanvas.width = targetW;
    dom.radarCanvas.height = targetH;
    logicalW = nextW;
    logicalH = nextH;
    currentDpr = dpr;

    const rg = state.radarGame;
    rg.reticleX = Math.max(14, Math.min(logicalW - 14, (rg.reticleX / prevW) * logicalW));
    rg.reticleY = Math.max(14, Math.min(logicalH - 14, (rg.reticleY / prevH) * logicalH));
  } else {
    logicalW = nextW;
    logicalH = nextH;
    currentDpr = dpr;
  }
  return true;
}

export function triggerRadarBanner(text, durationMs = 1800) {
  state.radarGame.statusBanner = text;
  state.radarGame.statusBannerUntil = performance.now() + durationMs;
}

function getRadarBlipCoords() {
  const { cx, cy, maxR } = getScopeMetrics();
  const rg = state.radarGame;
  const distPx = rg.blipDistFrac * maxR;
  return {
    cx,
    cy,
    maxR,
    bx: cx + Math.cos(rg.blipAngle) * distPx,
    by: cy + Math.sin(rg.blipAngle) * distPx
  };
}

function updateRadarHudText(force = false) {
  const rg = state.radarGame;
  if (!rg.active || !dom.radarTelemetry) return;
  const { bx, by, maxR } = getRadarBlipCoords();
  const dist = Math.hypot(rg.reticleX - bx, rg.reticleY - by);
  const aligned = dist <= 26;
  const az = Math.round(((rg.blipAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * (180 / Math.PI));
  const rng = Math.round(rg.blipDistFrac * maxR * 1.4);

  if (aligned !== rg.lastAligned) {
    rg.lastAligned = aligned;
    if (dom.radarBox) dom.radarBox.classList.toggle("target-aligned", aligned);
    if (dom.radarHudBar) dom.radarHudBar.classList.toggle("aligned", aligned);
  }

  const nextText = aligned
    ? `TARGET LOCKED // AZ:${String(az).padStart(3, "0")}° RNG:${rng}KM — TAP LOCK (${rg.locks}/${rg.targetLocks})`
    : `AIM RETICLE // AZ:${String(az).padStart(3, "0")}° RNG:${rng}KM // LOCKS: ${rg.locks}/${rg.targetLocks}`;

  if (force || nextText !== rg.lastHudText) {
    rg.lastHudText = nextText;
    dom.radarTelemetry.textContent = nextText;
  }
}

export function startRadarGame(onComplete, restoreData = null) {
  const rg = state.radarGame;
  const restored = restoreData && typeof restoreData === "object" && Number.isInteger(restoreData.locks);

  rg.active = true;
  rg.targetLocks = restored && restoreData.targetLocks > 0 ? restoreData.targetLocks : 3;
  rg.locks = restored ? Math.max(0, Math.min(rg.targetLocks - 1, restoreData.locks)) : 0;
  rg.misses = restored && restoreData.misses >= 0 ? restoreData.misses : 0;
  rg.blipAngle = restored && Number.isFinite(restoreData.blipAngle) ? restoreData.blipAngle : Math.random() * Math.PI * 2;
  rg.blipBaseDistFrac = restored && Number.isFinite(restoreData.blipBaseDistFrac)
    ? restoreData.blipBaseDistFrac
    : 0.42 + Math.random() * 0.36;
  rg.blipDistFrac = rg.blipBaseDistFrac;
  rg.blipSpeed = restored && Number.isFinite(restoreData.blipSpeed) ? restoreData.blipSpeed : 0.021;
  rg.blipDir = restored ? (restoreData.blipDir === -1 ? -1 : 1) : (Math.random() > 0.5 ? 1 : -1);
  rg.trail = [];
  rg.lockedPins = restored && Array.isArray(restoreData.lockedPins)
    ? restoreData.lockedPins.map(p => ({ angle: p.angle, distFrac: p.distFrac, num: p.num }))
    : [];
  rg.lockFlashUntil = 0;
  rg.pingFlashUntil = 0;
  rg.lastHudText = "";
  rg.lastAligned = false;
  rg.onComplete = onComplete;
  state.savedRadarProgress = null;

  triggerRadarBanner(
    restored && rg.locks > 0
      ? `TRIANGULATION RESUMED // LOCKS ${rg.locks}/${rg.targetLocks}`
      : "OBJECTIVE DETECTED // ROGUE_SAT",
    2400
  );

  if (dom.radarBox) {
    dom.radarBox.classList.add("game-active");
    dom.radarBox.classList.remove("target-aligned", "lock-flash");
  }
  if (dom.radarHudBar) {
    dom.radarHudBar.classList.add("active");
    dom.radarHudBar.classList.remove("aligned");
  }
  if (dom.btnRadarLock) {
    dom.btnRadarLock.disabled = false;
    dom.btnRadarLock.textContent = `LOCK BLIP (${rg.locks}/${rg.targetLocks})`;
  }
  if (dom.radarDot) {
    dom.radarDot.classList.add("show", "radar-alert");
  }

  switchTab("radar");
  resizeRadarCanvas();
  rg.reticleX = logicalW / 2;
  rg.reticleY = logicalH / 2;
  updateRadarHudText(true);
  save();
  syncRadarVisibility();
}

export function stopRadarGame(wasCompleted = false) {
  const rg = state.radarGame;
  rg.active = false;
  rg.onComplete = null;
  rg.trail = [];
  rg.lastHudText = "";
  rg.lastAligned = false;
  state.savedRadarProgress = null;

  if (wasCompleted) {
    rg.completedFlashUntil = performance.now() + 2600;
    triggerRadarBanner("OBJECTIVE CLEARED // VECTOR SECURED", 2600);
  } else {
    rg.lockedPins = [];
    rg.statusBanner = "";
    rg.statusBannerUntil = 0;
  }

  if (dom.radarBox) {
    dom.radarBox.classList.remove("game-active", "target-aligned", "lock-flash");
  }
  if (dom.radarHudBar) {
    dom.radarHudBar.classList.remove("active", "aligned");
  }
  if (dom.btnRadarLock) {
    dom.btnRadarLock.disabled = true;
    dom.btnRadarLock.textContent = wasCompleted ? "VECTOR LOCKED" : "LOCK BLIP (0/3)";
  }
  if (dom.radarTelemetry) {
    dom.radarTelemetry.textContent = wasCompleted
      ? "TRIANGULATION COMPLETE // OBJECTIVE CLEARED"
      : "SWEEP: ACTIVE // NO ROGUE VECTOR";
  }
  if (dom.radarDot) {
    dom.radarDot.classList.remove("show", "radar-alert");
  }
  save();
}

export function attemptRadarLock() {
  const rg = state.radarGame;
  if (!rg.active) {
    print("No active orbital radar target. Accept a Radar contract or run 'track'.", "warn-line");
    return;
  }
  const { bx, by } = getRadarBlipCoords();
  const dist = Math.hypot(rg.reticleX - bx, rg.reticleY - by);

  if (dist <= 26) {
    rg.locks++;
    rg.lockedPins.push({ angle: rg.blipAngle, distFrac: rg.blipDistFrac, num: rg.locks });
    rg.lockFlashUntil = performance.now() + 550;
    if (dom.radarBox) {
      dom.radarBox.classList.add("lock-flash");
      window.setTimeout(() => dom.radarBox && dom.radarBox.classList.remove("lock-flash"), 380);
    }
    sfx.sonar();
    if (dom.btnRadarLock) dom.btnRadarLock.textContent = `LOCK BLIP (${rg.locks}/${rg.targetLocks})`;
    triggerRadarBanner(`VECTOR LOCK [${rg.locks}/${rg.targetLocks}] CONFIRMED`, 1500);
    print(`RADAR LOCK [${rg.locks}/${rg.targetLocks}] ACQUIRED!`, "success-line", true);

    if (rg.locks >= rg.targetLocks) {
      const doneCb = rg.onComplete;
      const perfect = rg.misses === 0;
      state.scenario.radarTracked = true;
      stopRadarGame(true);
      if (perfect) unlockBadge("radar_ace");
      switchTab("terminal");
      print("ORBITAL TRIANGULATION COMPLETE! Target coordinates locked.", "success-line");
      if (typeof doneCb === "function") doneCb();
    } else {
      rg.blipAngle += (Math.PI * 0.72) * rg.blipDir;
      rg.blipBaseDistFrac = 0.36 + Math.random() * 0.44;
      rg.blipDistFrac = rg.blipBaseDistFrac;
      rg.blipSpeed += 0.007;
      rg.blipDir *= -1;
      rg.trail = [];
      updateRadarHudText(true);
      save();
    }
  } else {
    rg.misses++;
    sfx.err();
    addPenalty(10);
    triggerRadarBanner("MISALIGNMENT // RE-ACQUIRE BLIP", 1200);
    print(`Target off-center (${Math.round(dist)}px)! Tap directly on the crimson blip first. (+trace)`, "error-line", true);
    save();
  }
}

function drawSweepTrail(ctx, cx, cy, radius, angle, spread, slices, isAlert) {
  const step = spread / slices;
  for (let i = 0; i < slices; i++) {
    const a1 = angle - i * step;
    const a0 = a1 - step;
    const ratio = 1 - i / slices;
    const alpha = (isAlert ? 0.24 : 0.18) * ratio * ratio;
    ctx.fillStyle = `rgba(255, 54, 91, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, a0, a1);
    ctx.closePath();
    ctx.fill();
  }

  const lx = cx + Math.cos(angle) * radius;
  const ly = cy + Math.sin(angle) * radius;
  ctx.strokeStyle = isAlert ? "rgba(255, 85, 117, 0.92)" : "rgba(255, 54, 91, 0.78)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(lx, ly);
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 54, 91, 0.28)";
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ff5575";
  ctx.beginPath();
  ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1;
}

function drawTacticalScopeBase(ctx, w, h, cx, cy, maxR) {
  ctx.fillStyle = "#050307";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(255, 54, 91, 0.065)";
  ctx.lineWidth = 1;
  for (let x = 22; x < w; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 22; y < h; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const rings = [
    { frac: 0.34, label: "R25" },
    { frac: 0.67, label: "R50" },
    { frac: 1.0, label: "R75" }
  ];
  ctx.font = "8px monospace";
  rings.forEach(r => {
    const rad = maxR * r.frac;
    ctx.strokeStyle = r.frac === 1 ? "rgba(255, 54, 91, 0.34)" : "rgba(255, 54, 91, 0.18)";
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(215, 122, 144, 0.55)";
    ctx.fillText(r.label, cx + 4, cy - rad + 9);
  });

  ctx.strokeStyle = "rgba(255, 54, 91, 0.15)";
  ctx.beginPath();
  ctx.moveTo(cx - maxR - 6, cy);
  ctx.lineTo(cx + maxR + 6, cy);
  ctx.moveTo(cx, cy - maxR - 6);
  ctx.lineTo(cx, cy + maxR + 6);
  ctx.stroke();

  for (let deg = 0; deg < 360; deg += 15) {
    const a = (deg * Math.PI) / 180;
    const major = deg % 45 === 0;
    const rIn = maxR - (major ? 5 : 2.5);
    const rOut = maxR + 1;
    ctx.strokeStyle = major ? "rgba(255, 85, 117, 0.48)" : "rgba(255, 54, 91, 0.22)";
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
    ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(255, 145, 165, 0.65)";
  ctx.font = "8px monospace";
  ctx.fillText("000°", cx - 10, cy - maxR - 4);
  ctx.fillText("180°", cx - 10, cy + maxR + 10);
  ctx.fillText("090°", cx + maxR + 5, cy + 3);
  ctx.fillText("270°", cx - maxR - 25, cy + 3);
}

function drawRadar(timestamp = 0) {
  radarFrameId = 0;
  if (!radarVisible || document.hidden || !dom.radarCanvas) return;
  radarFrameId = window.requestAnimationFrame(drawRadar);

  const elapsed = timestamp - radarLastPaint;
  if (elapsed < 28) return;
  const dtScale = radarLastPaint ? Math.min(2.2, elapsed / 33.33) : 1;
  radarLastPaint = timestamp;

  const ctx = dom.radarCanvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);

  const w = logicalW;
  const h = logicalH;
  const { cx, cy, maxR } = getScopeMetrics();

  const crimson = "#ff365b";
  const crimsonSoft = "#ff7890";
  const green = "#8cffc1";
  const gold = "#ffc56b";
  const rg = state.radarGame;

  drawTacticalScopeBase(ctx, w, h, cx, cy, maxR);

  const sweepSpeed = (rg.active ? 0.048 : 0.032) * dtScale;
  radarAngle = (radarAngle + sweepSpeed) % (Math.PI * 2);

  if (rg.active) {
    drawSweepTrail(ctx, cx, cy, maxR, radarAngle, 0.85, 9, true);

    rg.blipAngle = (rg.blipAngle + rg.blipSpeed * rg.blipDir * dtScale) % (Math.PI * 2);
    const radialDriftFrac = Math.sin(timestamp * 0.0024) * 0.06;
    rg.blipDistFrac = Math.max(0.24, Math.min(0.88, rg.blipBaseDistFrac + radialDriftFrac));
    const { bx, by } = getRadarBlipCoords();

    const lastPt = rg.trail[rg.trail.length - 1];
    if (!lastPt || Math.hypot(bx - lastPt.x, by - lastPt.y) >= 4) {
      rg.trail.push({ x: bx, y: by });
      if (rg.trail.length > 6) rg.trail.shift();
    }

    rg.trail.forEach((pt, idx) => {
      const tAlpha = ((idx + 1) / rg.trail.length) * 0.32;
      ctx.fillStyle = `rgba(255, 54, 91, ${tAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });

    rg.lockedPins.forEach(pin => {
      const px = cx + Math.cos(pin.angle) * (pin.distFrac * maxR);
      const py = cy + Math.sin(pin.angle) * (pin.distFrac * maxR);
      ctx.strokeStyle = "rgba(140, 255, 193, 0.75)";
      ctx.strokeRect(px - 5, py - 5, 10, 10);
      ctx.fillStyle = green;
      ctx.font = "8px monospace";
      ctx.fillText(`FIX-${pin.num}`, px + 8, py + 3);
    });

    const rawDiff = ((radarAngle - rg.blipAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const angularDiff = Math.min(rawDiff, Math.PI * 2 - rawDiff);
    if (angularDiff < 0.16 && timestamp > rg.pingFlashUntil - 200) {
      rg.pingFlashUntil = timestamp + 420;
    }
    const pingActive = timestamp < rg.pingFlashUntil;
    const pulsePhase = (timestamp * 0.005) % 1;

    const pulseRadius = 10 + pulsePhase * 14;
    const pulseAlpha = (1 - pulsePhase) * (pingActive ? 0.72 : 0.45);
    ctx.strokeStyle = `rgba(255, 54, 91, ${pulseAlpha.toFixed(3)})`;
    ctx.lineWidth = pingActive ? 1.6 : 1.1;
    ctx.beginPath();
    ctx.arc(bx, by, pulseRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = pingActive ? "#ffc56b" : "rgba(255, 120, 144, 0.85)";
    ctx.beginPath();
    ctx.arc(bx, by, 9, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = pingActive ? "#fff0f3" : crimson;
    ctx.beginPath();
    ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pingActive ? gold : "#ffdce4";
    ctx.font = "9px monospace";
    ctx.fillText(pingActive ? "ROGUE_SAT [ECHO]" : "ROGUE_SAT", bx + 12, by - 6);

    const dist = Math.hypot(rg.reticleX - bx, rg.reticleY - by);
    const lockedOn = dist <= 26;
    const lockBurst = timestamp < rg.lockFlashUntil;
    const retColor = lockBurst || lockedOn ? green : gold;

    if (lockBurst) {
      const burstProg = 1 - (rg.lockFlashUntil - timestamp) / 550;
      ctx.strokeStyle = `rgba(140, 255, 193, ${(1 - burstProg).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rg.reticleX, rg.reticleY, 16 + burstProg * 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (lockedOn) {
      ctx.strokeStyle = "rgba(140, 255, 193, 0.4)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(rg.reticleX, rg.reticleY);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = retColor;
    ctx.lineWidth = lockedOn ? 1.8 : 1.3;
    ctx.beginPath();
    ctx.arc(rg.reticleX, rg.reticleY, lockedOn ? 14 : 17, 0, Math.PI * 2);
    ctx.stroke();

    const rSpan = lockedOn ? 19 : 22;
    const rGap = lockedOn ? 8 : 11;
    ctx.beginPath();
    ctx.moveTo(rg.reticleX - rSpan, rg.reticleY);
    ctx.lineTo(rg.reticleX - rGap, rg.reticleY);
    ctx.moveTo(rg.reticleX + rGap, rg.reticleY);
    ctx.lineTo(rg.reticleX + rSpan, rg.reticleY);
    ctx.moveTo(rg.reticleX, rg.reticleY - rSpan);
    ctx.lineTo(rg.reticleX, rg.reticleY - rGap);
    ctx.moveTo(rg.reticleX, rg.reticleY + rGap);
    ctx.lineTo(rg.reticleX, rg.reticleY + rSpan);
    ctx.stroke();
    ctx.lineWidth = 1;

    if (lockedOn) {
      ctx.fillStyle = green;
      ctx.font = "8px monospace";
      ctx.fillText("LOCK_READY", rg.reticleX - 24, rg.reticleY + 28);
    }

    ctx.fillStyle = "#ff91a5";
    ctx.font = "9px monospace";
    ctx.fillText(`MODE: TRIANGULATE [${rg.locks}/${rg.targetLocks}]`, 8, 14);
    ctx.fillStyle = lockedOn ? green : "#9a7c86";
    ctx.fillText(lockedOn ? "SIG: LOCKED" : "SIG: TRACKING", w - 84, 14);

    if (timestamp < rg.statusBannerUntil && rg.statusBanner) {
      const bw = Math.min(244, w - 16);
      ctx.fillStyle = "rgba(16, 8, 12, 0.85)";
      ctx.fillRect(cx - bw / 2, h - 22, bw, 16);
      ctx.strokeStyle = lockedOn || lockBurst ? green : crimson;
      ctx.strokeRect(cx - bw / 2, h - 22, bw, 16);
      ctx.fillStyle = lockedOn || lockBurst ? green : "#ffdce4";
      ctx.font = "9px monospace";
      ctx.fillText(rg.statusBanner, cx - bw / 2 + 10, h - 11);
    }

    updateRadarHudText(false);
    return;
  }

  drawSweepTrail(ctx, cx, cy, maxR, radarAngle, 0.72, 8, state.trace >= 65);

  const nodes = [
    { x: cx - maxR * 0.68, y: cy, label: state.agentAlias.slice(0, 8), active: true, color: green },
    { x: cx - maxR * 0.22, y: cy - maxR * 0.56, label: "BROKER", active: true, color: gold },
    { x: cx - maxR * 0.14, y: cy + maxR * 0.54, label: state.scenario.ip, active: Boolean(state.activeContract), color: state.scenario.scanned || state.completed.includes(0) ? green : crimsonSoft },
    { x: cx + maxR * 0.34, y: cy, label: "MAINFRAME", active: state.completed.length >= 3, color: state.completed.length >= 6 ? green : crimsonSoft },
    { x: cx + maxR * 0.74, y: cy, label: state.completed.length >= 8 ? "DARKNET" : "OMEGA", active: state.completed.length >= 7, color: state.completed.includes(7) ? green : crimson }
  ];

  const links = [[0, 1], [0, 2], [2, 3], [3, 4]];
  links.forEach(([a, b]) => {
    if (!nodes[b].active) return;
    ctx.strokeStyle = state.trace >= 65 ? "rgba(255, 54, 91, 0.52)" : "rgba(255, 120, 144, 0.32)";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(nodes[a].x, nodes[a].y);
    ctx.lineTo(nodes[b].x, nodes[b].y);
    ctx.stroke();
    ctx.setLineDash([]);
  });

  nodes.forEach(n => {
    if (!n.active) return;
    const nodeAng = Math.atan2(n.y - cy, n.x - cx);
    const diff = Math.min(
      ((radarAngle - nodeAng) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
      ((nodeAng - radarAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)
    );
    if (diff < 0.22) {
      ctx.strokeStyle = n.color;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = n.color;
    ctx.beginPath();
    ctx.arc(n.x, n.y, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f4e9ed";
    ctx.font = "9px monospace";
    ctx.fillText(n.label, n.x - 22, n.y - 9);
  });

  if (timestamp < rg.completedFlashUntil && rg.statusBanner) {
    const bw = Math.min(244, w - 16);
    ctx.fillStyle = "rgba(10, 22, 16, 0.9)";
    ctx.fillRect(cx - bw / 2, h - 22, bw, 16);
    ctx.strokeStyle = green;
    ctx.strokeRect(cx - bw / 2, h - 22, bw, 16);
    ctx.fillStyle = green;
    ctx.font = "9px monospace";
    ctx.fillText(rg.statusBanner, cx - bw / 2 + 10, h - 11);
  }

  ctx.fillStyle = "#bd929e";
  ctx.font = "9px monospace";
  ctx.fillText(state.activeContract ? `OP: ${state.activeContract.name.slice(0, 18)}` : "ORBITAL SCOPE: STANDBY", 8, 14);
  ctx.fillStyle = state.trace >= 65 ? crimson : green;
  ctx.fillText(`TRACE: ${state.trace}%`, w - 64, 14);
}

export function syncRadarVisibility() {
  radarVisible = isRadarVisible() && resizeRadarCanvas();
  if (radarVisible) {
    if (!radarFrameId) {
      radarLastPaint = 0;
      radarFrameId = window.requestAnimationFrame(drawRadar);
    }
  } else if (radarFrameId) {
    window.cancelAnimationFrame(radarFrameId);
    radarFrameId = 0;
  }
}

export function initRadar() {
  hudHooks.onTab = () => syncRadarVisibility();

  if (dom.radarCanvas) {
    const handleRadarPointer = (clientX, clientY, autoFire = false) => {
      if (!state.radarGame.active) return;
      const rect = dom.radarCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      state.radarGame.reticleX = Math.max(14, Math.min(logicalW - 14, clientX - rect.left));
      state.radarGame.reticleY = Math.max(14, Math.min(logicalH - 14, clientY - rect.top));
      updateRadarHudText(true);
      if (autoFire) attemptRadarLock();
    };

    dom.radarCanvas.addEventListener("pointerdown", e => {
      if (!state.radarGame.active) return;
      e.preventDefault();
      handleRadarPointer(e.clientX, e.clientY, true);
    });

    dom.radarCanvas.addEventListener("pointermove", e => {
      if (!state.radarGame.active || e.buttons === 0) return;
      handleRadarPointer(e.clientX, e.clientY, false);
    });

    if (typeof window.ResizeObserver === "function") {
      const ro = new window.ResizeObserver(() => syncRadarVisibility());
      ro.observe(dom.radarCanvas);
    }
  }

  if (dom.btnRadarLock) {
    dom.btnRadarLock.addEventListener("click", attemptRadarLock);
  }

  window.addEventListener("resize", syncRadarVisibility, { passive: true });
  document.addEventListener("visibilitychange", syncRadarVisibility);

  syncRadarVisibility();
}
