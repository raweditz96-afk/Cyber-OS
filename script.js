(() => {
  const terminal = document.getElementById("terminal");
  const input = document.getElementById("commandInput");
  const form = document.getElementById("commandForm");
  const missionsList = document.getElementById("missionsList");
  const quickCommands = document.getElementById("quickCommands");
  const appContainer = document.getElementById("appContainer");
  const radarCanvas = document.getElementById("radarCanvas");
  const radarBox = document.getElementById("radarBox");
  const matrixBg = document.getElementById("matrixBg");

  const bootOverlay = document.getElementById("bootOverlay");
  const bootRingFg = document.getElementById("bootRingFg");
  const bootPct = document.getElementById("bootPct");
  const bootBarFill = document.getElementById("bootBarFill");
  const bootStatusTag = document.getElementById("bootStatusTag");
  const bootHint = document.getElementById("bootHint");
  const btnSkipBoot = document.getElementById("btnSkipBoot");

  const commsMsgEl = document.getElementById("commsMsg");
  const offerPayoutEl = document.getElementById("offerPayout");
  const commsActionsEl = document.getElementById("commsActions");
  const btnAccept = document.getElementById("btnAccept");
  const btnDecline = document.getElementById("btnDecline");
  const commsDot = document.getElementById("commsDot");
  const radarDot = document.getElementById("radarDot");

  const radarHudBar = document.getElementById("radarGameHud");
  const radarTelemetry = document.getElementById("radarTelemetry");
  const btnRadarLock = document.getElementById("btnRadarLock");

  const marketGrid = document.getElementById("marketGrid");
  const medalGrid = document.getElementById("medalGrid");

  if (!terminal || !input || !form || !missionsList || !quickCommands) return;

  // --- 0. ANIMATED MATRIX DIGITAL RAIN BACKDROP ---
  if (matrixBg && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const mCtx = matrixBg.getContext("2d");
    let cols = 0;
    let drops = [];
    let matrixFrameId = 0;
    let lastMatrixPaint = 0;
    const glyphs = "01アイウエオカキクケコサシスセソABCDEF987654321";

    function resizeMatrix() {
      matrixBg.width = window.innerWidth;
      matrixBg.height = window.innerHeight;
      cols = Math.floor(matrixBg.width / 16);
      drops = Array.from({ length: cols }, () => Math.random() * -40);
    }
    resizeMatrix();
    window.addEventListener("resize", resizeMatrix, { passive: true });

    function drawMatrix(timestamp = 0) {
      if (document.hidden || !mCtx) {
        matrixFrameId = 0;
        return;
      }

      // Keep the original ~9 FPS visual cadence without a permanent interval.
      if (timestamp - lastMatrixPaint >= 110) {
        lastMatrixPaint = timestamp;
        const cyan = getComputedStyle(document.documentElement).getPropertyValue("--cyan").trim() || "#ff3155";
        mCtx.fillStyle = "rgba(5, 8, 15, 0.14)";
        mCtx.fillRect(0, 0, matrixBg.width, matrixBg.height);
        mCtx.fillStyle = cyan;
        mCtx.font = "13px monospace";

        for (let i = 0; i < drops.length; i++) {
          const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
          mCtx.fillText(ch, i * 16, drops[i] * 16);
          if (drops[i] * 16 > matrixBg.height && Math.random() > 0.975) drops[i] = 0;
          drops[i]++;
        }
      }
      matrixFrameId = window.requestAnimationFrame(drawMatrix);
    }

    function startMatrix() {
      if (!document.hidden && !matrixFrameId) {
        matrixFrameId = window.requestAnimationFrame(drawMatrix);
      }
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (matrixFrameId) window.cancelAnimationFrame(matrixFrameId);
        matrixFrameId = 0;
      } else {
        startMatrix();
      }
    });
    startMatrix();
  }

  // --- 1. OS DOCK TAB NAVIGATION ---
  function switchTab(tabName) {
    document.querySelectorAll(".pane").forEach(p => {
      p.classList.toggle("active", p.dataset.pane === tabName);
    });
    document.querySelectorAll(".dock-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    if (tabName === "terminal") input.focus();
  }

  document.querySelectorAll(".dock-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      sfx.tap();
      switchTab(btn.dataset.tab);
    });
  });

  // --- 2. WEB AUDIO SYNTHESIZER ---
  let audioCtx = null;
  let soundEnabled = true;

  function beep(freq = 600, duration = 0.05, type = "sine", gainVal = 0.05) {
    if (!soundEnabled) return;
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

  const sfx = {
    ok: () => { beep(520, 0.08, "triangle", 0.07); setTimeout(() => beep(780, 0.14, "triangle", 0.07), 80); },
    err: () => beep(150, 0.2, "sawtooth", 0.06),
    scan: () => [320, 440, 580, 740].forEach((f, i) => setTimeout(() => beep(f, 0.06, "sine", 0.04), i * 60)),
    sonar: () => { beep(880, 0.06, "sine", 0.06); setTimeout(() => beep(1180, 0.09, "sine", 0.05), 65); },
    warn: () => beep(240, 0.09, "square", 0.04),
    tap: () => beep(700, 0.04, "sine", 0.05),
    msg: () => { beep(640, 0.05, "sine", 0.05); setTimeout(() => beep(880, 0.07, "sine", 0.05), 70); }
  };

  // --- 3. TYPEWRITER PRINT QUEUE ---
  const printQueue = [];
  let isTyping = false;
  let typingInterval = null;

  function processQueue() {
    if (isTyping || printQueue.length === 0) return;
    isTyping = true;
    const { message, type, instant } = printQueue.shift();
    const oldLines = terminal.querySelectorAll(".terminal-line");
    const excessLines = oldLines.length - 179;
    for (let i = 0; i < excessLines; i++) oldLines[i].remove();

    const line = document.createElement("p");
    line.className = "terminal-line " + type;
    terminal.appendChild(line);

    if (instant || message.length === 0) {
      line.textContent = message;
      terminal.scrollTop = terminal.scrollHeight;
      isTyping = false;
      processQueue();
      return;
    }

    let i = 0;
    typingInterval = window.setInterval(() => {
      line.textContent += message[i];
      if (i % 12 === 0 && soundEnabled) beep(850, 0.012, "square", 0.008);
      i++;
      terminal.scrollTop = terminal.scrollHeight;
      if (i >= message.length) {
        clearInterval(typingInterval);
        typingInterval = null;
        isTyping = false;
        processQueue();
      }
    }, 9);
  }

  function print(message, type = "system-text", instant = false) {
    if (printQueue.length >= 80) printQueue.splice(0, printQueue.length - 79);
    printQueue.push({ message: String(message), type, instant });
    processQueue();
  }

  function triggerShake() {
    appContainer.classList.remove("glitch-shake");
    void appContainer.offsetWidth;
    appContainer.classList.add("glitch-shake");
    setTimeout(() => appContainer.classList.remove("glitch-shake"), 400);
  }

  // --- 4. BLACK MARKET & MEDAL CATALOGS ---
  const shopCatalog = [
    { id: "proxy", name: "PROXY RELAY", cost: 180, type: "perm", desc: "Spoof drops 55% trace & cooldown drops to 2s." },
    { id: "ghost", name: "GHOST PROTOCOL", cost: 240, type: "perm", desc: "Halves passive trace climb & cuts error penalties." },
    { id: "decoder", name: "QUANTUM DECODER", cost: 300, type: "perm", desc: "Auto-decodes cipher.enc & unlocks extra tutor hints." },
    { id: "wipe", name: "TRACE WIPE KIT", cost: 120, type: "consumable", desc: "Instant emergency reset: drops Trace Level to 0%." }
  ];

  const badgeCatalog = [
    { id: "first_blood", name: "FIRST PAYDAY", desc: "Complete your first contract for The Broker." },
    { id: "phantom_run", name: "GHOST OPERATIVE", desc: "Finish any contract with 0% Trace Level." },
    { id: "radar_ace", name: "ORBITAL SNIPER", desc: "Lock all 3 rogue radar blips without a single miss." },
    { id: "hex_surgeon", name: "HEX SURGEON", desc: "Crack the 4x4 Hex Grid in under 6s with zero misses." },
    { id: "freq_master", name: "SIGNAL LOCK", desc: "Tune a carrier waveform on the first lock attempt." },
    { id: "max_deck", name: "BLACK MARKET VIP", desc: "Install all 3 permanent Cyberdeck hardware upgrades." },
    { id: "bounty_hunter", name: "SYNDICATE FIXER", desc: "Complete 3 Darknet Freelance Contracts after Act III." }
  ];

  // --- 5. LOAD SAVED STATE ---
  function load(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : JSON.parse(v);
    } catch { return fallback; }
  }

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

  completed = [...new Set(completed)].filter(n => Number.isInteger(n) && n >= 0 && n < 8).sort((a, b) => a - b);
  upgrades = [...new Set(upgrades)].filter(id => shopCatalog.some(u => u.id === id && u.type === "perm"));
  badges = [...new Set(badges)].filter(id => badgeCatalog.some(b => b.id === id));

  document.getElementById("agentName").textContent = agentAlias;
  document.body.classList.toggle("crt-on", Boolean(crtEnabled));

  document.getElementById("btnBootTop").addEventListener("click", () => runBootSequence(false));
  document.getElementById("btnSoundTop").addEventListener("click", () => execute("sound"));
  document.getElementById("btnCrtTop").addEventListener("click", () => execute("crt"));

  function unlockBadge(id) {
    if (badges.includes(id)) return;
    const b = badgeCatalog.find(x => x.id === id);
    if (!b) return;
    badges.push(id);
    sfx.ok();
    print(`MEDAL UNLOCKED: [${b.name}] — ${b.desc}`, "warn-line");
    save();
  }

  // --- 5B. CYBER_OS BOOT / LOADING DASHBOARD ---
  let bootInterval = null;
  let bootDismissTimeout = null;

  function dismissBootOverlay() {
    if (bootInterval) { clearInterval(bootInterval); bootInterval = null; }
    if (bootDismissTimeout) { clearTimeout(bootDismissTimeout); bootDismissTimeout = null; }
    if (bootOverlay) bootOverlay.classList.add("hidden");
  }

  function runBootSequence(autoClose = true) {
    if (!bootOverlay) return;
    dismissBootOverlay();

    // Populate operative dossier stats on boot dashboard
    const bAlias = document.getElementById("bootAlias");
    const bRank = document.getElementById("bootRank");
    const bCredits = document.getElementById("bootCredits");
    const bOps = document.getElementById("bootOps");
    if (bAlias) bAlias.textContent = agentAlias;
    if (bRank) bRank.textContent = getRank();
    if (bCredits) bCredits.textContent = `${credits} ₵`;
    if (bOps) bOps.textContent = `${completed.length}/8`;

    const checkItems = bootOverlay.querySelectorAll("#bootChecks li");
    checkItems.forEach(li => {
      li.classList.remove("done");
      const icon = li.querySelector("i");
      if (icon) icon.textContent = "[..]";
    });

    let progress = 0;
    const circumference = 264;
    if (bootRingFg) {
      bootRingFg.style.strokeDashoffset = String(circumference);
      bootRingFg.style.stroke = "var(--cyan)";
    }
    if (bootBarFill) bootBarFill.style.width = "0%";
    if (bootPct) bootPct.textContent = "0%";
    if (bootStatusTag) bootStatusTag.textContent = "BOOTING";
    if (bootHint) bootHint.textContent = "LOADING CYBERDECK MODULES...";

    bootOverlay.classList.remove("hidden");

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stepInc = reduced ? 25 : 4;

    bootInterval = window.setInterval(() => {
      progress = Math.min(100, progress + stepInc);
      if (bootPct) bootPct.textContent = `${progress}%`;
      if (bootBarFill) bootBarFill.style.width = `${progress}%`;
      if (bootRingFg) {
        const offset = circumference - (progress / 100) * circumference;
        bootRingFg.style.strokeDashoffset = String(offset);
        if (progress >= 100) bootRingFg.style.stroke = "var(--green)";
      }

      const stage = progress >= 95 ? 4 : progress >= 72 ? 3 : progress >= 48 ? 2 : progress >= 22 ? 1 : 0;
      checkItems.forEach((li, idx) => {
        if (idx < stage && !li.classList.contains("done")) {
          li.classList.add("done");
          const icon = li.querySelector("i");
          if (icon) icon.textContent = "[OK]";
        }
      });

      if (progress >= 100) {
        clearInterval(bootInterval);
        bootInterval = null;
        if (bootStatusTag) bootStatusTag.textContent = "READY";
        if (bootHint) bootHint.textContent = "ALL SYSTEMS NOMINAL.";
        if (autoClose) {
          bootDismissTimeout = window.setTimeout(dismissBootOverlay, 420);
        }
      }
    }, 55);
  }

  if (btnSkipBoot) {
    btnSkipBoot.addEventListener("click", () => {
      sfx.tap();
      dismissBootOverlay();
    });
  }

  // --- 6. RANDOMIZED SCENARIO GENERATOR ---
  const words = ["SHADOW_KEY", "NEON_GHOST", "ZERO_COOL", "CYBER_VAULT", "DARK_PULSE", "IRON_NODE", "VOID_WALKER"];
  let scenario = {};

  function generateScenario() {
    const sub = Math.floor(Math.random() * 8) + 2;
    const host = Math.floor(Math.random() * 200) + 20;
    const decoyHost = ((host + 37) % 210) + 15;
    const word = words[Math.floor(Math.random() * words.length)];
    const pid = Math.floor(Math.random() * 800) + 150;
    const token = "TK-" + (Math.floor(Math.random() * 8999) + 1000);

    scenario = {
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
  }
  generateScenario();

  function getFiles() {
    const autoHint = upgrades.includes("decoder") ? ` [AUTO-DECODED: ${scenario.word}]` : "";
    return {
      "readme.txt": "GUIDE: Accept jobs from The Broker, run 'tutor' for help, or open MARKET to spend Cyber Credits (₵).",
      "cipher.enc": `BASE64 PAYLOAD: ${scenario.b64}${autoHint}`,
      "firewall.log": `[ALERT] Rogue outbound beacon detected on PID ${scenario.pid} (/usr/bin/ghost_daemon).`,
      "auth.sql": "QUERY: SELECT * FROM admins WHERE user='root' AND pass='$INPUT'; (Vulnerable to ' OR 1=1 --)"
    };
  }

  const themes = {
    cyan: { "--cyan": "#00eaff", "--bg": "#05080f", "--panel": "rgba(11,18,29,0.92)" },
    amber: { "--cyan": "#ffb000", "--bg": "#0c0904", "--panel": "rgba(26,19,8,0.92)" },
    matrix: { "--cyan": "#00ff66", "--bg": "#030b05", "--panel": "rgba(8,24,12,0.92)" },
    crimson: { "--cyan": "#ff4769", "--bg": "#0d0507", "--panel": "rgba(27,11,15,0.92)" }
  };

  // --- 7. STORY CAMPAIGN CONTRACTS ---
  const campaignContracts = [
    {
      act: 1, num: "01", name: "GHOST SUBNET RECON", desc: "Scan & probe an unguarded node.",
      startCmd: "scan", xpReward: 100, creditReward: 120,
      pitch: "Listen close, rookie. A shell corp left a server node exposed on the local subnet. Sweep it, grab the fingerprint, and I'll wire your first payout."
    },
    {
      act: 1, num: "02", name: "CIPHER EXTRACTION", desc: "Decode cipher.enc payload.",
      startCmd: "cat cipher.enc", xpReward: 150, creditReward: 160,
      pitch: "Good work. My courier dropped an encrypted file ('cipher.enc') into your directory. Crack the Base64 cipher and send me the keyword."
    },
    {
      act: 1, num: "03", name: "SILENT WIPE", desc: "Kill rogue daemon PID.",
      startCmd: "ps", xpReward: 200, creditReward: 210,
      pitch: "We've got a problem—a tracer daemon is beaconing your location. Inspect your active processes and terminate the rogue PID before they lock onto you."
    },
    {
      act: 2, num: "04", name: "VAULT SQL BYPASS", desc: "Bypass admin login gate.",
      startCmd: "cat auth.sql", xpReward: 250, creditReward: 260,
      pitch: "You're ready for real work. An offshore bank's admin portal has a sloppy SQL query. Inject a tautology payload and crack the vault open."
    },
    {
      act: 2, num: "05", name: "CARRIER INTERCEPT", desc: "Tune signal & auth token.",
      startCmd: "tune", xpReward: 300, creditReward: 320,
      pitch: "An executive's encrypted radio burst is passing overhead in 10 seconds. Tune your receiver to their carrier frequency and hijack their bearer token."
    },
    {
      act: 2, num: "06", name: "ORBITAL RADAR TRACK", desc: "Triangulate 3 rogue blips on Radar.",
      startCmd: "track", xpReward: 340, creditReward: 360,
      pitch: "A rogue darknet relay is hopping across orbital sectors. Open your RADAR module, align your targeting reticle onto the moving blip, and lock it 3 times to triangulate its coordinates."
    },
    {
      act: 2, num: "07", name: "ICE MATRIX BREACH", desc: "Crack 4x4 hex security grid.",
      startCmd: "breach", xpReward: 380, creditReward: 410,
      pitch: "The Syndicate's inner firewall runs a rotating 4x4 hex-byte lock. Match the sequence before the timer expires and the payday is yours."
    },
    {
      act: 3, num: "08", name: "OMEGA CORE HEIST", desc: "6-stage final boss infiltration.",
      startCmd: "omega", xpReward: 650, creditReward: 800,
      pitch: "This is the big one—the Omega Core mainframe. Six layers of defense: recon, cipher, SQL, orbital radar lock, hex-ICE, and a live sentinel. Pull this off and you're a legend."
    }
  ];

  // --- 8. CONTRACT STATE MACHINE ---
  let pendingOffer = null;
  let activeContract = null;
  let contractTimer = null;
  let trace = 0;
  let lastSpoof = 0;
  let lockedUntil = 0;
  let activeMiniCleanup = null;

  // --- 8B. INTERACTIVE RADAR TRIANGULATION GAME STATE ---
  const radarGame = {
    active: false,
    locks: 0,
    targetLocks: 3,
    misses: 0,
    blipAngle: 0.8,
    blipDist: 48,
    blipSpeed: 0.022,
    blipDir: 1,
    reticleX: 220,
    reticleY: 105,
    onComplete: null
  };

  function startRadarGame(onComplete) {
    radarGame.active = true;
    radarGame.locks = 0;
    radarGame.targetLocks = 3;
    radarGame.misses = 0;
    radarGame.blipAngle = Math.random() * Math.PI * 2;
    radarGame.blipDist = 34 + Math.random() * 34;
    radarGame.blipSpeed = 0.021;
    radarGame.blipDir = Math.random() > 0.5 ? 1 : -1;
    radarGame.reticleX = radarCanvas ? radarCanvas.width / 2 : 220;
    radarGame.reticleY = radarCanvas ? radarCanvas.height / 2 : 105;
    radarGame.onComplete = onComplete;

    if (radarBox) radarBox.classList.add("game-active");
    if (radarHudBar) radarHudBar.classList.add("active");
    if (btnRadarLock) {
      btnRadarLock.disabled = false;
      btnRadarLock.textContent = "LOCK BLIP (0/3)";
    }
    if (radarDot) {
      radarDot.classList.add("show", "radar-alert");
    }
    updateRadarHudText();
    switchTab("radar");
  }

  function stopRadarGame() {
    radarGame.active = false;
    radarGame.onComplete = null;
    if (radarBox) radarBox.classList.remove("game-active");
    if (radarHudBar) radarHudBar.classList.remove("active");
    if (btnRadarLock) {
      btnRadarLock.disabled = true;
      btnRadarLock.textContent = "LOCK BLIP (0/3)";
    }
    if (radarTelemetry) radarTelemetry.textContent = "MODE: PASSIVE ORBITAL SCAN";
    if (radarDot) {
      radarDot.classList.remove("show", "radar-alert");
    }
  }

  function getRadarBlipCoords() {
    const cx = radarCanvas ? radarCanvas.width / 2 : 220;
    const cy = radarCanvas ? radarCanvas.height / 2 : 105;
    return {
      cx,
      cy,
      bx: cx + Math.cos(radarGame.blipAngle) * radarGame.blipDist,
      by: cy + Math.sin(radarGame.blipAngle) * radarGame.blipDist
    };
  }

  function updateRadarHudText() {
    if (!radarGame.active || !radarTelemetry) return;
    const { bx, by } = getRadarBlipCoords();
    const dist = Math.hypot(radarGame.reticleX - bx, radarGame.reticleY - by);
    const aligned = dist <= 24;
    const az = Math.round(((radarGame.blipAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * (180 / Math.PI));
    radarTelemetry.textContent = aligned
      ? `SIGNAL ALIGNED! AZ:${az}° — TAP LOCK (${radarGame.locks}/3)`
      : `TAP BLIP TO AIM // AZ:${az}° // LOCKS: ${radarGame.locks}/3`;
  }

  function attemptRadarLock() {
    if (!radarGame.active) {
      print("No active orbital radar target. Accept a Radar contract or run 'track'.", "warn-line");
      return;
    }
    const { bx, by } = getRadarBlipCoords();
    const dist = Math.hypot(radarGame.reticleX - bx, radarGame.reticleY - by);

    if (dist <= 26) {
      radarGame.locks++;
      sfx.sonar();
      if (btnRadarLock) btnRadarLock.textContent = `LOCK BLIP (${radarGame.locks}/${radarGame.targetLocks})`;
      print(`RADAR LOCK [${radarGame.locks}/${radarGame.targetLocks}] ACQUIRED!`, "success-line", true);

      if (radarGame.locks >= radarGame.targetLocks) {
        const doneCb = radarGame.onComplete;
        const perfect = radarGame.misses === 0;
        stopRadarGame();
        if (perfect) unlockBadge("radar_ace");
        switchTab("terminal");
        print("ORBITAL TRIANGULATION COMPLETE! Target coordinates locked.", "success-line");
        if (typeof doneCb === "function") doneCb();
      } else {
        radarGame.blipAngle += (Math.PI * 0.75) * radarGame.blipDir;
        radarGame.blipDist = 28 + Math.random() * 44;
        radarGame.blipSpeed += 0.008;
        radarGame.blipDir *= -1;
        updateRadarHudText();
      }
    } else {
      radarGame.misses++;
      sfx.err();
      addPenalty(10);
      print(`Target off-center (${Math.round(dist)}px)! Tap directly on the red blip first. (+trace)`, "error-line", true);
    }
  }

  if (radarCanvas) {
    const handleRadarPointer = (clientX, clientY, autoFire = false) => {
      if (!radarGame.active) return;
      const rect = radarCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const scaleX = radarCanvas.width / rect.width;
      const scaleY = radarCanvas.height / rect.height;
      radarGame.reticleX = Math.max(12, Math.min(radarCanvas.width - 12, (clientX - rect.left) * scaleX));
      radarGame.reticleY = Math.max(12, Math.min(radarCanvas.height - 12, (clientY - rect.top) * scaleY));
      updateRadarHudText();
      if (autoFire) attemptRadarLock();
    };

    radarCanvas.addEventListener("pointerdown", e => {
      if (!radarGame.active) return;
      e.preventDefault();
      handleRadarPointer(e.clientX, e.clientY, true);
    });

    radarCanvas.addEventListener("pointermove", e => {
      if (!radarGame.active || e.buttons === 0) return;
      handleRadarPointer(e.clientX, e.clientY, false);
    });
  }

  if (btnRadarLock) {
    btnRadarLock.addEventListener("click", attemptRadarLock);
  }

  // Restore an in-progress fictional contract as well as long-term progression.
  const savedRuntime = load("hs_runtime", null);
  if (savedRuntime && typeof savedRuntime === "object") {
    if (savedRuntime.scenario && typeof savedRuntime.scenario === "object") scenario = savedRuntime.scenario;
    if (savedRuntime.pendingOffer && typeof savedRuntime.pendingOffer === "object") pendingOffer = savedRuntime.pendingOffer;
    if (savedRuntime.activeContract && typeof savedRuntime.activeContract === "object") activeContract = savedRuntime.activeContract;
    if (Number.isFinite(savedRuntime.trace)) trace = Math.max(0, Math.min(100, Math.round(savedRuntime.trace)));
  }

  function buildFreelanceOffer() {
    generateScenario();
    const types = [
      { kind: "RADAR", name: "ORBITAL RELAY TRIANGULATION", cmd: "track", desc: "Lock 3 moving blips on Radar", pitch: "A ghost satellite is drifting across our orbital sector. Open RADAR and lock onto the moving signal 3 times." },
      { kind: "HEX", name: "SYNDICATE ICE RAID", cmd: "breach", desc: "Crack 4x4 hex matrix", pitch: "A rival crew left a data cache behind a 4x4 hex-grid lock. Crack it clean and split the take." },
      { kind: "TUNE", name: "CARRIER WAVE TAP", cmd: "tune", desc: "Lock carrier wave frequency", pitch: "Private burst incoming. Align your carrier wave, grab the signal, and collect your credits." },
      { kind: "DECRYPT", name: "BLACKBOX DECODE", cmd: `decrypt ${scenario.word}`, desc: `Decode ${scenario.b64}`, pitch: "Recovered a cold-storage drive with a Base64 lock. Strip the encryption and wire back the key." },
      { kind: "KILL", name: "HUNTER-KILLER OP", cmd: `kill ${scenario.pid}`, desc: `Terminate PID ${scenario.pid}`, pitch: "Someone planted a tracker daemon on a client's node. Hunt down the PID and flatline it." }
    ];
    const mods = ["STANDARD", "ZERO-TRACE", "NO-SPOOF", "20S BLITZ"];
    const picked = types[Math.floor(Math.random() * types.length)];
    const mod = mods[Math.floor(Math.random() * mods.length)];
    const bonusMult = mod === "STANDARD" ? 1 : 1.5;

    return {
      isFreelance: true,
      num: "★",
      kind: picked.kind,
      name: picked.name,
      desc: `${picked.desc} [${mod}]`,
      startCmd: picked.cmd,
      mod,
      xpReward: Math.round(200 * bonusMult),
      creditReward: Math.round(240 * bonusMult),
      pitch: `${picked.pitch} Warning: [MODIFIER: ${mod}].`
    };
  }

  function queueNextOffer(wasDeclined = false) {
    if (contractTimer) { clearInterval(contractTimer); contractTimer = null; }
    clearActiveMinigame();
    stopRadarGame();
    activeContract = null;
    generateScenario();

    if (completed.length < campaignContracts.length) {
      const idx = completed.length;
      const base = campaignContracts[idx];
      pendingOffer = {
        ...base,
        index: idx,
        isFreelance: false,
        mod: "STANDARD",
        pitch: wasDeclined
          ? `There are no other priority leads right now, ${agentAlias}. Take this job when you're ready: ${base.pitch}`
          : base.pitch
      };
    } else {
      pendingOffer = buildFreelanceOffer();
    }

    renderCommsBox();
    update();
    save();
    if (wasDeclined) {
      sfx.msg();
      print("[THE_BROKER]: New encrypted offer transmitted to COMMS.", "broker-line");
    }
  }

  function acceptOffer() {
    if (!pendingOffer) {
      print("No pending contract offer. Complete your active job or type 'decline' to reroll.", "warn-line");
      return;
    }
    activeContract = pendingOffer;
    pendingOffer = null;
    setTrace(activeContract.mod === "ZERO-TRACE" ? 10 : 0);

    sfx.ok();
    print(`[THE_BROKER]: Contract accepted — ${activeContract.name}.`, "broker-line");
    print(`OBJECTIVE: ${activeContract.desc} | PAYOUT: +${activeContract.xpReward} XP & +${activeContract.creditReward} ₵`, "success-line");
    print(`Run '${activeContract.startCmd}' (or tap TUTOR for guidance).`);

    const isRadarJob = (!activeContract.isFreelance && activeContract.index === 5) ||
                       (activeContract.isFreelance && activeContract.kind === "RADAR");
    if (isRadarJob) {
      startRadarGame(() => finishActiveContract());
    } else {
      switchTab("terminal");
    }

    if (activeContract.mod === "20S BLITZ") {
      activeContract.timeLeft = 20;
      contractTimer = setInterval(() => {
        if (!activeContract) return;
        activeContract.timeLeft--;
        save();
        if (activeContract.timeLeft <= 0) failActiveContract("20-Second Blitz timer expired!");
        else renderCommsBox();
      }, 1000);
    }

    renderCommsBox();
    update();
    save();
  }

  function declineOffer() {
    if (activeContract) {
      print("Cannot decline an active operation in progress. Finish it or 'reset'.", "error-line");
      return;
    }
    print(`[${agentAlias}]: Declined contract.`, "user-line", true);
    queueNextOffer(true);
  }

  function failActiveContract(reason) {
    if (!activeContract) return;
    if (contractTimer) { clearInterval(contractTimer); contractTimer = null; }
    clearActiveMinigame();
    stopRadarGame();
    triggerShake();
    sfx.err();
    print(`CONTRACT FAILED: ${reason}`, "error-line", true);
    print("[THE_BROKER]: You got burned! Lay low—I'm pulling the contract.", "broker-line");
    const failed = activeContract;
    activeContract = null;
    pendingOffer = failed;
    scenario.scanned = false;
    scenario.psChecked = false;
    scenario.sniffed = false;
    scenario.radarTracked = false;
    scenario.omegaStage = 0;
    setTrace(15);
    renderCommsBox();
    update();
  }

  function finishActiveContract() {
    if (!activeContract) return;
    if (contractTimer) { clearInterval(contractTimer); contractTimer = null; }
    stopRadarGame();

    const ghostBonus = trace === 0 ? 50 : 0;
    const totalCredits = activeContract.creditReward + ghostBonus;

    xp += activeContract.xpReward;
    credits += totalCredits;
    unlockBadge("first_blood");
    if (trace === 0) unlockBadge("phantom_run");

    if (!activeContract.isFreelance) {
      if (!completed.includes(activeContract.index)) completed.push(activeContract.index);
      completed.sort((a, b) => a - b);
    } else {
      bountyCount++;
      if (bountyCount >= 3) unlockBadge("bounty_hunter");
    }

    sfx.ok();
    print(`CONTRACT COMPLETE: ${activeContract.name}!`, "success-line");
    print(`REWARD WIRED: +${activeContract.xpReward} XP | +${activeContract.creditReward} ₵${ghostBonus ? ` (+${ghostBonus} ₵ GHOST BONUS!)` : ""}`, "warn-line");
    print(`[THE_BROKER]: Clean work, ${agentAlias}. New job queued in COMMS.`, "broker-line");

    setTrace(0);
    queueNextOffer(false);
  }

  function renderCommsBox() {
    if (pendingOffer) {
      document.getElementById("handlerTag").textContent = "[UNKNOWN_01] // OFFER";
      offerPayoutEl.textContent = `+${pendingOffer.xpReward} XP | +${pendingOffer.creditReward} ₵`;
      commsMsgEl.textContent = `"${pendingOffer.pitch}"`;
      commsActionsEl.classList.remove("hidden");
      if (commsDot) commsDot.classList.add("show");
    } else if (activeContract) {
      const timerTxt = activeContract.mod === "20S BLITZ" && Number.isFinite(activeContract.timeLeft)
        ? ` | ${activeContract.timeLeft}s LEFT` : "";
      document.getElementById("handlerTag").textContent = "[UNKNOWN_01] // ACTIVE";
      offerPayoutEl.textContent = `ESCROW: ${activeContract.creditReward} ₵${timerTxt}`;
      commsMsgEl.textContent = `"Contract [${activeContract.name}] is live. Stay off their radar and finish the job."`;
      commsActionsEl.classList.add("hidden");
      if (commsDot) commsDot.classList.remove("show");
    }
  }

  btnAccept.addEventListener("click", acceptOffer);
  btnDecline.addEventListener("click", declineOffer);

  // --- 9. LIVE NETWORK RADAR & INTERACTIVE TRIANGULATION RENDERER ---
  let radarAngle = 0;
  let radarLastPaint = 0;
  let radarFrameId = 0;

  function drawRadar(timestamp = 0) {
    radarFrameId = 0;
    if (document.hidden || !radarCanvas) return;
    radarFrameId = window.requestAnimationFrame(drawRadar);
    if (timestamp - radarLastPaint < 33) return;
    radarLastPaint = timestamp;
    if (!radarCanvas) return;

    const ctx = radarCanvas.getContext("2d");
    const w = radarCanvas.width;
    const h = radarCanvas.height;
    const cyan = getComputedStyle(document.documentElement).getPropertyValue("--cyan").trim() || "#ff3155";
    const red = "#ff3155";
    const green = "#00ff9d";
    const gold = "#ffb000";

    ctx.fillStyle = "#04060b";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(255, 49, 85, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 28) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    radarAngle = (radarAngle + 0.04) % (Math.PI * 2);

    if (radarGame.active) {
      const cx = w / 2;
      const cy = h / 2;
      const maxR = Math.min(cx, cy) - 16;

      [0.35, 0.68, 1].forEach(frac => {
        ctx.strokeStyle = "rgba(0, 255, 157, 0.22)";
        ctx.beginPath();
        ctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
        ctx.stroke();
      });

      ctx.strokeStyle = "rgba(0, 255, 157, 0.14)";
      ctx.beginPath();
      ctx.moveTo(cx - maxR, cy); ctx.lineTo(cx + maxR, cy);
      ctx.moveTo(cx, cy - maxR); ctx.lineTo(cx, cy + maxR);
      ctx.stroke();

      const sweepX = cx + Math.cos(radarAngle) * maxR;
      const sweepY = cy + Math.sin(radarAngle) * maxR;
      ctx.strokeStyle = "rgba(0, 255, 157, 0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(sweepX, sweepY);
      ctx.stroke();
      ctx.lineWidth = 1;

      radarGame.blipAngle = (radarGame.blipAngle + radarGame.blipSpeed * radarGame.blipDir) % (Math.PI * 2);
      const { bx, by } = getRadarBlipCoords();

      let angleDiff = Math.abs(((radarAngle - radarGame.blipAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const pulse = angleDiff < 0.45 ? 1 : 0.45;

      ctx.fillStyle = `rgba(255, 49, 85, ${pulse})`;
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 49, 85, ${pulse * 0.7})`;
      ctx.beginPath();
      ctx.arc(bx, by, 13 + Math.sin(timestamp * 0.01) * 3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#ffe08a";
      ctx.font = "10px monospace";
      ctx.fillText("ROGUE_SAT", bx + 11, by - 6);

      const dist = Math.hypot(radarGame.reticleX - bx, radarGame.reticleY - by);
      const lockedOn = dist <= 26;
      const retColor = lockedOn ? green : "#00eaff";

      ctx.strokeStyle = retColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(radarGame.reticleX, radarGame.reticleY, 16, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(radarGame.reticleX - 22, radarGame.reticleY);
      ctx.lineTo(radarGame.reticleX - 10, radarGame.reticleY);
      ctx.moveTo(radarGame.reticleX + 10, radarGame.reticleY);
      ctx.lineTo(radarGame.reticleX + 22, radarGame.reticleY);
      ctx.moveTo(radarGame.reticleX, radarGame.reticleY - 22);
      ctx.lineTo(radarGame.reticleX, radarGame.reticleY - 10);
      ctx.moveTo(radarGame.reticleX, radarGame.reticleY + 10);
      ctx.lineTo(radarGame.reticleX, radarGame.reticleY + 22);
      ctx.stroke();
      ctx.lineWidth = 1;

      ctx.fillStyle = green;
      ctx.font = "10px monospace";
      ctx.fillText(`TRIANGULATION ACTIVE // LOCKS: ${radarGame.locks}/${radarGame.targetLocks}`, 10, 16);
      updateRadarHudText();
      return;
    }

    const nodes = [
      { x: 45, y: h / 2, label: agentAlias.slice(0, 8), active: true, color: green },
      { x: 150, y: 38, label: "BROKER", active: true, color: gold },
      { x: 175, y: h - 38, label: scenario.ip, active: Boolean(activeContract), color: scenario.scanned || completed.includes(0) ? green : cyan },
      { x: 295, y: h / 2, label: "MAINFRAME", active: completed.length >= 3, color: completed.length >= 6 ? green : cyan },
      { x: w - 48, y: h / 2, label: completed.length >= 8 ? "DARKNET" : "OMEGA", active: completed.length >= 7, color: completed.includes(7) ? green : red }
    ];

    const links = [[0, 1], [0, 2], [2, 3], [3, 4]];
    links.forEach(([a, b]) => {
      if (!nodes[b].active) return;
      ctx.strokeStyle = trace >= 65 ? "rgba(255,49,85,0.45)" : "rgba(255,49,85,0.35)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(nodes[a].x, nodes[a].y);
      ctx.lineTo(nodes[b].x, nodes[b].y);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    const pulseX = 45 + ((radarAngle / (Math.PI * 2)) * (w - 60));
    ctx.strokeStyle = trace >= 65 ? "rgba(255,49,85,0.35)" : "rgba(0,255,157,0.22)";
    ctx.beginPath();
    ctx.moveTo(pulseX, 0);
    ctx.lineTo(pulseX, h);
    ctx.stroke();

    nodes.forEach(n => {
      if (!n.active) return;
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#cfe6f5";
      ctx.font = "10px monospace";
      ctx.fillText(n.label, n.x - 24, n.y - 10);
    });
  }
  function startRadarRender() {
    if (!document.hidden && !radarFrameId && radarCanvas) {
      radarFrameId = window.requestAnimationFrame(drawRadar);
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (radarFrameId) window.cancelAnimationFrame(radarFrameId);
      radarFrameId = 0;
    } else {
      startRadarRender();
    }
  });
  startRadarRender();

  // --- 10. COUNTER-TRACE ENGINE ---
  function clearActiveMinigame() {
    if (activeMiniCleanup) {
      activeMiniCleanup();
      activeMiniCleanup = null;
    }
  }

  function addPenalty(baseAmount) {
    const mult = upgrades.includes("ghost") ? 0.6 : 1;
    setTrace(trace + Math.round(baseAmount * mult));
  }

  function setTrace(val) {
    trace = Math.max(0, Math.min(100, Math.round(val)));
    const traceText = document.getElementById("traceText");
    const traceFill = document.getElementById("traceFill");
    const tracePanel = document.getElementById("tracePanel");
    const sysStatus = document.getElementById("sysStatus");

    traceText.textContent = trace + "%";
    traceFill.style.width = trace + "%";
    save();

    const danger = trace >= 65 || (activeContract && activeContract.mod === "ZERO-TRACE" && trace >= 20);
    tracePanel.classList.toggle("danger", danger);
    sysStatus.classList.toggle("alert", danger);
    sysStatus.innerHTML = danger ? "<i></i> TRACE!" : "<i></i> ONLINE";

    if (activeContract && activeContract.mod === "ZERO-TRACE" && trace > 30) {
      failActiveContract("Zero-Trace threshold (30%) exceeded!");
      return;
    }

    if (trace >= 100) {
      if (activeContract) {
        failActiveContract("Counter-trace reached 100%!");
        return;
      }
      lockedUntil = Date.now() + 4000;
      triggerShake();
      sfx.err();
      print("COUNTER-TRACE 100%! CONNECTION LOCKED FOR 4 SECONDS.", "error-line", true);
      setTrace(20);
    }
  }

  setInterval(() => {
    if (Date.now() < lockedUntil || !activeContract) return;
    const missionIndex = activeContract.isFreelance ? 3 : activeContract.index;
    if (missionIndex >= 2 && trace > 0 && trace < 100) {
      const step = upgrades.includes("ghost") ? 1 : 2;
      setTrace(trace + step);
      if (trace >= 80) sfx.warn();
    }
  }, 1500);

  // --- 11. MINIGAMES (4x4 HEX BREACH & FREQUENCY TUNER) ---
  function launchHexMinigame(onSuccess) {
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

    activeMiniCleanup = () => clearInterval(timerId);

    gridCodes.forEach(code => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "hex-cell";
      cell.textContent = code;
      cell.addEventListener("click", () => {
        if (!activeMiniCleanup) return;
        if (code === targetSeq[step]) {
          sfx.tap();
          cell.classList.add("used");
          const badge = box.querySelector(`#hseq_${step}`);
          if (badge) badge.classList.add("matched");
          step++;
          if (step >= targetSeq.length) {
            clearActiveMinigame();
            timerEl.textContent = "CRACKED";
            if (misses === 0 && (Date.now() - startTime) < 6000) unlockBadge("hex_surgeon");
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

    terminal.appendChild(box);
    terminal.scrollTop = terminal.scrollHeight;
  }

  function launchTunerMinigame(onSuccess) {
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
      if (document.hidden || timestamp - lastWavePaint < 33) { animId = requestAnimationFrame(renderWave); return; }
      lastWavePaint = timestamp;
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = "#04080e";
      ctx.fillRect(0, 0, w, h);

      const diff = Math.abs(targetFreq - currentFreq);
      const sync = Math.max(0, Math.round(100 - diff * 2.5));
      syncLabel.textContent = `SYNC: ${sync}%`;
      syncLabel.style.color = diff <= 3 ? "#00ff9d" : "#ff3155";

      ctx.strokeStyle = "rgba(255, 176, 0, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x < w; x++) {
        const y = h / 2 + Math.sin((x * 0.04) * (targetFreq / 40) + phase) * 22;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = diff <= 3 ? "#00ff9d" : "#ff3155";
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

    activeMiniCleanup = () => {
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
      if (!activeMiniCleanup) return;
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

    terminal.appendChild(box);
    terminal.scrollTop = terminal.scrollHeight;
  }

  // --- 12. UI, VISUAL MARKET & MEDALS RENDERING ---
  function save() {
    try {
      localStorage.setItem("hs_xp", JSON.stringify(xp));
      localStorage.setItem("hs_credits", JSON.stringify(credits));
      localStorage.setItem("hs_completed", JSON.stringify(completed));
      localStorage.setItem("hs_upgrades", JSON.stringify(upgrades));
      localStorage.setItem("hs_badges", JSON.stringify(badges));
      localStorage.setItem("hs_bounties", JSON.stringify(bountyCount));
      localStorage.setItem("hs_alias", JSON.stringify(agentAlias));
      localStorage.setItem("hs_crt", JSON.stringify(crtEnabled));
      localStorage.setItem("hs_runtime", JSON.stringify({ scenario, pendingOffer, activeContract, trace }));
    } catch {}
  }

  function getRank() {
    if (xp >= 2800) return "OVERLORD";
    if (xp >= 2100) return "SINGULARITY";
    if (xp >= 1500) return "PHANTOM";
    if (xp >= 1000) return "ARCHITECT";
    if (xp >= 500) return "ELITE";
    if (xp >= 250) return "HACKER";
    if (xp >= 100) return "NOVICE";
    return "ROOKIE";
  }

  function renderVisualMarket() {
    if (!marketGrid) return;
    document.getElementById("marketWalletTag").textContent = `${credits} ₵ AVAILABLE`;
    marketGrid.innerHTML = "";

    shopCatalog.forEach(item => {
      const owned = item.type === "perm" && upgrades.includes(item.id);
      const card = document.createElement("div");
      card.className = "shop-card" + (owned ? " owned" : "");
      card.innerHTML = `
        <div>
          <div class="shop-head">
            <span>${item.name}</span>
            <span class="shop-price">${owned ? "INSTALLED" : item.cost + " ₵"}</span>
          </div>
          <p style="margin-top:6px">${item.desc}</p>
        </div>
        <button type="button" class="shop-buy-btn" ${owned ? "disabled" : ""}>
          ${owned ? "HARDWARE ACTIVE" : `INSTALL (${item.cost} ₵)`}
        </button>
      `;
      if (!owned) {
        card.querySelector("button").addEventListener("click", () => {
          execute(`buy ${item.id}`);
        });
      }
      marketGrid.appendChild(card);
    });
  }

  function renderVisualMedals() {
    if (!medalGrid) return;
    document.getElementById("medalCountTag").textContent = `${badges.length}/${badgeCatalog.length} UNLOCKED`;
    medalGrid.innerHTML = "";

    badgeCatalog.forEach(b => {
      const has = badges.includes(b.id);
      const card = document.createElement("div");
      card.className = "medal-card" + (has ? " unlocked" : "");
      card.innerHTML = `
        <div class="medal-head">
          <span style="color:${has ? "var(--green)" : "var(--muted)"}">${has ? "★ " + b.name : "☆ " + b.name}</span>
          <span style="font-size:9px;color:${has ? "var(--green)" : "var(--muted)"}">${has ? "EARNED" : "LOCKED"}</span>
        </div>
        <p>${b.desc}</p>
      `;
      medalGrid.appendChild(card);
    });
  }

  function renderActiveCard() {
    const currentAct = completed.length >= 7 ? 3 : completed.length >= 3 ? 2 : 1;
    document.getElementById("actTag").textContent =
      completed.length >= 8 ? `FREELANCE // ${bountyCount} DONE` : `ACT ${currentAct} // ${completed.length}/8`;
    document.getElementById("radarTag").textContent =
      radarGame.active ? "TRIANGULATING" : activeContract ? "TARGET LOCKED" : "STANDBY";
    document.getElementById("activeJobBadge").textContent =
      activeContract ? activeContract.name : "AWAITING CONTRACT";

    if (activeContract) {
      missionsList.innerHTML = `
        <div class="mission active">
          <span class="mission-number">${activeContract.num}</span>
          <span class="mission-info">
            <strong>${activeContract.name}</strong>
            <small>${activeContract.desc}</small>
          </span>
          <span class="mission-status" style="color:var(--green)">LIVE</span>
        </div>
      `;
    } else if (pendingOffer) {
      missionsList.innerHTML = `
        <div class="mission">
          <span class="mission-number">?</span>
          <span class="mission-info">
            <strong>PENDING: ${pendingOffer.name}</strong>
            <small>Tap ACCEPT CONTRACT above or type 'accept' in SHELL.</small>
          </span>
          <span class="mission-status" style="color:var(--gold)">OFFER</span>
        </div>
      `;
    }
  }

  function renderQuickButtons() {
    const buttons = [];

    if (!activeContract) {
      buttons.push({ label: "ACCEPT JOB", cmd: "accept", gold: true });
      buttons.push({ label: "VIEW COMMS", tab: "comms" });
      if (completed.length >= 8) buttons.push({ label: "NEW OFFER", cmd: "decline" });
    } else if (activeContract.isFreelance) {
      if (activeContract.kind === "RADAR") {
        buttons.push({ label: "OPEN RADAR", cmd: "track", gold: true });
      } else {
        buttons.push({ label: activeContract.kind, cmd: activeContract.startCmd });
      }
    } else {
      const idx = activeContract.index;
      if (idx === 0) {
        buttons.push(scenario.scanned
          ? { label: `PROBE ${scenario.ip}`, cmd: `probe ${scenario.ip}` }
          : { label: "SCAN", cmd: "scan" });
      } else if (idx === 1) {
        buttons.push({ label: "CAT CIPHER", cmd: "cat cipher.enc" });
        buttons.push({ label: "DECODE", cmd: `decode ${scenario.b64}` });
        buttons.push({ label: "DECRYPT", cmd: `decrypt ${scenario.word}` });
      } else if (idx === 2) {
        buttons.push(scenario.psChecked
          ? { label: `KILL ${scenario.pid}`, cmd: `kill ${scenario.pid}` }
          : { label: "PS", cmd: "ps" });
      } else if (idx === 3) {
        buttons.push({ label: "SQL BYPASS", cmd: "inject ' OR 1=1 --" });
      } else if (idx === 4) {
        buttons.push(scenario.sniffed
          ? { label: `AUTH ${scenario.token}`, cmd: `auth ${scenario.token}` }
          : { label: "TUNE SIGNAL", cmd: "tune" });
      } else if (idx === 5) {
        buttons.push({ label: "OPEN RADAR", cmd: "track", gold: true });
      } else if (idx === 6) {
        buttons.push({ label: "HEX BREACH", cmd: "breach" });
      } else if (idx === 7) {
        const stageCmds = [
          { label: "START OMEGA", cmd: "omega" },
          { label: "1: SCAN", cmd: "scan" },
          { label: "2: DECRYPT", cmd: `decrypt ${scenario.word}` },
          { label: "3: SQL INJECT", cmd: "inject ' OR 1=1 --" },
          { label: "4: RADAR LOCK", cmd: "track", gold: true },
          { label: "5: HEX BREACH", cmd: "breach" },
          { label: `6: KILL ${scenario.pid}`, cmd: `kill ${scenario.pid}` }
        ];
        buttons.push(stageCmds[scenario.omegaStage] || stageCmds[0]);
      }
    }

    if (trace >= 25 && (!activeContract || activeContract.mod !== "NO-SPOOF")) {
      buttons.push({ label: "SPOOF", cmd: "spoof", warn: true });
    }
    buttons.push({ label: "TUTOR", cmd: "tutor" });
    buttons.push({ label: "MARKET (₵)", tab: "market", gold: true });

    quickCommands.innerHTML = "";
    buttons.forEach(b => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = b.label;
      if (b.warn) btn.className = "warn-btn";
      if (b.gold) btn.className = "gold-btn";
      btn.addEventListener("click", () => {
        if (b.tab) { sfx.tap(); switchTab(b.tab); }
        else execute(b.cmd);
      });
      quickCommands.appendChild(btn);
    });
  }

  function update() {
    document.getElementById("xp").textContent = xp;
    document.getElementById("credits").textContent = credits;
    document.getElementById("rank").textContent = getRank();
    document.getElementById("deckTag").textContent = `DECK LVL ${upgrades.length}`;
    document.getElementById("btnSoundTop").textContent = soundEnabled ? "SFX: ON" : "SFX: OFF";
    renderActiveCard();
    renderQuickButtons();
    renderVisualMarket();
    renderVisualMedals();
    save();
  }

  // --- 13. PLAIN-ENGLISH TUTOR ---
  function runTutor() {
    if (!activeContract) {
      print("TUTOR: Open the COMMS tab (or tap ACCEPT JOB) to read THE_BROKER's contract offer and accept it!", "tutor-line");
      return;
    }
    if (activeContract.isFreelance) {
      if (activeContract.kind === "RADAR") {
        print("TUTOR (Orbital Radar Contract): Open the RADAR tab (or run 'track'), tap directly on the moving red ROGUE_SAT blip 3 times to lock its coordinates!", "tutor-line");
      } else {
        print(`TUTOR (Freelance Contract): Run '${activeContract.startCmd}' to complete ${activeContract.name}. Modifier: ${activeContract.mod}.`, "tutor-line");
      }
      return;
    }
    const tips = [
      `CONTRACT 01: Run 'scan' to find which IP address has an open port, then run 'probe ${scenario.ip}' to collect its fingerprint.`,
      `CONTRACT 02: Run 'cat cipher.enc' to read the Base64 code, 'decode ${scenario.b64}' to translate it, then 'decrypt ${scenario.word}'.`,
      `CONTRACT 03: Run 'ps' to spot the rogue spy PID, then quickly run 'kill ${scenario.pid}' before Trace hits 100%.`,
      `CONTRACT 04: Type "inject ' OR 1=1 --" to trick the bank's SQL login check into letting you in without a password.`,
      `CONTRACT 05: Run 'tune' to align the two radio waves with the slider and tap LOCK, then run 'auth ${scenario.token}'.`,
      `CONTRACT 06 (Orbital Radar): Open RADAR (or run 'track'). Tap directly on the moving red ROGUE_SAT blip 3 times (or aim and tap LOCK BLIP) to triangulate it!`,
      `CONTRACT 07: Run 'breach' to open a 4x4 hex code grid. Tap the 3 target codes shown at the top in exact order.`,
      `CONTRACT 08 (Omega Boss): Type 'omega' to begin the 6-stage heist (scan -> decrypt -> inject -> track -> breach -> kill).`
    ];
    print("TUTOR BRIEFING:", "tutor-line");
    print(tips[activeContract.index], "tutor-line");
  }

  // --- 14. COMMAND EXECUTION ---
  const history = [];
  let historyIndex = -1;

  function requireActiveContract() {
    if (!activeContract) {
      print("No active contract! Tap ACCEPT JOB or open COMMS first.", "warn-line");
      return false;
    }
    return true;
  }

  function execute(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return;

    if (Date.now() < lockedUntil) {
      const sec = Math.ceil((lockedUntil - Date.now()) / 1000);
      print(`TERMINAL LOCKED BY COUNTER-TRACE (${sec}s remaining)...`, "error-line", true);
      return;
    }

    history.unshift(trimmed);
    historyIndex = -1;
    print("> " + trimmed, "user-line", true);

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(" ");

    if (cmd === "clear") {
      clearActiveMinigame();
      printQueue.length = 0;
      if (typingInterval) window.clearInterval(typingInterval);
      typingInterval = null;
      isTyping = false;
      terminal.innerHTML = '<div class="terminal-title">CYBER_OS KERNEL v8.1 // ENCRYPTED SESSION</div>';
      return;
    }

    if (cmd === "boot") { runBootSequence(false); return; }
    if (cmd === "accept") { acceptOffer(); return; }
    if (cmd === "decline") { declineOffer(); return; }
    if (cmd === "tutor" || cmd === "explain") { runTutor(); return; }
    if (cmd === "comms") { switchTab("comms"); return; }
    if (cmd === "radar") { switchTab("radar"); return; }

    if (cmd === "help") {
      print("OS:     accept, decline, tutor, boot, comms, radar, shop, buy <id>, badges, alias <name>, crt, theme <name>, sound, reset, clear");
      print("TOOLS:  decode <b64>, spoof, ls, cat <file>, scan, probe <ip>, decrypt <word>, ps, kill <pid>");
      print("CYBER:  inject <sql>, tune, sniff, auth <token>, track, breach, omega");
      return;
    }

    if (cmd === "status") {
      print(`CALLSIGN: ${agentAlias} | RANK: ${getRank()} (${xp} XP) | WALLET: ${credits} ₵ | TRACE: ${trace}%`);
      return;
    }

    if (cmd === "alias") {
      const clean = arg.replace(/[^a-zA-Z0-9_-]/g, "").toUpperCase().slice(0, 14);
      if (!clean) { print("Usage: alias <CALLSIGN> (letters/numbers, max 14 chars)", "error-line"); return; }
      agentAlias = clean;
      document.getElementById("agentName").textContent = agentAlias;
      sfx.ok();
      print(`Callsign updated to: ${agentAlias}`, "success-line");
      save();
      return;
    }

    if (cmd === "crt") {
      crtEnabled = !crtEnabled;
      document.body.classList.toggle("crt-on", crtEnabled);
      sfx.tap();
      print(`CRT scanline filter: ${crtEnabled ? "ENABLED" : "DISABLED"}`, "success-line");
      save();
      return;
    }

    if (cmd === "sound") {
      soundEnabled = !soundEnabled;
      document.getElementById("btnSoundTop").textContent = soundEnabled ? "SFX: ON" : "SFX: OFF";
      print("Audio: " + (soundEnabled ? "ON" : "MUTED"), "success-line");
      return;
    }

    if (cmd === "theme") {
      const t = themes[arg.toLowerCase()];
      if (!t) { print("Themes: cyan, amber, matrix, crimson", "error-line"); return; }
      Object.entries(t).forEach(([k, v]) => document.documentElement.style.setProperty(k, v));
      print("HUD theme updated.", "success-line");
      return;
    }

    if (cmd === "badges") {
      print(`=== ACHIEVEMENT MEDALS (${badges.length}/${badgeCatalog.length}) ===`, "warn-line");
      badgeCatalog.forEach(b => {
        const has = badges.includes(b.id);
        print(`${has ? "[★ UNLOCKED]" : "[  LOCKED  ]"} ${b.name} — ${b.desc}`, has ? "success-line" : "system-text");
      });
      switchTab("medals");
      return;
    }

    if (cmd === "shop") {
      print(`=== DARKNET BLACK MARKET (WALLET: ${credits} ₵) ===`, "warn-line");
      shopCatalog.forEach(item => {
        const owned = item.type === "perm" && upgrades.includes(item.id);
        print(`[${item.id.toUpperCase()}] ${item.name} — ${owned ? "INSTALLED" : item.cost + " ₵"} :: ${item.desc}`, owned ? "success-line" : "system-text");
      });
      switchTab("market");
      return;
    }

    if (cmd === "buy") {
      const id = arg.toLowerCase();
      const item = shopCatalog.find(u => u.id === id);
      if (!item) { print("Unknown item. Type 'shop' to view Black Market stock.", "error-line"); return; }
      if (item.type === "perm" && upgrades.includes(id)) { print(`${item.name} is already installed.`, "warn-line"); return; }
      if (credits < item.cost) { print(`Insufficient Cyber Credits (Need ${item.cost} ₵, have ${credits} ₵).`, "error-line"); sfx.err(); return; }

      credits -= item.cost;
      if (item.type === "perm") {
        upgrades.push(id);
        sfx.ok();
        print(`HARDWARE INSTALLED: ${item.name}! (-${item.cost} ₵)`, "success-line");
        if (upgrades.length === 3) unlockBadge("max_deck");
      } else if (id === "wipe") {
        setTrace(0);
        sfx.ok();
        print(`TRACE WIPE EXECUTED: Counter-trace dropped to 0%! (-${item.cost} ₵)`, "success-line");
      }
      update();
      return;
    }

    if (cmd === "decode") {
      if (!arg) { print("Usage: decode <base64_string>", "error-line"); return; }
      try { print("DECODED OUTPUT: " + atob(arg), "success-line"); }
      catch { print("Invalid Base64 string.", "error-line"); }
      return;
    }

    if (cmd === "spoof") {
      if (activeContract && activeContract.mod === "NO-SPOOF") {
        print("SPOOF BLOCKED: Active contract has [NO-SPOOF] modifier!", "error-line");
        sfx.err();
        return;
      }
      const cooldown = upgrades.includes("proxy") ? 2000 : 6000;
      const drop = upgrades.includes("proxy") ? 55 : 40;
      if (Date.now() - lastSpoof < cooldown) {
        print(`Proxy relay cooling down (${Math.ceil((cooldown - (Date.now() - lastSpoof)) / 1000)}s)...`, "warn-line");
        return;
      }
      lastSpoof = Date.now();
      setTrace(trace - drop);
      sfx.ok();
      print(`MAC & IP spoofed. Counter-trace dropped by ${drop}%.`, "success-line");
      renderQuickButtons();
      return;
    }

    if (cmd === "ls") { print("FILES: " + Object.keys(getFiles()).join("   ")); return; }

    if (cmd === "cat") {
      const content = getFiles()[arg.toLowerCase()];
      if (!content) { print("File not found. Run 'ls'.", "error-line"); return; }
      print(content);
      return;
    }

    if (cmd === "reset") {
      clearActiveMinigame();
      stopRadarGame();
      if (contractTimer) { clearInterval(contractTimer); contractTimer = null; }
      ["hs_xp", "hs_credits", "hs_completed", "hs_upgrades", "hs_badges", "hs_bounties", "hs_runtime"].forEach(k => localStorage.removeItem(k));
      xp = 0; credits = 0; completed = []; upgrades = []; badges = []; bountyCount = 0;
      setTrace(0);
      queueNextOffer(false);
      print("All progress, wallet balance, medals & upgrades reset.", "warn-line");
      return;
    }

    // --- CONTRACT EXECUTION COMMANDS ---
    if (!requireActiveContract()) return;
    const cIdx = activeContract.isFreelance ? -1 : activeContract.index;

    if (cmd === "omega") {
      if (cIdx !== 7) { print("Not available on this contract.", "error-line"); return; }
      scenario.omegaStage = 1;
      setTrace(Math.max(trace, 25));
      sfx.scan();
      print("=== OMEGA CORE HEIST INITIATED ===", "warn-line");
      print("STAGE 1/6: Sweep the Omega subnet with 'scan'.");
      renderQuickButtons();
      return;
    }

    if (cmd === "scan") {
      if (cIdx === 7 && scenario.omegaStage === 1) {
        sfx.scan();
        scenario.omegaStage = 2;
        print(`Omega gateway located at ${scenario.ip}.`);
        print(`STAGE 2/6: Decrypt Omega key (${scenario.b64}) using 'decrypt <WORD>'.`, "warn-line");
        renderQuickButtons();
        return;
      }
      if (cIdx !== 0) { print("This contract doesn't require a subnet scan.", "warn-line"); return; }
      sfx.scan();
      scenario.scanned = true;
      setTrace(trace + 15);
      print("Sweeping target subnet...");
      print(`${scenario.decoyIp}  [CLOSED]   Filtered`);
      print(`${scenario.ip}  [EXPOSED]  SSH PORT 22 OPEN`, "success-line");
      print(`Run 'probe ${scenario.ip}' to capture fingerprint.`);
      renderQuickButtons();
      return;
    }

    if (cmd === "probe") {
      if (cIdx !== 0) { print("Wrong tool for this contract.", "error-line"); return; }
      if (!scenario.scanned) { print("Run 'scan' first.", "error-line"); return; }
      if (arg === scenario.ip) { finishActiveContract(); }
      else { addPenalty(25); triggerShake(); sfx.err(); print("Wrong target! Intrusion alert (+trace).", "error-line"); }
      return;
    }

    if (cmd === "decrypt") {
      if (activeContract.isFreelance && activeContract.kind === "DECRYPT") {
        if (arg.toUpperCase() === scenario.word) { finishActiveContract(); }
        else { addPenalty(20); sfx.err(); print(`Wrong key! Decode ${scenario.b64}`, "error-line"); }
        return;
      }
      if (cIdx === 7 && scenario.omegaStage === 2) {
        if (arg.toUpperCase() === scenario.word) {
          sfx.ok();
          scenario.omegaStage = 3;
          print("Omega key accepted!");
          print("STAGE 3/6: Bypass Omega SQL vault with inject ' OR 1=1 --", "warn-line");
          renderQuickButtons();
        } else { addPenalty(20); sfx.err(); print(`Wrong key! Hint: decode ${scenario.b64}`, "error-line"); }
        return;
      }
      if (cIdx !== 1) { print("Wrong tool for this contract.", "error-line"); return; }
      if (arg.toUpperCase() === scenario.word) { finishActiveContract(); }
      else { addPenalty(25); triggerShake(); sfx.err(); print("Invalid key! Check 'cat cipher.enc' & 'decode'.", "error-line"); }
      return;
    }

    if (cmd === "ps") {
      if (cIdx !== 2) { print("Process list clean for this contract.", "warn-line"); return; }
      scenario.psChecked = true;
      setTrace(Math.max(trace, 25));
      print("PID   USER    COMMAND");
      print("101   root    kernel_task");
      print(`${scenario.pid}   unknown ghost_daemon [ACTIVE BEACON]`, "error-line");
      print(`Run 'kill ${scenario.pid}' before trace hits 100%!`);
      renderQuickButtons();
      return;
    }

    if (cmd === "kill") {
      if (activeContract.isFreelance && activeContract.kind === "KILL") {
        if (arg === String(scenario.pid)) { finishActiveContract(); }
        else { addPenalty(25); sfx.err(); print(`Wrong PID! Target is ${scenario.pid}.`, "error-line"); }
        return;
      }
      if (cIdx === 7 && scenario.omegaStage === 6) {
        if (arg === String(scenario.pid)) {
          print("OMEGA SENTINEL TERMINATED! CORE CAPTURED.");
          finishActiveContract();
        } else { addPenalty(25); sfx.err(); print(`Invalid PID! Target Omega Sentinel PID is ${scenario.pid}.`, "error-line"); }
        return;
      }
      if (cIdx !== 2) { print("Wrong tool for this contract.", "error-line"); return; }
      if (!scenario.psChecked) { print("Run 'ps' first.", "error-line"); return; }
      if (arg === String(scenario.pid)) { finishActiveContract(); }
      else { addPenalty(30); triggerShake(); sfx.err(); print("Wrong PID! Alarm triggered.", "error-line"); }
      return;
    }

    if (cmd === "inject") {
      if (cIdx === 7 && scenario.omegaStage === 3) {
        if (arg.includes("1=1")) {
          sfx.ok();
          scenario.omegaStage = 4;
          print("Omega SQL vault bypassed!");
          print("STAGE 4/6: Triangulate Omega orbital relay on RADAR using 'track'.", "warn-line");
          renderQuickButtons();
        } else { addPenalty(20); sfx.err(); print("SQL blocked. Try: inject ' OR 1=1 --", "error-line"); }
        return;
      }
      if (cIdx !== 3) { print("Wrong tool for this contract.", "error-line"); return; }
      if (arg.includes("1=1")) {
        print("SQL condition evaluated TRUE. Admin session hijacked.");
        finishActiveContract();
      } else { addPenalty(30); triggerShake(); sfx.err(); print("WAF blocked payload. Hint: inspect 'cat auth.sql'.", "error-line"); }
      return;
    }

    if (cmd === "tune" || cmd === "sniff") {
      if (activeContract.isFreelance && activeContract.kind === "TUNE") {
        print("Locking onto freelance carrier signal...");
        launchTunerMinigame(() => finishActiveContract());
        return;
      }
      if (cIdx !== 4) { print("Wrong tool for this contract.", "error-line"); return; }
      setTrace(Math.max(trace + 15, 30));
      print("Opening Carrier Frequency Tuner... Align the two waves and tap LOCK!");
      launchTunerMinigame(() => {
        scenario.sniffed = true;
        print(`INTERCEPTED BEARER TOKEN: ${scenario.token}`, "success-line");
        print(`Run 'auth ${scenario.token}' to authenticate.`);
        renderQuickButtons();
      });
      return;
    }

    if (cmd === "auth") {
      if (cIdx !== 4) { print("Wrong tool for this contract.", "error-line"); return; }
      if (!scenario.sniffed) { print("Run 'tune' first to intercept the token.", "error-line"); return; }
      if (arg.toUpperCase() === scenario.token) { finishActiveContract(); }
      else { addPenalty(30); triggerShake(); sfx.err(); print("Invalid token!", "error-line"); }
      return;
    }

    if (cmd === "track" || cmd === "triangulate") {
      if (activeContract.isFreelance && activeContract.kind === "RADAR") {
        print("Switching to ORBITAL RADAR... Tap the moving rogue blip 3 times to lock!", "warn-line");
        startRadarGame(() => finishActiveContract());
        return;
      }
      if (cIdx === 7 && scenario.omegaStage === 4) {
        print("Switching to ORBITAL RADAR... Lock the Omega relay blip 3 times!", "warn-line");
        startRadarGame(() => {
          scenario.omegaStage = 5;
          print("STAGE 5/6: Crack the Omega hex grid using 'breach'.", "warn-line");
          renderQuickButtons();
        });
        return;
      }
      if (cIdx !== 5) { print("Wrong tool for this contract.", "error-line"); return; }
      setTrace(Math.max(trace, 20));
      print("Switching to ORBITAL RADAR... Tap the moving rogue blip 3 times to lock its coordinates!", "warn-line");
      startRadarGame(() => finishActiveContract());
      return;
    }

    if (cmd === "breach") {
      if (activeContract.isFreelance && activeContract.kind === "HEX") {
        print("Initializing Freelance 4x4 Hex Matrix...", "warn-line");
        launchHexMinigame(() => finishActiveContract());
        return;
      }
      if (cIdx === 7 && scenario.omegaStage === 5) {
        print("Initializing Omega 4x4 Hex Matrix...", "warn-line");
        launchHexMinigame(() => {
          scenario.omegaStage = 6;
          print(`STAGE 6/6 FINAL: Terminate Omega Sentinel PID ${scenario.pid} with 'kill ${scenario.pid}'!`, "warn-line");
          renderQuickButtons();
        });
        return;
      }
      if (cIdx !== 6) { print("Wrong tool for this contract.", "error-line"); return; }
      setTrace(Math.max(trace, 30));
      print("Initializing 4x4 Firewall Hex Matrix... Tap the 3 target bytes in order!");
      launchHexMinigame(() => finishActiveContract());
      return;
    }

    addPenalty(10);
    sfx.err();
    print(`Unknown command '${cmd}'. Type 'help' or 'tutor'.`, "error-line");
  }

  // --- 15. INPUT & HISTORY LISTENERS ---
  form.addEventListener("submit", e => {
    e.preventDefault();
    execute(input.value);
    input.value = "";
  });

  input.addEventListener("keydown", e => {
    if (e.key === "ArrowUp" && history.length) {
      e.preventDefault();
      historyIndex = Math.min(historyIndex + 1, history.length - 1);
      input.value = history[historyIndex];
    } else if (e.key === "ArrowDown" && history.length) {
      e.preventDefault();
      historyIndex = Math.max(historyIndex - 1, -1);
      input.value = historyIndex === -1 ? "" : history[historyIndex];
    }
  });

  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });
  window.setInterval(() => { if (activeContract) save(); }, 3000);

  // Boot: restore an active session when available, otherwise issue the first offer.
  if (activeContract) {
    setTrace(trace);
    renderCommsBox();
    update();
    const isRadarJob = (!activeContract.isFreelance && activeContract.index === 5) ||
                       (activeContract.isFreelance && activeContract.kind === "RADAR");
    if (isRadarJob) {
      startRadarGame(() => finishActiveContract());
    }
    if (activeContract.mod === "20S BLITZ" && Number.isFinite(activeContract.timeLeft)) {
      contractTimer = setInterval(() => {
        if (!activeContract) return;
        activeContract.timeLeft--;
        save();
        if (activeContract.timeLeft <= 0) failActiveContract("20-Second Blitz timer expired!");
        else renderCommsBox();
      }, 1000);
    }
    print(`CYBER_OS v8.1 session restored, ${agentAlias}. Active contract: ${activeContract.name}.`, "success-line", true);
  } else if (pendingOffer) {
    renderCommsBox();
    update();
    print(`CYBER_OS v8.1 online, ${agentAlias}. Pending transmission restored in COMMS.`, "broker-line", true);
  } else {
    queueNextOffer(false);
    print(`CYBER_OS v8.1 online, ${agentAlias}. Incoming transmission in COMMS—tap ACCEPT JOB to start.`, "broker-line");
  }

  runBootSequence(true);
})();
