// Data-driven Special Operations. Everything is FICTIONAL and sandboxed:
// invented orgs, *.test domains, RFC-5737 documentation IPs, simulated logs only.
import { weave, T, hhmmss, toHex, rotText, pub, pub2, lan, WORDS, USERS, HOSTS, norm } from "./gen.js";

export const TIERS = {
  BEGINNER: { label: "BEGINNER", order: 0, color: "#8cffc1" },
  INTERMEDIATE: { label: "INTERMEDIATE", order: 1, color: "#ffc56b" },
  ADVANCED: { label: "ADVANCED", order: 2, color: "#ff8a5b" },
  ELITE: { label: "ELITE", order: 3, color: "#ff365b" }
};
export const RATINGS = { C: { mult: 0.8, min: 0 }, B: { mult: 1, min: 62 }, A: { mult: 1.2, min: 80 }, S: { mult: 1.5, min: 92 } };
export const ratingRank = r => ["C", "B", "A", "S"].indexOf(r);
export const rateScore = p => (p >= 92 ? "S" : p >= 80 ? "A" : p >= 62 ? "B" : "C");

const D = (s, f) => f; // readability helper (no-op)
const mkFlow = (r, t) => `${lan(r, 40)} -> ${r.f() > 0.5 ? pub(r) : lan(r, 40)}:${r.pick([80, 443, 53, 445, 22])} bytes=${r.int(300, 9000)} dur=${r.int(0, 9)}s`;

export const OPS = [
  // ───────────────────────── BEGINNER ─────────────────────────
  {
    id: "phish", name: "PHISHING POST-MORTEM", tier: "BEGINNER", campaign: null,
    xp: 110, cr: 150, time: null, par: 420, maxWrong: 8, drift: 0,
    story: () => "HR reports an employee entered credentials on a fake benefits page. Reconstruct what happened from the mail-gateway and web-proxy logs, then contain it. (Fictional corp: NORTHWIND.)",
    gen: r => {
      const real = "northwind-corp.test";
      const fake = r.pick([["northwind", "northwlnd"], ["northwind", "nortbwind"], ["northwind", "northvvind"]])[1] + "-corp.test";
      return { real, fake, victim: r.pick(USERS), attacker: pub(r), decoyIp: pub2(r), msg: "MSG-" + r.hex(4), sha: r.hex(10), tClick: T(9, 10 + r.int(0, 25)) };
    },
    logs: (c, r) => ({
      mail: weave(r, { count: 24, from: T(8, 30), to: T(11), mk: (r2) => `[gw] from=<${r2.pick(USERS)}@${c.real}> to=<${r2.pick(USERS)}@${c.real}> spf=pass dkim=pass id=MSG-${r2.hex(4)}` }, [
        { t: T(9, 2), ev: "E1", text: `[gw] from=<hr-benefits@${c.fake}> to=<${c.victim}@${c.real}> spf=FAIL dkim=none relay=[${c.attacker}] id=${c.msg} subject="Action required: benefits portal"` },
        { t: T(9, 41), decoy: true, text: `[gw] from=<news@partner-mail.test> to=<${c.victim}@${c.real}> spf=softfail dkim=pass relay=[${c.decoyIp}] id=MSG-${c.sha.slice(0, 4)} subject="Weekly partner digest"` },
        { t: T(9, 15), decoy: true, text: `[gw] from=<hr-benefits@${c.real}> to=<${c.victim}@${c.real}> spf=pass dkim=pass id=MSG-${c.sha.slice(4, 8)} subject="Benefits reminder (internal)"` },
        { t: T(9, 3), hid: "sha", text: `[gw] attach-scan id=${c.msg} file=benefits_form.html.js sha256=${c.sha}… verdict=MALICIOUS` }
      ]),
      proxy: weave(r, { count: 24, from: T(8, 30), to: T(11), mk: (r2) => `[prx] user=${r2.pick(USERS)} GET https://${r2.pick(["news.test", "docs.test", "cdn.test", "mail.test"])}/${r2.hex(4)} 200` }, [
        { t: c.tClick, ev: "E2", text: `[prx] user=${c.victim} POST https://${c.fake}/login 200 bytes_out=412 category=UNCATEGORIZED` },
        { t: c.tClick - 120, decoy: true, text: `[prx] user=${USERS.find(u => u !== c.victim)} GET https://${c.real}/benefits 200 category=HR` }
      ])
    }),
    evidence: { E1: { label: "Spoofed sender (SPF FAIL)" }, E2: { label: "Credential POST to lookalike" } },
    stages: [
      { id: "tri", title: "Triage the gateway & proxy logs", type: "collect", need: ["E1", "E2"],
        intro: () => "Read `logs mail` and `logs proxy`. Collect the TWO lines proving a spoofed message arrived AND the user submitted credentials. Tap a log line to prefill `collect`.",
        hint: c => `Look for spf=FAIL in mail, and a POST to ${c.fake.slice(0, 5)}… in proxy. Try: grep FAIL` },
      { id: "ip", title: "Identify the attacker's relay IP", type: "submit", requires: ["E1"], answer: c => c.attacker,
        intro: () => "Submit the sending relay IP from the spoofed message:  submit <ip>",
        hint: () => "The relay=[…] field in your collected mail line." },
      { id: "quar", title: "Quarantine the malicious message", type: "action", verb: "quarantine",
        check: (c, a) => ({ ok: norm(a) === c.msg, msg: `Message ${c.msg} pulled from every mailbox.`, bad: "No such message id in the gateway." }),
        intro: () => "Pull the message from all mailboxes:  quarantine <message-id>", hint: () => "The id= field in the spoofed message line." },
      { id: "contain", title: "Choose a containment response", type: "decision",
        intro: () => "Decide how to contain the compromised account. Tap an option or `choose <id>`.",
        options: [
          { id: "reset", label: "RESET PASSWORD ONLY", desc: "Fast, but leaves the workstation untouched.", flags: { contain: "reset" }, score: -6 },
          { id: "isolate", label: "RESET + ISOLATE WORKSTATION", desc: "Thorough. Costs a little time, safest outcome.", flags: { contain: "isolate" }, score: 4, bonus: { cr: 40 } },
          { id: "ignore", label: "LOG IT AND MOVE ON", desc: "Risky: the attacker keeps a live session.", flags: { contain: "ignore" }, score: -18, trace: 25, wrong: 1 }
        ], hint: () => "One option is clearly the textbook response." }
    ],
    hidden: [
      { id: "sha", name: "ATTACHMENT FINGERPRINT", desc: "Log the malicious attachment's hash.", kind: "evidence", bonus: { xp: 30, cr: 60 } },
      { id: "nohint", name: "SELF-TAUGHT", desc: "Finish without using a hint.", kind: "final", check: run => run.hints === 0, bonus: { xp: 20, cr: 40 } }
    ],
    ending: run => run.flags.contain === "isolate"
      ? { id: "clean", title: "CLEAN CONTAINMENT", text: "Account locked, workstation reimaged. Northwind never even noticed." }
      : { id: "partial", title: "PARTIAL CONTAINMENT", text: "The threat is handled, but a gap remains. Expect a follow-up audit." }
  },

  {
    id: "deaddrop", name: "DEAD DROP", tier: "BEGINNER", campaign: "NIGHTFALL", chapter: 1,
    xp: 160, cr: 210, time: null, par: 480, maxWrong: 8, drift: 0,
    story: () => "NIGHTFALL // CHAPTER 1. The Broker slides you a seized courier laptop image. The courier was feeding messages to a dead-drop run by HELIX GRID SYSTEMS (fictional). Find the relay, break the message, decide who gets the intel.",
    gen: r => {
      const key = "HELIX-" + r.hex(4);
      return { key, courier: "courier_k", relay: pub(r), cdn: pub2(r), box: r.hex(6), b64: btoa("KEY=" + key) };
    },
    logs: (c, r) => ({
      auth: weave(r, { count: 24, from: T(1, 30), to: T(4), mk: r2 => `sshd[${r2.int(200, 900)}]: ${r2.pick(["Accepted publickey", "Failed password", "Accepted password"])} for ${r2.pick(USERS)} from ${lan(r2)} port ${r2.int(30000, 60000)}` }, [
        { t: T(2, 9), ev: "E1", text: `sshd[611]: Accepted publickey for ${c.courier} from ${c.relay} port 44121 [EXTERNAL]` },
        { t: T(2, 11), decoy: true, text: `sshd[614]: Accepted publickey for ${c.courier} from ${c.cdn} port 51200 [EXTERNAL] ua=UptimeBot` },
        { t: T(2, 12), hid: "note", text: `# ${c.courier}: stash passphrase in the cron comment, never the notebook` }
      ]),
      net: weave(r, { count: 24, from: T(1, 30), to: T(4), mk: r2 => `[net] ${lan(r2)} -> ${pub(r2)}:${r2.pick([80, 443, 53, 123])} bytes=${r2.int(200, 9000)}` }, [
        { t: T(2, 14), ev: "E2", text: `[net] POST http://drop.helix-grid.test/box/${c.box} from=${c.relay} payload=${c.b64}` },
        { t: T(2, 15), decoy: true, text: `[net] GET http://uptime.test/ping from=${c.cdn} ua=UptimeBot payload=-` }
      ])
    }),
    evidence: { E1: { label: "Courier login from external relay" }, E2: { label: "Dead-drop upload (encoded payload)" } },
    stages: [
      { id: "tri", title: "Find the relay and the drop upload", type: "collect", need: ["E1", "E2"],
        intro: () => "Two sources: `logs auth`, `logs net`. Collect the courier's external login and the dead-drop upload. Beware routine monitoring traffic.",
        hint: () => "The monitoring bot (UptimeBot) is noise. Try: grep courier_k" },
      { id: "dec", title: "Decode the dead-drop payload", type: "submit", requires: ["E2"], answer: c => [c.key, "KEY=" + c.key],
        intro: () => "The payload is encoded. Use `decode <string>` then:  submit <key>", hint: () => "It's Base64. The decoded text has the form KEY=<value>." },
      { id: "blk", title: "Block the courier's relay", type: "action", verb: "block",
        check: (c, a) => ({ ok: a.trim() === c.relay, msg: `Relay ${c.relay} null-routed.`, bad: "That address isn't the courier's relay." }),
        intro: () => "Cut the relay:  block <ip>", hint: () => "The EXTERNAL address in the courier's login line, not the uptime probe." },
      { id: "who", title: "Decide who receives the intel", type: "decision",
        intro: () => "This choice echoes through the rest of NIGHTFALL.",
        options: [
          { id: "mara", label: "BRIEF MARA VOSS (CERT)", desc: "An honest investigator. Slower payout, loyal ally.", flags: { ch1: "mara" } },
          { id: "fixer", label: "SELL TO THE FIXER", desc: "Fast ₵ now. Debts come due later.", flags: { ch1: "fixer" }, bonus: { cr: 120 }, score: -4 },
          { id: "burn", label: "BURN THE EVIDENCE", desc: "No ties, no allies. You work alone.", flags: { ch1: "burn" }, score: -2 }
        ], hint: () => "No wrong answer. Think about who you'll want on your side in Chapter 4." }
    ],
    hidden: [
      { id: "note", name: "COURIER'S SLIP", desc: "Find the courier's careless note.", kind: "evidence", bonus: { xp: 30, cr: 60 } },
      { id: "clean", name: "NO FALSE STEPS", desc: "Finish with zero wrong attempts.", kind: "final", check: run => run.wrong === 0, bonus: { xp: 25, cr: 50 } }
    ],
    carryOut: c => ({ RELAY_KEY: c.key }),
    ending: run => ({ id: run.flags.ch1, title: { mara: "AN ALLY IN CERT", fixer: "A DEBT TO THE FIXER", burn: "LONE OPERATOR" }[run.flags.ch1] || "DONE", text: { mara: "Mara Voss promises to watch your back.", fixer: "The Fixer pays well. He will call in the favour.", burn: "Nothing traces to you. Nobody has your back either." }[run.flags.ch1] || "" })
  },

  // ───────────────────────── INTERMEDIATE ─────────────────────────
  {
    id: "ransom", name: "SANDBOX RANSOM", tier: "INTERMEDIATE", campaign: null,
    xp: 270, cr: 340, time: 600, par: 420, maxWrong: 6, drift: 0,
    story: () => "A SIMULATED ransomware strain ('CRIMSONLOCK', sandbox only) is encrypting a training file server. Correlate three log sources to find patient zero, extract the kill-switch from the ransom note, and choose a recovery path.",
    gen: r => {
      const hosts = r.shuffle(HOSTS.slice(0, 8)).slice(0, 6);
      const octs = r.uniq(6, 20, 220);
      const leases = hosts.map((h, i) => [h, `10.30.2.${octs[i]}`]);
      return { leases, pz: 0, kill: r.pick(WORDS), mac: "02:" + [1, 2, 3, 4, 5].map(() => r.hex(2)).join(":"), user: r.pick(USERS), snap: "vss-" + r.hex(6), t0: T(13, r.int(0, 30)) };
    },
    files: c => ({ "readme_restore.txt": `YOUR FILES ARE ENCRYPTED (SIMULATION ONLY).\nRecovery ID: ${toHex("SWITCH:" + c.kill)}\nThis is a training exercise. No real malware.` }),
    logs: (c, r) => {
      const [host, ip] = c.leases[c.pz]; const others = c.leases.slice(1);
      return {
        edr: weave(r, { count: 22, from: T(12, 30), to: T(14, 30), mk: r2 => `[edr] agent=A-${r2.hex(4)} proc=${r2.pick(["chrome.exe", "outlook.exe", "svchost.exe", "teams.exe"])} sig=clean` }, [
          { t: c.t0, ev: "E1", text: `[edr] agent=A-${r.hex(4)} user=${c.user} proc=invoice_view.scr path=%TEMP%\\${r.hex(6)}.scr sig=SUSPECT spawned_by=outlook.exe` },
          { t: c.t0 + 30, decoy: true, text: `[edr] agent=A-${r.hex(4)} proc=updater.exe path=%TEMP%\\upd.exe sig=SUSPECT cleared=whitelisted(IT)` }
        ]),
        smb: weave(r, { count: 22, from: T(12, 30), to: T(14, 30), mk: r2 => `[smb] client=${r2.pick(others)[1]} share=\\\\SRV-FILE03\\${r2.pick(["finance", "hr", "ops"])} op=READ file=${r2.hex(5)}.xlsx` }, [
          { t: c.t0 + 95, ev: "E2", text: `[smb] client=${ip} share=\\\\SRV-FILE03\\finance op=RENAME file=Q3_budget.xlsx -> Q3_budget.xlsx.crimson burst=412/min` },
          { t: c.t0 - 3000, hid: "snap", text: `[smb] SRV-FILE03 snapshot ${c.snap} created OK (immutable)` }
        ]),
        dhcp: weave(r, { count: 14, from: T(12, 30), to: T(14, 30), mk: r2 => { const l = r2.pick(others); return `[dhcp] lease ${l[1]} -> ${l[0]} renewed`; } }, [
          { t: c.t0 - 1800, ev: "E3", text: `[dhcp] lease ${ip} -> ${host} (mac ${c.mac}) renewed` }
        ])
      };
    },
    evidence: { E1: { label: "Dropper executed from Outlook" }, E2: { label: "Mass rename on file server" }, E3: { label: "DHCP lease: IP → host" } },
    stages: [
      { id: "tri", title: "Collect EDR, SMB and DHCP evidence", type: "collect", need: ["E1", "E2", "E3"],
        intro: () => "Three sources: edr, smb, dhcp. Collect the dropper, the mass-rename burst, and the DHCP lease that maps the client IP to a hostname.",
        hint: () => "The smb burst gives an IP. Grep that IP in dhcp." },
      { id: "pz", title: "Name patient zero", type: "submit", requires: ["E2", "E3"], answer: c => c.leases[c.pz][0],
        intro: () => "Submit the hostname that started the mass rename:  submit <hostname>", hint: () => "Match the smb client IP against the dhcp lease." },
      { id: "ks", title: "Extract the kill-switch word", type: "submit", answer: c => c.kill,
        intro: () => "Read the ransom note (`cat readme_restore.txt`). The Recovery ID is hex. Decode it with `hex <bytes>`, then:  submit <word>", hint: () => "The decoded text looks like SWITCH:<WORD>. Submit only the word." },
      { id: "rec", title: "Choose the recovery path", type: "decision",
        intro: () => "How do you recover? Check `grep snapshot` before deciding.",
        options: [
          { id: "restore", label: "RESTORE FROM SNAPSHOT", desc: "Needs the immutable snapshot. Clean and fast.", flags: { ransom: "restore" }, score: 4, bonus: { cr: 50 } },
          { id: "pay", label: "NEGOTIATE / PAY", desc: "Funds the attacker. Slow and costly.", flags: { ransom: "pay" }, score: -16, trace: 10 },
          { id: "rebuild", label: "REBUILD FROM SCRATCH", desc: "Safe but burns ~90 seconds.", flags: { ransom: "rebuild" }, time: -90, score: -2 }
        ], hint: () => "An immutable snapshot exists in the smb log." }
    ],
    hidden: [
      { id: "snap", name: "IMMUTABLE SNAPSHOT", desc: "Locate the untouched file-server snapshot.", kind: "evidence", bonus: { xp: 40, cr: 80 } },
      { id: "fast", name: "UNDER THE CLOCK", desc: "Finish in under 5 minutes.", kind: "final", check: run => run.elapsed <= 300, bonus: { xp: 30, cr: 70 } }
    ],
    ending: run => ({ id: run.flags.ransom, title: { restore: "SNAPSHOT RECOVERY", pay: "TERRIBLE PRECEDENT", rebuild: "SCORCHED EARTH" }[run.flags.ransom], text: { restore: "Everything is back with zero data loss.", pay: "You paid. The attacker already knows you will again.", rebuild: "Slow, but nothing malicious survived." }[run.flags.ransom] })
  },

  {
    id: "insider", name: "INSIDE MAN", tier: "INTERMEDIATE", campaign: "NIGHTFALL", chapter: 2, requires: ["deaddrop"],
    xp: 310, cr: 390, time: 540, par: 360, maxWrong: 6, drift: 0,
    story: f => `NIGHTFALL // CHAPTER 2. ${f.ch1 === "mara" ? "Mara Voss forwards HELIX's VPN and door logs." : f.ch1 === "fixer" ? "The Fixer 'lends' you HELIX's VPN and door logs. Nothing is free." : "You pull HELIX's VPN and door logs yourself."} Someone inside is feeding the dead drop. Find who was physically on-site while their VPN login came from outside.`,
    gen: r => {
      const u = r.shuffle(USERS).slice(0, 6);
      return { users: u, sid: "SID-" + r.hex(4), ext: pub(r), ext2: pub2(r), rem: [pub(r), pub2(r), pub(r)] };
    },
    logs: (c, r) => {
      const [ins, u1, u2, u3, u4] = c.users;
      const present = (u, h) => u === ins ? true : u === u1 ? h < 12 : u === u2 ? h >= 13 : u === u4 ? h >= 9 && h <= 17 : false;
      const roster = [];
      for (let h = 8; h <= 18; h++) {
        const list = c.users.filter(u => present(u, h)).join(",");
        roster.push({ t: T(h), ev: h === 14 ? "E1" : undefined, text: `[door-sync] on-premises roster: ${list}` });
      }
      return {
        badge: weave(r, { count: 14, from: T(8), to: T(18), mk: r2 => `[door] ${r2.pick(c.users)} ${r2.pick(["IN", "OUT"])} gate=${r2.pick(["A", "B", "LOBBY"])}` }, roster),
        vpn: weave(r, { count: 14, from: T(8), to: T(18), mk: r2 => `[vpn] ${r2.pick(c.users)} login src=10.0.0.254 (corp-gateway) sid=SID-${r2.hex(4)} ok` }, [
          { t: T(10, 15), decoy: true, text: `[vpn] ${u3} login src=${c.rem[0]} geo=EXT sid=SID-${r.hex(4)} ok` },
          { t: T(15, 40), decoy: true, text: `[vpn] ${u1} login src=${c.rem[1]} geo=EXT sid=SID-${r.hex(4)} ok` },
          { t: T(9, 30), decoy: true, text: `[vpn] ${u2} login src=${c.rem[2]} geo=EXT sid=SID-${r.hex(4)} ok` },
          { t: T(14, 22), ev: "E2", text: `[vpn] ${ins} login src=${c.ext} geo=EXT sid=${c.sid} ok` }
        ]),
        print: weave(r, { count: 6, from: T(8), to: T(18), mk: r2 => `[print] ${r2.pick(c.users)} job=${r2.pick(["memo", "invoice", "agenda"])}.pdf pages=${r2.int(1, 6)}` }, [
          { t: T(18, 40), hid: "print", text: `[print] ${ins} job=ORG_CHART_FULL.pdf pages=212 queue=after-hours` }
        ])
      };
    },
    evidence: { E1: { label: "On-premises roster before login" }, E2: { label: "External VPN login (while on-site)" } },
    stages: [
      { id: "tri", title: "Cross-reference roster vs VPN", type: "collect", need: ["E1", "E2"],
        intro: () => "A person cannot be on-site and logging in from outside. Compare each EXTERNAL (geo=EXT) VPN login with the roster snapshot taken closest BEFORE it. Collect the roster line and the matching VPN line.",
        hint: () => "Check each geo=EXT login: is that user listed in the previous hourly roster?" },
      { id: "who", title: "Name the insider", type: "submit", requires: ["E2"], answer: c => c.users[0],
        intro: () => "Submit the username:  submit <user>", hint: () => "The user from your VPN evidence." },
      { id: "rev", title: "Revoke the hijacked session", type: "action", verb: "revoke",
        check: (c, a) => { const p = a.trim().split(/\s+/); return { ok: p[0] === c.users[0] && (p[1] || "").toUpperCase() === c.sid, msg: `Session ${c.sid} revoked for ${c.users[0]}.`, bad: "Revoke needs the right user AND session id." }; },
        intro: () => "Kill their session:  revoke <user> <session-id>", hint: () => "Session id = sid= field of the VPN line." },
      { id: "act", title: "Decide how to handle the insider", type: "decision",
        intro: () => "Your next move shapes NIGHTFALL.",
        options: [
          { id: "confront", label: "CONFRONT THEM NOW", desc: "Forces a confession but alerts HELIX (+trace).", flags: { ch2: "confront" }, trace: 20, bonus: { cr: 60 } },
          { id: "shadow", label: "SHADOW SILENTLY", desc: "Slower (-45s) but keeps HELIX blind.", flags: { ch2: "shadow" }, time: -45, score: 3 },
          { id: "report", label: "HAND TO HR / LEGAL", desc: "Safest on paper, may tip off the network.", flags: { ch2: "report" }, score: -3 }
        ], hint: () => "All three are valid; each changes the finale." }
    ],
    hidden: [
      { id: "print", name: "PAPER TRAIL", desc: "Find the after-hours print job.", kind: "evidence", bonus: { xp: 35, cr: 70 } },
      { id: "ghost", name: "QUIET HANDS", desc: "Keep counter-trace under 15%.", kind: "final", check: run => run.peak <= 15, bonus: { xp: 30, cr: 70 } }
    ],
    carryOut: c => ({ INSIDER: c.users[0] }),
    ending: run => ({ id: run.flags.ch2, title: { confront: "CONFESSION", shadow: "THE LONG WATCH", report: "BY THE BOOK" }[run.flags.ch2], text: { confront: "He talks. HELIX now knows you're close.", shadow: "You see everything he touches. He suspects nothing.", report: "HR files a ticket. Tickets have a way of leaking." }[run.flags.ch2] })
  },

  // ───────────────────────── ADVANCED ─────────────────────────
  {
    id: "exfil", name: "EXFIL HUNT", tier: "ADVANCED", campaign: null,
    xp: 430, cr: 530, time: 720, par: 540, maxWrong: 5, drift: 8,
    story: () => "Netflow shows a host quietly beaconing out of a fictional research lab. Prove the beacon pattern, size the data theft, and pick a containment strategy under time pressure.",
    gen: r => {
      const kb = [r.int(120, 400), r.int(120, 400), r.int(120, 400)];
      return { host: lan(r, 40), other: lan(r, 40), c2: pub(r), dom: "cdn-update.test", interval: r.pick([180, 240, 300, 360]), b0: T(1, r.int(0, 20)), kb, total: kb[0] + kb[1] + kb[2], tun: r.hex(12) };
    },
    logs: (c, r) => {
      const keys = [];
      for (let i = 0; i < 5; i++) keys.push({ t: c.b0 + i * c.interval, ev: "B" + (i + 1), text: `[flow] ${c.host} -> ${c.c2}:443 bytes=${r.int(180, 260)} dur=1s flags=PSH` });
      for (let i = 0; i < 4; i++) keys.push({ t: c.b0 + 40 + i * 600, decoy: true, text: `[flow] ${c.other} -> 198.51.100.7:123 bytes=76 dur=0s (ntp)` });
      c.kb.forEach((k, i) => keys.push({ t: T(3, 5 + i * 17), ev: "X" + (i + 1), text: `[flow] ${c.host} -> ${c.c2}:8443 bytes=${k * 1024} dur=${r.int(8, 40)}s flags=PSH,ACK` }));
      keys.push({ t: T(2, 50), decoy: true, text: `[flow] ${c.host} -> 10.40.0.9:445 bytes=${r.int(5, 9) * 1048576} dur=120s (nightly-backup)` });
      return {
        flow: weave(r, { count: 30, from: T(0, 30), to: T(5), mk: mkFlow }, keys),
        dns: weave(r, { count: 14, from: T(0, 30), to: T(5), mk: r2 => `[dns] ${lan(r2, 40)} q=${r2.pick(["news.test", "docs.test", "mail.test"])} A ok` }, [
          { t: c.b0 - 20, text: `[dns] ${c.host} q=${c.dom} A -> ${c.c2}` },
          { t: T(4, 2), hid: "tunnel", text: `[dns] ${c.host} q=${c.tun}.${c.dom} TXT len=240 (possible DNS tunnel)` }
        ])
      };
    },
    evidence: { B: { label: "Beacon flow" }, B1: { label: "Beacon #1" }, B2: { label: "Beacon #2" }, B3: { label: "Beacon #3" }, B4: { label: "Beacon #4" }, B5: { label: "Beacon #5" }, X1: { label: "Large upload #1" }, X2: { label: "Large upload #2" }, X3: { label: "Large upload #3" } },
    stages: [
      { id: "bea", title: "Collect three beacon flows", type: "collect", needPrefix: { p: "B", n: 3 },
        intro: () => "A beacon is small, regular traffic to ONE external address. Collect any 3 beacon lines from the infected host. Beware benign periodic traffic (e.g. NTP) from other hosts.",
        hint: () => "Try grep :443 and look for tiny byte counts at even intervals to the same IP." },
      { id: "int", title: "Calculate the beacon interval", type: "submit", answer: c => String(c.interval),
        intro: () => "How many SECONDS between beacons?  submit <seconds>   (tool: `calc`)", hint: () => "Subtract consecutive timestamps. 04:00 → 05:00 is not 60." },
      { id: "xf", title: "Collect the three large uploads", type: "collect", need: ["X1", "X2", "X3"],
        intro: () => "Find the three LARGE uploads from the infected host to the beacon destination on port 8443. Ignore the nightly backup.",
        hint: c => `grep 8443, or grep ${c.c2}` },
      { id: "tot", title: "Total data exfiltrated (KB)", type: "submit", requires: ["X1", "X2", "X3"], answer: c => String(c.total),
        intro: () => "Add the three uploads. 1 KB = 1024 bytes.  submit <KB>   (tool: `calc 524288/1024+...`)", hint: () => "Convert each bytes= value to KB, then sum." },
      { id: "con", title: "Choose a containment strategy", type: "decision",
        intro: () => "The C2 address is known. How do you respond?",
        options: [
          { id: "nullroute", label: "NULL-ROUTE C2 ADDRESS", desc: "Surgical, no outage.", flags: { contain: "surgical" }, score: 4, bonus: { cr: 60 } },
          { id: "vlan", label: "ISOLATE ENTIRE VLAN", desc: "Safe but causes an outage (-45s).", flags: { contain: "vlan" }, time: -45, score: -6 },
          { id: "watch", label: "MONITOR SILENTLY", desc: "Gather intel, but trace spikes.", flags: { contain: "watch" }, trace: 30, bonus: { cr: 120 }, score: -4 }
        ], hint: () => "Null-routing is the cleanest option." }
    ],
    hidden: [
      { id: "tunnel", name: "COVERT CHANNEL", desc: "Spot the DNS tunnelling attempt.", kind: "evidence", bonus: { xp: 50, cr: 100 } },
      { id: "quiet", name: "WHISPER", desc: "Keep counter-trace under 25%.", kind: "final", check: run => run.peak <= 25, bonus: { xp: 40, cr: 90 } }
    ],
    ending: run => ({ id: run.flags.contain, title: { surgical: "SURGICAL STRIKE", vlan: "BLUNT FORCE", watch: "FISHING EXPEDITION" }[run.flags.contain], text: { surgical: "C2 dead. Lab keeps working.", vlan: "Contained, but the lab lost an hour.", watch: "You learned plenty. The attacker learned too." }[run.flags.contain] })
  },

  {
    id: "partition", name: "SILENT PARTITION", tier: "ADVANCED", campaign: "NIGHTFALL", chapter: 3, requires: ["insider"],
    xp: 490, cr: 610, time: 780, par: 600, maxWrong: 5, drift: 8,
    story: f => `NIGHTFALL // CHAPTER 3. HELIX's grid controller hides a maintenance partition behind a port-knock and a passphrase. ${f.ch2 === "shadow" ? "Your silent watch on the insider paid off: you know his IP." : f.ch2 === "confront" ? "The insider's confession gave you his login pattern." : "The insider's account is still your best thread."} The passphrase combines the DEAD DROP key with a code in a memory dump.`,
    gen: (r, carry) => {
      const knock = r.uniq(3, 7000, 7999);
      return { insider: carry.INSIDER || "m.okafor", key: carry.RELAY_KEY || "HELIX-" + r.hex(4), ip: lan(r, 50), knock, order: r.shuffle([T(3, 2), T(3, 5), T(3, 9)]), code: r.pick(["NOVA", "ECHO", "ONYX", "ZETA", "APEX"]), other: lan(r, 50), dm: 3 + r.int(0, 3) };
    },
    logs: (c, r) => {
      const keys = [{ t: T(2, 55), ev: "E1", text: `[ctl] audit user=${c.insider} action=OPEN_MAINT_SHELL src=${c.ip} result=DENIED(no-partition)` },
        { t: T(2, 58), decoy: true, text: `[ctl] audit user=svc_backup action=OPEN_MAINT_SHELL src=${c.other} result=DENIED(no-partition)` },
        { t: T(3, 30), hid: "deadman", text: `[ctl] watchdog dead-man timer armed: T-${c.dm}h by ${c.insider}` }];
      const fk = c.knock.map((p, i) => ({ t: c.order[i], ev: "K" + (i + 1), text: `[fw] knock src=${c.ip} port=${p} seq=${i + 1}` }));
      fk.push({ t: T(3, 12), decoy: true, text: `[fw] knock src=${c.ip} port=${7000 + ((c.knock[0] * 7) % 999)} seq=9 (RETRANSMIT-TIMEOUT)` });
      return {
        ctl: weave(r, { count: 20, from: T(2, 30), to: T(4), mk: r2 => `[ctl] audit user=${r2.pick(USERS)} action=${r2.pick(["READ_TELEMETRY", "LIST_RELAYS", "PING_SENSOR"])} src=${lan(r2, 50)}` }, keys),
        fw: weave(r, { count: 26, from: T(2, 30), to: T(4), mk: r2 => r2.f() > 0.5 ? `[fw] knock src=${pub(r2)} port=${r2.int(7000, 7999)} seq=${r2.int(1, 3)}` : `[fw] ${pub(r2)} -> :${r2.int(1, 65000)} DROP` }, fk),
        mem: weave(r, { count: 10, from: T(3, 0), to: T(3, 59), mk: r2 => `[mem] 0x${r2.hex(8)}  ${toHex(r2.pick(["TEMP:", "SESS:", "LOG:"]) + r2.hex(3))}` }, [
          { t: T(3, 20), ev: "M1", text: `[mem] 0x7F3A2C10  ${toHex("PASS:" + c.code)}  |keyring|` }
        ])
      };
    },
    evidence: { E1: { label: "Insider session source IP" }, K1: { label: "Knock seq=1" }, K2: { label: "Knock seq=2" }, K3: { label: "Knock seq=3" }, M1: { label: "Keyring memory block" } },
    stages: [
      { id: "tri", title: "Trace the insider's knock sequence", type: "collect", need: ["E1", "K1", "K2", "K3"],
        intro: c => "Step 1: find the insider's source IP in `logs ctl`. Step 2: in `logs fw`, collect that IP's three knocks (seq=1,2,3). Others are scanners.",
        hint: c => "grep the insider's IP in fw, and ignore seq=9 retransmits." },
      { id: "knk", title: "Perform the port-knock", type: "action", verb: "knock",
        check: (c, a) => ({ ok: a.trim().split(/[\s,]+/).join(",") === c.knock.join(","), msg: "Knock accepted. Maintenance partition mapped.", bad: "Knock rejected. Order by seq=, NOT by timestamp." }),
        intro: () => "Send the knock in seq order:  knock <port1> <port2> <port3>", hint: () => "The log is time-ordered; sequence numbers are not. Sort by seq=." },
      { id: "pas", title: "Assemble the passphrase", type: "submit", requires: ["M1"], answer: c => `${c.key}-${c.code}`, list: true,
        intro: () => "Collect the keyring memory block (M1 in `logs mem`), decode it with `hex`, then:  submit <DEAD-DROP-KEY>-<CODE>.  Check INVENTORY for the carried key.", hint: () => "Format: HELIX-xxxx-CODE. The key came from Chapter 1; CODE is decoded from PASS:<code>." },
      { id: "hex", title: "Defeat the partition integrity check", type: "minigame", game: "hex", verb: "breach",
        intro: () => "A 4x4 integrity grid guards the partition. Run `breach` and tap the 3 target bytes in order.", hint: () => "Match the sequence at the top of the grid." },
      { id: "fin", title: "Decide the partition's fate", type: "decision",
        intro: () => "Inside is HELIX's contingency plan. What now?",
        options: [
          { id: "leak", label: "LEAK TO THE PRESS", desc: "Public pressure, collateral risk.", flags: { ch3: "leak" }, bonus: { cr: 80 } },
          { id: "report", label: "REPORT TO REGULATOR", desc: "Slow, legitimate, ally-friendly.", flags: { ch3: "report" }, score: 3 },
          { id: "wipe", label: "WIPE THE PARTITION", desc: "Destroy their plan; destroy the proof.", flags: { ch3: "wipe" }, score: -2 }
        ], hint: () => "Chapter 4 offers different finales depending on this." }
    ],
    hidden: [
      { id: "deadman", name: "DEAD-MAN SWITCH", desc: "Discover the armed watchdog timer.", kind: "evidence", bonus: { xp: 55, cr: 110 } },
      { id: "flawless", name: "FLAWLESS KNOCK", desc: "Finish with zero wrong attempts.", kind: "final", check: run => run.wrong === 0, bonus: { xp: 45, cr: 100 } }
    ],
    ending: run => ({ id: run.flags.ch3, title: { leak: "THE LEAK", report: "REGULATOR FILE", wipe: "BURNED EARTH" }[run.flags.ch3], text: { leak: "Headlines break by dawn.", report: "A formal case opens. Slow but sturdy.", wipe: "Their plan dies. So does the proof." }[run.flags.ch3] })
  },

  // ───────────────────────── ELITE ─────────────────────────
  {
    id: "autopsy", name: "ZERO-DAY AUTOPSY", tier: "ELITE", campaign: null,
    xp: 620, cr: 780, time: 900, par: 700, maxWrong: 4, drift: 6,
    story: () => "A fictional appliance crashed after a memory-corruption exploit (sandbox replica). Dissect the dump: trace the process tree, decode the shellcode marker, patch the faulty function, and clear two hardware gates.",
    gen: r => {
      const kid = 2 + r.int(0, 1), gid = 1 + r.int(0, 1);
      const pids = r.uniq(4 + kid + gid, 300, 990);
      return { fn: r.pick(["parse_hdr_v2", "read_frame_len", "decode_chunk", "unpack_blob"]), mod: "libnet" + r.int(1, 4) + ".so", svc: pids[0], rogue: pids[1], kids: pids.slice(2, 2 + kid), gkids: pids.slice(2 + kid, 2 + kid + gid), decoyParent: pids[pids.length - 1], word: r.pick(WORDS), rot: r.pick([3, 5, 7, 11, 13]), canary: r.hex(6), hexKey: r.hex(3) };
    },
    logs: (c, r) => {
      const P = (pid, pp, path, u = "svc") => `[proc] pid=${pid} ppid=${pp} path=${path} user=${u}`;
      const procs = [
        { t: 100, text: P(1, 0, "/sbin/init", "root") }, { t: 110, text: P(c.svc, 1, "/usr/bin/svc_host") },
        { t: 120, text: P(c.decoyParent, 1, "/usr/sbin/cron", "root") },
        { t: 130, decoy: true, text: P(c.decoyParent + 1, c.decoyParent, "/tmp/cleanup.sh", "root") },
        { t: 200, ev: "P1", text: P(c.rogue, c.svc, `/tmp/.cache/${c.canary}`) }
      ];
      c.kids.forEach((k, i) => procs.push({ t: 210 + i, ev: "PK" + (i + 1), text: P(k, c.rogue, `/tmp/.cache/stage${i + 1}`) }));
      c.gkids.forEach((g, i) => procs.push({ t: 230 + i, ev: "PG" + (i + 1), text: P(g, c.kids[0], "/tmp/.cache/exfil") }));
      return {
        proc: weave(r, { count: 14, from: 100, to: 400, mk: (r2, t) => P(r2.int(1000, 1999), c.svc, r2.pick(["/usr/bin/worker", "/usr/bin/logd", "/usr/bin/metricsd"])) }, procs),
        dump: weave(r, { count: 10, from: 500, to: 700, mk: r2 => `[dump] #${r2.int(3, 9)} ${r2.pick(["libc.so!memcpy", "libssl.so!SSL_read", "libz.so!inflate"])}+0x${r2.hex(3)}` }, [
          { t: 520, ev: "F1", text: `[dump] #0 ${c.mod}!${c.fn}+0x${r.hex(3)} fault_addr=0x${r.hex(8)} SIGSEGV` },
          { t: 525, text: `[dump] #1 ${c.mod}!dispatch+0x${r.hex(3)}` },
          { t: 600, ev: "S1", text: `[dump] heap@0x${r.hex(8)} marker: ${toHex(rotText(c.word, c.rot))}` }
        ]),
        sys: weave(r, { count: 12, from: 400, to: 700, mk: r2 => `[sys] pid=${r2.int(1000, 1999)} syscall=${r2.pick(["read", "write", "futex", "mmap"])} ret=0` }, [
          { t: 610, ev: "S2", text: `[sys] decoder stub detected: cipher=ROT+${c.rot} (shift forward)` },
          { t: 650, hid: "canary", text: `[sys] canary token CANARY-${c.canary.toUpperCase()} tripped by pid ${c.rogue}` }
        ])
      };
    },
    evidence: { P1: { label: "Rogue process in /tmp spawned by service" }, F1: { label: "Faulting frame" }, S1: { label: "Shellcode marker (hex)" }, S2: { label: "Decoder stub: ROT shift" }, PK1: { label: "Child process" }, PK2: { label: "Child process" }, PK3: { label: "Child process" }, PG1: { label: "Grandchild process" }, PG2: { label: "Grandchild process" } },
    stages: [
      { id: "tri", title: "Collect fault, rogue process & decoder clues", type: "collect", need: ["P1", "F1", "S1", "S2"],
        intro: () => "Sources: proc, dump, sys. Collect: the rogue process (a /tmp binary spawned by the SERVICE, not by cron), the faulting frame, the hex shellcode marker, and the decoder-stub line.",
        hint: () => "Two /tmp entries exist. Only one has the service (svc_host) as its parent." },
      { id: "tree", title: "Count the rogue's descendants", type: "submit", requires: ["P1"], answer: c => String(c.kids.length + c.gkids.length),
        intro: () => "How many processes did the rogue spawn in total (children + grandchildren, not itself)?  submit <n>", hint: () => "grep ppid=<rogue pid>, then grep each child's pid as ppid." },
      { id: "sc", title: "Decode the shellcode word", type: "submit", requires: ["S1", "S2"], answer: c => c.word,
        intro: () => "The marker is hex of a ROT-shifted word. `hex <bytes>` then undo the shift with `rot <n> <text>` (negative n shifts back).  submit <word>", hint: c => `Stub says ROT+${c.rot}. Undo with rot -${c.rot}.` },
      { id: "ptc", title: "Patch the faulty function", type: "action", verb: "patch",
        check: (c, a) => ({ ok: a.trim() === c.fn, msg: `Hot-patch applied to ${c.fn}().`, bad: "Patch target not found in the faulting frame." }),
        intro: () => "Patch the function named in the faulting frame:  patch <function>", hint: () => "Frame #0: module!FUNCTION+offset." },
      { id: "hex", title: "Clear the integrity grid", type: "minigame", game: "hex", verb: "breach",
        intro: () => "Run `breach` and tap the 3 target bytes in order.", hint: () => "Order matters." },
      { id: "tun", title: "Lock the sinkhole carrier", type: "minigame", game: "tune", verb: "tune",
        intro: () => "Run `tune`, align both waves and tap LOCK.", hint: () => "Aim for 100% sync before locking." }
    ],
    hidden: [
      { id: "canary", name: "CANARY TRIPPED", desc: "Find the tripped canary token.", kind: "evidence", bonus: { xp: 70, cr: 140 } },
      { id: "tight", name: "SURGEON", desc: "At most 1 wrong attempt.", kind: "final", check: run => run.wrong <= 1, bonus: { xp: 60, cr: 120 } }
    ],
    ending: () => ({ id: "done", title: "ROOT CAUSE FOUND", text: "Full autopsy delivered. The vendor ships a patch overnight." })
  },

  {
    id: "nightfall", name: "NIGHTFALL", tier: "ELITE", campaign: "NIGHTFALL", chapter: 4, requires: ["partition"],
    xp: 820, cr: 1020, time: 960, par: 780, maxWrong: 4, drift: 6,
    story: f => `NIGHTFALL // FINALE. HELIX's load-shed job will black out a fictional city grid. ${f.ch1 === "mara" ? "Mara Voss stands ready." : f.ch1 === "fixer" ? "The Fixer is watching and wants his favour." : "You are on your own."} ${f.ch3 === "leak" ? "The press is already circling." : f.ch3 === "report" ? "A regulator is on standby." : "Without the partition, you have only the logs."} Extract the schedule, trace the rogue uplink, build the override code from your carried intel, and decide how the night ends.`,
    gen: (r, carry) => {
      const t0 = T(2, 10 + r.int(0, 20)); const off = r.pick([3600, 5400, 7200]);
      return { insider: carry.INSIDER || "m.okafor", key: carry.RELAY_KEY || "HELIX-" + r.hex(4), t0, off, up: pub(r), sector: r.int(1, 9), decoyOff: 120 };
    },
    logs: (c, r) => {
      const l3 = c.insider.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase();
      return {
        scada: weave(r, { count: 22, from: T(1, 40), to: T(2, 40), mk: r2 => `[scada] feeder-${r2.int(1, 24)} load=${r2.int(40, 95)}% status=OK` }, [
          { t: T(1, 58), ev: "N1", text: `[scada] SCHEDULER job=LOAD_SHED_ALL base=${hhmmss(c.t0)} offset=0x${c.off.toString(16).toUpperCase().padStart(4, "0")} owner=${c.insider}` },
          { t: T(1, 59), decoy: true, text: `[scada] SCHEDULER job=ROUTINE_TEST base=${hhmmss(c.t0)} offset=0x0078 owner=ops` }
        ]),
        relay: weave(r, { count: 18, from: T(1, 40), to: T(2, 40), mk: r2 => `[relay] hop ${r2.int(1, 12)} -> ${pub(r2)} sector=${r2.int(1, 9)} ok` }, [
          { t: T(2, 1), ev: "N2", text: `[relay] rogue-uplink UP ${c.up} sector=${c.sector} auth=${c.insider}` }
        ]),
        auth: weave(r, { count: 14, from: T(1, 40), to: T(2, 40), mk: r2 => `[auth] ${r2.pick(USERS)} token-refresh ok` }, [
          { t: T(2, 3), ev: "N3", text: `[auth] OVERRIDE-GATE armed: code = first 3 letters of operator id (letters only) + '-' + last segment of the dead-drop key` },
          { t: T(2, 20), hid: "sight", text: `[auth] ghost-session: ${l3} cached the sector map under 'quiet-room'` }
        ])
      };
    },
    evidence: { N1: { label: "Load-shed scheduler job" }, N2: { label: "Rogue uplink up" }, N3: { label: "Override-gate rule" } },
    stages: [
      { id: "tri", title: "Collect scheduler, uplink & override-rule", type: "collect", need: ["N1", "N2", "N3"],
        intro: () => "Sources: scada, relay, auth. Collect the real LOAD_SHED_ALL job (not the routine test), the rogue uplink line, and the override-gate rule.",
        hint: () => "grep LOAD_SHED, grep rogue, grep OVERRIDE" },
      { id: "sch", title: "Compute the blackout time", type: "submit", requires: ["N1"], answer: c => [hhmmss(c.t0 + c.off).slice(0, 5), hhmmss(c.t0 + c.off)],
        intro: () => "Blackout = base + offset (hex seconds). Convert with `hex 0x....`, add with `calc`.  submit <HH:MM>", hint: () => "0x0E10 = 3600 seconds = 1 hour." },
      { id: "rad", title: "Triangulate the rogue uplink", type: "minigame", game: "radar", verb: "track",
        intro: () => "Run `track`, open RADAR and lock the moving blip 3 times.", hint: () => "Tap directly on the crimson blip." },
      { id: "ovr", title: "Enter the override code", type: "action", verb: "override",
        check: (c, a) => { const exp = `${c.insider.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase()}-${c.key.split("-").pop()}`; return { ok: norm(a) === exp, msg: "Override gate OPEN.", bad: "Override rejected. Check INVENTORY for your carried intel." }; },
        intro: () => "Build the code per the gate rule (see N3) from CARRIED INTEL (INVENTORY):  override <code>", hint: () => "Example shape: ABC-1A2B (3 letters + '-' + last key segment)." },
      { id: "hex", title: "Crack the grid lock", type: "minigame", game: "hex", verb: "breach",
        intro: () => "Run `breach` and tap the 3 target bytes in order.", hint: () => "Order matters." },
      { id: "end", title: "Decide how the night ends", type: "decision",
        intro: () => "Your earlier choices unlock different finales. Locked options show why.",
        options: [
          { id: "cut", label: "SEVER THE UPLINK", desc: "Hard stop. Always available.", flags: { end: "cut" }, score: 0 },
          { id: "coord", label: "COORDINATE WITH MARA", desc: "Needs: you briefed Mara in Ch.1.", flags: { end: "coord" }, score: 4, bonus: { xp: 150, cr: 200 }, requires: f => f.ch1 === "mara", lock: "Requires a Chapter 1 alliance with Mara." },
          { id: "expose", label: "BROADCAST EVERYTHING", desc: "Needs: you leaked in Ch.3.", flags: { end: "expose" }, score: 1, bonus: { cr: 150 }, requires: f => f.ch3 === "leak", lock: "Requires the Chapter 3 leak." },
          { id: "deal", label: "TAKE THE FIXER'S DEAL", desc: "Needs: you sold intel in Ch.1.", flags: { end: "deal" }, score: -5, bonus: { cr: 400 }, trace: 15, requires: f => f.ch1 === "fixer", lock: "Requires selling to the Fixer in Chapter 1." },
          { id: "alone", label: "GO DARK, ALONE", desc: "Needs: no allies (burned in Ch.1).", flags: { end: "alone" }, score: 2, bonus: { xp: 80 }, requires: f => f.ch1 === "burn", lock: "Requires burning the evidence in Chapter 1." }
        ], hint: () => "Cut is always safe. Allies unlock stronger endings." }
    ],
    hidden: [
      { id: "sight", name: "TRUE SIGHT", desc: "Find the insider's cached sector map.", kind: "evidence", bonus: { xp: 80, cr: 160 } },
      { id: "sharp", name: "STEADY HAND", desc: "Lock all radar blips without a miss.", kind: "final", check: run => (run.stat.radarMisses || 0) === 0, bonus: { xp: 70, cr: 140 } }
    ],
    ending: run => {
      const e = run.flags.end;
      const M = { cut: ["HARD STOP", "The uplink dies. The city never knows how close it was."], coord: ["THE LONG GAME", "Mara's team swallows HELIX whole. Your name is nowhere. Perfect."], expose: ["BLACKOUT HEADLINES", "Every screen lights up with the truth. HELIX burns publicly."], deal: ["BROKER'S DEBT", "The grid stays up. You now work for the Fixer."], alone: ["LONE WOLF", "Nobody helped. Nobody knows. The lights stay on."] };
      return { id: e, title: M[e][0], text: M[e][1] };
    }
  },

  // ───────────────────────── EXPANSION MISSIONS (v8.7) ─────────────────────────
  {
    id: "rogueap", name: "ROGUE ACCESS POINT", tier: "BEGINNER", campaign: null,
    xp: 140, cr: 190, time: null, par: 420, maxWrong: 8, drift: 0,
    story: () => "Staff at fictional co-working hub MERIDIAN LABS report sudden TLS warnings on guest Wi-Fi. Inspect wireless beacons and DNS logs to isolate the evil-twin AP and shut it down.",
    gen: r => {
      const mkMac = () => "02:" + [1, 2, 3, 4, 5].map(() => r.hex(2)).join(":");
      return {
        ssid: "MERIDIAN-GUEST",
        legitMac: mkMac(),
        rogueMac: mkMac(),
        decoyMac: mkMac(),
        victim: r.pick(USERS),
        fakeIp: pub(r),
        leakMac: mkMac()
      };
    },
    logs: (c, r) => ({
      wifi: weave(r, { count: 22, from: T(10, 0), to: T(11, 30), mk: r2 => `[wifi] beacon ssid=${c.ssid} bssid=${c.legitMac} ch=${r2.pick([1, 6, 11])} sec=WPA3 rssi=-${r2.int(48, 65)}` }, [
        { t: T(10, 22), ev: "E1", text: `[wifi] beacon ssid=${c.ssid} bssid=${c.rogueMac} ch=6 sec=OPEN rssi=-31 [EVIL-TWIN]` },
        { t: T(10, 31), decoy: true, text: `[wifi] beacon ssid=CAFE-FREE bssid=${c.decoyMac} ch=11 sec=OPEN rssi=-74 (adjacent-building)` },
        { t: T(10, 26), hid: "mac_leak", text: `[wifi] probe-resp rogue=${c.rogueMac} harvested_client=${c.leakMac} device=CEO-Tablet` }
      ]),
      dns: weave(r, { count: 20, from: T(10, 0), to: T(11, 30), mk: r2 => `[dns] client=${lan(r2, 12)} q=${r2.pick(["mail.meridian.test", "docs.meridian.test", "cdn.test"])} -> 10.12.0.5` }, [
        { t: T(10, 25), ev: "E2", text: `[dns] client=${c.victim} via=${c.rogueMac} q=sso.meridian.test -> ${c.fakeIp} [SPOOFED]` },
        { t: T(10, 18), decoy: true, text: `[dns] client=${c.victim} via=${c.legitMac} q=sso.meridian.test -> 10.12.0.10 ok` }
      ])
    }),
    evidence: { E1: { label: "Evil-twin open AP beacon" }, E2: { label: "Spoofed SSO DNS redirect" } },
    stages: [
      { id: "tri", title: "Collect evil-twin beacon & spoofed DNS", type: "collect", need: ["E1", "E2"],
        intro: () => "Check `logs wifi` and `logs dns`. Collect the rogue MERIDIAN-GUEST beacon (OPEN security) and the spoofed SSO DNS query.",
        hint: () => "Try: grep OPEN  and  grep SPOOFED" },
      { id: "mac", title: "Submit the rogue BSSID", type: "submit", requires: ["E1"], answer: c => c.rogueMac,
        intro: () => "Report the rogue access point's BSSID:  submit <bssid>",
        hint: () => "Look at the bssid= field in E1." },
      { id: "act", title: "Disconnect the rogue access point", type: "action", verb: "deauth",
        check: (c, a) => ({ ok: norm(a) === c.rogueMac, msg: `Rogue AP ${c.rogueMac} quarantined from wireless controller.`, bad: "BSSID mismatch — check your collected beacon." }),
        intro: () => "Contain the rogue transmitter:  deauth <bssid>",
        hint: () => "Use the same rogue BSSID you submitted." },
      { id: "dec", title: "Choose wireless remediation", type: "decision",
        intro: () => "How should Meridian harden its guest network?",
        options: [
          { id: "wpa3", label: "ENFORCE WPA3 + WIDS ALERTS", desc: "Blocks future evil twins cleanly.", flags: { ap: "wpa3" }, score: 4, bonus: { cr: 45 } },
          { id: "honeypot", label: "REDIRECT ROGUE TO HONEYPOT", desc: "Gathers intel on the operator (+credits, +trace).", flags: { ap: "honeypot" }, trace: 15, bonus: { cr: 90 } },
          { id: "warn", label: "EMAIL STAFF WARNING ONLY", desc: "Fast, but leaves the door open.", flags: { ap: "warn" }, score: -12 }
        ], hint: () => "WPA3 + WIDS is the clean defensive fix." }
    ],
    hidden: [
      { id: "mac_leak", name: "EXECUTIVE TARGET", desc: "Spot the harvested CEO tablet MAC in wifi logs.", kind: "evidence", bonus: { xp: 30, cr: 60 } },
      { id: "clean", name: "SIGNAL DISCIPLINE", desc: "Finish with zero wrong attempts.", kind: "final", check: run => run.wrong === 0, bonus: { xp: 25, cr: 50 } }
    ],
    ending: run => ({ id: run.flags.ap, title: { wpa3: "AIRSPACE SECURED", honeypot: "COUNTER-INTEL TRAP", warn: "UNRESOLVED RISK" }[run.flags.ap] || "DONE", text: { wpa3: "Meridian's wireless grid is locked down.", honeypot: "You tracked the operator to a parked van outside.", warn: "Staff deleted the email. Another rogue AP appeared a week later." }[run.flags.ap] || "" })
  },

  {
    id: "supplychain", name: "POISONED PACKAGE", tier: "INTERMEDIATE", campaign: null,
    xp: 300, cr: 370, time: 600, par: 420, maxWrong: 6, drift: 0,
    story: () => "A fictional build pipeline (VANGUARD CI) began dialing an unknown host right after a routine dependency bump. Audit package, network, and git logs to yank the typosquatted library.",
    gen: r => {
      const pkg = r.pick(["fast-j5on", "cryp7o-utils", "log-f0rmat", "net-pars3r"]);
      const realPkg = pkg.replace("5", "s").replace("7", "t").replace("0", "o").replace("3", "e");
      const tok = "EXFIL-" + r.hex(4);
      return { pkg, realPkg, ver: `2.${r.int(1, 9)}.${r.int(0, 8)}`, c2: pub(r), dev: r.pick(USERS), sha: r.hex(7), b64: btoa(tok), tok, leakTok: "PAT_" + r.hex(8) };
    },
    logs: (c, r) => ({
      pkg: weave(r, { count: 20, from: T(14, 0), to: T(15, 0), mk: r2 => `[pkg] install ${r2.pick(["eslint", "vite", "chalk", c.realPkg])}@1.${r2.int(0, 9)}.0 sha=ok hook=none` }, [
        { t: T(14, 18), ev: "E1", text: `[pkg] install ${c.pkg}@${c.ver} sha=UNVERIFIED hook=postinstall(runner.js) [TYPOSQUAT]` },
        { t: T(14, 12), decoy: true, text: `[pkg] install ${c.realPkg}@2.0.1 sha=ok hook=none` }
      ]),
      net: weave(r, { count: 20, from: T(14, 0), to: T(15, 0), mk: r2 => `[net] ci-runner -> registry.vanguard.test:443 GET /tar/${r2.hex(6)} 200` }, [
        { t: T(14, 19), ev: "E2", text: `[net] ci-runner -> ${c.c2}:443 POST /beacon?d=${c.b64} 200 (postinstall)` }
      ]),
      git: weave(r, { count: 14, from: T(13, 30), to: T(15, 0), mk: r2 => `[git] commit ${r2.hex(7)} author=${r2.pick(USERS)} msg="chore: lint rules"` }, [
        { t: T(14, 15), ev: "E3", text: `[git] commit ${c.sha} author=${c.dev} msg="deps: add ${c.pkg}" (unreviewed PR)` },
        { t: T(14, 16), hid: "tok_leak", text: `[git] diff ${c.sha} leaked_secret=${c.leakTok} in .npmrc` }
      ])
    }),
    evidence: { E1: { label: "Typosquatted package install" }, E2: { label: "Postinstall callback with payload" }, E3: { label: "Unreviewed dependency commit" } },
    stages: [
      { id: "tri", title: "Audit pkg, net & git logs", type: "collect", need: ["E1", "E2", "E3"],
        intro: () => "Three sources: pkg, net, git. Collect the typosquatted package install, the postinstall beacon, and the unreviewed commit.",
        hint: () => "Try: grep TYPOSQUAT, grep beacon, and grep unreviewed" },
      { id: "pkg", title: "Identify the poisoned package", type: "submit", requires: ["E1"], answer: c => [c.pkg, `${c.pkg}@${c.ver}`],
        intro: () => "Submit the malicious package name:  submit <package>",
        hint: () => "Check the package name with hook=postinstall in E1." },
      { id: "dec", title: "Decode the exfiltrated token", type: "submit", requires: ["E2"], answer: c => c.tok,
        intro: () => "Decode the Base64 `d=` parameter from E2 using `decode <b64>`, then:  submit <token>",
        hint: () => "The decoded string starts with EXFIL-." },
      { id: "ynk", title: "Yank the package from CI", type: "action", verb: "yank",
        check: (c, a) => ({ ok: a.trim().toLowerCase() === c.pkg || a.trim().toLowerCase() === `${c.pkg}@${c.ver}`, msg: `Package ${c.pkg} purged and lockfile pinned.`, bad: "Unknown package in registry cache." }),
        intro: () => "Remove it from the build registry:  yank <package>",
        hint: () => "Pass the typosquatted package name." },
      { id: "dec2", title: "Choose pipeline recovery", type: "decision",
        intro: () => "How should Vanguard recover its build runners?",
        options: [
          { id: "rotate", label: "REBUILD RUNNERS + ROTATE KEYS", desc: "Complete wipe and secret rotation.", flags: { sc: "rotate" }, score: 4, bonus: { cr: 60 } },
          { id: "revert", label: "GIT REVERT ONLY", desc: "Fast, but CI secrets may remain exposed.", flags: { sc: "revert" }, score: -10, trace: 15 }
        ], hint: () => "When CI is compromised, always rotate secrets." }
    ],
    hidden: [
      { id: "tok_leak", name: "EXPOSED .NPMRC TOKEN", desc: "Spot the leaked maintainer token in git diff.", kind: "evidence", bonus: { xp: 40, cr: 80 } },
      { id: "fast", name: "RAPID ROLLBACK", desc: "Finish in under 5 minutes.", kind: "final", check: run => run.elapsed <= 300, bonus: { xp: 35, cr: 70 } }
    ],
    ending: run => ({ id: run.flags.sc, title: run.flags.sc === "rotate" ? "CLEAN SUPPLY CHAIN" : "LINGERING EXPOSURE", text: run.flags.sc === "rotate" ? "Runners rebuilt, tokens rotated, lockfile enforced." : "The commit is gone, but stolen CI tokens are still floating on the darknet." })
  },

  {
    id: "deepfake", name: "VOICE CLONE HEIST", tier: "ADVANCED", campaign: null,
    xp: 470, cr: 580, time: 720, par: 540, maxWrong: 5, drift: 7,
    story: () => "A fictional treasury wire at AURORA BANK was greenlit after an executive voice call. Correlate SIP trunk logs, wire queues, and MFA challenges to expose the synthetic voice spoof and freeze the transfer.",
    gen: r => {
      const wireId = "WR-" + r.hex(5);
      const code = r.pick(WORDS);
      const rot = r.pick([5, 7, 11]);
      return { wireId, exec: r.pick(USERS), trunk: pub(r), legitTrunk: "10.60.0.10", code, rot, cipher: rotText(code, rot), amt: r.int(250, 950) + "K", wm: "SYNTH-" + r.hex(4) };
    },
    logs: (c, r) => ({
      sip: weave(r, { count: 22, from: T(15, 0), to: T(16, 30), mk: r2 => `[sip] INVITE from=${r2.pick(USERS)}@pbx.aurora.test trunk=${c.legitTrunk} codec=G711 jitter=4ms` }, [
        { t: T(15, 42), ev: "E1", text: `[sip] INVITE from=${c.exec}@pbx.aurora.test trunk=${c.trunk} [EXTERNAL-SPOOF] codec=OPUS jitter=0ms` },
        { t: T(15, 43), hid: "synth_tag", text: `[sip] dsp-audit trunk=${c.trunk} spectral_watermark=${c.wm} confidence=99%` }
      ]),
      wire: weave(r, { count: 16, from: T(15, 0), to: T(16, 30), mk: r2 => `[wire] id=WR-${r2.hex(5)} amt=$${r2.int(5, 45)}K status=SETTLED` }, [
        { t: T(15, 45), ev: "E2", text: `[wire] id=${c.wireId} amt=$${c.amt} approver=${c.exec} channel=VOICE-OVERRIDE status=PENDING` }
      ]),
      auth: weave(r, { count: 16, from: T(15, 0), to: T(16, 30), mk: r2 => `[auth] mfa user=${r2.pick(USERS)} result=PUSH_OK` }, [
        { t: T(15, 44), ev: "E3", text: `[auth] voice-bypass user=${c.exec} override_tag=${c.cipher} (ROT+${c.rot} encoded)` }
      ])
    }),
    evidence: { E1: { label: "Spoofed external SIP voice trunk" }, E2: { label: "Pending voice-override wire" }, E3: { label: "ROT-encoded override tag" } },
    stages: [
      { id: "tri", title: "Collect SIP, wire & MFA bypass clues", type: "collect", need: ["E1", "E2", "E3"],
        intro: () => "Sources: sip, wire, auth. Collect the spoofed external SIP invite, the PENDING voice-override wire, and the MFA voice-bypass entry.",
        hint: () => "Try: grep EXTERNAL-SPOOF, grep PENDING, and grep voice-bypass" },
      { id: "rot", title: "Decode the override tag", type: "submit", requires: ["E3"], answer: c => c.code,
        intro: () => "Undo the ROT shift in E3 using `rot -<n> <text>`, then:  submit <word>",
        hint: c => `E3 shows ROT+${c.rot}. Run: rot -${c.rot} ${c.cipher}` },
      { id: "tun", title: "Tap the rogue VoIP carrier", type: "minigame", game: "tune", verb: "tune",
        intro: () => "Run `tune`, align the VoIP carrier waveform and tap LOCK to sever the spoofed trunk.",
        hint: () => "Sync to >=92% before tapping LOCK." },
      { id: "frz", title: "Freeze the fraudulent wire", type: "action", verb: "freeze",
        check: (c, a) => ({ ok: norm(a) === c.wireId, msg: `Wire ${c.wireId} ($${c.amt}) frozen in escrow.`, bad: "Wire ID not found in pending queue." }),
        intro: () => "Halt the pending transfer:  freeze <wire-id>",
        hint: () => "Use the id= field from E2." },
      { id: "dec", title: "Handle the mule account", type: "decision",
        intro: () => "The funds are safe. What do you do with the destination mule account?",
        options: [
          { id: "flag", label: "SHARE INTEL WITH FRAUD NETWORK", desc: "Dismantles the syndicate's money-mule ring.", flags: { df: "flag" }, score: 4, bonus: { cr: 80 } },
          { id: "quiet", label: "QUIETLY CLOSE TICKET", desc: "Avoids press, lets the syndicate try elsewhere.", flags: { df: "quiet" }, score: -8 }
        ], hint: () => "Sharing fraud intel earns the best rating." }
    ],
    hidden: [
      { id: "synth_tag", name: "NEURAL WATERMARK", desc: "Capture the synthetic voice spectral watermark in SIP logs.", kind: "evidence", bonus: { xp: 55, cr: 110 } },
      { id: "quiet", name: "SILENT INTERCEPT", desc: "Keep peak counter-trace under 20%.", kind: "final", check: run => run.peak <= 20, bonus: { xp: 45, cr: 90 } }
    ],
    ending: run => ({ id: run.flags.df, title: run.flags.df === "flag" ? "SYNDICATE EXPOSED" : "QUIET SAVE", text: run.flags.df === "flag" ? "Aurora's funds are intact and three mule rings are flagged." : "The money is safe, though the clone studio is still active." })
  },

  {
    id: "orbital", name: "GHOST CONSTELLATION", tier: "ELITE", campaign: null,
    xp: 720, cr: 900, time: 900, par: 680, maxWrong: 4, drift: 6,
    story: () => "A rogue micro-satellite (KESTREL-9, fictional) is hijacking downlinks from civilian weather arrays. Decode its encrypted transponder key, lock it on live RADAR, crack its 4x4 hex lock, and execute a burn command.",
    gen: r => {
      const sat = "KESTREL-" + r.int(2, 9);
      const word = r.pick(WORDS);
      const rot = r.pick([3, 7, 13]);
      return { sat, gs: "GS-" + r.pick(["ARCTIC", "ANDES", "SVALBARD", "ATACAMA"]), ip: pub(r), word, rot, hexRot: toHex(rotText(word, rot)), bd: "BD-" + r.hex(6) };
    },
    logs: (c, r) => ({
      tle: weave(r, { count: 18, from: T(21, 0), to: T(22, 30), mk: r2 => `[tle] sat=METEO-${r2.int(1, 8)} inc=98.2deg drift=0.00 status=NOMINAL` }, [
        { t: T(21, 24), ev: "O1", text: `[tle] sat=${c.sat} inc=98.2deg drift=+4.7deg transponder_hex=${c.hexRot} [ROGUE]` }
      ]),
      ground: weave(r, { count: 18, from: T(21, 0), to: T(22, 30), mk: r2 => `[gs] station=GS-CORE-${r2.int(1, 4)} uplink=${lan(r2, 80)} lock=OK` }, [
        { t: T(21, 27), ev: "O2", text: `[gs] station=${c.gs} uplink=${c.ip} target=${c.sat} mode=HIJACK_RELAY` },
        { t: T(21, 29), hid: "gs_backdoor", text: `[gs] station=${c.gs} debug_port=opened token=${c.bd} (persistent-backdoor)` }
      ]),
      crypto: weave(r, { count: 14, from: T(21, 0), to: T(22, 30), mk: r2 => `[cry] key-rot epoch=${r2.int(100, 999)} alg=AES256 ok` }, [
        { t: T(21, 25), ev: "O3", text: `[cry] ${c.sat} transponder cipher: hex-encoded ROT+${c.rot} override word` }
      ])
    }),
    evidence: { O1: { label: "Rogue satellite TLE & hex transponder" }, O2: { label: "Hijacked ground station uplink" }, O3: { label: "Transponder cipher rule" } },
    stages: [
      { id: "tri", title: "Collect TLE, ground uplink & cipher rule", type: "collect", need: ["O1", "O2", "O3"],
        intro: () => "Sources: tle, ground, crypto. Collect the ROGUE satellite entry, the HIJACK_RELAY ground station, and the transponder cipher rule.",
        hint: () => "Try: grep ROGUE, grep HIJACK_RELAY, and grep transponder" },
      { id: "key", title: "Decode the orbital override word", type: "submit", requires: ["O1", "O3"], answer: c => c.word,
        intro: () => "Decode the hex string in O1 (`hex <bytes>`), then undo the ROT shift (`rot -<n> <text>`), then:  submit <word>",
        hint: c => `First run hex on transponder_hex, then rot -${c.rot} on the result.` },
      { id: "rad", title: "Triangulate the rogue satellite on RADAR", type: "minigame", game: "radar", verb: "track",
        intro: () => "Run `track`, open RADAR, and lock onto the moving crimson blip 3 times.",
        hint: () => "Tap directly on the moving ROGUE_SAT blip." },
      { id: "hex", title: "Breach the transponder ICE matrix", type: "minigame", game: "hex", verb: "breach",
        intro: () => "Run `breach` and match the 3 target hex bytes in order.",
        hint: () => "Watch the sequence at the top of the grid." },
      { id: "brn", title: "Transmit thruster burn command", type: "action", verb: "burn",
        check: (c, a) => ({ ok: norm(a) === c.sat, msg: `Burn command acknowledged by ${c.sat}.`, bad: "Satellite designator rejected." }),
        intro: () => "Send the orbital burn command:  burn <satellite-id>",
        hint: () => "Use the sat= name from O1 (e.g. KESTREL-X)." },
      { id: "dec", title: "Choose the satellite's final trajectory", type: "decision",
        intro: () => "You have full command authority over the rogue satellite.",
        options: [
          { id: "deorbit", label: "CONTROLLED DEORBIT OVER OCEAN", desc: "Clean atmospheric burn-up. Zero collateral.", flags: { orb: "deorbit" }, score: 4, bonus: { xp: 100, cr: 120 } },
          { id: "hijack", label: "REPROGRAM AS PRIVATE RELAY", desc: "Huge payout, higher counter-trace risk.", flags: { orb: "hijack" }, trace: 20, bonus: { cr: 260 }, score: -2 }
        ], hint: () => "Deorbiting gives the highest S-rank score." }
    ],
    hidden: [
      { id: "gs_backdoor", name: "GROUND BACKDOOR", desc: "Uncover the persistent ground-station backdoor token.", kind: "evidence", bonus: { xp: 75, cr: 150 } },
      { id: "sharp", name: "ORBITAL PRECISION", desc: "Lock all 3 radar blips without a single miss.", kind: "final", check: run => (run.stat.radarMisses || 0) === 0, bonus: { xp: 70, cr: 140 } }
    ],
    ending: run => ({ id: run.flags.orb, title: run.flags.orb === "deorbit" ? "CLEAN BURN-UP" : "PRIVATE CONSTELLATION", text: run.flags.orb === "deorbit" ? "The rogue relay burns cleanly over the Pacific. Weather arrays restored." : "You now own a silent orbital relay. The Broker is impressed." })
  }
];

export const opById = id => OPS.find(o => o.id === id);

// Unlock rules: tier N needs 1 cleared op in tier N-1; campaign chapters need the previous chapter.
export function lockInfo(def, ops) {
  const done = ops.done || {};
  for (const req of def.requires || []) {
    if (!done[req]) return { locked: true, reason: `Clear "${opById(req).name}" first.` };
  }
  const order = TIERS[def.tier].order;
  if (order > 0) {
    const prev = Object.keys(TIERS).find(k => TIERS[k].order === order - 1);
    if (!OPS.some(o => o.tier === prev && done[o.id])) return { locked: true, reason: `Clear any ${prev} operation first.` };
  }
  return { locked: false, reason: "" };
}
