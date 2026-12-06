import { dom, state, save, clearActiveMinigame } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { print } from "../terminal/terminal.js";
import { addPenalty, setTrace, opsHooks } from "../core/trace.js";
import { unlockBadge } from "../rewards/rewards.js";
import { switchTab, triggerShake, hudHooks, updateUI } from "../ui/hud.js";
import { launchHexMinigame, launchTunerMinigame } from "../missions/minigames.js";
import { startRadarGame, stopRadarGame } from "../radar/radar.js";
import { OPS, TIERS, RATINGS, opById, lockInfo, rateScore, ratingRank } from "./catalog.js";
import { makeRng, newSeed, toHex, rotText, norm, normList } from "./gen.js";
import * as ui from "./ui.js";

const LOG_PAGE = 40;
let logCache = { key: "", logs: null };
let timerId = 0;
let lastTick = 0;
let tickCount = 0;
let execFn = () => {};

const ACTIVE_ONLY = new Set(["logs", "grep", "collect", "analyze", "submit", "choose", "hint", "obj", "objectives", "inv", "inventory"]);
const CONTRACT_CMDS = new Set(["scan", "probe", "decrypt", "ps", "kill", "inject", "tune", "sniff", "auth", "track", "triangulate", "breach", "omega"]);

// ─────────────── state helpers ───────────────
export function freshOps() { return { done: {}, campaign: { flags: {}, carry: {} }, active: null, fails: 0 }; }
export const isOpActive = () => Boolean(state.ops && state.ops.active);
const run = () => state.ops.active;
const def = () => (run() ? opById(run().id) : null);
const stageOf = () => (def() ? def().stages[run().stage] : null);
const live = r => state.ops.active === r;

function getLogs(r) {
  const key = r.id + ":" + r.ctx.seed;
  if (logCache.key !== key) {
    logCache = { key, logs: opById(r.id).logs(r.ctx, makeRng((r.ctx.seed ^ 0x5bd1e995) >>> 0)) };
  }
  return logCache.logs;
}

export function opsFiles() {
  const d = def();
  return d && d.files ? d.files(run().ctx) : {};
}

// ─────────────── restore & validate saved progress ───────────────
export function restoreOps() {
  const raw = state.ops && typeof state.ops === "object" ? state.ops : {};
  const clean = freshOps();
  const num = (v, lo, hi, dflt) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt);

  if (raw.done && typeof raw.done === "object") {
    for (const [id, v] of Object.entries(raw.done)) {
      if (!opById(id) || !v || typeof v !== "object") continue;
      clean.done[id] = {
        rating: ["C", "B", "A", "S"].includes(v.rating) ? v.rating : "C",
        score: num(v.score, 0, 100, 0),
        runs: num(v.runs, 1, 9999, 1),
        time: num(v.time, 0, 99999, 0),
        hidden: Array.isArray(v.hidden) ? v.hidden.filter(x => typeof x === "string").slice(0, 8) : [],
        endings: Array.isArray(v.endings) ? v.endings.filter(x => typeof x === "string").slice(0, 8) : []
      };
    }
  }
  const c = raw.campaign || {};
  for (const k of ["flags", "carry"]) {
    if (c[k] && typeof c[k] === "object") {
      for (const [a, b] of Object.entries(c[k])) if (typeof b === "string" && a.length < 24) clean.campaign[k][a] = b.slice(0, 40);
    }
  }
  clean.fails = num(raw.fails, 0, 99999, 0);

  const a = raw.active;
  if (a && typeof a === "object" && opById(a.id) && !state.activeContract) {
    const d = opById(a.id);
    if (Number.isInteger(a.stage) && a.stage >= 0 && a.stage < d.stages.length && a.ctx && typeof a.ctx === "object" && Number.isFinite(a.ctx.seed)) {
      clean.active = {
        id: a.id, stage: a.stage, ctx: a.ctx,
        evidence: Array.isArray(a.evidence) ? a.evidence.filter(e => e && typeof e.id === "string" && typeof e.ref === "string").slice(0, 60).map(e => ({ id: e.id, ref: e.ref, label: String(e.label || ""), text: String(e.text || "") })) : [],
        hiddenFound: Array.isArray(a.hiddenFound) ? a.hiddenFound.filter(x => typeof x === "string").slice(0, 8) : [],
        flags: a.flags && typeof a.flags === "object" ? a.flags : {},
        stat: a.stat && typeof a.stat === "object" ? a.stat : {},
        wrong: num(a.wrong, 0, 99, 0), hints: num(a.hints, 0, 99, 0), scoreAdj: num(a.scoreAdj, -200, 200, 0),
        timeLeft: d.time ? num(a.timeLeft, 1, d.time + 600, d.time) : null,
        elapsed: num(a.elapsed, 0, 99999, 0), peak: num(a.peak, 0, 100, 0), drift: num(a.drift, 0, 999, 0),
        bonus: a.bonus && typeof a.bonus === "object" ? { xp: num(a.bonus.xp, 0, 5000, 0), cr: num(a.bonus.cr, 0, 5000, 0) } : { xp: 0, cr: 0 }
      };
    }
  }
  state.ops = clean;
}

export function resetOps() {
  stopTimer();
  const r = run();
  if (r) { clearActiveMinigame(); stopRadarGame(false); }
  state.ops = freshOps();
  logCache = { key: "", logs: null };
  ui.render();
}

// ─────────────── timer ───────────────
function stopTimer() { if (timerId) { clearInterval(timerId); timerId = 0; } }
function startTimer() {
  stopTimer();
  if (!isOpActive()) return;
  lastTick = Date.now();
  timerId = window.setInterval(tick, 1000);
}
function tick() {
  const r = run(); const d = def();
  if (!r) { stopTimer(); return; }
  const now = Date.now();
  if (document.hidden) { lastTick = now; return; } // clock pauses while the tab is hidden
  const dt = Math.min(3, (now - lastTick) / 1000);
  lastTick = now;
  r.elapsed += dt;
  if (r.timeLeft !== null) r.timeLeft -= dt;
  if (d.drift && state.trace > 0 && state.trace < 100) {
    r.drift += dt;
    const every = state.upgrades.includes("ghost") ? d.drift * 1.5 : d.drift;
    if (r.drift >= every) { r.drift = 0; setTrace(state.trace + 1); if (!live(r)) return; }
  }
  if (r.timeLeft !== null && r.timeLeft <= 0) { failOp("Mission clock expired!"); return; }
  if (++tickCount % 4 === 0) save();
  ui.tickStatus(r, d);
}

// ─────────────── trace hooks (set up once) ───────────────
opsHooks.onTrace = v => { const r = run(); if (r && v > r.peak) r.peak = v; };
opsHooks.onOverload = () => { if (!isOpActive()) return false; failOp("Counter-trace reached 100%!"); return true; };

// ─────────────── start / abort / fail / finish ───────────────
export function startOp(id) {
  const d = opById(id);
  if (!d) { print(`Unknown operation '${id}'. Type 'ops'.`, "error-line"); return false; }
  if (isOpActive()) { print(`Operation '${def().name}' is already active. Finish it or 'op abort'.`, "warn-line"); return false; }
  if (state.activeContract) { print("Finish or abandon your active Broker contract before starting a Special Operation.", "warn-line"); return false; }
  const lk = lockInfo(d, state.ops);
  if (lk.locked) { print(`LOCKED: ${lk.reason}`, "error-line"); return false; }

  const seed = newSeed();
  const ctx = { seed, ...d.gen(makeRng(seed), state.ops.campaign.carry) };
  state.ops.active = {
    id, stage: 0, ctx, evidence: [], hiddenFound: [], flags: {}, stat: {}, wrong: 0, hints: 0, scoreAdj: 0,
    timeLeft: d.time || null, elapsed: 0, peak: 0, drift: 0, bonus: { xp: 0, cr: 0 }
  };
  logCache = { key: "", logs: null };
  clearActiveMinigame();
  setTrace(0);
  sfx.ok();
  ui.closeBriefing();
  print(`=== OPERATION: ${d.name} [${d.tier}] ===`, "warn-line", true);
  print(d.story(state.ops.campaign.flags), "broker-line");
  print(`Limits: ${d.time ? Math.round(d.time / 60) + " min" : "no timer"} | ${d.maxWrong} wrong attempts | ${d.stages.length} objectives (+${d.hidden.length} classified)`, "system-text");
  startTimer();
  enterStage();
  switchTab("terminal");
  refresh();
  return true;
}

export function abortOp(silent = false) {
  if (!isOpActive()) { if (!silent) print("No active operation.", "warn-line"); return; }
  const d = def();
  stopTimer(); clearActiveMinigame(); stopRadarGame(false);
  state.ops.active = null;
  setTrace(0);
  if (!silent) print(`OPERATION ABORTED: ${d.name}. No rewards, no penalty.`, "warn-line");
  refresh();
}

function failOp(reason) {
  const r = run(); if (!r) return;
  const d = def();
  stopTimer(); clearActiveMinigame(); stopRadarGame(false);
  state.ops.active = null; state.ops.fails++;
  triggerShake(); sfx.err();
  print(`OPERATION FAILED: ${d.name} — ${reason}`, "error-line", true);
  print("[THE_BROKER]: Burned. Regroup and try again; the case file will be re-seeded.", "broker-line");
  setTrace(10);
  refresh();
}

function penalize(traceAmt, why) {
  const r = run(); if (!r) return;
  r.wrong++;
  sfx.err(); triggerShake();
  print(`${why}  [ATTEMPTS ${Math.max(0, def().maxWrong - r.wrong)}/${def().maxWrong} LEFT]`, "error-line", true);
  addPenalty(traceAmt);
  if (!live(r)) return;
  if (r.wrong >= def().maxWrong) failOp("Attempt limit exhausted — the investigation is compromised.");
  else refresh();
}

function enterStage() {
  const r = run(); const d = def();
  const s = d.stages[r.stage];
  print(`— OBJECTIVE ${r.stage + 1}/${d.stages.length}: ${s.title.toUpperCase()} —`, "warn-line", true);
  print(s.intro(r.ctx, state.ops.campaign.flags), "tutor-line");
  if (s.type === "decision") printOptions();
  if (s.type === "collect") print(`Sources: ${Object.keys(getLogs(r)).join(", ")}   (logs <src> | grep <text> | collect <src:#>)`, "system-text");
  if (s.type === "minigame") print(`Run '${s.verb}' when ready.`, "system-text");
  autoCheck();
}

function printOptions() {
  const s = stageOf(); const f = { ...state.ops.campaign.flags, ...run().flags };
  s.options.forEach((o, i) => {
    const ok = !o.requires || o.requires(f);
    print(`  [${i + 1}] ${o.id.toUpperCase()} — ${o.label}: ${ok ? o.desc : "LOCKED — " + o.lock}`, ok ? "system-text" : "error-line", true);
  });
  print("Use `choose <number|id>` or tap a button in OPS.", "system-text", true);
}

function stageDone(msg) {
  const r = run(); const s = stageOf(); const d = def();
  sfx.ok();
  print(`OBJECTIVE COMPLETE: ${s.title}${msg ? " — " + msg : ""}`, "success-line", true);
  r.stage++;
  save();
  if (r.stage >= d.stages.length) finishOp();
  else { enterStage(); refresh(); }
}

function evHas(r, id) { return r.evidence.some(e => e.id === id); }
function stageSatisfied() {
  const r = run(); const s = stageOf();
  if (s.type !== "collect") return false;
  if (s.need && !s.need.every(id => evHas(r, id))) return false;
  if (s.needPrefix && r.evidence.filter(e => e.id.startsWith(s.needPrefix.p) && /^\D+\d+$/.test(e.id)).length < s.needPrefix.n) return false;
  return true;
}
function autoCheck() { if (isOpActive() && stageSatisfied()) stageDone(""); else refresh(); }

// ─────────────── scoring & finish ───────────────
function finishOp() {
  const r = run(); const d = def();
  stopTimer(); clearActiveMinigame(); stopRadarGame(false);
  const over = r.elapsed > d.par ? Math.min(15, ((r.elapsed - d.par) / d.par) * 15) : 0;
  const perf = Math.max(0, Math.min(100, Math.round(100 - r.wrong * 7 - r.hints * 6 - r.peak * 0.2 - over + r.scoreAdj)));
  const rating = rateScore(perf);
  const mult = RATINGS[rating].mult;

  const prev = state.ops.done[d.id];
  const found = d.hidden.filter(h => (h.kind === "evidence" ? r.hiddenFound.includes(h.id) : h.check(r)));
  const ending = d.ending ? d.ending(r) : null;

  let xp = 0, cr = 0;
  if (!prev) { xp = Math.round(d.xp * mult); cr = Math.round(d.cr * mult); }
  else {
    const gain = Math.max(0, mult - RATINGS[prev.rating].mult);
    xp = Math.round(d.xp * gain); cr = Math.round(d.cr * gain);
  }
  const newHidden = found.filter(h => !(prev && prev.hidden.includes(h.id)));
  newHidden.forEach(h => { xp += h.bonus.xp || 0; cr += h.bonus.cr || 0; });
  const newEnding = ending && !(prev && prev.endings.includes(ending.id));
  if (newEnding) { xp += r.bonus.xp; cr += r.bonus.cr; }

  state.xp += xp; state.credits += cr;
  const best = !prev || ratingRank(rating) > ratingRank(prev.rating) || (rating === prev.rating && perf > prev.score);
  state.ops.done[d.id] = {
    rating: best ? rating : prev.rating,
    score: best ? perf : prev.score,
    runs: (prev ? prev.runs : 0) + 1,
    time: prev ? Math.min(prev.time || 99999, Math.round(r.elapsed)) : Math.round(r.elapsed),
    hidden: [...new Set([...(prev ? prev.hidden : []), ...found.map(h => h.id)])],
    endings: [...new Set([...(prev ? prev.endings : []), ...(ending ? [ending.id] : [])])]
  };
  if (d.campaign) {
    Object.assign(state.ops.campaign.flags, r.flags);
    if (d.carryOut) Object.assign(state.ops.campaign.carry, d.carryOut(r.ctx));
  }

  sfx.ok();
  print("══════ OPERATION COMPLETE ══════", "success-line", true);
  print(`${d.name}  |  RATING: ${rating}  (score ${perf}/100)  |  time ${Math.round(r.elapsed)}s`, "warn-line", true);
  print(`Wrong attempts: ${r.wrong}/${d.maxWrong} | hints: ${r.hints} | peak trace: ${r.peak}%`, "system-text", true);
  newHidden.forEach(h => print(`HIDDEN OBJECTIVE: ${h.name} (+${h.bonus.xp || 0} XP, +${h.bonus.cr || 0} ₵)`, "warn-line", true));
  if (ending) print(`OUTCOME: ${ending.title} — ${ending.text}`, "broker-line");
  print(`PAYOUT: +${xp} XP | +${cr} ₵${prev && !xp && !cr ? " (replay: improve your rating or find new secrets for more)" : ""}`, "warn-line", true);
  if (d.campaign && d.chapter < 4) print("[THE_BROKER]: Next chapter of NIGHTFALL is unlocked on the OPS board.", "broker-line");

  state.ops.active = null;
  setTrace(0);
  unlockBadge("analyst");
  if (rating === "S") unlockBadge("s_rank");
  if (d.id === "nightfall") unlockBadge("nightfall");
  const totalHidden = Object.values(state.ops.done).reduce((n, v) => n + v.hidden.length, 0);
  if (totalHidden >= 5) unlockBadge("shadow_hunter");
  updateUI();
  refresh();
  ui.showResult({ d, rating, perf, xp, cr, ending, found: newHidden, r });
}

// ─────────────── commands ───────────────
function sourceLines(r, src) { const L = getLogs(r)[src]; return L || null; }
const refOf = (src, i) => `${src}:${String(i + 1).padStart(2, "0")}`;
function printLogLine(r, src, i, L) {
  const l = L[i]; const ref = refOf(src, i);
  const got = r.evidence.some(e => e.ref === ref);
  print(`${got ? "✔" : " "}${ref} ${l.ts} ${l.text}`, "log-line", true, ref);
}

function cmdLogs(r, arg) {
  const logs = getLogs(r);
  const [src, pg] = arg.trim().split(/\s+/);
  if (!src) {
    print("LOG SOURCES:", "warn-line", true);
    Object.entries(logs).forEach(([k, v]) => print(`  ${k}  (${v.length} lines)  → logs ${k}`, "system-text", true));
    return;
  }
  const L = sourceLines(r, src.toLowerCase());
  if (!L) { print(`Unknown source '${src}'. Sources: ${Object.keys(logs).join(", ")}`, "error-line"); return; }
  const page = Math.max(1, parseInt(pg, 10) || 1);
  const from = (page - 1) * LOG_PAGE;
  print(`--- ${src.toLowerCase()} [${from + 1}-${Math.min(L.length, from + LOG_PAGE)} of ${L.length}] (tap a line to prefill 'collect') ---`, "warn-line", true);
  for (let i = from; i < Math.min(L.length, from + LOG_PAGE); i++) printLogLine(r, src.toLowerCase(), i, L);
  if (from + LOG_PAGE < L.length) print(`More: logs ${src.toLowerCase()} ${page + 1}`, "system-text", true);
}

function cmdGrep(r, arg) {
  const parts = arg.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) { print("Usage: grep <text> [source]", "error-line"); return; }
  const logs = getLogs(r);
  let srcs = Object.keys(logs);
  if (parts.length > 1 && logs[parts[parts.length - 1].toLowerCase()]) srcs = [parts.pop().toLowerCase()];
  const needle = parts.join(" ").toLowerCase();
  let n = 0;
  for (const src of srcs) {
    const L = logs[src];
    for (let i = 0; i < L.length && n < LOG_PAGE; i++) {
      if ((L[i].text + " " + L[i].ts).toLowerCase().includes(needle)) { printLogLine(r, src, i, L); n++; }
    }
  }
  print(n ? `${n} match(es)${n >= LOG_PAGE ? " (capped — refine your filter)" : ""}.` : `No lines match '${needle}'.`, n ? "system-text" : "warn-line", true);
}

function cmdCollect(r, arg) {
  const m = /^([a-z]+):(\d+)$/i.exec(arg.trim());
  if (!m) { print("Usage: collect <source:line>   e.g. collect auth:07", "error-line"); return; }
  const src = m[1].toLowerCase(); const idx = parseInt(m[2], 10) - 1;
  const L = sourceLines(r, src);
  if (!L || !L[idx]) { print("No such log line.", "error-line"); return; }
  const ref = refOf(src, idx); const l = L[idx];
  if (r.evidence.some(e => e.ref === ref)) { print("Already in your evidence inventory.", "warn-line"); return; }
  const meta = opById(r.id).evidence;
  if (l.ev) {
    const label = (meta[l.ev] || { label: l.ev }).label;
    r.evidence.push({ id: l.ev, ref, label, text: l.text });
    sfx.sonar();
    print(`EVIDENCE SECURED [${l.ev}] ${label}`, "success-line", true);
    if (l.hid && !r.hiddenFound.includes(l.hid)) r.hiddenFound.push(l.hid);
    autoCheck();
  } else if (l.hid) {
    r.evidence.push({ id: "H-" + l.hid, ref, label: "Classified find", text: l.text });
    if (!r.hiddenFound.includes(l.hid)) r.hiddenFound.push(l.hid);
    sfx.sonar();
    const h = opById(r.id).hidden.find(x => x.id === l.hid);
    print(`CLASSIFIED FIND: ${h ? h.name : l.hid} — hidden objective logged. (Revealed fully at debrief.)`, "warn-line", true);
    refresh();
  } else if (l.decoy) {
    penalize(8, "FALSE LEAD — that entry is a decoy.");
  } else {
    addPenalty(3);
    print("Irrelevant entry flagged (+trace). Analyse before you collect.", "warn-line", true);
  }
}

function cmdAnalyze(r, arg) {
  const id = arg.trim().toUpperCase();
  if (!id || id === "ALL") { cmdInv(r); return; }
  const e = r.evidence.find(x => x.id.toUpperCase() === id);
  if (!e) { print(`No evidence '${id}' in inventory. Run 'inv'.`, "error-line"); return; }
  print(`[${e.id}] ${e.label}  @ ${e.ref}`, "warn-line", true);
  print(e.text, "system-text", true);
  const t = e.text;
  if (/[A-Za-z0-9+/]{12,}={0,2}$/.test(t) && /payload=/.test(t)) print("Analyst note: payload looks Base64 — try 'decode'.", "tutor-line", true);
  if (/([0-9A-F]{2} ){4,}/.test(t)) print("Analyst note: space-separated hex bytes — try 'hex'.", "tutor-line", true);
  if (/0x[0-9A-F]{4}\b/.test(t) && /offset/.test(t)) print("Analyst note: hex offset in seconds — try 'hex 0x…' and 'calc'.", "tutor-line", true);
}

function cmdInv(r) {
  print(`=== EVIDENCE (${r ? r.evidence.length : 0}) ===`, "warn-line", true);
  if (r) r.evidence.forEach(e => print(`[${e.id}] ${e.label} @ ${e.ref}`, "system-text", true));
  const carry = Object.entries(state.ops.campaign.carry);
  print(`=== CARRIED INTEL (${carry.length}) ===`, "warn-line", true);
  if (!carry.length) print("(none yet — NIGHTFALL chapters grant intel for later chapters)", "system-text", true);
  carry.forEach(([k, v]) => print(`${k} = ${v}`, "success-line", true));
}

function cmdSubmit(r, arg) {
  const s = stageOf();
  if (s.type !== "submit") { print(`No answer is expected now. ${s.type === "action" || s.type === "minigame" ? `Use '${s.verb}'.` : s.type === "decision" ? "Use 'choose'." : "Collect evidence first."}`, "warn-line"); return; }
  if (!arg.trim()) { print("Usage: submit <answer>", "error-line"); return; }
  const missing = (s.requires || []).filter(id => !evHas(r, id));
  if (missing.length) { print(`Evidence missing: ${missing.join(", ")}. Collect it first (no guessing).`, "error-line"); return; }
  const accepted = [].concat(s.answer(r.ctx));
  const f = s.list ? normList : norm;
  if (accepted.some(a => f(a) === f(arg))) stageDone("answer verified");
  else penalize(8, "Answer rejected.");
}

function cmdVerb(r, s, arg) {
  if (s.type === "action") {
    if (!arg.trim()) { print(`Usage: ${s.verb} <argument>`, "error-line"); return; }
    const res = s.check(r.ctx, arg);
    if (res.ok) stageDone(res.msg); else penalize(10, res.bad);
    return;
  }
  // minigames
  const cb = (extra) => () => { if (!live(r) || stageOf() !== s) return; extra && extra(); stageDone(""); };
  if (s.game === "hex") { setTrace(Math.max(state.trace, 15)); launchHexMinigame(cb()); }
  else if (s.game === "tune") { setTrace(Math.max(state.trace, 15)); launchTunerMinigame(cb()); }
  else if (s.game === "radar") {
    print("Switching to ORBITAL RADAR... lock the moving blip 3 times!", "warn-line");
    startRadarGame(cb(() => { r.stat.radarMisses = state.radarGame.misses; }));
  }
}

function cmdChoose(r, arg) {
  const s = stageOf();
  if (s.type !== "decision") { print("No decision is pending.", "warn-line"); return; }
  const a = arg.trim().toLowerCase();
  const opt = s.options.find((o, i) => o.id === a || String(i + 1) === a);
  if (!opt) { print("Unknown option. Use `choose <number|id>`.", "error-line"); return; }
  const f = { ...state.ops.campaign.flags, ...r.flags };
  if (opt.requires && !opt.requires(f)) { print(`LOCKED: ${opt.lock}`, "error-line"); return; }
  Object.assign(r.flags, opt.flags || {});
  r.scoreAdj += opt.score || 0;
  if (opt.time && r.timeLeft !== null) r.timeLeft = Math.max(5, r.timeLeft + opt.time);
  if (opt.bonus) { r.bonus.xp += opt.bonus.xp || 0; r.bonus.cr += opt.bonus.cr || 0; }
  print(`DECISION LOGGED: ${opt.label}`, "broker-line", true);
  if (opt.wrong) { r.wrong += opt.wrong; }
  if (opt.trace) addPenalty(opt.trace);
  if (!live(r)) return;
  if (r.wrong >= def().maxWrong) { failOp("Attempt limit exhausted."); return; }
  stageDone("");
}

function cmdHint(r) {
  const s = stageOf();
  r.hints++;
  print(`HINT (-6 rating pts): ${s.hint(r.ctx)}`, "tutor-line", true);
  refresh();
}

function cmdObj(r) {
  const d = def();
  print(`=== ${d.name} — OBJECTIVES ===`, "warn-line", true);
  d.stages.forEach((s, i) => print(`${i < r.stage ? "[✔]" : i === r.stage ? "[▶]" : "[ ]"} ${i + 1}. ${s.title}`, i < r.stage ? "success-line" : "system-text", true));
  print(`Attempts left: ${d.maxWrong - r.wrong}/${d.maxWrong} | Hints used: ${r.hints} | Time: ${r.timeLeft !== null ? Math.max(0, Math.ceil(r.timeLeft)) + "s" : "∞"}`, "system-text", true);
  print(stageOf().intro(r.ctx, state.ops.campaign.flags), "tutor-line", true);
}

function listOps() {
  print("=== SPECIAL OPERATIONS ===", "warn-line", true);
  OPS.forEach(o => {
    const dn = state.ops.done[o.id]; const lk = lockInfo(o, state.ops);
    print(`${dn ? `[${dn.rating}]` : lk.locked ? "[🔒]" : "[  ]"} ${o.id.padEnd(10)} ${o.tier.padEnd(12)} ${o.name}${o.campaign ? ` (NIGHTFALL ${o.chapter}/4)` : ""}`, dn ? "success-line" : lk.locked ? "system-text" : "warn-line", true);
  });
  print("op brief <id> | op start <id> | op abort", "system-text", true);
}

const FREE_TOOLS = {
  hex(arg) {
    const a = arg.trim();
    if (/^0x[0-9a-f]+$/i.test(a)) { print(`${a} = ${parseInt(a, 16)} (decimal)`, "success-line"); return; }
    const h = a.replace(/0x/gi, "").replace(/[^0-9a-f]/gi, "");
    if (!h || h.length % 2) { print("Usage: hex <bytes> (e.g. hex 4B 45 59) or hex 0x0E10", "error-line"); return; }
    let s = ""; for (let i = 0; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
    print(`HEX → ASCII: ${s.replace(/[^\x20-\x7e]/g, "·")}`, "success-line");
  },
  rot(arg) {
    const m = /^(-?\d+)\s+(.+)$/.exec(arg.trim());
    if (!m) { print("Usage: rot <shift> <text>   (negative shifts back)", "error-line"); return; }
    print(`ROT${m[1]}: ${rotText(m[2], parseInt(m[1], 10))}`, "success-line");
  },
  calc(arg) {
    const e = arg.trim();
    if (!e || !/^[0-9+\-*/().\s]+$/.test(e) || e.length > 80) { print("Usage: calc <expression>  e.g. calc (3600+1800)/60", "error-line"); return; }
    try { const v = Function(`"use strict";return (${e})`)(); print(`= ${Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : "undefined"}`, "success-line"); }
    catch { print("Bad expression.", "error-line"); }
  }
};

/** Returns true when the command was consumed by the operations layer. */
export function opsHandle(cmd, arg) {
  if (FREE_TOOLS[cmd]) { FREE_TOOLS[cmd](arg); return true; }
  if (cmd === "ops") { switchTab("ops"); listOps(); return true; }
  if (cmd === "op") {
    const [sub, id] = arg.trim().split(/\s+/);
    if (sub === "start") { startOp((id || "").toLowerCase()); return true; }
    if (sub === "brief" || sub === "briefing") { if (opById((id || "").toLowerCase())) { switchTab("ops"); ui.openBriefing((id || "").toLowerCase()); } else print("Usage: op brief <id>  (see 'ops')", "error-line"); return true; }
    if (sub === "abort") { abortOp(); return true; }
    print("Usage: op start <id> | op brief <id> | op abort | ops", "error-line");
    return true;
  }
  const r = run();
  if (!r) {
    if (ACTIVE_ONLY.has(cmd)) { print("No active operation. Type 'ops' to open the case board.", "warn-line"); return true; }
    return false;
  }
  const s = stageOf();
  if (cmd === "logs") { cmdLogs(r, arg); return true; }
  if (cmd === "grep") { cmdGrep(r, arg); return true; }
  if (cmd === "collect") { cmdCollect(r, arg); return true; }
  if (cmd === "analyze") { cmdAnalyze(r, arg); return true; }
  if (cmd === "inv" || cmd === "inventory") { cmdInv(r); return true; }
  if (cmd === "submit") { cmdSubmit(r, arg); return true; }
  if (cmd === "choose") { cmdChoose(r, arg); return true; }
  if (cmd === "hint") { cmdHint(r); return true; }
  if (cmd === "obj" || cmd === "objectives") { cmdObj(r); return true; }
  if ((s.type === "action" || s.type === "minigame") && cmd === s.verb) { cmdVerb(r, s, arg); return true; }
  if (CONTRACT_CMDS.has(cmd)) { print(`'${cmd}' does nothing for this objective. Type 'obj' to review it.`, "warn-line"); return true; }
  return false;
}

export function opsTutor() {
  const r = run(); if (!r) return false;
  print("OPS TUTOR: investigate with logs/grep → collect evidence → analyse (decode/hex/rot/calc) → submit/act/choose. 'hint' costs rating points; 'obj' re-reads the objective.", "tutor-line");
  print(stageOf().intro(r.ctx, state.ops.campaign.flags), "tutor-line");
  return true;
}

export function opsQuickButtons() {
  const r = run(); if (!r) return null;
  const s = stageOf();
  const b = [{ label: "OBJECTIVE", cmd: "obj" }, { label: "LOGS", cmd: "logs" }, { label: "INVENTORY", cmd: "inv" }];
  if (s.type === "action" || s.type === "minigame") b.push({ label: s.verb.toUpperCase(), cmd: s.type === "minigame" ? s.verb : "obj", gold: s.type === "minigame" });
  b.push({ label: "OPS CASE", tab: "ops", gold: true }, { label: "HINT (-6)", cmd: "hint", warn: true });
  return b;
}

function refresh() { ui.render(); updateUI(); }

export function initOps({ onExecute }) {
  execFn = onExecute;
  hudHooks.quick = opsQuickButtons;
  hudHooks.after = () => ui.render();
  ui.bind({
    start: id => startOp(id),
    abort: () => abortOp(),
    exec: c => execFn(c),
    choose: id => cmdChoose(run(), id),
    hint: () => run() && cmdHint(run())
  });
  // tap a log line in the terminal -> prefill collect (no accidental submits on touch)
  if (dom.terminal) {
    dom.terminal.addEventListener("click", e => {
      const el = e.target.closest && e.target.closest(".log-line");
      if (!el || !el.dataset.ref || !dom.input) return;
      dom.input.value = "collect " + el.dataset.ref;
      dom.input.focus();
    });
  }
  restoreOps();
  if (isOpActive()) {
    startTimer();
    print(`OPERATION RESUMED: ${def().name} — objective ${run().stage + 1}/${def().stages.length}. Type 'obj'.`, "broker-line", true);
  }
  ui.render();
}
