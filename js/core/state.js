const WORDS = [
  "SHADOW_KEY",
  "NEON_GHOST",
  "ZERO_COOL",
  "CYBER_VAULT",
  "DARK_PULSE",
  "IRON_NODE",
  "VOID_WALKER"
];

export const themes = {
  cyan: { "--cyan": "#00eaff", "--bg": "#05080f", "--panel": "rgba(11,18,29,0.92)" },
  amber: { "--cyan": "#ffb000", "--bg": "#0c0904", "--panel": "rgba(26,19,8,0.92)" },
  matrix: { "--cyan": "#00ff66", "--bg": "#030b05", "--panel": "rgba(8,24,12,0.92)" },
  crimson: { "--cyan": "#ff365b", "--bg": "#070507", "--panel": "rgba(17,9,13,0.96)" }
};

export const dom = {
  terminal: document.getElementById("terminal"),
  input: document.getElementById("commandInput"),
  form: document.getElementById("commandForm"),
  missionsList: document.getElementById("missionsList"),
  quickCommands: document.getElementById("quickCommands"),
  appContainer: document.getElementById("appContainer"),
  radarCanvas: document.getElementById("radarCanvas"),
  radarBox: document.getElementById("radarBox"),
  matrixBg: document.getElementById("matrixBg"),
  bootOverlay: document.getElementById("bootOverlay"),
  bootRingFg: document.getElementById("bootRingFg"),
  bootPct: document.getElementById("bootPct"),
  bootBarFill: document.getElementById("bootBarFill"),
  bootStatusTag: document.getElementById("bootStatusTag"),
  bootHint: document.getElementById("bootHint"),
  btnSkipBoot: document.getElementById("btnSkipBoot"),
  commsMsgEl: document.getElementById("commsMsg"),
  offerPayoutEl: document.getElementById("offerPayout"),
  commsActionsEl: document.getElementById("commsActions"),
  btnAccept: document.getElementById("btnAccept"),
  btnDecline: document.getElementById("btnDecline"),
  commsDot: document.getElementById("commsDot"),
  radarDot: document.getElementById("radarDot"),
  radarHudBar: document.getElementById("radarGameHud"),
  radarTelemetry: document.getElementById("radarTelemetry"),
  btnRadarLock: document.getElementById("btnRadarLock"),
  marketGrid: document.getElementById("marketGrid"),
  medalGrid: document.getElementById("medalGrid")
};

export const state = {
  xp: 0,
  credits: 0,
  completed: [],
  upgrades: [],
  badges: [],
  bountyCount: 0,
  agentAlias: "AGENT",
  crtEnabled: false,
  soundEnabled: true,
  scenario: {},
  pendingOffer: null,
  activeContract: null,
  contractTimer: null,
  ops: { done: {}, campaign: { flags: {}, carry: {} }, active: null, fails: 0 },
  trace: 0,
  lastSpoof: 0,
  lockedUntil: 0,
  activeMiniCleanup: null,
  savedRadarProgress: null,
  radarGame: {
    active: false,
    locks: 0,
    targetLocks: 3,
    misses: 0,
    blipAngle: 0.8,
    blipDistFrac: 0.56,
    blipBaseDistFrac: 0.56,
    blipSpeed: 0.022,
    blipDir: 1,
    reticleX: 220,
    reticleY: 110,
    trail: [],
    lockedPins: [],
    lockFlashUntil: 0,
    pingFlashUntil: 0,
    statusBanner: "",
    statusBannerUntil: 0,
    completedFlashUntil: 0,
    lastHudText: "",
    lastAligned: false,
    onComplete: null
  }
};

export function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

const lastSaved = Object.create(null);
let saveTimer = 0;

function writeIfChanged(key, value) {
  const json = JSON.stringify(value);
  if (lastSaved[key] === json) return;
  localStorage.setItem(key, json);
  lastSaved[key] = json;
}

export function flushSave() {
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
  }
  try {
    writeIfChanged("hs_xp", state.xp);
    writeIfChanged("hs_credits", state.credits);
    writeIfChanged("hs_completed", state.completed);
    writeIfChanged("hs_upgrades", state.upgrades);
    writeIfChanged("hs_badges", state.badges);
    writeIfChanged("hs_bounties", state.bountyCount);
    writeIfChanged("hs_alias", state.agentAlias);
    writeIfChanged("hs_crt", state.crtEnabled);
    writeIfChanged("hs_ops", state.ops);
    const rg = state.radarGame;
    const radarProgress = rg.active
      ? {
          locks: rg.locks,
          targetLocks: rg.targetLocks,
          misses: rg.misses,
          blipAngle: rg.blipAngle,
          blipBaseDistFrac: rg.blipBaseDistFrac,
          blipSpeed: rg.blipSpeed,
          blipDir: rg.blipDir,
          lockedPins: rg.lockedPins
        }
      : null;
    writeIfChanged("hs_runtime", {
      scenario: state.scenario,
      pendingOffer: state.pendingOffer,
      activeContract: state.activeContract,
      trace: state.trace,
      radarProgress
    });
  } catch {}
}

export function save(immediate = false) {
  if (immediate) {
    flushSave();
    return;
  }
  if (saveTimer) return;
  saveTimer = window.setTimeout(() => {
    saveTimer = 0;
    flushSave();
  }, 450);
}

export function generateScenario() {
  const sub = Math.floor(Math.random() * 8) + 2;
  const host = Math.floor(Math.random() * 200) + 20;
  const decoyHost = ((host + 37) % 210) + 15;
  const word = WORDS[Math.floor(Math.random() * WORDS.length)];
  const pid = Math.floor(Math.random() * 800) + 150;
  const token = "TK-" + (Math.floor(Math.random() * 8999) + 1000);

  state.scenario = {
    ip: `10.0.${sub}.${host}`,
    decoyIp: `10.0.${sub}.${decoyHost}`,
    word,
    b64: btoa(word),
    pid,
    token,
    scanned: false,
    psChecked: false,
    sniffed: false,
    radarTracked: false,
    omegaStage: 0
  };
  return state.scenario;
}

export function loadInitialState(shopCatalog, badgeCatalog) {
  generateScenario();

  let xp = load("hs_xp", 0);
  let credits = load("hs_credits", 0);
  let completed = load("hs_completed", []);
  let upgrades = load("hs_upgrades", []);
  let badges = load("hs_badges", []);
  let bountyCount = load("hs_bounties", 0);
  let agentAlias = load("hs_alias", "AGENT");
  let crtEnabled = load("hs_crt", false);

  if (!Number.isFinite(xp) || xp < 0) xp = 0;
  if (!Number.isFinite(credits) || credits < 0) credits = 0;
  if (!Number.isFinite(bountyCount) || bountyCount < 0) bountyCount = 0;
  if (!Array.isArray(completed)) completed = [];
  if (!Array.isArray(upgrades)) upgrades = [];
  if (!Array.isArray(badges)) badges = [];
  if (typeof agentAlias !== "string" || !agentAlias.trim()) agentAlias = "AGENT";

  state.xp = xp;
  state.credits = credits;
  state.bountyCount = bountyCount;
  state.agentAlias = agentAlias;
  state.crtEnabled = Boolean(crtEnabled);
  state.completed = [...new Set(completed)]
    .filter(n => Number.isInteger(n) && n >= 0 && n < 8)
    .sort((a, b) => a - b);
  state.upgrades = [...new Set(upgrades)].filter(id =>
    shopCatalog.some(u => u.id === id && u.type === "perm")
  );
  state.badges = [...new Set(badges)].filter(id =>
    badgeCatalog.some(b => b.id === id)
  );

  const savedOps = load("hs_ops", null);
  if (savedOps && typeof savedOps === "object") state.ops = savedOps; // validated by ops/engine.js restoreOps()

  const savedRuntime = load("hs_runtime", null);
  if (savedRuntime && typeof savedRuntime === "object") {
    if (savedRuntime.scenario && typeof savedRuntime.scenario === "object") {
      state.scenario = savedRuntime.scenario;
    }
    if (savedRuntime.pendingOffer && typeof savedRuntime.pendingOffer === "object") {
      state.pendingOffer = savedRuntime.pendingOffer;
    }
    if (savedRuntime.activeContract && typeof savedRuntime.activeContract === "object") {
      state.activeContract = savedRuntime.activeContract;
    }
    if (Number.isFinite(savedRuntime.trace)) {
      state.trace = Math.max(0, Math.min(100, Math.round(savedRuntime.trace)));
    }
    if (savedRuntime.radarProgress && typeof savedRuntime.radarProgress === "object") {
      const rp = savedRuntime.radarProgress;
      const targetLocks = Number.isInteger(rp.targetLocks) && rp.targetLocks > 0 ? rp.targetLocks : 3;
      const locks = Number.isInteger(rp.locks) ? Math.max(0, Math.min(targetLocks - 1, rp.locks)) : 0;
      const misses = Number.isInteger(rp.misses) && rp.misses >= 0 ? rp.misses : 0;
      const pins = Array.isArray(rp.lockedPins)
        ? rp.lockedPins
            .filter(p => p && Number.isFinite(p.angle) && Number.isFinite(p.distFrac))
            .slice(0, targetLocks)
        : [];
      state.savedRadarProgress = {
        locks,
        targetLocks,
        misses,
        blipAngle: Number.isFinite(rp.blipAngle) ? rp.blipAngle : 0.8,
        blipBaseDistFrac: Number.isFinite(rp.blipBaseDistFrac) ? Math.max(0.28, Math.min(0.84, rp.blipBaseDistFrac)) : 0.56,
        blipSpeed: Number.isFinite(rp.blipSpeed) ? Math.max(0.015, Math.min(0.08, rp.blipSpeed)) : 0.021,
        blipDir: rp.blipDir === -1 ? -1 : 1,
        lockedPins: pins
      };
    }
  }

  const nameEl = document.getElementById("agentName");
  if (nameEl) nameEl.textContent = state.agentAlias;
  document.body.classList.toggle("crt-on", state.crtEnabled);
}

export function getFiles() {
  const autoHint = state.upgrades.includes("decoder")
    ? ` [AUTO-DECODED: ${state.scenario.word}]`
    : "";
  return {
    "readme.txt": "GUIDE: Accept jobs from The Broker, run 'tutor' for help, or open MARKET to spend Cyber Credits (₵).",
    "cipher.enc": `BASE64 PAYLOAD: ${state.scenario.b64}${autoHint}`,
    "firewall.log": `[ALERT] Rogue outbound beacon detected on PID ${state.scenario.pid} (/usr/bin/ghost_daemon).`,
    "auth.sql": "QUERY: SELECT * FROM admins WHERE user='root' AND pass='$INPUT'; (Vulnerable to ' OR 1=1 --)"
  };
}

export function clearActiveMinigame() {
  if (state.activeMiniCleanup) {
    state.activeMiniCleanup();
    state.activeMiniCleanup = null;
  }
}

export function resetProgressStorage() {
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
  }
  for (const k of Object.keys(lastSaved)) delete lastSaved[k];
  [
    "hs_xp",
    "hs_credits",
    "hs_completed",
    "hs_upgrades",
    "hs_badges",
    "hs_bounties",
    "hs_runtime",
    "hs_ops"
  ].forEach(k => localStorage.removeItem(k));
  state.xp = 0;
  state.credits = 0;
  state.completed = [];
  state.upgrades = [];
  state.badges = [];
  state.bountyCount = 0;
  state.savedRadarProgress = null;
  state.ops = { done: {}, campaign: { flags: {}, carry: {} }, active: null, fails: 0 };
}
