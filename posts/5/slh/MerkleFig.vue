<script setup lang="ts">
import { computed, ref } from 'vue';
import { Adrs, Ctx, TREE, WOTS_HASH, eq, hex, makeParams, wotsCompress, wotsSignDigits, xmssNode } from './core';
import { balance, usePoint, useWidth } from './responsive';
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
const { hot, point } = usePoint<number>((a, b) => a === b);

// The drawing is made for a 520 wide column. Scaled down to a phone its
// letters would be 8px tall, so there it is laid out again at its real size:
// one unit of the viewBox is one pixel, the boxes move closer together and
// long labels break into lines.
const svg = ref<SVGSVGElement | null>(null);
const width = useWidth(svg);
const BOX_H = 26, MINI_H = 30, MINI_COLS = 6, CHAR = 0.6; // CHAR: width of a mono letter in em
const G = computed(() => {
    const small = width.value > 0 && width.value < 572; // from there on the smallest letters reach 11px
    if (!small) {
        // Without the WOTS+ grids the picture ends right below the leaf labels.
        return {
            small, W: 520, H: props.plain ? 258 : 330, base: props.plain ? 40 : 112, step: 64,
            boxW: 54, wideW: 114, wideH: 40, miniW: 40, font: 13, hint: 10, formula: 10.5,
        };
    }
    const W = Math.max(width.value, 260), slot = W / 8;
    const boxW = Math.min(54, Math.floor(slot - 4));
    const wideW = Math.min(114, Math.floor(W / 4) - 6);
    // "leaf 0" has to fit over one leaf. "WOTS+ 0" does not: it gets two lines.
    const hint = Math.min(11, (slot - 1) / ((props.plain ? 6 : 5) * CHAR));
    const wideH = 52, step = props.formulas ? 78 : 64;
    // room under the leaves: their labels, or the small WOTS+ grids and the caption
    const base = props.plain ? BOX_H / 2 + 14 + (props.show === 'attack' ? 13 : 0) + 8 : 126;
    const top = (props.formulas ? wideH : BOX_H) / 2 + 6;
    return {
        small, W, H: top + HEIGHT * step + base, base, step,
        boxW, wideW, wideH, miniW: Math.min(40, Math.floor(slot - 6)),
        font: Math.min(13, (boxW - 5) / (4 * CHAR)), hint, formula: Math.min(11, (wideW - 6) / (10 * CHAR)),
    };
});
const x = (z: number, i: number) => (G.value.W / (1 << (HEIGHT - z))) * (i + 0.5);
const y = (z: number) => G.value.H - G.value.base - z * G.value.step;
// With formulas, the boxes above the leaves get a second line and more room.
const wide = (z: number) => props.formulas && z > 0;
const bw = (z: number) => (wide(z) ? G.value.wideW : G.value.boxW);
const bh = (z: number) => (wide(z) ? G.value.wideH : BOX_H);
// "hash(left, right)": on one line, or on two where the box is narrow
const formula = (z: number, i: number) => {
    const left = hex(tree.value[z - 1][2 * i], 2), right = hex(tree.value[z - 1][2 * i + 1], 2);
    return G.value.small ? [`hash(${left},`, `${right})`] : [`hash(${left}, ${right})`];
};

// What is written under leaf i: one line, or two where a line would not fit.
function leafLabel(i: number): string[] {
    if (hostile.value && i === props.leaf) return props.plain || !G.value.small ? ['attacker'] : ['', 'attacker'];
    if (props.plain) return ['leaf ' + i];
    return G.value.small ? ['WOTS+', String(i)] : ['WOTS+ ' + i];
}
// "attacker" is wider than a leaf on a phone: it goes one line lower, and
// not over the edge of the picture.
const lowered = (i: number) => G.value.small && props.plain && hostile.value && i === props.leaf;
const labelX = (i: number) => {
    const half = (8 * CHAR * G.value.hint) / 2 + 2;
    return lowered(i) ? Math.min(Math.max(x(0, i), half), G.value.W - half) : x(0, i);
};

// The note next to the root. On a phone there is less room to its right.
const rootNote = computed(() => {
    const whose = props.plain ? 'the signed' : 'your';
    const text = !climbing.value
        ? (props.formulas ? 'the root' : props.plain ? 'root = stands for all eight leaves' : "root = the tree's public key")
        : accepted.value ? `= ${whose} root ${hex(root.value, 2)} ✓` : `≠ ${whose} root ${hex(root.value, 2)}`;
    if (!G.value.small) return [text];
    const room = G.value.W / 2 - bw(HEIGHT) / 2 - 12;
    return balance(text, Math.max(8, Math.floor(room / (CHAR * G.value.hint))));
});
const CAPTION = 'each bottom box = the public key of one WOTS+ key from step 2';
const caption = computed(() => (G.value.small ? balance(CAPTION, Math.floor((G.value.W - 4) / (CHAR * G.value.hint))) : [CAPTION]));
const LINE = 13; // line height of the small labels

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

        <svg ref="svg" :class="{ small: G.small }" :viewBox="`0 0 ${G.W} ${G.H}`" role="img" :aria-label="label"
            :style="{ '--f': G.font + 'px', '--f-hint': G.hint + 'px', '--f-formula': G.formula + 'px' }">
            <line v-for="(e, n) in edges" :key="n" :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2" :class="{ on: e.on }" />
            <template v-for="z in HEIGHT + 1" :key="z">
                <g v-for="(_, i) in tree[z - 1]" :key="i" :class="[kind(z - 1, i), { hot: isHot(z - 1, i), dim: hot !== null && !isHot(z - 1, i) }]">
                    <rect :x="x(z - 1, i) - bw(z - 1) / 2" :y="y(z - 1) - bh(z - 1) / 2" :width="bw(z - 1)" :height="bh(z - 1)" />
                    <text :x="x(z - 1, i)" :y="y(z - 1) + (wide(z - 1) ? (G.small ? -10 : -3) : 4.5)" text-anchor="middle">{{ text(z - 1, i) }}</text>
                    <text v-if="wide(z - 1)" class="formula" :y="y(z - 1) + (G.small ? 5 : 12)" text-anchor="middle">
                        <tspan v-for="(line, n) in formula(z - 1, i)" :key="n" :x="x(z - 1, i)" :dy="n ? 12 : 0">{{ line }}</tspan>
                    </text>
                </g>
            </template>
            <template v-if="plain">
                <text v-for="i in 8" :key="'p' + i" class="hint" :class="{ mine: active && i - 1 === leaf && !hostile, theirs: hostile && i - 1 === leaf }"
                    :x="labelX(i - 1)" :y="y(0) + BOX_H / 2 + 14 + (lowered(i - 1) ? LINE : 0)" text-anchor="middle">{{ leafLabel(i - 1)[0] }}</text>
            </template>
            <g v-else v-for="i in 8" :key="'k' + i" class="mini" :class="{ mine: active && i - 1 === leaf && !hostile, theirs: hostile && i - 1 === leaf }">
                <line class="up" :x1="x(0, i - 1)" :y1="y(0) + BOX_H / 2 + 14" :x2="x(0, i - 1)" :y2="y(0) + BOX_H / 2 + 3" />
                <path class="tip" :d="`M ${x(0, i - 1) - 3} ${y(0) + BOX_H / 2 + 7} L ${x(0, i - 1)} ${y(0) + BOX_H / 2 + 2} L ${x(0, i - 1) + 3} ${y(0) + BOX_H / 2 + 7}`" />
                <rect class="frame" :x="x(0, i - 1) - G.miniW / 2" :y="y(0) + 28" :width="G.miniW" :height="MINI_H" />
                <template v-for="c in MINI_COLS" :key="c">
                    <line class="chain" :x1="x(0, i - 1) - G.miniW / 2 + (c - 0.5) * G.miniW / MINI_COLS" :y1="y(0) + 31"
                        :x2="x(0, i - 1) - G.miniW / 2 + (c - 0.5) * G.miniW / MINI_COLS" :y2="y(0) + 28 + MINI_H - 5" />
                    <rect class="end" :x="x(0, i - 1) - G.miniW / 2 + (c - 0.5) * G.miniW / MINI_COLS - 1.5" :y="y(0) + 28 + MINI_H - 5" width="3" height="3" />
                </template>
                <text class="hint" :y="y(0) + 28 + MINI_H + 13" text-anchor="middle">
                    <tspan v-for="(line, n) in leafLabel(i - 1)" :key="n" :x="x(0, i - 1)" :dy="n ? LINE : 0">{{ line }}</tspan>
                </text>
            </g>
            <text v-if="!plain" class="hint cap" :y="G.H - 6 - (caption.length - 1) * LINE" text-anchor="middle">
                <tspan v-for="(line, n) in caption" :key="n" :x="G.W / 2" :dy="n ? LINE : 0">{{ line }}</tspan>
            </text>
            <text class="hint" :y="y(HEIGHT) + 4.5 - (rootNote.length - 1) * LINE / 2">
                <tspan v-for="(line, n) in rootNote" :key="n" :x="x(HEIGHT, 0) + bw(HEIGHT) / 2 + 10" :dy="n ? LINE : 0">{{ line }}</tspan>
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
text { fill: var(--text-muted); font-family: var(--slh-mono); font-size: var(--f, 13px); }
text.hint { font-size: var(--f-hint, 10px); letter-spacing: 0.06em; }
g text.formula { font-size: var(--f-formula, 10.5px); fill: var(--text-muted); font-weight: 400; }
/* laid out for a phone: the labels are sized to fit exactly, no extra spacing */
svg.small text.hint { letter-spacing: 0; }
.root rect { stroke: var(--slh-public); }
.root text { fill: var(--text); }
.leaf rect { stroke: var(--slh-signer); fill: color-mix(in srgb, var(--slh-signer) 14%, transparent); }
.leaf text { fill: var(--slh-signer); font-weight: 700; }
.auth rect { stroke: var(--slh-secret); fill: color-mix(in srgb, var(--slh-secret) 12%, transparent); }
.auth text { fill: var(--slh-secret-ink); font-weight: 700; }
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
@media (max-width: 640px) {
    .steps { gap: 0.3rem; font-size: 0.9em; }
    .step { padding: 0.45rem 0.6rem; }
}
.step:hover, .step.on { border-left-color: var(--text); background: color-mix(in srgb, var(--text) 6%, transparent); }
.k-leaf { color: var(--slh-signer); font-weight: 700; }
.k-auth { color: var(--slh-secret-ink); font-weight: 700; }
.k-path { color: var(--k-path); font-weight: 700; }
.fig:has(.evil) .k-leaf { color: var(--slh-attacker); }
</style>
