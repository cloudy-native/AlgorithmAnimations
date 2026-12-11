/* Elliptic-curve reference engine. Every value shown in the film comes from here.
   Pure and deterministic; works in the browser (window.EC) and Node (module.exports).
   Self-checks: secp256k1 (G, 2G, 3G, n·G = O) and X25519 (RFC 7748 §6.1 Diffie-Hellman vectors). */
(function (root) {
  "use strict";

  // ───────────── modular arithmetic (BigInt) ─────────────
  const mod = (a, m) => ((a % m) + m) % m;
  function inv(a, m) { // extended Euclid
    let [r0, r1, s0, s1] = [mod(a, m), m, 1n, 0n];
    while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
    if (r0 !== 1n) throw new Error("no inverse");
    return mod(s0, m);
  }
  function powm(b, e, m) { let r = 1n; b = mod(b, m); while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }

  // Short Weierstrass curve y² = x³ + ax + b over F_p. Points: {x, y} or null (= O, the point at infinity).
  function curve(p, a, b) {
    const on = (P) => P === null || mod(P.y * P.y - P.x * P.x * P.x - a * P.x - b, p) === 0n;
    const neg = (P) => (P === null ? null : { x: P.x, y: mod(-P.y, p) });
    function add(P, Q) {
      if (P === null) return Q; if (Q === null) return P;
      if (P.x === Q.x && mod(P.y + Q.y, p) === 0n) return null;
      const m = P.x === Q.x && P.y === Q.y
        ? mod((3n * P.x * P.x + a) * inv(2n * P.y, p), p)   // tangent
        : mod((Q.y - P.y) * inv(Q.x - P.x, p), p);          // chord
      const x = mod(m * m - P.x - Q.x, p);
      return { x, y: mod(m * (P.x - x) - P.y, p) };
    }
    // double-and-add, most significant bit first; trace = every hop
    function mul(k, P, trace) {
      let R = null; const bits = k.toString(2);
      for (let i = 0; i < bits.length; i++) {
        if (R !== null) { const D = add(R, R); trace && trace.push({ op: "dbl", from: R, to: D, bit: i }); R = D; }
        if (bits[i] === "1") { const S = add(R, P); trace && R !== null && trace.push({ op: "add", from: R, to: S, bit: i }); R = S; }
      }
      return R;
    }
    return { p, a, b, on, neg, add, mul };
  }

  const hex = (n, len = 64) => n.toString(16).padStart(len, "0");
  const eqP = (P, Q) => (P === null ? Q === null : Q !== null && P.x === Q.x && P.y === Q.y);

  // ───────────── secp256k1 (SEC 2 §2.4.1): y² = x³ + 7 ─────────────
  const K1 = curve(2n ** 256n - 2n ** 32n - 977n, 0n, 7n);
  K1.n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n;
  K1.G = { x: 0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798n, y: 0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8n };
  const K1_VECTORS = [ // k, x(k·G)
    [2n, 0xC6047F9441ED7D6D3045406E95C07CD85C778E4B8CEF3CA7ABAC09B95C709EE5n],
    [3n, 0xF9308A019258C31049344F85F89D5229B531C845836F99B08601F113BCE036F9n],
  ];
  const K1_OK = K1.on(K1.G) && K1_VECTORS.every(([k, x]) => K1.mul(k, K1.G).x === x) && K1.mul(K1.n, K1.G) === null;

  // ───────────── X25519 (RFC 7748): Montgomery ladder on Curve25519 ─────────────
  const P25519 = 2n ** 255n - 19n, A24 = 121665n;
  const leBytes = (h) => h.match(/../g).map((b) => parseInt(b, 16));
  const fromLE = (bytes) => bytes.reduceRight((acc, b) => (acc << 8n) | BigInt(b), 0n);
  const toLEHex = (n) => { let s = ""; for (let i = 0; i < 32; i++) { s += Number(n & 0xffn).toString(16).padStart(2, "0"); n >>= 8n; } return s; };
  function x25519(kHex, uHex) {
    const kb = leBytes(kHex); kb[0] &= 248; kb[31] &= 127; kb[31] |= 64;
    const k = fromLE(kb), ub = leBytes(uHex); ub[31] &= 127;
    const u = fromLE(ub) % P25519, p = P25519;
    let x2 = 1n, z2 = 0n, x3 = u, z3 = 1n, swap = 0n;
    for (let t = 254; t >= 0; t--) {
      const kt = (k >> BigInt(t)) & 1n; swap ^= kt;
      if (swap) { [x2, x3] = [x3, x2]; [z2, z3] = [z3, z2]; } swap = kt;
      const A = mod(x2 + z2, p), AA = A * A % p, B = mod(x2 - z2, p), BB = B * B % p, E = mod(AA - BB, p);
      const C = mod(x3 + z3, p), D = mod(x3 - z3, p), DA = D * A % p, CB = C * B % p;
      x3 = mod((DA + CB) ** 2n, p); z3 = u * mod((DA - CB) ** 2n, p) % p;
      x2 = AA * BB % p; z2 = E * mod(AA + A24 * E, p) % p;
    }
    if (swap) { [x2, x3] = [x3, x2]; [z2, z3] = [z3, z2]; }
    return toLEHex(x2 * powm(z2, p - 2n, p) % p);
  }
  const X_BASE = "09" + "00".repeat(31);
  const RFC7748 = {
    alicePriv: "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a",
    alicePub: "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a",
    bobPriv: "5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb",
    bobPub: "de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f",
    shared: "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742",
  };
  const R = RFC7748;
  const X_OK = x25519(R.alicePriv, X_BASE) === R.alicePub && x25519(R.bobPriv, X_BASE) === R.bobPub &&
    x25519(R.alicePriv, R.bobPub) === R.shared && x25519(R.bobPriv, R.alicePub) === R.shared;

  // ───────────── the toy curve: y² = x³ + 7 over F_67 (same equation as secp256k1) ─────────────
  // 78 points + O = 79 (prime), so every point except O generates the whole group.
  const TOY = curve(67n, 0n, 7n);
  const pts = [];
  for (let x = 0n; x < 67n; x++) for (let y = 0n; y < 67n; y++) if (TOY.on({ x, y })) pts.push({ x, y });
  TOY.points = pts;
  TOY.n = BigInt(pts.length + 1);
  TOY.G = { x: 2n, y: 22n };
  // k·G for every k: index into the cycle G, 2G, …, 78G
  TOY.cycle = [null]; for (let k = 1; k < 79; k++) TOY.cycle.push(TOY.add(TOY.cycle[k - 1], TOY.G));
  const TOY_OK = pts.length === 78 && TOY.on(TOY.G) && TOY.mul(79n, TOY.G) === null &&
    TOY.cycle.slice(1).every((P, i) => eqP(P, TOY.mul(BigInt(i + 1), TOY.G)));
  const kOf = (P) => TOY.cycle.findIndex((Q, i) => i > 0 && eqP(P, Q));

  // Scalar multiplication demo: 53 = 110101₂
  const SCALAR = 53n; const scalarTrace = []; const scalarOut = TOY.mul(SCALAR, TOY.G, scalarTrace);
  // ECDH on the toy curve
  const ALICE = 19n, BOB = 44n;
  const ecdh = { a: ALICE, b: BOB, A: TOY.mul(ALICE, TOY.G), B: TOY.mul(BOB, TOY.G) };
  ecdh.S1 = TOY.mul(ALICE, ecdh.B); ecdh.S2 = TOY.mul(BOB, ecdh.A); ecdh.ok = eqP(ecdh.S1, ecdh.S2) && eqP(ecdh.S1, TOY.mul(ALICE * BOB, TOY.G));

  // ECDSA on the toy curve. z = SHA-256("hello") mod n.
  const HELLO_SHA = 0x2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824n;
  const n = TOY.n, d = 29n, kNonce = 41n;
  const Q = TOY.mul(d, TOY.G), z = HELLO_SHA % n, Rk = TOY.mul(kNonce, TOY.G), r = Rk.x % n;
  const s = mod(inv(kNonce, n) * (z + r * d), n);
  const w = inv(s, n), u1 = mod(z * w, n), u2 = mod(r * w, n);
  const V1 = TOY.mul(u1, TOY.G), V2 = TOY.mul(u2, Q), Vsum = TOY.add(V1, V2);
  const ecdsa = { d, Q, z, k: kNonce, R: Rk, r, s, w, u1, u2, V1, V2, V: Vsum, ok: Vsum !== null && Vsum.x % n === r };

  // ───────────── the real curve (floats), for the geometry chapters ─────────────
  const real = (() => {
    const f = (x, a = 0, b = 7) => x * x * x + a * x + b;
    const yOf = (x, a = 0, b = 7) => Math.sqrt(Math.max(0, f(x, a, b)));
    const line = (P, m) => (x) => P[1] + m * (x - P[0]);
    const third = (P, Q, m) => { const x = m * m - P[0] - Q[0]; return [x, P[1] + m * (x - P[0])]; };
    const P = [-1.8, -yOf(-1.8)], Q = [1.5, yOf(1.5)];
    const mPQ = (Q[1] - P[1]) / (Q[0] - P[0]), R3 = third(P, Q, mPQ), S = [R3[0], -R3[1]];
    const D = [-1, yOf(-1)], mD = (3 * D[0] * D[0]) / (2 * D[1]), D3 = third(D, D, mD), D2 = [D3[0], -D3[1]];
    // the left end of the real curve (x³ + 7 = 0)
    const x0 = -Math.cbrt(7);
    return { f, yOf, line, P, Q, mPQ, R3, S, D, mD, D3, D2, x0 };
  })();

  // A real secp256k1 key pair: private key = SHA-256("hello") (it is below n)
  const secp = { k: HELLO_SHA, P: K1.mul(HELLO_SHA, K1.G) };

  // Chapter 1: (a, b) keyframes for the morphing curve [t, a, b]; shared by world.js and index.html
  const MORPH = [[17.8, 0, 7], [19.0, -3, 3], [20.2, -5, 3], [21.6, -5, 3], [23.0, 0, 7]];
  const eio = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  function abAt(t) {
    if (t <= MORPH[0][0]) return [MORPH[0][1], MORPH[0][2]];
    for (let i = 0; i < MORPH.length - 1; i++) {
      const [t0, a0, b0] = MORPH[i], [t1, a1, b1] = MORPH[i + 1];
      if (t < t1) { const p = eio((t - t0) / (t1 - t0)); return [a0 + (a1 - a0) * p, b0 + (b1 - b0) * p]; }
    }
    const L = MORPH[MORPH.length - 1]; return [L[1], L[2]];
  }

  const OK = K1_OK && X_OK && TOY_OK && ecdh.ok && ecdsa.ok;

  root.EC = {
    mod, inv, powm, curve, hex, eqP, K1, K1_OK, K1_VECTORS, x25519, X_BASE, RFC7748, X_OK,
    TOY, TOY_OK, kOf, secp, HELLO_SHA, MORPH, abAt, SCALAR, scalarTrace, scalarOut, ecdh, ecdsa, real, OK,
  };
  if (typeof module !== "undefined") module.exports = root.EC;
})(typeof window !== "undefined" ? window : globalThis);
