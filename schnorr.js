// Checks a signature of a piano box: BIP-340 (Schnorr on secp256k1), as src/nostr.cpp in the firmware makes them.
// Only checking, of public things, so nothing here needs to hide how long it takes.
export const P = 2n ** 256n - 2n ** 32n - 977n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
export const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n, 1n];
const mod = (a, m = P) => ((a % m) + m) % m;
export function pow(b, e) { let r = 1n; for (b = mod(b); e; e >>= 1n, b = (b * b) % P) if (e & 1n) r = (r * b) % P; return r; }

// Points are [X, Y, Z] with x = X/Z², y = Y/Z³; Z = 0 is the point at infinity.
function dbl([x, y, z]) {
  if (!z) return [0n, 1n, 0n];
  const yy = (y * y) % P, s = (4n * x * yy) % P, m = (3n * x * x) % P, X = mod(m * m - 2n * s);
  return [X, mod(m * (s - X) - 8n * yy * yy), (2n * y * z) % P];
}
function add(a, b) {
  if (!a[2]) return b;
  if (!b[2]) return a;
  const za = (a[2] * a[2]) % P, zb = (b[2] * b[2]) % P, u = (a[0] * zb) % P, v = (b[0] * za) % P;
  const s = (a[1] * zb * b[2]) % P, t = (b[1] * za * a[2]) % P;
  if (u === v) return s === t ? dbl(a) : [0n, 1n, 0n];
  const h = mod(v - u), r = mod(t - s), hh = (h * h) % P, hhh = (h * hh) % P, uh = (u * hh) % P, X = mod(r * r - hhh - 2n * uh);
  return [X, mod(r * (uh - X) - s * hhh), (h * a[2] * b[2]) % P];
}
export function sum(a, A, b, B) {      // a·A + b·B
  const both = add(A, B);
  let r = [0n, 1n, 0n];
  for (let i = 255n; i >= 0n; i--) {
    r = dbl(r);
    const k = ((a >> i) & 1n) + 2n * ((b >> i) & 1n);
    if (k) r = add(r, k === 1n ? A : k === 2n ? B : both);
  }
  return r;
}

const num = (b) => BigInt("0x" + [...b].map((x) => x.toString(16).padStart(2, "0")).join(""));
export const fromHex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
export const sha256 = async (...parts) => new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(await new Blob(parts).arrayBuffer())));

// pk: 32 bytes (x only), msg: 32 bytes, sig: 64 bytes
export async function verify(pk, msg, sig) {
  const x = num(pk), r = num(sig.subarray(0, 32)), s = num(sig.subarray(32));
  if (x >= P || r >= P || s >= N) return false;
  const c = mod(x ** 3n + 7n), y = pow(c, (P + 1n) / 4n);
  if ((y * y) % P !== c) return false;
  const tag = await sha256("BIP0340/challenge"), e = num(await sha256(tag, tag, sig.subarray(0, 32), pk, msg)) % N;
  const [X, Y, Z] = sum(s, G, mod(-e, N), [x, y & 1n ? P - y : y, 1n]);
  if (!Z) return false;
  const zi = pow(Z, P - 2n), zz = (zi * zi) % P;
  return (X * zz) % P === r && !((Y * zz * zi) % P & 1n);
}
