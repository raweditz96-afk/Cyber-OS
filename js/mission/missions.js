import { state, generateScenario } from "../core/state.js";
import { print } from "../terminal/terminal.js";

export const campaignContracts = [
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

export function buildFreelanceOffer() {
  const scenario = generateScenario();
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

export function runTutor() {
  const { activeContract, scenario } = state;
  if (!activeContract) {
    print("TUTOR: Open the COMMS tab (or tap ACCEPT JOB) to read THE_BROKER's contract offer and accept it!", "tutor-line");
    return;
  }
  if (activeContract.isFreelance) {
    if (activeContract.kind === "RADAR") {
      print("TUTOR (Orbital Radar Contract): Open the RADAR tab (or run 'track'), tap directly on the moving crimson ROGUE_SAT blip 3 times to lock its coordinates!", "tutor-line");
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
    `CONTRACT 06 (Orbital Radar): Open RADAR (or run 'track'). Tap directly on the moving crimson ROGUE_SAT blip 3 times (or aim and tap LOCK BLIP) to triangulate it!`,
    `CONTRACT 07: Run 'breach' to open a 4x4 hex code grid. Tap the 3 target codes shown at the top in exact order.`,
    `CONTRACT 08 (Omega Boss): Type 'omega' to begin the 6-stage heist (scan -> decrypt -> inject -> track -> breach -> kill).`
  ];
  print("TUTOR BRIEFING:", "tutor-line");
  print(tips[activeContract.index], "tutor-line");
}
