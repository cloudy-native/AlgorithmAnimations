/* SHA-256 reference engine (FIPS 180-4). Every value shown in the film comes from here.
   Pure and deterministic; works in the browser (window.SHA) and Node (module.exports). */
(function (root) {
  "use strict";

  // ---- Constants, derived the way the standard defines them (§4.2.2, §5.3.3):
  // first 32 bits of the fractional parts of the cube roots (K) / square roots (H0) of the first primes.
  const PRIMES = [];
  for (let n = 2; PRIMES.length < 64; n++) { let p = true; for (const q of PRIMES) if (n % q === 0) { p = false; break; } if (p) PRIMES.push(n); }
  // Exact integer root: largest r with r^k <= n * 2^(32k); fractional bits = r mod 2^32.
  function fracRoot(n, k) {
    const N = BigInt(n) << BigInt(32 * k);
    let lo = 0n, hi = 1n << 40n;
    while (lo < hi) { const m = (lo + hi + 1n) >> 1n; if (m ** BigInt(k) <= N) lo = m; else hi = m - 1n; }
    return Number(lo & 0xffffffffn) >>> 0;
  }
  const K = PRIMES.map((p) => fracRoot(p, 3));
  const H0 = PRIMES.slice(0, 8).map((p) => fracRoot(p, 2));

  const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;
  const add = (...xs) => xs.reduce((s, x) => (s + x) >>> 0, 0);
  const Ch = (e, f, g) => ((e & f) ^ (~e & g)) >>> 0;
  const Maj = (a, b, c) => ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
  const S0 = (a) => (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;   // Σ0
  const S1 = (e) => (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;   // Σ1
  const s0 = (w) => (rotr(w, 7) ^ rotr(w, 18) ^ (w >>> 3)) >>> 0;     // σ0
  const s1 = (w) => (rotr(w, 17) ^ rotr(w, 19) ^ (w >>> 10)) >>> 0;   // σ1

  const bytesOf = (str) => Array.from(new TextEncoder().encode(str));
  // §5.1.1: append 1 bit, zeros to 448 mod 512, then 64-bit big-endian bit length.
  function pad(bytes) {
    const out = bytes.slice(); out.push(0x80);
    while (out.length % 64 !== 56) out.push(0);
    const bits = BigInt(bytes.length) * 8n;
    for (let i = 7; i >= 0; i--) out.push(Number((bits >> BigInt(8 * i)) & 0xffn));
    return out;
  }
  function schedule(block) {
    const W = [];
    for (let t = 0; t < 16; t++) W.push(((block[4 * t] << 24) | (block[4 * t + 1] << 16) | (block[4 * t + 2] << 8) | block[4 * t + 3]) >>> 0);
    for (let t = 16; t < 64; t++) W.push(add(s1(W[t - 2]), W[t - 7], s0(W[t - 15]), W[t - 16]));
    return W;
  }
  // One block through the compression function, keeping every intermediate.
  function compress(Hin, block) {
    const W = schedule(block);
    let [a, b, c, d, e, f, g, h] = Hin;
    const rounds = [];
    for (let t = 0; t < 64; t++) {
      const r = { t, in: [a, b, c, d, e, f, g, h], S1: S1(e), ch: Ch(e, f, g), S0: S0(a), maj: Maj(a, b, c), K: K[t], W: W[t] };
      r.T1 = add(h, r.S1, r.ch, K[t], W[t]);
      r.T2 = add(r.S0, r.maj);
      h = g; g = f; f = e; e = add(d, r.T1); d = c; c = b; b = a; a = add(r.T1, r.T2);
      r.out = [a, b, c, d, e, f, g, h];
      rounds.push(r);
    }
    const Hout = Hin.map((x, i) => add(x, rounds[63].out[i]));
    return { W, rounds, Hin: Hin.slice(), Hout };
  }
  function hashTrace(bytes) {
    const padded = pad(bytes);
    const blocks = [];
    let H = H0.slice();
    for (let i = 0; i < padded.length; i += 64) { const c = compress(H, padded.slice(i, i + 64)); blocks.push(c); H = c.Hout; }
    return { bytes, padded, blocks, digest: H };
  }
  const hex8 = (w) => (w >>> 0).toString(16).padStart(8, "0");
  const hex2 = (b) => b.toString(16).toUpperCase().padStart(2, "0");
  const digestHex = (H) => H.map(hex8).join("");
  const sha256 = (str) => digestHex(hashTrace(bytesOf(str)).digest);
  const popcount = (x) => { let n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };
  const bits32 = (w) => Array.from({ length: 32 }, (_, i) => (w >>> (31 - i)) & 1);

  // ---- Self-check: FIPS 180-4 / NIST CSRC example vectors + the derived constants
  const VECTORS = [
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"],
  ];
  const FIPS_OK = VECTORS.every(([m, d]) => sha256(m) === d) && K[0] === 0x428a2f98 && K[63] === 0xc67178f2 && H0[0] === 0x6a09e667 && H0[7] === 0x5be0cd19;

  // ---- The film's worked example
  const BOOK = "It was the best of times, it was the worst of times";
  const bookDigest = hashTrace(bytesOf(BOOK)).digest;
  const MESSAGE = "abc";
  const trace = hashTrace(bytesOf(MESSAGE));
  const blk = trace.blocks[0];
  // Avalanche: flip one bit ('c' 0x63 -> 'b' 0x62)
  const MESSAGE2 = "abb";
  const trace2 = hashTrace(bytesOf(MESSAGE2));
  let flipped = 0;
  for (let i = 0; i < 8; i++) flipped += popcount((trace.digest[i] ^ trace2.digest[i]) >>> 0);
  // Two-block example for chaining: 56-byte vector pads to 2 blocks
  const chain = hashTrace(bytesOf(VECTORS[2][0]));
  // Merkle tease: four leaves, pairwise hashed to a root (hex-string concatenation for display)
  const LEAVES = ["tx A", "tx B", "tx C", "tx D"];
  const L1 = LEAVES.map(sha256);
  const L2 = [sha256(L1[0] + L1[1]), sha256(L1[2] + L1[3])];
  const ROOT = sha256(L2[0] + L2[1]);

  root.SHA = {
    K, H0, PRIMES, rotr, Ch, Maj, S0, S1, s0, s1, pad, schedule, compress, hashTrace, sha256,
    hex8, hex2, digestHex, bits32, popcount, bytesOf,
    BOOK, bookDigest, MESSAGE, MESSAGE2, trace, trace2, blk, flipped, chain, LEAVES, L1, L2, ROOT, FIPS_OK, VECTORS,
  };
  if (typeof module !== "undefined") module.exports = root.SHA;
})(typeof window !== "undefined" ? window : globalThis);
