// A small, readable SLH-DSA (FIPS 205) implementation for the blog widgets.
//
// It follows the algorithm numbering of FIPS 205 and implements the SHA2
// category 1 instantiation (section 11.2.1), so with the real parameter sets
// it interoperates with other implementations. The widgets mostly run it with
// much smaller tree shapes so that things fit on a screen.
//
// NOT for production use: not constant time, no key zeroisation, no review.

// ---------------------------------------------------------------- SHA-256

const K = new Uint32Array(64);
const IV = new Uint32Array(8);
(() => {
    // The SHA-256 constants are the fractional parts of the cube roots
    // (K) and square roots (IV) of the first primes.
    let n = 0;
    for (let c = 2; n < 64; c++) {
        let prime = true;
        for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
        if (!prime) continue;
        if (n < 8) IV[n] = (Math.sqrt(c) * 2 ** 32) >>> 0;
        K[n++] = (Math.cbrt(c) * 2 ** 32) >>> 0;
    }
})();

/** Counts SHA-256 compression function calls (used by the benchmark widget). */
export const stats = { compress: 0 };

const W = new Uint32Array(64);

function compress(h: Uint32Array, p: Uint8Array, off: number) {
    stats.compress++;
    for (let i = 0; i < 16; i++, off += 4) {
        W[i] = (p[off] << 24) | (p[off + 1] << 16) | (p[off + 2] << 8) | p[off + 3];
    }
    for (let i = 16; i < 64; i++) {
        const a = W[i - 15], b = W[i - 2];
        const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
        const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
}

export class Sha256 {
    private h = new Uint32Array(IV);
    private buf = new Uint8Array(64);
    private n = 0;   // bytes waiting in buf
    private len = 0; // total bytes absorbed

    update(data: Uint8Array): this {
        let off = 0;
        this.len += data.length;
        if (this.n > 0) {
            const take = Math.min(64 - this.n, data.length);
            this.buf.set(data.subarray(0, take), this.n);
            this.n += take; off = take;
            if (this.n < 64) return this;
            compress(this.h, this.buf, 0);
            this.n = 0;
        }
        for (; off + 64 <= data.length; off += 64) compress(this.h, data, off);
        if (off < data.length) {
            this.buf.set(data.subarray(off), 0);
            this.n = data.length - off;
        }
        return this;
    }

    clone(): Sha256 {
        const c = new Sha256();
        c.h.set(this.h); c.buf.set(this.buf); c.n = this.n; c.len = this.len;
        return c;
    }

    /** Finishes the hash. The instance must not be used afterwards. */
    digest(): Uint8Array {
        const bits = this.len * 8;
        this.buf[this.n++] = 0x80;
        if (this.n > 56) { this.buf.fill(0, this.n); compress(this.h, this.buf, 0); this.n = 0; }
        this.buf.fill(0, this.n);
        const dv = new DataView(this.buf.buffer);
        dv.setUint32(56, Math.floor(bits / 2 ** 32));
        dv.setUint32(60, bits >>> 0);
        compress(this.h, this.buf, 0);
        const out = new Uint8Array(32);
        const ov = new DataView(out.buffer);
        for (let i = 0; i < 8; i++) ov.setUint32(i * 4, this.h[i]);
        return out;
    }
}

export function sha256(...parts: Uint8Array[]): Uint8Array {
    const s = new Sha256();
    for (const p of parts) s.update(p);
    return s.digest();
}

export function hmacSha256(key: Uint8Array, ...parts: Uint8Array[]): Uint8Array {
    const k = new Uint8Array(64);
    k.set(key.length > 64 ? sha256(key) : key);
    const ipad = k.map(b => b ^ 0x36), opad = k.map(b => b ^ 0x5c);
    return sha256(opad, sha256(ipad, ...parts));
}

/** MGF1 from RFC 8017, appendix B.2.1, with SHA-256. */
export function mgf1(seed: Uint8Array, length: number): Uint8Array {
    const out = new Uint8Array(length);
    for (let c = 0, off = 0; off < length; c++, off += 32) {
        const block = sha256(seed, toByte(c, 4));
        out.set(block.subarray(0, Math.min(32, length - off)), off);
    }
    return out;
}

// ---------------------------------------------------------------- byte helpers

export function concat(...parts: Uint8Array[]): Uint8Array {
    let len = 0;
    for (const p of parts) len += p.length;
    const out = new Uint8Array(len);
    let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
}

export function toByte(x: number | bigint, n: number): Uint8Array {
    const out = new Uint8Array(n);
    let v = BigInt(x);
    for (let i = n - 1; i >= 0; i--) { out[i] = Number(v & 0xffn); v >>= 8n; }
    return out;
}

export function toInt(x: Uint8Array): bigint {
    let v = 0n;
    for (const b of x) v = (v << 8n) | BigInt(b);
    return v;
}

export function hex(x: Uint8Array, max?: number): string {
    let s = '';
    const n = max === undefined ? x.length : Math.min(max, x.length);
    for (let i = 0; i < n; i++) s += x[i].toString(16).padStart(2, '0');
    return s;
}

export function eq(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
    return d === 0;
}

export function utf8(s: string): Uint8Array {
    return new TextEncoder().encode(s);
}

export function randomBytes(n: number): Uint8Array {
    const out = new Uint8Array(n);
    globalThis.crypto.getRandomValues(out);
    return out;
}

/** Algorithm 4: the first out_len b-bit digits of X (big endian). */
export function base2b(x: Uint8Array, b: number, outLen: number): number[] {
    const out: number[] = [];
    let i = 0, bits = 0, total = 0;
    const mask = (1 << b) - 1;
    for (let o = 0; o < outLen; o++) {
        while (bits < b) { total = ((total << 8) | x[i++]) & 0x3fffffff; bits += 8; }
        bits -= b;
        out.push((total >>> bits) & mask);
    }
    return out;
}

// ---------------------------------------------------------------- parameters

export interface Params {
    name: string;
    n: number;    // bytes per hash value
    h: number;    // total hypertree height
    d: number;    // layers
    hp: number;   // height of one XMSS tree (h / d)
    a: number;    // height of one FORS tree
    k: number;    // number of FORS trees
    lgw: number;  // bits per WOTS+ chain
    w: number;
    len1: number; // message chains
    len2: number; // checksum chains
    len: number;
    m: number;    // message digest bytes
    sigBytes: number;
    real: boolean;
}

export function makeParams(name: string, n: number, h: number, d: number, a: number, k: number, real = false): Params {
    const lgw = 4, w = 16;
    const len1 = Math.floor((8 * n + lgw - 1) / lgw);
    let len2 = 1;
    for (let cap = w; cap <= len1 * (w - 1); cap *= w) len2++; // Algorithm 1
    const len = len1 + len2;
    const hp = h / d;
    const m = Math.ceil((k * a) / 8) + Math.ceil((h - hp) / 8) + Math.ceil(hp / 8);
    return { name, n, h, d, hp, a, k, lgw, w, len1, len2, len, m, real, sigBytes: (1 + k * (1 + a) + h + d * len) * n };
}

/** The two category 1 SHA2 sets from FIPS 205, table 2. */
export const SHA2_128S = makeParams('SLH-DSA-SHA2-128s', 16, 63, 7, 12, 14, true);
export const SHA2_128F = makeParams('SLH-DSA-SHA2-128f', 16, 66, 22, 6, 33, true);

/**
 * The toy shape used by the widgets: full size 128 bit hashes, but only
 * 64 leaves and 4 FORS trees with 8 leaves each. Hopelessly insecure, which
 * is the point.
 */
export const TOY = makeParams('toy', 16, 6, 3, 3, 4);

// ---------------------------------------------------------------- addresses

export const WOTS_HASH = 0, WOTS_PK = 1, TREE = 2, FORS_TREE = 3, FORS_ROOTS = 4, WOTS_PRF = 5, FORS_PRF = 6;

/**
 * The compressed 22 byte address (FIPS 205, figure 18):
 * layer (1) | tree (8) | type (1) | key pair (4) | chain or height (4) | hash or index (4)
 */
export class Adrs {
    b = new Uint8Array(22);

    copy(): Adrs { const c = new Adrs(); c.b.set(this.b); return c; }
    private set32(off: number, v: number) {
        this.b[off] = v >>> 24; this.b[off + 1] = v >>> 16; this.b[off + 2] = v >>> 8; this.b[off + 3] = v;
    }
    private get32(off: number): number {
        return ((this.b[off] << 24) | (this.b[off + 1] << 16) | (this.b[off + 2] << 8) | this.b[off + 3]) >>> 0;
    }
    setLayer(l: number): this { this.b[0] = l; return this; }
    setTree(t: bigint): this { this.b.set(toByte(t, 8), 1); return this; }
    setTypeAndClear(y: number): this { this.b[9] = y; this.b.fill(0, 10); return this; }
    setKeyPair(i: number): this { this.set32(10, i); return this; }
    getKeyPair(): number { return this.get32(10); }
    setChain(i: number): this { this.set32(14, i); return this; }
    setTreeHeight(i: number): this { this.set32(14, i); return this; }
    setHash(i: number): this { this.set32(18, i); return this; }
    setTreeIndex(i: number): this { this.set32(18, i); return this; }
    getTreeIndex(): number { return this.get32(18); }
}

// ---------------------------------------------------------------- hash functions

/**
 * Everything the tweakable hash functions need: the parameter set, the
 * public seed and (for the signer only) the secret seed.
 */
export class Ctx {
    private mid: Sha256;
    /** Optional memo of XMSS nodes. Real signers cache the upper trees too. */
    cache: Map<string, Uint8Array> | null = null;
    p: Params;
    pkSeed: Uint8Array;
    skSeed: Uint8Array | null;

    constructor(p: Params, pkSeed: Uint8Array, skSeed: Uint8Array | null = null) {
        this.p = p; this.pkSeed = pkSeed; this.skSeed = skSeed;
        // PK.seed is padded to one full SHA-256 block, so its compression
        // can be done once and reused for every call.
        this.mid = new Sha256().update(pkSeed).update(new Uint8Array(64 - p.n));
    }

    /** F, H and T_l: Trunc_n(SHA-256(PK.seed || pad || ADRS || M)). */
    thash(adrs: Adrs, ...parts: Uint8Array[]): Uint8Array {
        const s = this.mid.clone().update(adrs.b);
        for (const part of parts) s.update(part);
        return s.digest().subarray(0, this.p.n);
    }

    /** PRF: derives one secret value from SK.seed and an address. */
    prf(adrs: Adrs): Uint8Array {
        if (!this.skSeed) throw new Error('the secret seed is needed here');
        return this.thash(adrs, this.skSeed);
    }
}

// ---------------------------------------------------------------- WOTS+

/** Algorithm 5: walk s steps along a chain, starting at position i. */
export function chain(ctx: Ctx, x: Uint8Array, i: number, s: number, adrs: Adrs): Uint8Array {
    let tmp = x;
    for (let j = i; j < i + s; j++) {
        adrs.setHash(j);
        tmp = ctx.thash(adrs, tmp);
    }
    return tmp;
}

/** The checksum digits for a list of message digits (Algorithm 7, lines 3-7). */
export function checksumDigits(msg: number[], lgw: number, len2: number): number[] {
    const w = 1 << lgw;
    let csum = 0;
    for (const d of msg) csum += w - 1 - d;
    csum <<= (8 - ((len2 * lgw) % 8)) % 8;
    return base2b(toByte(csum, Math.ceil((len2 * lgw) / 8)), lgw, len2);
}

/** Message as base w digits followed by the checksum digits. */
export function wotsDigits(p: Params, m: Uint8Array): number[] {
    const msg = base2b(m, p.lgw, p.len1);
    return msg.concat(checksumDigits(msg, p.lgw, p.len2));
}

function wotsSecret(ctx: Ctx, adrs: Adrs, i: number): Uint8Array {
    const sk = adrs.copy().setTypeAndClear(WOTS_PRF).setKeyPair(adrs.getKeyPair()).setChain(i);
    return ctx.prf(sk);
}

export function wotsCompress(ctx: Ctx, adrs: Adrs, ends: Uint8Array[]): Uint8Array {
    const pk = adrs.copy().setTypeAndClear(WOTS_PK).setKeyPair(adrs.getKeyPair());
    return ctx.thash(pk, ...ends);
}

/**
 * The digit level WOTS+ functions take the number of chains from the digit
 * array, so the widgets can run a short version with only a few chains.
 */
export function wotsPkGenN(ctx: Ctx, adrs: Adrs, chains: number): Uint8Array {
    const ends: Uint8Array[] = [];
    for (let i = 0; i < chains; i++) {
        adrs.setChain(i);
        ends.push(chain(ctx, wotsSecret(ctx, adrs, i), 0, ctx.p.w - 1, adrs));
    }
    return wotsCompress(ctx, adrs, ends);
}

export function wotsSignDigits(ctx: Ctx, digits: number[], adrs: Adrs): Uint8Array[] {
    return digits.map((d, i) => {
        adrs.setChain(i);
        return chain(ctx, wotsSecret(ctx, adrs, i), 0, d, adrs);
    });
}

export function wotsPkFromDigits(ctx: Ctx, sig: Uint8Array[], digits: number[], adrs: Adrs): Uint8Array {
    const ends = digits.map((d, i) => {
        adrs.setChain(i);
        return chain(ctx, sig[i], d, ctx.p.w - 1 - d, adrs);
    });
    return wotsCompress(ctx, adrs, ends);
}

/** Algorithm 6 */
export function wotsPkGen(ctx: Ctx, adrs: Adrs): Uint8Array {
    return wotsPkGenN(ctx, adrs, ctx.p.len);
}

/** Algorithm 7 */
export function wotsSign(ctx: Ctx, m: Uint8Array, adrs: Adrs): Uint8Array[] {
    return wotsSignDigits(ctx, wotsDigits(ctx.p, m), adrs);
}

/** Algorithm 8 */
export function wotsPkFromSig(ctx: Ctx, sig: Uint8Array[], m: Uint8Array, adrs: Adrs): Uint8Array {
    return wotsPkFromDigits(ctx, sig, wotsDigits(ctx.p, m), adrs);
}

/** One chain value an attacker has seen: the node at position `digit`. */
export interface KnownNode { digit: number; value: Uint8Array }

/**
 * What an attacker can do with WOTS+ chain values they have seen: walk them
 * forward. Returns a signature for `target`, or the list of chains where the
 * target lies *before* the known node, which would need a hash inverted.
 * Needs no secret key.
 */
export function wotsAdvance(ctx: Ctx, known: KnownNode[], target: number[], adrs: Adrs):
    { sig: Uint8Array[] | null; blocked: number[] } {
    const blocked: number[] = [];
    target.forEach((t, i) => { if (t < known[i].digit) blocked.push(i); });
    if (blocked.length) return { sig: null, blocked };
    const sig = target.map((t, i) => {
        adrs.setChain(i);
        return chain(ctx, known[i].value, known[i].digit, t - known[i].digit, adrs);
    });
    return { sig, blocked };
}

// ---------------------------------------------------------------- XMSS

/** Algorithm 9: node i at height z of the XMSS tree that adrs points to. */
export function xmssNode(ctx: Ctx, i: number, z: number, adrs: Adrs): Uint8Array {
    let key = '';
    if (ctx.cache) {
        key = `${adrs.b[0]}/${hex(adrs.b.subarray(1, 9))}/${z}/${i}`;
        const hit = ctx.cache.get(key);
        if (hit) return hit;
    }
    let node: Uint8Array;
    if (z === 0) {
        adrs.setTypeAndClear(WOTS_HASH).setKeyPair(i);
        node = wotsPkGen(ctx, adrs);
    } else {
        const l = xmssNode(ctx, 2 * i, z - 1, adrs);
        const r = xmssNode(ctx, 2 * i + 1, z - 1, adrs);
        adrs.setTypeAndClear(TREE).setTreeHeight(z).setTreeIndex(i);
        node = ctx.thash(adrs, l, r);
    }
    if (ctx.cache) ctx.cache.set(key, node);
    return node;
}

export interface XmssSig { wots: Uint8Array[]; auth: Uint8Array[] }

/** Algorithm 10 */
export function xmssSign(ctx: Ctx, m: Uint8Array, idx: number, adrs: Adrs): XmssSig {
    const auth: Uint8Array[] = [];
    for (let j = 0; j < ctx.p.hp; j++) auth.push(xmssNode(ctx, (idx >> j) ^ 1, j, adrs));
    adrs.setTypeAndClear(WOTS_HASH).setKeyPair(idx);
    return { wots: wotsSign(ctx, m, adrs), auth };
}

/** Climb from a leaf to the root with an authentication path. */
export function climb(ctx: Ctx, leaf: Uint8Array, idx: number, auth: Uint8Array[], adrs: Adrs, treeIndex: number): Uint8Array {
    let node = leaf;
    adrs.setTreeIndex(treeIndex);
    for (let j = 0; j < auth.length; j++) {
        adrs.setTreeHeight(j + 1);
        if (((idx >> j) & 1) === 0) {
            adrs.setTreeIndex(adrs.getTreeIndex() / 2);
            node = ctx.thash(adrs, node, auth[j]);
        } else {
            adrs.setTreeIndex((adrs.getTreeIndex() - 1) / 2);
            node = ctx.thash(adrs, auth[j], node);
        }
    }
    return node;
}

/** Algorithm 11. Also hands back the WOTS+ public key it passed through. */
export function xmssPkFromSig(ctx: Ctx, idx: number, sig: XmssSig, m: Uint8Array, adrs: Adrs):
    { root: Uint8Array; wotsPk: Uint8Array } {
    adrs.setTypeAndClear(WOTS_HASH).setKeyPair(idx);
    const wotsPk = wotsPkFromSig(ctx, sig.wots, m, adrs);
    adrs.setTypeAndClear(TREE);
    return { root: climb(ctx, wotsPk, idx, sig.auth, adrs, idx), wotsPk };
}

// ---------------------------------------------------------------- hypertree

/** Which leaf of which tree is used on layer j, for a given bottom position. */
export function layerPosition(p: Params, idxTree: bigint, idxLeaf: number, j: number): { tree: bigint; leaf: number } {
    let tree = idxTree, leaf = idxLeaf;
    for (let l = 0; l < j; l++) {
        leaf = Number(tree & ((1n << BigInt(p.hp)) - 1n));
        tree >>= BigInt(p.hp);
    }
    return { tree, leaf };
}

/** Algorithm 12 */
export function htSign(ctx: Ctx, m: Uint8Array, idxTree: bigint, idxLeaf: number): XmssSig[] {
    const out: XmssSig[] = [];
    let root = m;
    for (let j = 0; j < ctx.p.d; j++) {
        const { tree, leaf } = layerPosition(ctx.p, idxTree, idxLeaf, j);
        const adrs = new Adrs().setLayer(j).setTree(tree);
        const sig = xmssSign(ctx, root, leaf, adrs);
        out.push(sig);
        if (j < ctx.p.d - 1) root = xmssPkFromSig(ctx, leaf, sig, root, adrs).root;
    }
    return out;
}

export interface LayerTrace { layer: number; tree: bigint; leaf: number; signed: Uint8Array; wotsPk: Uint8Array; root: Uint8Array }

/** Algorithm 13, returning every intermediate value so the UI can show it. */
export function htTrace(ctx: Ctx, m: Uint8Array, sig: XmssSig[], idxTree: bigint, idxLeaf: number): LayerTrace[] {
    const out: LayerTrace[] = [];
    let node = m;
    for (let j = 0; j < ctx.p.d; j++) {
        const { tree, leaf } = layerPosition(ctx.p, idxTree, idxLeaf, j);
        const adrs = new Adrs().setLayer(j).setTree(tree);
        const r = xmssPkFromSig(ctx, leaf, sig[j], node, adrs);
        out.push({ layer: j, tree, leaf, signed: node, wotsPk: r.wotsPk, root: r.root });
        node = r.root;
    }
    return out;
}

// ---------------------------------------------------------------- FORS

/** Algorithm 14 */
export function forsSkGen(ctx: Ctx, adrs: Adrs, idx: number): Uint8Array {
    const sk = adrs.copy().setTypeAndClear(FORS_PRF).setKeyPair(adrs.getKeyPair()).setTreeIndex(idx);
    return ctx.prf(sk);
}

/** Algorithm 15 */
export function forsNode(ctx: Ctx, i: number, z: number, adrs: Adrs): Uint8Array {
    if (z === 0) {
        const sk = forsSkGen(ctx, adrs, i);
        adrs.setTreeHeight(0).setTreeIndex(i);
        return ctx.thash(adrs, sk);
    }
    const l = forsNode(ctx, 2 * i, z - 1, adrs);
    const r = forsNode(ctx, 2 * i + 1, z - 1, adrs);
    adrs.setTreeHeight(z).setTreeIndex(i);
    return ctx.thash(adrs, l, r);
}

export interface ForsItem { sk: Uint8Array; auth: Uint8Array[] }

/** Algorithm 16 */
export function forsSign(ctx: Ctx, md: Uint8Array, adrs: Adrs): ForsItem[] {
    const { a, k } = ctx.p;
    return base2b(md, a, k).map((index, i) => {
        const sk = forsSkGen(ctx, adrs, (i << a) + index);
        const auth: Uint8Array[] = [];
        for (let j = 0; j < a; j++) {
            const s = (index >> j) ^ 1;
            auth.push(forsNode(ctx, (i << (a - j)) + s, j, adrs));
        }
        return { sk, auth };
    });
}

/** Algorithm 17. Also hands back the k roots. */
export function forsPkFromSig(ctx: Ctx, sig: ForsItem[], md: Uint8Array, adrs: Adrs): { pk: Uint8Array; roots: Uint8Array[] } {
    const { a, k } = ctx.p;
    const indices = base2b(md, a, k);
    const roots = sig.map((item, i) => {
        const leafIndex = (i << a) + indices[i];
        adrs.setTreeHeight(0).setTreeIndex(leafIndex);
        const leaf = ctx.thash(adrs, item.sk);
        return climb(ctx, leaf, indices[i], item.auth, adrs, leafIndex);
    });
    const pkAdrs = adrs.copy().setTypeAndClear(FORS_ROOTS).setKeyPair(adrs.getKeyPair());
    return { pk: ctx.thash(pkAdrs, ...roots), roots };
}

// ---------------------------------------------------------------- SLH-DSA

export interface PublicKey { p: Params; seed: Uint8Array; root: Uint8Array }
export interface SecretKey { p: Params; skSeed: Uint8Array; skPrf: Uint8Array; pkSeed: Uint8Array; pkRoot: Uint8Array; cache?: Map<string, Uint8Array> }
export interface Signature { r: Uint8Array; fors: ForsItem[]; ht: XmssSig[] }

/** Algorithm 18 */
export function keygenInternal(p: Params, skSeed: Uint8Array, skPrf: Uint8Array, pkSeed: Uint8Array, cache = false): { sk: SecretKey; pk: PublicKey } {
    const ctx = new Ctx(p, pkSeed, skSeed);
    if (cache) ctx.cache = new Map();
    const root = xmssNode(ctx, 0, p.hp, new Adrs().setLayer(p.d - 1));
    return {
        sk: { p, skSeed, skPrf, pkSeed, pkRoot: root, cache: ctx.cache ?? undefined },
        pk: { p, seed: pkSeed, root },
    };
}

/** Algorithm 21 */
export function keygen(p: Params, cache = false) {
    return keygenInternal(p, randomBytes(p.n), randomBytes(p.n), randomBytes(p.n), cache);
}

/** H_msg for the SHA2 category 1 sets. */
export function hMsg(p: Params, r: Uint8Array, pkSeed: Uint8Array, pkRoot: Uint8Array, m: Uint8Array): Uint8Array {
    return mgf1(concat(r, pkSeed, sha256(r, pkSeed, pkRoot, m)), p.m);
}

export interface DigestParts { digest: Uint8Array; md: Uint8Array; idxTree: bigint; idxLeaf: number; indices: number[] }

/** Splits the digest into the FORS message, the tree index and the leaf index. */
export function splitDigest(p: Params, digest: Uint8Array): DigestParts {
    const mdLen = Math.ceil((p.k * p.a) / 8);
    const treeLen = Math.ceil((p.h - p.hp) / 8);
    const leafLen = Math.ceil(p.hp / 8);
    const md = digest.subarray(0, mdLen);
    const idxTree = toInt(digest.subarray(mdLen, mdLen + treeLen)) & ((1n << BigInt(p.h - p.hp)) - 1n);
    const idxLeaf = Number(toInt(digest.subarray(mdLen + treeLen, mdLen + treeLen + leafLen)) & ((1n << BigInt(p.hp)) - 1n));
    return { digest, md, idxTree, idxLeaf, indices: base2b(md, p.a, p.k) };
}

function forsAdrs(idxTree: bigint, idxLeaf: number): Adrs {
    return new Adrs().setTree(idxTree).setTypeAndClear(FORS_TREE).setKeyPair(idxLeaf);
}

/** Algorithm 19. Pass addrnd = PK.seed for the deterministic variant. */
export function signInternal(m: Uint8Array, sk: SecretKey, addrnd: Uint8Array): Signature {
    const p = sk.p;
    const ctx = new Ctx(p, sk.pkSeed, sk.skSeed);
    ctx.cache = sk.cache ?? null;
    const r = hmacSha256(sk.skPrf, addrnd, m).subarray(0, p.n); // PRF_msg
    const { md, idxTree, idxLeaf } = splitDigest(p, hMsg(p, r, sk.pkSeed, sk.pkRoot, m));
    const adrs = forsAdrs(idxTree, idxLeaf);
    const fors = forsSign(ctx, md, adrs);
    const forsPk = forsPkFromSig(ctx, fors, md, adrs).pk;
    return { r, fors, ht: htSign(ctx, forsPk, idxTree, idxLeaf) };
}

export interface VerifyTrace extends DigestParts {
    forsRoots: Uint8Array[];
    forsPk: Uint8Array;
    layers: LayerTrace[];
    root: Uint8Array;
    ok: boolean;
}

/** Algorithm 20, keeping every intermediate value. */
export function verifyTrace(m: Uint8Array, sig: Signature, pk: PublicKey): VerifyTrace {
    const p = pk.p;
    const ctx = new Ctx(p, pk.seed);
    const parts = splitDigest(p, hMsg(p, sig.r, pk.seed, pk.root, m));
    const f = forsPkFromSig(ctx, sig.fors, parts.md, forsAdrs(parts.idxTree, parts.idxLeaf));
    const layers = htTrace(ctx, f.pk, sig.ht, parts.idxTree, parts.idxLeaf);
    const root = layers[layers.length - 1].root;
    return { ...parts, forsRoots: f.roots, forsPk: f.pk, layers, root, ok: eq(root, pk.root) };
}

export function verifyInternal(m: Uint8Array, sig: Signature, pk: PublicKey): boolean {
    return verifyTrace(m, sig, pk).ok;
}

/** Pure signing wraps the message with a domain separator and a context string. */
export function wrapMessage(m: Uint8Array, context: Uint8Array = new Uint8Array(0)): Uint8Array {
    if (context.length > 255) throw new Error('context too long');
    return concat(toByte(0, 1), toByte(context.length, 1), context, m);
}

/** Algorithm 22 (hedged by default, deterministic on request). */
export function sign(m: Uint8Array, sk: SecretKey, opts: { context?: Uint8Array; deterministic?: boolean } = {}): Signature {
    const addrnd = opts.deterministic ? sk.pkSeed : randomBytes(sk.p.n);
    return signInternal(wrapMessage(m, opts.context), sk, addrnd);
}

/** Algorithm 24 */
export function verify(m: Uint8Array, sig: Signature, pk: PublicKey, context?: Uint8Array): boolean {
    return verifyInternal(wrapMessage(m, context), sig, pk);
}

// ---------------------------------------------------------------- wire format

/** R || SIG_FORS || SIG_HT */
export function encodeSig(sig: Signature): Uint8Array {
    const parts: Uint8Array[] = [sig.r];
    for (const f of sig.fors) parts.push(f.sk, ...f.auth);
    for (const x of sig.ht) parts.push(...x.wots, ...x.auth);
    return concat(...parts);
}

export function decodeSig(p: Params, bytes: Uint8Array): Signature | null {
    if (bytes.length !== p.sigBytes) return null;
    let off = 0;
    const take = () => bytes.slice(off, off += p.n);
    const takeN = (c: number) => Array.from({ length: c }, take);
    const r = take();
    const fors = Array.from({ length: p.k }, () => ({ sk: take(), auth: takeN(p.a) }));
    const ht = Array.from({ length: p.d }, () => ({ wots: takeN(p.len), auth: takeN(p.hp) }));
    return { r, fors, ht };
}

export interface Segment { id: string; label: string; start: number; end: number }

/** Where the parts of an encoded signature start and end. */
export function sigSegments(p: Params): Segment[] {
    const out: Segment[] = [];
    let off = 0;
    const add = (id: string, label: string, bytes: number) => { out.push({ id, label, start: off, end: off + bytes }); off += bytes; };
    add('r', 'R', p.n);
    add('fors', 'FORS', p.k * (1 + p.a) * p.n);
    for (let j = 0; j < p.d; j++) add(`ht${j}`, `XMSS layer ${j}`, (p.len + p.hp) * p.n);
    return out;
}

// ---------------------------------------------------------------- the attacker

/**
 * Everything an attacker can learn by watching valid signatures, and what
 * they can build from it. Uses the public key only.
 */
export class Harvest {
    /** per bottom leaf: one hypertree signature and all revealed FORS secrets */
    leaves = new Map<string, { idxTree: bigint; idxLeaf: number; ht: XmssSig[]; seen: number; revealed: Map<number, ForsItem>[] }>();
    signatures = 0;
    pk: PublicKey;

    constructor(pk: PublicKey) { this.pk = pk; }

    static key(idxTree: bigint, idxLeaf: number): string { return `${idxTree}/${idxLeaf}`; }

    /** Record a (message, signature) pair seen on the wire. */
    observe(m: Uint8Array, sig: Signature) {
        const p = this.pk.p;
        const parts = splitDigest(p, hMsg(p, sig.r, this.pk.seed, this.pk.root, m));
        const key = Harvest.key(parts.idxTree, parts.idxLeaf);
        let leaf = this.leaves.get(key);
        if (!leaf) {
            leaf = { idxTree: parts.idxTree, idxLeaf: parts.idxLeaf, ht: sig.ht, seen: 0, revealed: Array.from({ length: p.k }, () => new Map()) };
            this.leaves.set(key, leaf);
        }
        leaf.seen++;
        parts.indices.forEach((index, i) => leaf!.revealed[i].set(index, sig.fors[i]));
        this.signatures++;
    }

    /** Chance that one random digest can be answered from the collected material. */
    chance(): number {
        const p = this.pk.p;
        let sum = 0;
        for (const leaf of this.leaves.values()) {
            let c = 1;
            for (const r of leaf.revealed) c *= r.size / 2 ** p.a;
            sum += c;
        }
        return sum / 2 ** p.h;
    }

    /** Try one randomizer. Returns a full signature if every needed secret is already known. */
    tryForge(m: Uint8Array, r: Uint8Array): Signature | null {
        const p = this.pk.p;
        const parts = splitDigest(p, hMsg(p, r, this.pk.seed, this.pk.root, m));
        const leaf = this.leaves.get(Harvest.key(parts.idxTree, parts.idxLeaf));
        if (!leaf) return null;
        const fors: ForsItem[] = [];
        for (let i = 0; i < p.k; i++) {
            const item = leaf.revealed[i].get(parts.indices[i]);
            if (!item) return null;
            fors.push(item);
        }
        return { r, fors, ht: leaf.ht };
    }
}

// ---------------------------------------------------------------- the numbers

/** log2 of the chance that all k FORS indices of a random digest hit leaves revealed by r earlier signatures. */
export function forsCoveredLog2(k: number, a: number, r: number): number {
    if (r === 0) return -Infinity;
    // 1 - (1 - 2^-a)^r, computed without cancellation
    const one = -Math.expm1(r * Math.log1p(-(2 ** -a)));
    return k * Math.log2(one);
}

/**
 * log2 of the chance that one random digest gives a forgery after the key
 * made 2^log2q signatures: the digest lands on a leaf that was used r times
 * (Poisson with mean q / 2^h) and all k indices are covered.
 */
export function forgeryLog2(h: number, k: number, a: number, log2q: number): number {
    const lambda = 2 ** (log2q - h);
    const lnLambda = (log2q - h) * Math.LN2;
    const terms: number[] = [];
    let lnFact = 0;
    const rMax = Math.max(60, Math.ceil(lambda + 12 * Math.sqrt(lambda) + 60));
    for (let r = 1; r <= rMax; r++) {
        lnFact += Math.log(r);
        const lnPois = -lambda + r * lnLambda - lnFact;
        terms.push(lnPois / Math.LN2 + forsCoveredLog2(k, a, r));
    }
    let max = -Infinity;
    for (const t of terms) if (t > max) max = t;
    let sum = 0;
    for (const t of terms) sum += 2 ** (t - max);
    return max + Math.log2(sum);
}
