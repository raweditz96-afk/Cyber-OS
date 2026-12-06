import { state } from "../core/state.js";
import { sfx } from "../core/audio.js";
import { OPS, TIERS, RATINGS, opById, lockInfo } from "./catalog.js";

let A = { start() {}, abort() {}, exec() {}, choose() {}, hint() {} };
let lastSig = "";
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TYPE_ICON = { collect: "◈ EVIDENCE", submit: "✎ ANALYSIS", action: "⌁ COMMAND", decision: "⑂ DECISION", minigame: "◎ BREACH" };

export function bind(actions) {
  A = actions;
  const ov = $("briefOverlay");
  if (ov) {
    ov.addEventListener("click", e => { if (e.target === ov) closeBriefing(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !ov.classList.contains("hidden")) closeBriefing(); });
  }
  const board = $("opsBoard");
  if (board) board.addEventListener("click", e => {
    const b = e.target.closest("[data-brief]");
    if (b) { sfx.tap(); openBriefing(b.dataset.brief); }
  });
  const cs = $("opsCase");
  if (cs) cs.addEventListener("click", e => {
    const t = e.target.closest("[data-act]"); if (!t) return;
    sfx.tap();
    const a = t.dataset.act; const v = t.dataset.v;
    if (a === "cmd") A.exec(v);
    else if (a === "choose") A.choose(v);
    else if (a === "hint") A.hint();
    else if (a === "abort") { if (t.dataset.armed) A.abort(); else { t.dataset.armed = "1"; t.textContent = "TAP AGAIN TO ABORT"; setTimeout(() => { if (t.isConnected) { delete t.dataset.armed; t.textContent = "ABORT OP"; } }, 2500); } }
  });
}

const rateChip = r => `<span class="rate rate-${r}">${r}</span>`;
const tierChip = t => `<span class="tier-chip" style="--tc:${TIERS[t].color}">${TIERS[t].label}</span>`;

export function render() {
  const board = $("opsBoard"), cs = $("opsCase");
  if (!board || !cs || !state.ops) return;
  const o = state.ops; const r = o.active;
  const sig = JSON.stringify([r && [r.id, r.stage, r.evidence.length, r.wrong, r.hints, r.hiddenFound.length], Object.entries(o.done).map(([k, v]) => k + v.rating + v.hidden.length), o.campaign.carry]);
  const dot = $("opsDot"); if (dot) dot.classList.toggle("show", Boolean(r));
  const tag = $("opsTag"); if (tag) tag.textContent = r ? "LIVE" : `${Object.keys(o.done).length}/${OPS.length} CLEARED`;
  if (sig === lastSig) return;
  lastSig = sig;

  // active case file
  if (r) {
    const d = opById(r.id); const s = d.stages[r.stage];
    const flags = { ...o.campaign.flags, ...r.flags };
    let decide = "";
    if (s.type === "decision") {
      decide = `<div class="case-sec"><h4>DECISION</h4><div class="opt-list">${s.options.map((op, i) => {
        const ok = !op.requires || op.requires(flags);
        return `<button type="button" class="opt-btn${ok ? "" : " locked"}" ${ok ? `data-act="choose" data-v="${op.id}"` : "disabled"}><b>${i + 1}. ${esc(op.label)}</b><small>${esc(ok ? op.desc : "🔒 " + op.lock)}</small></button>`;
      }).join("")}</div></div>`;
    }
    const verbBtn = (s.type === "action" || s.type === "minigame")
      ? `<button type="button" class="btn-ops gold" data-act="cmd" data-v="${s.type === "minigame" ? s.verb : "obj"}">${s.type === "minigame" ? s.verb.toUpperCase() : "ENTER: " + s.verb.toUpperCase() + " &lt;arg&gt; IN SHELL"}</button>` : "";
    cs.classList.remove("hidden");
    cs.innerHTML = `
      <div class="case-head">
        <div><div class="case-name">${esc(d.name)}</div><div class="case-sub">${tierChip(d.tier)} ${d.campaign ? `<span class="camp-chip">NIGHTFALL ${d.chapter}/4</span>` : ""}</div></div>
        <div class="case-stats">
          <div><small>CLOCK</small><strong id="opTimer">${r.timeLeft !== null ? fmt(r.timeLeft) : "∞"}</strong></div>
          <div><small>ATTEMPTS</small><strong id="opAtt">${d.maxWrong - r.wrong}/${d.maxWrong}</strong></div>
          <div><small>HINTS</small><strong>${r.hints}</strong></div>
        </div>
      </div>
      <div class="case-grid">
        <div class="case-sec"><h4>OBJECTIVES ${r.stage + 1}/${d.stages.length}</h4><ol class="obj-list">${d.stages.map((st, i) => `<li class="${i < r.stage ? "done" : i === r.stage ? "cur" : ""}"><i>${i < r.stage ? "✔" : i === r.stage ? "▶" : "○"}</i><span>${esc(st.title)}<small>${TYPE_ICON[st.type]}</small></span></li>`).join("")}</ol>
          <p class="obj-now">${esc(s.intro(r.ctx, flags))}</p></div>
        <div class="case-sec"><h4>EVIDENCE INVENTORY (${r.evidence.length})</h4><div class="chips">${r.evidence.length ? r.evidence.map(e => `<button type="button" class="chip" data-act="cmd" data-v="analyze ${esc(e.id)}"><b>${esc(e.id)}</b> ${esc(e.label)}</button>`).join("") : '<span class="muted">Nothing collected yet. Open LOGS in the SHELL and tap lines.</span>'}</div>
          ${Object.keys(o.campaign.carry).length ? `<h4 style="margin-top:10px">CARRIED INTEL</h4><div class="chips">${Object.entries(o.campaign.carry).map(([k, v]) => `<span class="chip carry"><b>${esc(k)}</b> ${esc(v)}</span>`).join("")}</div>` : ""}</div>
      </div>
      ${decide}
      <div class="case-actions">
        <button type="button" class="btn-ops" data-act="cmd" data-v="logs">LOGS</button>
        <button type="button" class="btn-ops" data-act="cmd" data-v="obj">OBJECTIVE</button>
        ${verbBtn}
        <button type="button" class="btn-ops warn" data-act="hint">HINT (-6)</button>
        <button type="button" class="btn-ops danger" data-act="abort">ABORT OP</button>
      </div>`;
  } else {
    cs.classList.add("hidden");
    cs.innerHTML = "";
  }

  // board grouped by tier
  const done = o.done;
  board.innerHTML = Object.keys(TIERS).map(t => {
    const list = OPS.filter(x => x.tier === t);
    return `<div class="tier-block"><div class="tier-title" style="--tc:${TIERS[t].color}">${TIERS[t].label}</div>${list.map(x => {
      const dn = done[x.id]; const lk = lockInfo(x, o);
      return `<button type="button" class="op-card${lk.locked ? " locked" : ""}${dn ? " cleared" : ""}" data-brief="${x.id}">
        <span class="op-main"><b>${lk.locked ? "🔒 " : ""}${esc(x.name)}</b><small>${x.campaign ? `NIGHTFALL CH.${x.chapter} · ` : "STANDALONE · "}${x.stages.length} OBJ${x.time ? " · " + Math.round(x.time / 60) + " MIN" : ""}</small>${lk.locked ? `<small class="lockmsg">${esc(lk.reason)}</small>` : ""}</span>
        <span class="op-side">${dn ? rateChip(dn.rating) : '<span class="rate rate-none">—</span>'}<small>${dn ? dn.hidden.length : 0}/${x.hidden.length} ★</small></span></button>`;
    }).join("")}</div>`;
  }).join("");
}

const fmt = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function tickStatus(r, d) {
  const t = $("opTimer");
  if (t && r.timeLeft !== null) {
    t.textContent = fmt(r.timeLeft);
    t.classList.toggle("crit", r.timeLeft < 60);
  }
}

// ─────────────── briefing / debrief ───────────────
export function openBriefing(id) {
  const d = opById(id); const ov = $("briefOverlay"), card = $("briefCard");
  if (!d || !ov || !card) return;
  const o = state.ops; const dn = o.done[id]; const lk = lockInfo(d, o);
  const r = o.active; const mine = r && r.id === id;
  const flags = o.campaign.flags;
  const ratings = Object.entries(RATINGS).map(([k, v]) => `<div class="rw rate-${k}"><b>${k}</b><span>${Math.round(d.xp * v.mult)} XP</span><span>${Math.round(d.cr * v.mult)} ₵</span></div>`).join("");
  let btn;
  if (mine) btn = `<button type="button" class="btn-ops gold" data-b="close">RESUME OPERATION</button>`;
  else if (r) btn = `<button type="button" class="btn-ops" disabled>ANOTHER OPERATION IS LIVE</button>`;
  else if (state.activeContract) btn = `<button type="button" class="btn-ops" disabled>FINISH BROKER CONTRACT FIRST</button>`;
  else if (lk.locked) btn = `<button type="button" class="btn-ops" disabled>🔒 ${esc(lk.reason)}</button>`;
  else btn = `<button type="button" class="btn-ops gold" data-b="start">${dn ? "REPLAY OPERATION" : "ACCEPT OPERATION"}</button>`;
  const hiddenHtml = d.hidden.map(h => dn && dn.hidden.includes(h.id) ? `<li class="found">★ ${esc(h.name)} — ${esc(h.desc)} <em>+${h.bonus.xp || 0} XP / +${h.bonus.cr || 0} ₵</em></li>` : `<li>? CLASSIFIED OBJECTIVE</li>`).join("");
  card.innerHTML = `
    <div class="brief-top"><div><div class="brief-kicker">${d.campaign ? `NIGHTFALL // CHAPTER ${d.chapter} OF 4` : "STANDALONE OPERATION"} · CLASSIFIED</div><h2>${esc(d.name)}</h2></div>${tierChip(d.tier)}</div>
    <div class="brief-body">
      <div class="brief-col">
        <h4>SITUATION</h4><p class="brief-story">${esc(d.story(flags))}</p>
        <h4>OBJECTIVES (${d.stages.length})</h4>
        <ol class="obj-list">${d.stages.map((s, i) => `<li class="${mine ? (i < r.stage ? "done" : i === r.stage ? "cur" : "") : ""}"><i>${mine ? (i < r.stage ? "✔" : i === r.stage ? "▶" : "○") : i + 1}</i><span>${esc(s.title)}<small>${TYPE_ICON[s.type]}</small></span></li>`).join("")}</ol>
        <h4>HIDDEN OBJECTIVES</h4><ul class="hid-list">${hiddenHtml}</ul>
      </div>
      <div class="brief-col">
        <h4>REWARDS BY RATING</h4><div class="rw-grid">${ratings}</div>
        <h4>CONSTRAINTS</h4>
        <div class="kv"><span>Mission clock</span><b>${d.time ? Math.round(d.time / 60) + " min" : "None"}</b></div>
        <div class="kv"><span>Wrong attempts allowed</span><b>${d.maxWrong}</b></div>
        <div class="kv"><span>Par time</span><b>${Math.round(d.par / 60)} min</b></div>
        <div class="kv"><span>Counter-trace drift</span><b>${d.drift ? "ACTIVE" : "Passive only"}</b></div>
        <h4>PROGRESS</h4>
        <div class="kv"><span>Status</span><b>${mine ? `LIVE — objective ${r.stage + 1}/${d.stages.length}` : dn ? "CLEARED" : lk.locked ? "LOCKED" : "AVAILABLE"}</b></div>
        <div class="kv"><span>Best rating</span><b>${dn ? rateChip(dn.rating) + " · " + dn.score + "/100" : "—"}</b></div>
        <div class="kv"><span>Outcomes seen</span><b>${dn ? dn.endings.length : 0}</b></div>
        <div class="bar"><i style="width:${mine ? Math.round((r.stage / d.stages.length) * 100) : dn ? 100 : 0}%"></i></div>
      </div>
    </div>
    <div class="brief-foot"><button type="button" class="btn-ops" data-b="close">CLOSE</button>${btn}</div>`;
  card.onclick = e => {
    const b = e.target.closest("[data-b]"); if (!b) return;
    if (b.dataset.b === "start") A.start(id); else closeBriefing();
  };
  ov.classList.remove("hidden");
  const f = card.querySelector(".btn-ops.gold") || card.querySelector("[data-b=close]"); if (f) f.focus();
}

export function closeBriefing() { const ov = $("briefOverlay"); if (ov) ov.classList.add("hidden"); }

export function showResult({ d, rating, perf, xp, cr, ending, found, r }) {
  const ov = $("briefOverlay"), card = $("briefCard"); if (!ov || !card) return;
  card.innerHTML = `
    <div class="brief-top"><div><div class="brief-kicker">DEBRIEF · OPERATION COMPLETE</div><h2>${esc(d.name)}</h2></div><span class="rate big rate-${rating}">${rating}</span></div>
    <div class="brief-body"><div class="brief-col">
      <h4>PERFORMANCE</h4>
      <div class="kv"><span>Score</span><b>${perf}/100</b></div>
      <div class="kv"><span>Time</span><b>${fmt(r.elapsed)}</b></div>
      <div class="kv"><span>Wrong attempts</span><b>${r.wrong}/${d.maxWrong}</b></div>
      <div class="kv"><span>Hints used</span><b>${r.hints}</b></div>
      <div class="kv"><span>Peak counter-trace</span><b>${r.peak}%</b></div>
    </div><div class="brief-col">
      <h4>PAYOUT</h4><div class="kv"><span>XP</span><b>+${xp}</b></div><div class="kv"><span>Credits</span><b>+${cr} ₵</b></div>
      ${found.length ? `<h4>HIDDEN OBJECTIVES</h4><ul class="hid-list">${found.map(h => `<li class="found">★ ${esc(h.name)}</li>`).join("")}</ul>` : ""}
      ${ending ? `<h4>OUTCOME</h4><p class="brief-story"><b>${esc(ending.title)}</b><br>${esc(ending.text)}</p>` : ""}
    </div></div>
    <div class="brief-foot"><button type="button" class="btn-ops gold" data-b="close">CONTINUE</button></div>`;
  card.onclick = e => { if (e.target.closest("[data-b]")) closeBriefing(); };
  ov.classList.remove("hidden");
}
