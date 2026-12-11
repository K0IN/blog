<script setup lang="ts">
import { computed, ref } from 'vue';
import { Adrs, Ctx, FORS_TREE, TOY, forsPkFromSig, forsSign, hex } from './core';
import { balance, useWidth, wrap } from './responsive';
import './lab.css';

// How the FORS public key is formed: one small tree per row, then one hash
// over the four roots. Same fixed key as the other FORS figures.
defineProps<{ label: string }>();

const K = TOY.k, A = TOY.a, T = 1 << A;
const fixed = (start: number) => Uint8Array.from({ length: 16 }, (_, i) => (start + i * 11) & 255);
const SK = fixed(0x37), PK = fixed(0xc4);
const key = computed(() => {
    const ctx = new Ctx(TOY, PK, SK);
    const md = new Uint8Array(2);
    const adrs = () => new Adrs().setTypeAndClear(FORS_TREE);
    return forsPkFromSig(ctx, forsSign(ctx, md, adrs()), md, adrs());
});

// The drawing is made for a 620 wide column. On a phone it is laid out again
// at its real size (one unit of the viewBox is one pixel): a narrower column
// for the labels on the left, the four trees closer together.
const svg = ref<SVGSVGElement | null>(null);
const width = useWidth(svg);
const Y = { pk: 30, root: 96, l2: 138, l1: 168, leaf: 198, secret: 238 };
const HINT = '32 secrets at the bottom, one public key at the top';
const G = computed(() => {
    const small = width.value > 0 && width.value < 620;
    if (!small) return { small, W: 620, H: 300, LEFT: 78, GROUP: 124, GAP: 12, SQ: 9, rootW: 48, pkW: 84, side: 8, hint: [HINT] };
    const W = Math.max(width.value, 260), LEFT = 60, GAP = 6;
    const GROUP = (W - LEFT - (K - 1) * GAP - 1) / K;
    const hint = balance(HINT, Math.floor((W - 4) / 6.95)); // 6.95: width of one 11px label letter
    return {
        small, W, H: 300 + (hint.length - 1) * 13, LEFT, GROUP, GAP,
        SQ: Math.min(9, Math.round((GROUP / T - 2.4) * 2) / 2), rootW: Math.min(48, GROUP - 6), pkW: 84, side: 8, hint,
    };
});
// the labels on the left: on a phone at most `side` letters per line
const SIDE = [
    { text: 'public key', y: Y.pk + 4 }, { text: '4 roots', y: Y.root + 4 },
    { text: 'one tree', y: Y.l1 - 10 }, { text: 'per row', y: Y.l1 + 2 },
    { text: 'hashes', y: Y.leaf + 4 }, { text: 'secrets', y: Y.secret + 4 },
];
const side = computed(() => SIDE.map(l => {
    const lines = G.value.small ? wrap(l.text, G.value.side) : [l.text];
    return { lines, y: l.y - (lines.length - 1) * 6 };
}));
const gx = (t: number) => G.value.LEFT + t * (G.value.GROUP + G.value.GAP);
// centre x of node i on level z (0 = leaves) in row t
const nx = (t: number, z: number, i: number) => gx(t) + (G.value.GROUP / (T >> z)) * (i + 0.5);
const ly = (z: number) => [Y.leaf, Y.l1, Y.l2, Y.root][z];
const PKX = computed(() => G.value.LEFT + (K * G.value.GROUP + (K - 1) * G.value.GAP) / 2);

const lines = computed(() => {
    const SQ = G.value.SQ;
    const out: { x1: number; y1: number; x2: number; y2: number; k: string }[] = [];
    for (let t = 0; t < K; t++) {
        for (let i = 0; i < T; i++) out.push({ x1: nx(t, 0, i), y1: Y.secret - SQ / 2, x2: nx(t, 0, i), y2: Y.leaf + SQ / 2, k: 'hash' });
        for (let z = 0; z < A; z++) {
            for (let i = 0; i < T >> z; i++) {
                out.push({ x1: nx(t, z, i), y1: ly(z) - SQ / 2, x2: nx(t, z + 1, i >> 1), y2: ly(z + 1) + (z + 1 === A ? 10 : SQ / 2), k: 'tree' });
            }
        }
        out.push({ x1: nx(t, A, 0), y1: Y.root - 10, x2: PKX.value, y2: Y.pk + 12, k: 'top' });
    }
    return out;
});
</script>

<template>
    <figure class="slh-lab fig">
        <div class="slh-title"><span>{{ label }}</span></div>
        <svg ref="svg" :class="{ small: G.small }" :viewBox="`0 0 ${G.W} ${G.H}`" role="img" :aria-label="label">
            <line v-for="(l, n) in lines" :key="n" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" :class="l.k" />

            <text v-for="(l, n) in side" :key="'side' + n" class="side" :y="l.y">
                <tspan v-for="(line, m) in l.lines" :key="m" x="0" :dy="m ? 12 : 0">{{ line }}</tspan>
            </text>

            <g class="pk">
                <rect :x="PKX - G.pkW / 2" :y="Y.pk - 12" :width="G.pkW" height="24" />
                <text :x="PKX" :y="Y.pk + 4.5" text-anchor="middle">{{ hex(key.pk, 2) }}</text>
            </g>
            <template v-for="t in K" :key="t">
                <g class="root">
                    <rect :x="nx(t - 1, A, 0) - G.rootW / 2" :y="Y.root - 10" :width="G.rootW" height="20" />
                    <text :x="nx(t - 1, A, 0)" :y="Y.root + 4.5" text-anchor="middle">{{ hex(key.roots[t - 1], 2) }}</text>
                </g>
                <template v-for="z in A" :key="z">
                    <rect v-for="i in T >> (z - 1)" :key="i" class="node" :x="nx(t - 1, z - 1, i - 1) - G.SQ / 2" :y="ly(z - 1) - G.SQ / 2" :width="G.SQ" :height="G.SQ" />
                </template>
                <rect v-for="i in T" :key="'s' + i" class="secret" :x="nx(t - 1, 0, i - 1) - G.SQ / 2" :y="Y.secret - G.SQ / 2" :width="G.SQ" :height="G.SQ" />
                <text class="hint" :x="gx(t - 1) + G.GROUP / 2" :y="Y.secret + 24" text-anchor="middle">row {{ t }}</text>
            </template>
            <text class="hint" :y="300 - 6" text-anchor="middle">
                <tspan v-for="(line, n) in G.hint" :key="n" :x="G.small ? G.W / 2 : PKX" :dy="n ? 13 : 0">{{ line }}</tspan>
            </text>
        </svg>
    </figure>
</template>

<style scoped>
.fig { margin-left: 0; margin-right: 0; }
svg { width: 100%; height: auto; display: block; }
line { stroke: var(--border-color); stroke-width: 1; }
line.hash { stroke-dasharray: 2 2; stroke: var(--text-muted); opacity: 0.6; }
line.top { stroke: var(--text-muted); }
text { font-family: var(--slh-mono); font-size: 12px; fill: var(--text); }
text.side, text.hint { font-size: 9.5px; letter-spacing: 0.08em; fill: var(--text-muted); text-transform: uppercase; }
/* laid out for a phone */
svg.small text { font-size: 13px; }
svg.small text.side, svg.small text.hint { font-size: 11px; letter-spacing: 0.03em; }
rect { fill: transparent; stroke: var(--border-color); stroke-width: 1; }
rect.node { stroke: var(--text-muted); }
rect.secret { stroke: var(--slh-secret); fill: color-mix(in srgb, var(--slh-secret) 18%, transparent); }
.root rect { stroke: var(--text-muted); fill: var(--bg); }
.pk rect { stroke: var(--slh-public); fill: color-mix(in srgb, var(--slh-public) 12%, transparent); }
.pk text { fill: var(--slh-public); font-weight: 700; }
</style>
