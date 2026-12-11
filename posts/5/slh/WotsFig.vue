<script setup lang="ts">
import { computed } from 'vue';
import {
    Adrs, Ctx, TOY, WOTS_HASH, base2b, chain, checksumDigits, eq, hex, sha256, utf8,
    wotsAdvance, wotsCompress, wotsPkFromDigits, wotsSignDigits, type KnownNode,
} from './core';
import { usePoint } from './responsive';
import './lab.css';

// A still picture of the WOTS+ lab: same maths, fixed key, no controls.
const props = withDefaults(defineProps<{
    label: string;
    signed?: string[];
    target?: string;
    checksum?: boolean;
    view?: 'signer' | 'attacker';
}>(), { signed: () => [], target: '', checksum: false, view: 'attacker' });

const LEN1 = 4, LEN2 = 2, W = 16;
const SEED = Uint8Array.from({ length: 16 }, (_, i) => 0x51 + i * 7);
const signerCtx = new Ctx(TOY, new Uint8Array(16), SEED);
const publicCtx = new Ctx(TOY, new Uint8Array(16));
const adrs = () => new Adrs().setTypeAndClear(WOTS_HASH);

const chains = computed(() => (props.checksum ? LEN1 + LEN2 : LEN1));
function digitsOf(msg: string): number[] {
    const d = base2b(sha256(utf8(msg)), 4, LEN1);
    return props.checksum ? d.concat(checksumDigits(d, 4, LEN2)) : d;
}

const table = computed(() => {
    const a = adrs();
    const rows = [wotsSignDigits(signerCtx, new Array(chains.value).fill(0), a)];
    for (let pos = 0; pos < W - 1; pos++) {
        rows.push(rows[pos].map((v, c) => { a.setChain(c); return chain(publicCtx, v, pos, 1, a); }));
    }
    return rows;
});
const publicKey = computed(() => wotsCompress(publicCtx, adrs(), table.value[W - 1]));

const sigs = computed(() => props.signed.map(msg => {
    const digits = digitsOf(msg);
    return { msg, digits, sig: wotsSignDigits(signerCtx, digits, adrs()) };
}));
const known = computed<KnownNode[] | null>(() => {
    if (!sigs.value.length) return null;
    return Array.from({ length: chains.value }, (_, c) => {
        let best = sigs.value[0];
        for (const s of sigs.value) if (s.digits[c] < best.digits[c]) best = s;
        return { digit: best.digits[c], value: best.sig[c] };
    });
});
const want = computed(() => (props.target ? digitsOf(props.target) : null));
// The attacker's attempt, done for real with public values only.
const attempt = computed(() => {
    if (!want.value || !known.value) return null;
    const { sig, blocked } = wotsAdvance(publicCtx, known.value, want.value, adrs());
    const accepted = !!sig && eq(wotsPkFromDigits(publicCtx, sig, want.value, adrs()), publicKey.value);
    return { blocked, accepted };
});

// Hovering (or tapping) a digit points at its cell in the grid.
const { hot, point: pointAt } = usePoint<{ c: number; pos: number }>((a, b) => a.c === b.c && a.pos === b.pos);
const point = (c: number, pos: number) => pointAt({ c, pos });

function cellClass(c: number, pos: number) {
    const k = known.value?.[c];
    const w = want.value?.[c];
    return {
        hot: hot.value?.c === c && hot.value.pos === pos,
        dim: !!hot.value && !(hot.value.c === c && hot.value.pos === pos),
        csum: c >= LEN1,
        pub: pos === W - 1,
        secret: pos === 0,
        reach: !!k && pos >= k.digit,
        m1: sigs.value[0]?.digits[c] === pos,
        m2: sigs.value[1]?.digits[c] === pos,
        want: w === pos,
        blocked: w === pos && !!k && pos < k.digit,
    };
}
function cellText(c: number, pos: number) {
    const k = known.value?.[c];
    if (props.view === 'attacker' && (!k || pos < k.digit)) return '????';
    return hex(table.value[pos][c], 2);
}
</script>

<template>
    <figure class="slh-lab fig">
        <div class="slh-title"><span>{{ label }}</span></div>

        <div class="strips">
            <div v-for="(s, i) in sigs" :key="i" class="strip" :class="'m' + (i + 1)">
                <span class="who">you sign</span>
                <span class="slh-mono msg">hash("{{ s.msg }}") =</span>
                <span class="slh-digits">
                    <span v-for="c in LEN1" :key="c" class="slh-digit" v-bind="point(c - 1, s.digits[c - 1])">{{ s.digits[c - 1].toString(16) }}</span>
                </span>
                <span v-if="checksum" class="slh-digits">
                    <span class="rest">checksum</span>
                    <span v-for="c in LEN2" :key="c" class="slh-digit csum" v-bind="point(LEN1 + c - 1, s.digits[LEN1 + c - 1])">{{ s.digits[LEN1 + c - 1].toString(16) }}</span>
                </span>
            </div>
            <div v-if="want" class="strip needle">
                <span class="who">attacker wants</span>
                <span class="slh-mono msg">hash("{{ target }}") =</span>
                <span class="slh-digits">
                    <span v-for="c in LEN1" :key="c" class="slh-digit" :class="{ need: attempt?.blocked.includes(c - 1) }" v-bind="point(c - 1, want[c - 1])">{{ want[c - 1].toString(16) }}</span>
                </span>
                <span v-if="checksum" class="slh-digits">
                    <span class="rest">checksum</span>
                    <span v-for="c in LEN2" :key="c" class="slh-digit csum"
                        :class="{ need: attempt?.blocked.includes(LEN1 + c - 1) }" v-bind="point(LEN1 + c - 1, want[LEN1 + c - 1])">{{ want[LEN1 + c - 1].toString(16) }}</span>
                </span>
            </div>
        </div>

        <div class="grid" :style="{ gridTemplateColumns: `auto repeat(${chains}, 1fr)` }">
            <span></span>
            <span v-for="c in chains" :key="c" class="colhead" :class="{ on: hot?.c === c - 1 }">{{ c <= LEN1 ? 'digit ' + c : 'check ' + (c - LEN1) }}</span>
            <template v-for="pos in W" :key="pos">
                <span class="rowlabel" :class="{ on: hot?.pos === pos - 1 }">{{ pos - 1 }}</span>
                <span v-for="c in chains" :key="c" class="node slh-mono" :class="cellClass(c - 1, pos - 1)">
                    {{ cellText(c - 1, pos - 1) }}
                </span>
            </template>
        </div>

        <div v-if="attempt" class="slh-verdict" :class="attempt.accepted ? 'bad' : 'ok'">
            <template v-if="attempt.blocked.length">
                {{ attempt.blocked.map(b => (b < LEN1 ? 'digit ' + (b + 1) : 'check ' + (b - LEN1 + 1))).join(', ') }} would need a step backwards →
                <span class="slh-ok">forgery fails</span>
            </template>
            <template v-else>
                every column can be reached by hashing forward →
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
.msg { color: var(--text); min-width: 16.5rem; }
.rest { color: var(--text-muted); align-self: center; font-size: 0.85em; padding: 0 0.25rem; }
.strip .slh-digits { align-items: center; }
@media (max-width: 560px) { .msg, .who { min-width: 100%; } }
.m1 { --c: var(--slh-m1); }
.m2 { --c: var(--slh-m2); }
.needle { --c: var(--slh-attacker); }
.strip .slh-digit { border-color: var(--c); color: var(--c); width: 1.4rem; height: 1.4rem; }
.strip .slh-digit.csum { border-style: dashed; }
.needle .slh-digit.need { background: color-mix(in srgb, var(--slh-attacker) 40%, transparent); color: var(--text); }

.grid { display: grid; gap: 2px; align-items: center; }
.colhead, .rowlabel { font-size: 0.62rem; color: var(--text-muted); text-align: center; line-height: 1; }
.rowlabel { text-align: right; padding-right: 4px; }
.node { display: grid; place-items: center; height: 1.1rem; font-size: 0.68rem; border: 1px solid var(--border-color); color: var(--text-muted); }
.node.secret { border-color: var(--slh-secret); }
.node.pub { border-color: var(--slh-public); }
.node.csum { border-style: dashed; }
.node.reach { background: color-mix(in srgb, var(--slh-attacker) 14%, transparent); color: var(--text); }
.node.m1, .node.m2 { font-weight: 700; border-style: solid; }
.node.m1 { background: color-mix(in srgb, var(--slh-m1) 14%, transparent); border-color: var(--slh-m1); color: var(--slh-m1); }
.node.m2 { background: color-mix(in srgb, var(--slh-m2) 14%, transparent); border-color: var(--slh-m2); color: var(--slh-m2); }
.node.want { outline: 1px solid var(--slh-attacker); }
.node.want.blocked { background: color-mix(in srgb, var(--slh-attacker) 40%, transparent); color: var(--text); }
.strip .slh-digit { cursor: pointer; }
.strip .slh-digit:hover { background: color-mix(in srgb, var(--c) 30%, transparent); color: var(--text); }
.node { transition: opacity 0.12s; }
.node.dim { opacity: 0.3; }
.node.hot { outline: 2px solid var(--text); outline-offset: 1px; opacity: 1; }
.colhead.on, .rowlabel.on { color: var(--text); font-weight: 700; }

/* Phones: taller rows, larger letters, digits big enough to tap. */
@media (max-width: 640px) {
    .strips { gap: 0.7rem; }
    .who { font-size: 0.72rem; }
    .rest { font-size: 0.9em; }
    .strip .slh-digit { width: 2.1rem; height: 2.1rem; font-size: 1rem; }
    .strip .slh-digits { gap: 4px; }
    .node { height: 1.5rem; font-size: 0.78rem; }
    .colhead, .rowlabel { font-size: 0.7rem; }
    .colhead { padding-bottom: 2px; }
}
</style>
