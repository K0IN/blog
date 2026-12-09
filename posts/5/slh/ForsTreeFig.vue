<script setup lang="ts">
import { computed } from 'vue';
import { Adrs, Ctx, FORS_TREE, TOY, forsPkFromSig, forsSign, hex } from './core';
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

const VB_W = 620, VB_H = 300, LEFT = 78, GROUP = 124, GAP = 12, SQ = 9;
const Y = { pk: 30, root: 96, l2: 138, l1: 168, leaf: 198, secret: 238 };
const gx = (t: number) => LEFT + t * (GROUP + GAP);
// centre x of node i on level z (0 = leaves) in row t
const nx = (t: number, z: number, i: number) => gx(t) + (GROUP / (T >> z)) * (i + 0.5);
const ly = (z: number) => [Y.leaf, Y.l1, Y.l2, Y.root][z];

const lines = computed(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; k: string }[] = [];
    for (let t = 0; t < K; t++) {
        for (let i = 0; i < T; i++) out.push({ x1: nx(t, 0, i), y1: Y.secret - SQ / 2, x2: nx(t, 0, i), y2: Y.leaf + SQ / 2, k: 'hash' });
        for (let z = 0; z < A; z++) {
            for (let i = 0; i < T >> z; i++) {
                out.push({ x1: nx(t, z, i), y1: ly(z) - SQ / 2, x2: nx(t, z + 1, i >> 1), y2: ly(z + 1) + (z + 1 === A ? 10 : SQ / 2), k: 'tree' });
            }
        }
        out.push({ x1: nx(t, A, 0), y1: Y.root - 10, x2: LEFT + (K * GROUP + (K - 1) * GAP) / 2, y2: Y.pk + 12, k: 'top' });
    }
    return out;
});
const PKX = LEFT + (K * GROUP + (K - 1) * GAP) / 2;
</script>

<template>
    <figure class="slh-lab fig">
        <div class="slh-title"><span>{{ label }}</span></div>
        <svg :viewBox="`0 0 ${VB_W} ${VB_H}`" role="img" :aria-label="label">
            <line v-for="(l, n) in lines" :key="n" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" :class="l.k" />

            <text class="side" x="0" :y="Y.pk + 4">public key</text>
            <text class="side" x="0" :y="Y.root + 4">4 roots</text>
            <text class="side" x="0" :y="Y.l1 - 10">one tree</text>
            <text class="side" x="0" :y="Y.l1 + 2">per row</text>
            <text class="side" x="0" :y="Y.leaf + 4">hashes</text>
            <text class="side" x="0" :y="Y.secret + 4">secrets</text>

            <g class="pk">
                <rect :x="PKX - 42" :y="Y.pk - 12" width="84" height="24" />
                <text :x="PKX" :y="Y.pk + 4.5" text-anchor="middle">{{ hex(key.pk, 2) }}</text>
            </g>
            <template v-for="t in K" :key="t">
                <g class="root">
                    <rect :x="nx(t - 1, A, 0) - 24" :y="Y.root - 10" width="48" height="20" />
                    <text :x="nx(t - 1, A, 0)" :y="Y.root + 4.5" text-anchor="middle">{{ hex(key.roots[t - 1], 2) }}</text>
                </g>
                <template v-for="z in A" :key="z">
                    <rect v-for="i in T >> (z - 1)" :key="i" class="node" :x="nx(t - 1, z - 1, i - 1) - SQ / 2" :y="ly(z - 1) - SQ / 2" :width="SQ" :height="SQ" />
                </template>
                <rect v-for="i in T" :key="'s' + i" class="secret" :x="nx(t - 1, 0, i - 1) - SQ / 2" :y="Y.secret - SQ / 2" :width="SQ" :height="SQ" />
                <text class="hint" :x="gx(t - 1) + GROUP / 2" :y="Y.secret + 24" text-anchor="middle">row {{ t }}</text>
            </template>
            <text class="hint" :x="PKX" :y="VB_H - 6" text-anchor="middle">32 secrets at the bottom, one public key at the top</text>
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
rect { fill: transparent; stroke: var(--border-color); stroke-width: 1; }
rect.node { stroke: var(--text-muted); }
rect.secret { stroke: var(--slh-secret); fill: color-mix(in srgb, var(--slh-secret) 18%, transparent); }
.root rect { stroke: var(--text-muted); fill: var(--bg); }
.pk rect { stroke: var(--slh-public); fill: color-mix(in srgb, var(--slh-public) 12%, transparent); }
.pk text { fill: var(--slh-public); font-weight: 700; }
</style>
