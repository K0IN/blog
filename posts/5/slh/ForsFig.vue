<script setup lang="ts">
import { computed } from 'vue';
import { Adrs, Ctx, FORS_TREE, TOY, base2b, eq, forsPkFromSig, forsSign, hex, sha256, utf8, type ForsItem } from './core';
import { usePoint } from './responsive';
import './lab.css';

// A still picture of the FORS lab: same maths, fixed key, no controls.
const props = withDefaults(defineProps<{
    label: string;
    signed?: string[];
    target?: string;
}>(), { signed: () => [], target: '' });

const K = TOY.k, A = TOY.a, T = 1 << A;
const fixed = (start: number) => Uint8Array.from({ length: 16 }, (_, i) => (start + i * 11) & 255);
const SK = fixed(0x37), PK = fixed(0xc4);
const adrs = () => new Adrs().setTypeAndClear(FORS_TREE);
const mdOf = (msg: string) => sha256(utf8(msg)).subarray(0, 2);
const indicesOf = (msg: string) => base2b(mdOf(msg), A, K);
const bits = (n: number) => n.toString(2).padStart(A, '0');

const publicKey = computed(() => {
    const ctx = new Ctx(TOY, PK, SK);
    const md = new Uint8Array(2);
    return forsPkFromSig(ctx, forsSign(ctx, md, adrs()), md, adrs()).pk;
});

const sigs = computed(() => props.signed.map(msg => {
    const ctx = new Ctx(TOY, PK, SK);
    return { msg, indices: indicesOf(msg), sig: forsSign(ctx, mdOf(msg), adrs()) };
}));
// Everything the attacker has seen: row -> secret number -> revealed item.
const revealed = computed(() => {
    const rows: Map<number, { item: ForsItem; by: number }>[] = Array.from({ length: K }, () => new Map());
    sigs.value.forEach((s, n) => s.indices.forEach((index, t) => {
        if (!rows[t].has(index)) rows[t].set(index, { item: s.sig[t], by: n });
    }));
    return rows;
});
const want = computed(() => (props.target ? indicesOf(props.target) : null));
// The attacker's attempt, done for real with revealed values only.
const attempt = computed(() => {
    if (!want.value) return null;
    const missing = want.value.map((index, t) => (revealed.value[t].has(index) ? -1 : t)).filter(t => t >= 0);
    let accepted = false;
    if (!missing.length) {
        const sig = want.value.map((index, t) => revealed.value[t].get(index)!.item);
        accepted = eq(forsPkFromSig(new Ctx(TOY, PK), sig, mdOf(props.target), adrs()).pk, publicKey.value);
    }
    return { missing, accepted };
});

// Hovering (or tapping) a group of bits points at its box in the grid.
const { hot, point: pointAt } = usePoint<{ t: number; index: number }>((a, b) => a.t === b.t && a.index === b.index);
const point = (t: number, index: number) => pointAt({ t, index });

function cellClass(t: number, index: number) {
    const r = revealed.value[t].get(index);
    const isHot = hot.value?.t === t && hot.value.index === index;
    return {
        m1: r?.by === 0,
        m2: !!r && r.by > 0,
        both: sigs.value.filter(s => s.indices[t] === index).length > 1,
        want: want.value?.[t] === index,
        miss: want.value?.[t] === index && !r,
        hot: isHot,
        dim: !!hot.value && !isHot,
    };
}
</script>

<template>
    <figure class="slh-lab fig">
        <div class="slh-title"><span>{{ label }}</span></div>

        <div class="strips">
            <div v-for="(s, n) in sigs" :key="n" class="strip" :class="n === 0 ? 'm1' : 'm2'">
                <span class="who">you sign</span>
                <span class="slh-mono msg">hash("{{ s.msg }}") =</span>
                <span class="groups">
                    <span v-for="(index, t) in s.indices" :key="t" class="group slh-mono" v-bind="point(t, index)">
                        {{ bits(index) }}<b>{{ index }}</b>
                    </span>
                </span>
            </div>
            <div v-if="want" class="strip needle">
                <span class="who">attacker wants</span>
                <span class="slh-mono msg">hash("{{ target }}") =</span>
                <span class="groups">
                    <span v-for="(index, t) in want" :key="t" class="group slh-mono"
                        :class="{ need: attempt?.missing.includes(t) }" v-bind="point(t, index)">
                        {{ bits(index) }}<b>{{ index }}</b>
                    </span>
                </span>
            </div>
        </div>

        <div class="grid">
            <span></span>
            <span v-for="n in T" :key="n" class="colhead" :class="{ on: hot?.index === n - 1 }">{{ n - 1 }}</span>
            <template v-for="t in K" :key="t">
                <span class="rowlabel" :class="{ on: hot?.t === t - 1 }">row {{ t }}</span>
                <span v-for="n in T" :key="n" class="node slh-mono" :class="cellClass(t - 1, n - 1)">
                    {{ revealed[t - 1].has(n - 1) ? hex(revealed[t - 1].get(n - 1)!.item.sk, 2) : '????' }}
                </span>
            </template>
        </div>

        <div v-if="attempt" class="slh-verdict" :class="attempt.accepted ? 'bad' : 'ok'">
            <template v-if="attempt.missing.length">
                row {{ attempt.missing.map(t => t + 1).join(', ') }} needs a secret you never revealed →
                <span class="slh-ok">forgery fails</span>
            </template>
            <template v-else>
                every row asks for a secret that is already public →
                <span class="slh-bad">forgery {{ attempt.accepted ? 'accepted' : 'rejected' }}</span>
            </template>
        </div>
    </figure>
</template>

<style scoped>
.fig { --slh-m1: var(--slh-signer); --slh-m2: var(--slh-second); margin-left: 0; margin-right: 0; }
.strips { display: grid; gap: 0.35rem; }
.strip { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.7rem; font-size: 0.85em; }
.who { font-family: var(--slh-mono); font-size: 0.62rem; text-transform: uppercase; letter-spacing: 0.12em; color: var(--c); min-width: 8.5rem; }
.msg { color: var(--text); min-width: 17.5rem; }
.m1 { --c: var(--slh-m1); }
.m2 { --c: var(--slh-m2); }
.needle { --c: var(--slh-attacker); }
.groups { display: flex; gap: 3px; }
.group { display: inline-flex; align-items: center; gap: 0.4em; border: 1px solid var(--c); color: var(--c); padding: 0.05rem 0.4rem; cursor: pointer; }
.group b { color: var(--text); font-weight: 700; }
.group:hover { background: color-mix(in srgb, var(--c) 30%, transparent); }
.group.need { background: color-mix(in srgb, var(--slh-attacker) 40%, transparent); color: var(--text); }

.grid { display: grid; grid-template-columns: auto repeat(8, 1fr); gap: 3px; align-items: center; }
.colhead, .rowlabel { font-size: 0.62rem; color: var(--text-muted); text-align: center; line-height: 1; white-space: nowrap; }
.rowlabel { text-align: right; padding-right: 4px; }
.colhead.on, .rowlabel.on { color: var(--text); font-weight: 700; }
.node { display: grid; place-items: center; height: 1.7rem; font-size: 0.7rem; border: 1px solid var(--border-color); color: var(--text-muted); min-width: 0; transition: opacity 0.12s; }
.node.m1 { background: color-mix(in srgb, var(--slh-m1) 14%, transparent); border-color: var(--slh-m1); color: var(--slh-m1); font-weight: 700; }
.node.m2 { background: color-mix(in srgb, var(--slh-m2) 14%, transparent); border-color: var(--slh-m2); color: var(--slh-m2); font-weight: 700; }
.node.both { box-shadow: inset 0 0 0 1px var(--slh-m2); }
.node.want { outline: 2px solid var(--slh-attacker); outline-offset: 1px; }
.node.miss { background: color-mix(in srgb, var(--slh-attacker) 40%, transparent); color: var(--text); }
.node.dim { opacity: 0.3; }
.node.hot { outline: 2px solid var(--text); outline-offset: 1px; opacity: 1; }
@media (max-width: 560px) {
    .msg, .who { min-width: 100%; }
}

/* Phones: the letters in the boxes are as large as eight boxes in a row
   allow (cqi = 1% of the width of the grid), and the bit groups are big
   enough to tap. */
@media (max-width: 640px) {
    .strips { gap: 0.7rem; }
    .who { font-size: 0.72rem; }
    .groups { gap: 4px; }
    .group { padding: 0.35rem 0.5rem; }
    .grid { container-type: inline-size; gap: 2px; }
    .node { height: 2rem; font-size: clamp(0.6rem, 3.7cqi, 0.72rem); }
    .colhead, .rowlabel { font-size: 0.7rem; }
    .colhead { padding-bottom: 2px; }
}
</style>
