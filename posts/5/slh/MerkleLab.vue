<script setup lang="ts">
import { computed, ref } from 'vue';
import { Adrs, Ctx, TREE, WOTS_HASH, eq, hex, makeParams, randomBytes, wotsCompress, wotsSignDigits, xmssNode } from './core';
import './lab.css';

// One XMSS tree with 8 real WOTS+ keys as leaves.
const P = makeParams('one tree', 16, 3, 1, 3, 4);
const HEIGHT = P.hp;

const seeds = ref({ sk: randomBytes(16), pk: randomBytes(16) });
const idx = ref(2);
const swap = ref(false);

const tree = computed(() => {
    const ctx = new Ctx(P, seeds.value.pk, seeds.value.sk);
    ctx.cache = new Map();
    const levels: Uint8Array[][] = [];
    for (let z = 0; z <= HEIGHT; z++) {
        levels.push(Array.from({ length: 1 << (HEIGHT - z) }, (_, i) => xmssNode(ctx, i, z, new Adrs())));
    }
    return levels;
});

// The chain ends of one WOTS+ key (row 15 of a step 2 grid) and their hash.
function wotsKey(skSeed: Uint8Array, leaf: number) {
    const ctx = new Ctx(P, seeds.value.pk, skSeed);
    const adrs = new Adrs().setTypeAndClear(WOTS_HASH).setKeyPair(leaf);
    const ends = wotsSignDigits(ctx, new Array(P.len).fill(P.w - 1), adrs);
    return { ends, leaf: wotsCompress(ctx, adrs, ends) };
}
const mine = computed(() => wotsKey(seeds.value.sk, idx.value));
// The attacker's own, perfectly valid WOTS+ key. It just is not in the tree.
const evilSeed = ref(randomBytes(16));
const evil = computed(() => wotsKey(evilSeed.value, idx.value));
const evilLeaf = computed(() => evil.value.leaf);
const shown = computed(() => (swap.value ? evil.value : mine.value));
const SHOW_ENDS = 6;

// What the verifier does: start at the leaf and hash upwards with the
// sibling nodes that came with the signature.
const walk = computed(() => {
    const ctx = new Ctx(P, seeds.value.pk);
    const adrs = new Adrs().setTypeAndClear(TREE);
    const nodes = [swap.value ? evilLeaf.value : tree.value[0][idx.value]];
    for (let j = 0; j < HEIGHT; j++) {
        const pos = idx.value >> j;
        const sibling = tree.value[j][pos ^ 1];
        adrs.setTreeHeight(j + 1).setTreeIndex(pos >> 1);
        nodes.push(pos & 1 ? ctx.thash(adrs, sibling, nodes[j]) : ctx.thash(adrs, nodes[j], sibling));
    }
    return nodes;
});

const root = computed(() => tree.value[HEIGHT][0]);
const accepted = computed(() => eq(walk.value[HEIGHT], root.value));

const VB_W = 520, VB_H = 250, BOX_W = 54, BOX_H = 26;
function x(z: number, i: number) {
    const span = VB_W / (1 << (HEIGHT - z));
    return span * (i + 0.5);
}
function y(z: number) {
    return VB_H - 28 - z * 64;
}

type Kind = 'plain' | 'leaf' | 'auth' | 'path' | 'root';
function kind(z: number, i: number): Kind {
    const pos = idx.value >> z;
    if (z === HEIGHT) return 'root';
    if (i === pos) return z === 0 ? 'leaf' : 'path';
    if (i === (pos ^ 1)) return 'auth';
    return 'plain';
}
function label(z: number, i: number) {
    const onPath = i === (idx.value >> z);
    return hex(onPath ? walk.value[z] : tree.value[z][i], 2);
}

const edges = computed(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; hot: boolean }[] = [];
    for (let z = 0; z < HEIGHT; z++) {
        for (let i = 0; i < 1 << (HEIGHT - z); i++) {
            const pos = idx.value >> z;
            out.push({
                x1: x(z, i), y1: y(z) - BOX_H / 2, x2: x(z + 1, i >> 1), y2: y(z + 1) + BOX_H / 2,
                hot: i === pos || i === (pos ^ 1),
            });
        }
    }
    return out;
});

function newTree() {
    seeds.value = { sk: randomBytes(16), pk: randomBytes(16) };
}
</script>

<template>
    <div class="slh-lab">
        <div class="slh-title">
            <span>One Merkle tree, eight WOTS+ public keys</span>
        </div>

        <svg :viewBox="`0 0 ${VB_W} ${VB_H}`" role="img"
            aria-label="Merkle tree with eight leaves, the selected leaf and its authentication path highlighted">
            <line v-for="(e, n) in edges" :key="n" :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2"
                :class="{ hot: e.hot }" />
            <template v-for="z in HEIGHT + 1" :key="z">
                <g v-for="(_, i) in tree[z - 1]" :key="i" :class="[kind(z - 1, i), { evil: swap && i === (idx >> (z - 1)), clickable: z === 1 }]"
                    @click="z === 1 && (idx = i)">
                    <rect :x="x(z - 1, i) - BOX_W / 2" :y="y(z - 1) - BOX_H / 2" :width="BOX_W" :height="BOX_H" rx="0" />
                    <text :x="x(z - 1, i)" :y="y(z - 1) + 4.5" text-anchor="middle">{{ label(z - 1, i) }}</text>
                </g>
            </template>
            <text :x="x(HEIGHT, 0) + BOX_W / 2 + 8" :y="y(HEIGHT) + 4.5" class="hint">
                {{ accepted ? '= tree root ✓' : '≠ tree root ' + hex(root, 2) }}
            </text>
        </svg>

        <div class="leafline" :class="{ evil: swap }">
            <span class="slh-muted">leaf {{ idx }} =</span>
            <strong class="slh-mono box">{{ hex(shown.leaf, 2) }}</strong>
            <span class="slh-muted">= hash(</span>
            <span v-for="(e, n) in shown.ends.slice(0, SHOW_ENDS)" :key="n" class="slh-mono end">{{ hex(e, 2) }}</span>
            <span class="slh-muted">… ) the {{ shown.ends.length }} chain ends of {{ swap ? "the attacker's" : 'one' }} WOTS+ key</span>
        </div>

        <div class="slh-legend">
            <span><i class="slh-swatch" style="background: var(--slh-signer)"></i>WOTS+ public key (leaf)</span>
            <span><i class="slh-swatch" style="background: var(--slh-secret)"></i>authentication path</span>
            <span><i class="slh-swatch" style="outline: 2px solid var(--slh-public); outline-offset: -2px"></i>recomputed</span>
        </div>

        <div class="slh-sides">
            <div class="slh-side">
                <div class="slh-role">Signer</div>
                <div>WOTS+ public key at leaf {{ idx }}
                    <strong class="slh-mono" :title="hex(tree[0][idx])">{{ hex(tree[0][idx], 4) }}…</strong>
                </div>
                <div>Published Merkle root <span class="slh-mono" :title="hex(root)">{{ hex(root, 4) }}…</span></div>
                <div class="slh-row"><button @click="newTree">New tree</button></div>
            </div>
            <div class="slh-side attacker">
                <div class="slh-role">Attacker</div>
                <label><input type="checkbox" v-model="swap" /> Use my own key as leaf {{ idx }}</label>
                <div class="slh-verdict" :class="accepted ? 'ok' : 'bad'">
                    root <span class="slh-mono">{{ hex(walk[HEIGHT], 4) }}</span> →
                    <span v-if="accepted" class="slh-ok">valid</span>
                    <span v-else class="slh-ok">rejected</span>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
svg {
    width: 100%;
    height: auto;
    display: block;
}

line {
    stroke: var(--border-color);
    stroke-width: 1.5;
}

line.hot {
    stroke: var(--text-muted);
}

rect {
    fill: var(--bg-light);
    stroke: var(--border-color);
    stroke-width: 1.5;
}

text {
    fill: var(--text);
    font-family: var(--slh-mono);
    font-size: 13px;
}

text.hint {
    fill: var(--text-muted);
    font-size: 12px;
}

.clickable {
    cursor: pointer;
}

.clickable:hover rect {
    stroke: var(--slh-signer);
}

.leaf rect {
    fill: var(--slh-signer);
    stroke: var(--slh-signer);
}

.leaf text,
.auth text {
    fill: var(--bg-dark);
    font-weight: 700;
}

.auth rect {
    fill: var(--slh-secret);
    stroke: var(--slh-secret);
}

.path rect,
.root rect {
    stroke: var(--slh-public);
    stroke-width: 2.5;
}

.evil rect {
    stroke: var(--slh-attacker);
    stroke-width: 2.5;
}

.leaf.evil rect {
    fill: var(--slh-attacker);
}

/* flat */
rect { fill: transparent; stroke-width: 1; }
line { stroke-width: 1; }
.leaf rect { fill: color-mix(in srgb, var(--slh-signer) 14%, transparent); }
.auth rect { fill: color-mix(in srgb, var(--slh-secret) 12%, transparent); }
.leaf text { fill: var(--slh-signer); }
.auth text { fill: var(--slh-secret); }
.path rect, .root rect, .evil rect { stroke-width: 1.5; }
.leaf.evil rect { fill: color-mix(in srgb, var(--slh-attacker) 16%, transparent); }
.leaf.evil text { fill: var(--slh-attacker); }

.leafline { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.4rem; font-size: 0.85em; }
.leafline .box { border: 1px solid var(--slh-signer); color: var(--slh-signer); background: color-mix(in srgb, var(--slh-signer) 14%, transparent); padding: 0.1rem 0.5rem; }
.leafline .end { border: 1px solid var(--slh-public); padding: 0.1rem 0.35rem; font-size: 0.9em; }
.leafline.evil .box { border-color: var(--slh-attacker); color: var(--slh-attacker); background: color-mix(in srgb, var(--slh-attacker) 16%, transparent); }
.leafline.evil .end { border-color: var(--slh-attacker); }
</style>
