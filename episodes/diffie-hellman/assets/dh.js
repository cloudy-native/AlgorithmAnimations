/* Diffie-Hellman reference engine. Every value shown in the film comes from here.
   Pure and deterministic; works in the browser (window.DH) and Node (module.exports).
   Self-checks: the toy exchange (p = 23, g = 5), the RFC 3526 2048-bit MODP prime rebuilt
   from π and matched against its published first and last words, and a real 2048-bit exchange. */
(function (root) {
  "use strict";

  const mod = (a, m) => ((a % m) + m) % m;
  function powm(b, e, m) { let r = 1n; b = mod(b, m); while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hex = (n, len) => n.toString(16).toUpperCase().padStart(len || 0, "0");

  // ───────────── toy group: p = 23, g = 5 ─────────────
  const p = 23n, g = 5n, a = 6n, b = 15n;
  const A = powm(g, a, p), B = powm(g, b, p);
  const S1 = powm(B, a, p), S2 = powm(A, b, p);
  // every power of g: g¹ … g²² (g is a generator: it visits all 22 non-zero residues)
  const powers = []; for (let k = 1n; k <= p - 1n; k++) powers.push(powm(g, k, p));
  const isGenerator = new Set(powers.map(String)).size === Number(p - 1n);
  // a walk "multiply by base, k times" from 1: the values visited
  const walk = (base, k) => { const v = [1n]; for (let i = 0n; i < k; i++) v.push(v[v.length - 1] * base % p); return v; };
  const walkA = walk(g, a), walkB = walk(g, b), walkSA = walk(B, a), walkSB = walk(A, b);
  // Eve's brute force: try k = 1, 2, … until g^k = A
  let eveTries = 0; for (let k = 1n; k < p; k++) { eveTries++; if (powm(g, k, p) === A) break; }
  const TOY = { p, g, a, b, A, B, S1, S2, powers, isGenerator, walkA, walkB, walkSA, walkSB, eveTries };
  const TOY_OK = A === 8n && B === 19n && S1 === 2n && S2 === 2n && isGenerator && eveTries === 6;

  // ───────────── RFC 3526 group 14: p = 2²⁰⁴⁸ − 2¹⁹⁸⁴ − 1 + 2⁶⁴ · (⌊2¹⁹¹⁸ π⌋ + 124476), g = 2 ─────────────
  function piFixed(bits) { // ⌊2^bits · π⌋ via Machin: π = 16 atan(1/5) − 4 atan(1/239)
    const G = 64n, one = 1n << (BigInt(bits) + G);
    const atanInv = (x) => { let s = 0n, t = one / x, k = 0n; const x2 = x * x; while (t) { s += (k & 1n ? -t : t) / (2n * k + 1n); t /= x2; k++; } return s; };
    return (16n * atanInv(5n) - 4n * atanInv(239n)) >> G;
  }
  const P2048 = (1n << 2048n) - (1n << 1984n) - 1n + (1n << 64n) * (piFixed(1918) + 124476n);
  const P2048_HEX = hex(P2048, 512);
  const RFC_OK = P2048_HEX.startsWith("FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD1")
    && P2048_HEX.endsWith("15728E5A8AACAA68FFFFFFFFFFFFFFFF") && P2048.toString(2).length === 2048;

  // a real exchange in that group, with deterministic 256-bit secrets
  const rand = mulberry32(0xd1ff1e);
  const secret = () => { let s = 0n; for (let i = 0; i < 8; i++) s = (s << 32n) | BigInt(Math.floor(rand() * 4294967296)); return s | (1n << 255n); };
  const ra = secret(), rb = secret();
  const RA = powm(2n, ra, P2048), RB = powm(2n, rb, P2048);
  const RS1 = powm(RB, ra, P2048), RS2 = powm(RA, rb, P2048);
  const REAL = { p: P2048, a: ra, b: rb, A: RA, B: RB, S: RS1, pHex: P2048_HEX, aHex: hex(ra, 64), bHex: hex(rb, 64), AHex: hex(RA, 512), BHex: hex(RB, 512), SHex: hex(RS1, 512) };
  const REAL_OK = RS1 === RS2 && RA !== RB;

  // ───────────── paint: pigments mix by multiplying reflectance (a weighted geometric mean) ─────────────
  // amounts [yellow, red, blue] → linear RGB triple. Equal amounts give equal colour, whatever the order.
  const PIGMENT = { y: [1.0, 0.78, 0.06], r: [0.85, 0.07, 0.10], b: [0.06, 0.28, 0.95] };
  function mix(y, r, bl) {
    const n = y + r + bl, out = [0, 0, 0];
    for (let c = 0; c < 3; c++) out[c] = Math.exp((y * Math.log(PIGMENT.y[c]) + r * Math.log(PIGMENT.r[c]) + bl * Math.log(PIGMENT.b[c])) / n);
    return out;
  }
  const PAINT = {
    pub: mix(1, 0, 0), red: mix(0, 1, 0), blue: mix(0, 0, 1),
    alice: mix(1, 1, 0), bob: mix(1, 0, 1),            // published mixtures
    shared: mix(1, 1, 1),                              // both finish here
    eve: mix(2, 1, 1),                                 // Eve pours the two public mixtures together: twice the yellow
  };
  const close = (u, v) => u.every((x, i) => Math.abs(x - v[i]) < 1e-12);
  const PAINT_OK = close(mix(1, 1, 1), mix(1, 1, 1)) && !close(PAINT.eve, PAINT.shared);

  const OK = TOY_OK && RFC_OK && REAL_OK && PAINT_OK;
  const api = { mod, powm, hex, mulberry32, TOY, REAL, PAINT, mix, OK, TOY_OK, RFC_OK, REAL_OK, PAINT_OK };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DH = api;
})(typeof window !== "undefined" ? window : globalThis);
