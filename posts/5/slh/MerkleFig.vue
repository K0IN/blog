<script setup lang="ts">
import { computed, ref } from 'vue';
import { Adrs, Ctx, TREE, WOTS_HASH, eq, hex, makeParams, wotsCompress, wotsSignDigits, xmssNode } from './core';
import './lab.css';

// A still picture of the Merkle lab: same maths, fixed keys, no controls.
const props = withDefaults(defineProps<{
    label: string;
    leaf?: number;
    show?: 'tree' | 'sign' | 'verify' | 'attack';
    /** just a tree of values: no WOTS+ grids under the leaves */
    plain?: boolean;
    /** write "hash(left, right)" into every box above the leaves */
    formulas?: boolean;
}>(), { leaf: 2, show: 'tree', plain: false, formulas: false });

const P = makeParams('one tree', 16, 3, 1, 3, 4);
const HEIGHT = P.hp;
const fixed = (start: number) => Uint8Array.from({ length: 16 }, (_, i) => (start + i * 13) & 255);
const SK = fixed(0x21), PK = fixed(0x9a), EVIL = fixed(0xe5);

const tree = computed(() => {
    const ctx = new Ctx(P, PK, SK);
    ctx.cache = new Map();
    const levels: Uint8Array[][] = [];
    for (let z = 0; z <= HEIGHT; z++) {
        levels.push(Array.from({ length: 1 << (HEIGHT - z) }, (_, i) => xmssNode(ctx, i, z, new Adrs())));
    }
    return levels;
});
const root = computed(() => tree.value[HEIGHT][0]);

// The attacker's own WOTS+ key: perfectly valid, just not in the tree.
const evilLeaf = computed(() => {
    const ctx = new Ctx(P, PK, EVIL);
    const adrs = new Adrs().setTypeAndClear(WOTS_HASH).setKeyPair(props.leaf);
    return wotsCompress(ctx, adrs, wotsSignDigits(ctx, new Array(P.len).fill(P.w - 1), adrs));
});

const active = computed(() => props.show !== 'tree');
const climbing = computed(() => props.show === 'verify' || props.show === 'attack');
const hostile = computed(() => props.show === 'attack');

// What the verifier does: start at the leaf, hash upwards with the siblings.
const walk = computed(() => {
    const ctx = new Ctx(P, PK);
    const adrs = new Adrs().setTypeAndClear(TREE);
    const nodes = [hostile.value ? evilLeaf.value : tree.value[0][props.leaf]];
    for (let j = 0; j < HEIGHT; j++) {
        const pos = props.leaf >> j;
        const sibling = tree.value[j][pos ^ 1];
        adrs.setTreeHeight(j + 1).setTreeIndex(pos >> 1);
        nodes.push(pos & 1 ? ctx.thash(adrs, sibling, nodes[j]) : ctx.thash(adrs, nodes[j], sibling));
    }
    return nodes;
});
const accepted = computed(() => eq(walk.value[HEIGHT], root.value));

// One line per hash on the way up. Hovering a line points at its three boxes.
const steps = computed(() => Array.from({ length: HEIGHT }, (_, j) => {
    const pos = props.leaf >> j;
    const mine = hex(walk.value[j], 2), sib = hex(tree.value[j][pos ^ 1], 2);
    return { j, left: pos & 1 ? sib : mine, right: pos & 1 ? mine : sib, mineLeft: !(pos & 1), out: hex(walk.value[j + 1], 2) };
}));
const hot = ref<number | null>(null);
const point = (j: number) => ({
    onMouseenter: () => { hot.value = j; },
    onMouseleave: () => { hot.value = null; },
    onClick: () => { hot.value = hot.value === j ? null : j; },
});

// Without the WOTS+ grids the picture ends right below the leaf labels.
const VB_W = 520, VB_H = props.plain ? 258 : 330, BOX_W = 54, BOX_H = 26;
const x = (z: number, i: number) => (VB_W / (1 << (HEIGHT - z))) * (i + 0.5);
const y = (z: number) => VB_H - (props.plain ? 40 : 112) - z * 64;
// With formulas, the boxes above the leaves get a second line and more room.
const wide = (z: number) => props.formulas && z > 0;
const bw = (z: number) => (wide(z) ? 114 : BOX_W);
const bh = (z: number) => (wide(z) ? 40 : BOX_H);
const formula = (z: number, i: number) => `hash(${hex(tree.value[z - 1][2 * i], 2)}, ${hex(tree.value[z - 1][2 * i + 1], 2)})`;
// A tiny step 2 grid under every leaf: 6 chains, the ends at the bottom.
const MINI_W = 40, MINI_H = 30, MINI_COLS = 6;

function kind(z: number, i: number) {
    if (!active.value) return z === HEIGHT ? 'root' : 'plain';
    const pos = props.leaf >> z;
    if (i === pos) {
        if (z === 0) return hostile.value ? 'leaf evil' : 'leaf';
        if (!climbing.value) return z === HEIGHT ? 'root' : 'plain';
        return hostile.value ? 'path evil' : 'path';
    }
    if (z < HEIGHT && i === (pos ^ 1)) return 'auth';
    return 'plain';
}
function isHot(z: number, i: number) {
    if (hot.value === null) return false;
    const j = hot.value, pos = props.leaf >> z;
    return (z === j && (i === pos || i === (pos ^ 1))) || (z === j + 1 && i === pos);
}
function text(z: number, i: number) {
    const onPath = active.value && climbing.value && i === (props.leaf >> z);
    if (hostile.value && z === 0 && i === props.leaf) return hex(evilLeaf.value, 2);
    return hex(onPath ? walk.value[z] : tree.value[z][i], 2);
}
const edges = computed(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; on: boolean }[] = [];
    for (let z = 0; z < HEIGHT; z++) {
        for (let i = 0; i < 1 << (HEIGHT - z); i++) {
            const pos = props.leaf >> z;
            out.push({
                x1: x(z, i), y1: y(z) - bh(z) / 2, x2: x(z + 1, i >> 1), y2: y(z + 1) + bh(z + 1) / 2,
                on: active.value && (i === pos || i === (pos ^ 1)),
            });
        }
    }
    return out;
});
</script>

<template>
    <figure class="slh-lab fig">
        <div class="slh-title"><span>{{ label }}</span></div>

        <svg :viewBox="`0 0 ${VB_W} ${VB_H}`" role="img" :aria-label="label">
            <line v-for="(e, n) in edges" :key="n" :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2" :class="{ on: e.on }" />
            <template v-for="z in HEIGHT + 1" :key="z">
                <g v-for="(_, i) in tree[z - 1]" :key="i" :class="[kind(z - 1, i), { hot: isHot(z - 1, i), dim: hot !== null && !isHot(z - 1, i) }]">
                    <rect :x="x(z - 1, i) - bw(z - 1) / 2" :y="y(z - 1) - bh(z - 1) / 2" :width="bw(z - 1)" :height="bh(z - 1)" />
                    <text :x="x(z - 1, i)" :y="y(z - 1) + (wide(z - 1) ? -3 : 4.5)" text-anchor="middle">{{ text(z - 1, i) }}</text>
                    <text v-if="wide(z - 1)" class="formula" :x="x(z - 1, i)" :y="y(z - 1) + 12" text-anchor="middle">{{ formula(z - 1, i) }}</text>
                </g>
            </template>
            <template v-if="plain">
                <text v-for="i in 8" :key="'p' + i" class="hint" :class="{ mine: active && i - 1 === leaf && !hostile, theirs: hostile && i - 1 === leaf }"
                    :x="x(0, i - 1)" :y="y(0) + BOX_H / 2 + 14" text-anchor="middle">{{ hostile && i - 1 === leaf ? 'attacker' : 'leaf ' + (i - 1) }}</text>
            </template>
            <g v-else v-for="i in 8" :key="'k' + i" class="mini" :class="{ mine: active && i - 1 === leaf && !hostile, theirs: hostile && i - 1 === leaf }">
                <line class="up" :x1="x(0, i - 1)" :y1="y(0) + BOX_H / 2 + 14" :x2="x(0, i - 1)" :y2="y(0) + BOX_H / 2 + 3" />
                <path class="tip" :d="`M ${x(0, i - 1) - 3} ${y(0) + BOX_H / 2 + 7} L ${x(0, i - 1)} ${y(0) + BOX_H / 2 + 2} L ${x(0, i - 1) + 3} ${y(0) + BOX_H / 2 + 7}`" />
                <rect class="frame" :x="x(0, i - 1) - MINI_W / 2" :y="y(0) + 28" :width="MINI_W" :height="MINI_H" />
                <template v-for="c in MINI_COLS" :key="c">
                    <line class="chain" :x1="x(0, i - 1) - MINI_W / 2 + (c - 0.5) * MINI_W / MINI_COLS" :y1="y(0) + 31"
                        :x2="x(0, i - 1) - MINI_W / 2 + (c - 0.5) * MINI_W / MINI_COLS" :y2="y(0) + 28 + MINI_H - 5" />
                    <rect class="end" :x="x(0, i - 1) - MINI_W / 2 + (c - 0.5) * MINI_W / MINI_COLS - 1.5" :y="y(0) + 28 + MINI_H - 5" width="3" height="3" />
                </template>
                <text class="hint" :x="x(0, i - 1)" :y="y(0) + 28 + MINI_H + 13" text-anchor="middle">{{ hostile && i - 1 === leaf ? 'attacker' : 'WOTS+ ' + (i - 1) }}</text>
            </g>
            <text v-if="!plain" class="hint cap" :x="VB_W / 2" :y="VB_H - 6" text-anchor="middle">each bottom box = the public key of one WOTS+ key from step 2</text>
            <text class="hint" :x="x(HEIGHT, 0) + bw(HEIGHT) / 2 + 10" :y="y(HEIGHT) + 4.5">
                <template v-if="!climbing">{{ formulas ? 'the root' : plain ? 'root = stands for all eight leaves' : "root = the tree's public key" }}</template>
                <template v-else-if="accepted">= {{ plain ? 'the signed' : 'your' }} root {{ hex(root, 2) }} ✓</template>
                <template v-else>≠ {{ plain ? 'the signed' : 'your' }} root {{ hex(root, 2) }}</template>
            </text>
        </svg>

        <div v-if="show === 'verify'" class="slh-legend">
            <span><i class="slh-swatch" style="background: var(--slh-signer)"></i>blue: the leaf you want to prove</span>
            <span><i class="slh-swatch" style="background: var(--slh-secret)"></i>yellow: what you send along, so anyone can check that blue is part of the tree</span>
            <span><i class="slh-swatch" style="outline: 2px solid var(--slh-public); outline-offset: -2px"></i>what the verifier computes</span>
        </div>

        <div v-if="climbing" class="steps">
            <div v-for="s in steps" :key="s.j" class="step slh-mono" :class="{ on: hot === s.j }" v-bind="point(s.j)">
                hash(
                <span :class="s.mineLeft ? (s.j === 0 ? 'k-leaf' : 'k-path') : 'k-auth'">{{ s.left }}</span> ,
                <span :class="s.mineLeft ? 'k-auth' : (s.j === 0 ? 'k-leaf' : 'k-path')">{{ s.right }}</span>
                ) → <span class="k-path">{{ s.out }}</span>
            </div>
        </div>

        <div v-if="climbing" class="slh-verdict" :class="accepted ? 'ok' : 'bad'">
            <template v-if="accepted && plain">ends at the signed root → <span class="slh-ok">leaf {{ leaf }} is part of the tree</span></template>
            <template v-else-if="accepted">ends at your root → <span class="slh-ok">WOTS+ key {{ leaf }} is one of yours</span></template>
            <template v-else>ends at {{ hex(walk[HEIGHT], 2) }}, not at {{ plain ? 'the signed' : 'your' }} root → <span class="slh-ok">rejected</span></template>
        </div>
    </figure>
</template>

<style scoped>
.fig { margin-left: 0; margin-right: 0; --k-path: var(--slh-public); }
.fig:has(.evil) { --k-path: var(--slh-attacker); }
svg { width: 100%; height: auto; display: block; }
line { stroke: var(--border-color); stroke-width: 1; }
line.on { stroke: var(--text-muted); }
rect { fill: transparent; stroke: var(--border-color); stroke-width: 1; }
text { fill: var(--text-muted); font-family: var(--slh-mono); font-size: 13px; }
text.hint { font-size: 10px; letter-spacing: 0.06em; }
g text.formula { font-size: 10.5px; fill: var(--text-muted); font-weight: 400; }
.root rect { stroke: var(--slh-public); }
.root text { fill: var(--text); }
.leaf rect { stroke: var(--slh-signer); fill: color-mix(in srgb, var(--slh-signer) 14%, transparent); }
.leaf text { fill: var(--slh-signer); font-weight: 700; }
.auth rect { stroke: var(--slh-secret); fill: color-mix(in srgb, var(--slh-secret) 12%, transparent); }
.auth text { fill: var(--slh-secret); font-weight: 700; }
.path rect { stroke: var(--slh-public); stroke-width: 1.5; }
.path text { fill: var(--text); }
.evil rect { stroke: var(--slh-attacker); fill: color-mix(in srgb, var(--slh-attacker) 16%, transparent); }
.evil text { fill: var(--slh-attacker); }
g { transition: opacity 0.12s; }
g.dim { opacity: 0.3; }
g.hot rect { stroke-width: 2.5; }
.mini .frame { stroke: var(--border-color); }
.mini .chain { stroke: var(--text-muted); stroke-width: 1; opacity: 0.6; }
.mini .end { fill: var(--slh-public); stroke: none; }
.mini .up, .mini .tip { stroke: var(--text-muted); fill: none; }
.mini.mine .frame { stroke: var(--slh-signer); }
.mini.mine text { fill: var(--slh-signer); }
.mini.theirs .frame { stroke: var(--slh-attacker); }
.mini.theirs text, text.cap { fill: var(--text-muted); }
.mini.theirs text { fill: var(--slh-attacker); }
text.hint.mine { fill: var(--slh-signer); }
text.hint.theirs { fill: var(--slh-attacker); }

.steps { display: grid; gap: 0.2rem; font-size: 0.85em; }
.step { cursor: pointer; padding: 0.15rem 0.5rem; border-left: 1px solid var(--slh-line); color: var(--text-muted); }
.step:hover, .step.on { border-left-color: var(--text); background: color-mix(in srgb, var(--text) 6%, transparent); }
.k-leaf { color: var(--slh-signer); font-weight: 700; }
.k-auth { color: var(--slh-secret); font-weight: 700; }
.k-path { color: var(--k-path); font-weight: 700; }
.fig:has(.evil) .k-leaf { color: var(--slh-attacker); }
</style>
