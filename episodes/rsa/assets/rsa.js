/* RSA reference engine. Every value shown in the film comes from here.
   Pure and deterministic; works in the browser (window.RSA) and Node (module.exports).
   Self-checks: the textbook toy key (p = 61, q = 53, e = 17), a toy signature, and a real
   2048-bit key: both 1024-bit primes pass Miller-Rabin here, and encrypt → decrypt returns the message. */
(function (root) {
  "use strict";

  const mod = (a, m) => ((a % m) + m) % m;
  function powm(b, e, m) { let r = 1n; b = mod(b, m); while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
  function egcd(a, b) { let [r0, r1, s0, s1] = [a, b, 1n, 0n]; while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; } return [r0, s0]; }
  function inv(a, m) { const [g, s] = egcd(mod(a, m), m); if (g !== 1n) throw new Error("no inverse"); return mod(s, m); }
  const gcd = (a, b) => egcd(a, b)[0];
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hex = (n, len) => n.toString(16).toUpperCase().padStart(len || 0, "0");
  const bits = (n) => n.toString(2).length;

  // Square-and-multiply, most significant bit first. trace: every hop {op, from, to, bit}.
  function powTrace(b, e, m) {
    const tr = [], s = e.toString(2); let r = b % m;
    for (let i = 1; i < s.length; i++) {
      const q = r * r % m; tr.push({ op: "sq", from: r, to: q, bit: i }); r = q;
      if (s[i] === "1") { const x = r * b % m; tr.push({ op: "mul", from: r, to: x, bit: i }); r = x; }
    }
    return { result: r, trace: tr, bits: s };
  }

  // Miller-Rabin with fixed small-prime bases (deterministic).
  const SMALL = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n, 43n, 47n, 53n];
  function isProbablePrime(n, rounds = 16) {
    if (n < 2n) return false;
    for (const p of SMALL) { if (n === p) return true; if (n % p === 0n) return false; }
    let d = n - 1n, s = 0; while (!(d & 1n)) { d >>= 1n; s++; }
    for (const a of SMALL.slice(0, rounds)) {
      let x = powm(a, d, n); if (x === 1n || x === n - 1n) continue;
      let comp = true; for (let i = 1; i < s; i++) { x = x * x % n; if (x === n - 1n) { comp = false; break; } }
      if (comp) return false;
    }
    return true;
  }
  // Prime search: seeded random 1024-bit odd numbers, top two bits set, first that passes.
  function genPrime(seed, nbits = 1024) {
    const r = mulberry32(seed);
    for (;;) {
      let x = 0n; for (let i = 0; i < nbits / 32; i++) x = (x << 32n) | BigInt(Math.floor(r() * 4294967296));
      x |= (3n << BigInt(nbits - 2)) | 1n;
      if (isProbablePrime(x)) return x;
    }
  }

  // ───────────── toy key (the classic textbook example) ─────────────
  const p = 61n, q = 53n, n = p * q, phi = (p - 1n) * (q - 1n), e = 17n, d = inv(e, phi);
  const m = 65n;
  const enc = powTrace(m, e, n), dec = powTrace(enc.result, d, n);
  const c = enc.result;
  // trial division: the primes Eve tries before 53 divides 3233
  const trial = []; for (let k = 2n; k * k <= n || trial.length === 0; k++) { if (SMALL.includes(k) || isProbablePrime(k)) { trial.push(k); if (n % k === 0n) break; } }
  // the orbit of m: m, m², m³, … until it returns to m (its length divides φ)
  const orbit = [m]; for (let x = m * m % n; x !== m; x = x * m % n) orbit.push(x);
  // signature on a second message
  const sm = 123n, sig = powm(sm, d, n), sigBack = powm(sig, e, n);
  const sigTrace = powTrace(sm, d, n), verTrace = powTrace(sig, e, n);
  // CRT layout of 0 … n−1 on a 61 × 53 grid: k ↦ (k mod 61, k mod 53)
  const shareFactor = (k) => gcd(k, n) !== 1n;
  const kEd = (e * d - 1n) / phi;
  const TOY = { p, q, n, phi, e, d, m, c, enc, dec, trial, orbit, sm, sig, sigBack, sigTrace, verTrace, kEd };
  const TOY_OK = n === 3233n && phi === 3120n && d === 2753n && c === 2790n && dec.result === m
    && e * d % phi === 1n && sigBack === sm && trial[trial.length - 1] === 53n && phi % BigInt(orbit.length) === 0n;
  let crtOk = true; { const seen = new Set(); let bad = 0; for (let k = 0n; k < n; k++) { seen.add((k % p) + "," + (k % q)); if (shareFactor(k) !== (k % p === 0n || k % q === 0n)) crtOk = false; if (shareFactor(k)) bad++; } crtOk = crtOk && seen.size === 3233 && BigInt(bad) === n - phi; }

  // ───────────── a real 2048-bit key ─────────────
  // Two seeded 1024-bit primes, searched for live (well under a second).
  const RP = genPrime(0x5a17), RQ = genPrime(0x0b0b);
  const RN = RP * RQ, RPHI = (RP - 1n) * (RQ - 1n), RE = 65537n, RD = inv(RE, RPHI);
  const MSG = "ATTACK AT DAWN";
  const RM = [...MSG].reduce((acc, ch) => (acc << 8n) | BigInt(ch.charCodeAt(0)), 0n);
  const RC = powm(RM, RE, RN), RBACK = powm(RC, RD, RN);
  const back = (() => { let x = RBACK, s = ""; while (x > 0n) { s = String.fromCharCode(Number(x & 0xffn)) + s; x >>= 8n; } return s; })();
  const REAL = { p: RP, q: RQ, n: RN, e: RE, d: RD, m: RM, c: RC, msg: MSG, back,
    pHex: hex(RP, 256), qHex: hex(RQ, 256), nHex: hex(RN, 512), dHex: hex(RD, 512), cHex: hex(RC, 512), nDigits: RN.toString().length, nBits: bits(RN) };
  const REAL_OK = isProbablePrime(RP, 8) && isProbablePrime(RQ, 8) && bits(RP) === 1024 && bits(RQ) === 1024 && bits(RN) === 2048
    && gcd(RE, RPHI) === 1n && RE * RD % RPHI === 1n && back === MSG && RC !== RM;

  const OK = TOY_OK && crtOk && REAL_OK;
  const api = { mod, powm, inv, gcd, hex, bits, powTrace, isProbablePrime, genPrime, mulberry32, TOY, REAL, OK, TOY_OK, CRT_OK: crtOk, REAL_OK };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RSA = api;
})(typeof window !== "undefined" ? window : globalThis);
