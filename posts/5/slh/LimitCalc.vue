<script setup lang="ts">
import { computed, ref } from 'vue';
import { forgeryLog2 } from './core';
import './lab.css';

// h, k, a from FIPS 205, table 2. `bits` is the security target.
const SETS = [
    { name: '128s', h: 63, k: 14, a: 12, bits: 128 },
    { name: '128f', h: 66, k: 33, a: 6, bits: 128 },
    { name: '192s', h: 63, k: 17, a: 14, bits: 192 },
    { name: '192f', h: 66, k: 33, a: 8, bits: 192 },
    { name: '256s', h: 64, k: 22, a: 14, bits: 256 },
    { name: '256f', h: 68, k: 35, a: 9, bits: 256 },
];
const Q_MIN = 30, Q_MAX = 76;

const setName = ref('128s');
const log2q = ref(64);
const set = computed(() => SETS.find(s => s.name === setName.value)!);

const curve = computed(() => {
    const out: { q: number; bits: number }[] = [];
    for (let q = Q_MIN; q <= Q_MAX; q++) out.push({ q, bits: -forgeryLog2(set.value.h, set.value.k, set.value.a, q) });
    return out;
});
const now = computed(() => curve.value[log2q.value - Q_MIN].bits);
// 256f sits at 255.9 bits at the limit, so compare rounded to whole bits
const below = computed(() => Math.round(now.value) < set.value.bits);
const perLeaf = computed(() => 2 ** (log2q.value - set.value.h));

// chart geometry
const W = 520, H = 220, L = 40, R = 12, T = 14, B = 30;
const yMax = computed(() => Math.ceil(curve.value[0].bits / 50) * 50);
const px = (q: number) => L + ((q - Q_MIN) / (Q_MAX - Q_MIN)) * (W - L - R);
const py = (bits: number) => T + (1 - Math.max(0, bits) / yMax.value) * (H - T - B);
const line = computed(() => curve.value.map(p => `${px(p.q).toFixed(1)},${py(p.bits).toFixed(1)}`).join(' '));
const yTicks = computed(() => { const t = []; for (let v = 0; v <= yMax.value; v += 50) t.push(v); return t; });

function fmtLeaf(x: number) {
    if (x >= 10) return Math.round(x).toLocaleString('en-US');
    if (x >= 0.01) return x.toFixed(2);
    return '1/' + Math.round(1 / x).toLocaleString('en-US');
}
</script>

<template>
    <div class="slh-lab">
        <div class="slh-title">
            <span>Signatures per key</span>
            <small>real parameter sets</small>
        </div>

        <div class="slh-row">
            <label for="slh-limit-set">Set</label>
            <select id="slh-limit-set" v-model="setName">
                <option v-for="s in SETS" :key="s.name" :value="s.name">{{ s.name }} (h={{ s.h }}, k={{ s.k }}, a={{ s.a }})</option>
            </select>
        </div>
        <div class="slh-row">
            <label for="slh-limit-q">Signatures:</label>
            <input id="slh-limit-q" type="range" :min="Q_MIN" :max="Q_MAX" v-model.number="log2q" />
            <strong class="slh-mono">2<sup>{{ log2q }}</sup></strong>
        </div>

        <svg :viewBox="`0 0 ${W} ${H}`" role="img"
            aria-label="Security in bits against the number of signatures made with one key">
            <g v-for="v in yTicks" :key="v">
                <line :x1="L" :x2="W - R" :y1="py(v)" :y2="py(v)" class="gridline" />
                <text :x="L - 6" :y="py(v) + 4" text-anchor="end">{{ v }}</text>
            </g>
            <g v-for="q in [30, 40, 50, 60, 70]" :key="q">
                <text :x="px(q)" :y="H - 10" text-anchor="middle">2^{{ q }}</text>
            </g>
            <line :x1="L" :x2="W - R" :y1="py(set.bits)" :y2="py(set.bits)" class="target" />
            <text :x="L + 6" :y="py(set.bits) + 14" class="targetlabel">target: {{ set.bits }} bits</text>
            <line :x1="px(64)" :x2="px(64)" :y1="T" :y2="H - B" class="limit" />
            <text :x="px(64) - 6" :y="T + 10" text-anchor="end" class="limitlabel">limit: 2^64</text>
            <polyline :points="line" class="curve" />
            <circle :cx="px(log2q)" :cy="py(now)" r="5" class="dot" :class="{ low: below }" />
        </svg>

        <div class="slh-sides">
            <div class="slh-side">
                <div class="slh-role">Signer</div>
                <div>
                    Per FORS key: <strong class="slh-mono">{{ fmtLeaf(perLeaf) }}</strong>
                </div>
            </div>
            <div class="slh-side attacker">
                <div class="slh-role">Attacker</div>
                <div>
                    Chance per guess:
                    <strong class="slh-mono" :class="below ? 'slh-bad' : 'slh-ok'">2<sup>−{{ now.toFixed(1) }}</sup></strong>
                </div>
                <div class="slh-muted">
                    {{ below ? 'below' : 'at or above' }} the {{ set.bits }} bit target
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

text {
    fill: var(--text-muted);
    font-size: 11px;
}

.gridline {
    stroke: var(--border-color);
    stroke-width: 1;
}

.target {
    stroke: var(--slh-public);
    stroke-width: 1.5;
    stroke-dasharray: 5 4;
}

.targetlabel {
    fill: var(--text);
}

.limit {
    stroke: var(--text-muted);
    stroke-width: 1.5;
    stroke-dasharray: 2 4;
}

.limitlabel {
    fill: var(--text);
}

.curve {
    fill: none;
    stroke: var(--slh-signer);
    stroke-width: 2.5;
    stroke-linejoin: round;
}

.dot {
    fill: var(--slh-public);
    stroke: var(--bg);
    stroke-width: 2;
}

.dot.low {
    fill: var(--slh-attacker);
}

select {
    font: inherit;
    color: var(--text);
    background: var(--bg-dark);
    border: 1px solid var(--border-color);
    border-radius: var(--blog-radius-small);
    padding: 0.3rem 0.4rem;
}

/* flat */
.curve { stroke-width: 1.5; }
.target, .limit { stroke-width: 1; }
</style>
