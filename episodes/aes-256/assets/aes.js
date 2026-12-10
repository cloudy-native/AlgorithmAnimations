/* AES-256 reference engine. Every byte shown in the film comes from here.
   Pure and deterministic; works in the browser (window.AES) and Node (module.exports). */
(function (root) {
  "use strict";

  // ---- S-box built from the GF(2^8) inverse + affine transform (FIPS-197 §5.1.1)
  function xtime(a) { return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff; }
  function gmul(a, b) {
    let p = 0;
    for (let i = 0; i < 8; i++) {
      if (b & 1) p ^= a;
      a = xtime(a);
      b >>= 1;
    }
    return p;
  }
  const SBOX = new Array(256);
  (function build() {
    for (let x = 0; x < 256; x++) {
      let inv = 0;
      if (x) for (let y = 1; y < 256; y++) if (gmul(x, y) === 1) { inv = y; break; }
      let s = inv;
      for (let k = 1; k <= 4; k++) s ^= ((inv << k) | (inv >> (8 - k))) & 0xff;
      SBOX[x] = s ^ 0x63;
    }
  })();

  const RCON = [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

  // ---- Key expansion: 32-byte key -> 60 words -> 15 round keys of 16 bytes
  function expandKey(key) {
    const Nk = 8, Nr = 14, w = [];
    for (let i = 0; i < Nk; i++) w.push(key.slice(4 * i, 4 * i + 4));
    for (let i = Nk; i < 4 * (Nr + 1); i++) {
      let t = w[i - 1].slice();
      if (i % Nk === 0) {
        t = [t[1], t[2], t[3], t[0]].map((b) => SBOX[b]);
        t[0] ^= RCON[i / Nk];
      } else if (i % Nk === 4) {
        t = t.map((b) => SBOX[b]);
      }
      w.push(w[i - Nk].map((b, j) => b ^ t[j]));
    }
    const rk = [];
    for (let r = 0; r <= Nr; r++) rk.push([].concat(w[4 * r], w[4 * r + 1], w[4 * r + 2], w[4 * r + 3]));
    return rk;
  }

  // State is 16 bytes in FIPS column-major order: index = r + 4c.
  function addRoundKey(s, k) { return s.map((b, i) => b ^ k[i]); }
  function subBytes(s) { return s.map((b) => SBOX[b]); }
  function shiftRows(s) {
    const o = new Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[r + 4 * c] = s[r + 4 * ((c + r) % 4)];
    return o;
  }
  function mixColumns(s) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) {
      const a = s.slice(4 * c, 4 * c + 4);
      o[4 * c + 0] = gmul(a[0], 2) ^ gmul(a[1], 3) ^ a[2] ^ a[3];
      o[4 * c + 1] = a[0] ^ gmul(a[1], 2) ^ gmul(a[2], 3) ^ a[3];
      o[4 * c + 2] = a[0] ^ a[1] ^ gmul(a[2], 2) ^ gmul(a[3], 3);
      o[4 * c + 3] = gmul(a[0], 3) ^ a[1] ^ a[2] ^ gmul(a[3], 2);
    }
    return o;
  }

  // Full trace: every intermediate state, keyed by round and step.
  function encryptTrace(pt, key) {
    const rk = expandKey(key);
    const trace = { roundKeys: rk, rounds: [] };
    let s = pt.slice();
    trace.input = s.slice();
    s = addRoundKey(s, rk[0]);
    trace.round0 = s.slice();
    for (let r = 1; r <= 14; r++) {
      const R = { start: s.slice() };
      s = subBytes(s); R.sub = s.slice();
      s = shiftRows(s); R.shift = s.slice();
      if (r < 14) { s = mixColumns(s); R.mix = s.slice(); } else { R.mix = s.slice(); }
      s = addRoundKey(s, rk[r]); R.add = s.slice();
      trace.rounds.push(R);
    }
    trace.output = s.slice();
    return trace;
  }

  function bytesOf(str) { return Array.from(str).map((ch) => ch.charCodeAt(0) & 0xff); }
  function hex(b) { return (b < 16 ? "0" : "") + b.toString(16).toUpperCase(); }
  function hexStr(arr) { return arr.map(hex).join(""); }
  function popcount(b) { let n = 0; while (b) { n += b & 1; b >>= 1; } return n; }

  // ---- The film's worked example
  const PLAINTEXT = "Attack at dawn!!";
  const KEY = Array.from({ length: 32 }, (_, i) => i); // FIPS-197 C.3 test key 00 01 … 1F
  const pt = bytesOf(PLAINTEXT);
  const trace = encryptTrace(pt, KEY);
  // Avalanche: flip one bit (lowest bit of the last '!': 0x21 -> 0x20, a space)
  const pt2 = pt.slice(); pt2[15] ^= 0x01;
  const trace2 = encryptTrace(pt2, KEY);
  let flipped = 0;
  for (let i = 0; i < 16; i++) flipped += popcount(trace.output[i] ^ trace2.output[i]);

  // Self-check against FIPS-197 Appendix C.3
  const fips = encryptTrace(
    [0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff],
    KEY,
  );
  const FIPS_OK = hexStr(fips.output) === "8EA2B7CA516745BFEAFC49904B496089";

  root.AES = {
    SBOX, gmul, expandKey, addRoundKey, subBytes, shiftRows, mixColumns, encryptTrace,
    hex, hexStr, bytesOf, popcount,
    PLAINTEXT, KEY, pt, pt2, trace, trace2, flipped, FIPS_OK,
  };
  if (typeof module !== "undefined") module.exports = root.AES;
})(typeof window !== "undefined" ? window : globalThis);
