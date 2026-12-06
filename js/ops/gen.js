// Seeded generators + log weaving. Everything here is pure & deterministic:
// a run only stores its small `ctx` (with a seed); logs are rebuilt on demand.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    f,
    int: (lo, hi) => lo + Math.floor(f() * (hi - lo + 1)),
    pick: arr => arr[Math.floor(f() * arr.length)],
    shuffle: arr => {
      const o = arr.slice();
      for (let i = o.length - 1; i > 0; i--) {
        const j = Math.floor(f() * (i + 1));
        [o[i], o[j]] = [o[j], o[i]];
      }
      return o;
    },
    hex: n => Array.from({ length: n }, () => "0123456789ABCDEF"[Math.floor(f() * 16)]).join(""),
    // distinct integers
    uniq: (n, lo, hi) => {
      const s = new Set();
      while (s.size < n) s.add(lo + Math.floor(f() * (hi - lo + 1)));
      return [...s];
    }
  };
  return r;
}

export const newSeed = () => (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0;
export const hhmmss = sec => {
  const s = ((Math.round(sec) % 86400) + 86400) % 86400;
  const p = n => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};
export const T = (h, m = 0, s = 0) => h * 3600 + m * 60 + s;
export const toHex = str => [...str].map(c => c.charCodeAt(0).toString(16).padStart(2, "0")).join(" ").toUpperCase();
export const rotText = (str, n) =>
  str.replace(/[a-z]/gi, c => {
    const b = c <= "Z" ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - b + n + 26 * 10) % 26) + b);
  });

/**
 * Build one log source: `count` noise lines between from..to plus explicit key lines.
 * keys: [{t, text, ev?, decoy?, hid?}]  (ev = evidence id, hid = hidden objective id)
 */
export function weave(r, { count, from, to, mk }, keys = []) {
  const rows = [];
  for (let i = 0; i < count; i++) {
    const t = r.int(from, to);
    rows.push({ t, text: mk(r, t) });
  }
  keys.forEach(k => rows.push({ ...k }));
  rows.sort((a, b) => a.t - b.t);
  return rows.map(x => ({ ...x, ts: hhmmss(x.t) }));
}

export const WORDS = ["EMBER", "RAVEN", "CIPHER", "ORBIT", "VELVET", "COBALT", "NOMAD", "SABLE", "QUARTZ", "HELIOS", "MIRAGE", "TUNDRA"];
export const USERS = ["a.chen", "b.novak", "c.duarte", "d.ito", "e.haas", "f.musa", "g.lund", "h.rossi", "i.keane", "j.alvarez", "k.osei", "l.baptiste", "m.okafor", "n.sato", "p.walsh", "r.silva"];
export const HOSTS = ["WS-ALPHA", "WS-BRAVO", "WS-CHARLIE", "WS-DELTA", "WS-ECHO", "WS-FOXTROT", "WS-GOLF", "WS-HOTEL", "SRV-FILE03", "SRV-PRINT01", "SRV-MAIL02"];
export const pub = r => `203.0.113.${r.int(5, 250)}`; // documentation range: fictional
export const pub2 = r => `198.51.100.${r.int(5, 250)}`;
export const lan = (r, net = 20) => `10.${net}.${r.int(1, 9)}.${r.int(10, 240)}`;
export const norm = s => String(s).trim().toUpperCase().replace(/\s+/g, " ");
export const normList = s => norm(s).split(/[\s,;>\-/]+/).filter(Boolean).join(",");
