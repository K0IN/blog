<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import {
    SHA2_128S, TOY, decodeSig, encodeSig, hex, keygen, sigSegments, sign, utf8, verifyTrace, wrapMessage,
} from './core';
import HyperTree from './HyperTree.vue';
import './lab.css';

const P = TOY;
// The first 16 bytes are R in FIPS 205. The post never uses that name, so
// the bar calls them by what they do: they go into the hash that picks the path.
const segments = sigSegments(P).map(s => (s.id === 'r' ? { ...s, label: 'picks the path' } : s));

const keys = shallowRef(keygen(P, true));
const message = ref('firmware 2.4.1');
const signedMessage = ref('');
const bytes = shallowRef<Uint8Array>(new Uint8Array(0));

function doSign() {
    // Deterministic mode (FIPS 205): no fresh randomness, so the same
    // message always takes the same path through the tree.
    bytes.value = encodeSig(sign(utf8(message.value), keys.value.sk, { deterministic: true }));
    signedMessage.value = message.value;
}

function newKey() {
    keys.value = keygen(P, true);
    doSign();
}

// What the verifier computes from the message, the signature and the public key.
const seen = computed(() => verifyTrace(wrapMessage(utf8(signedMessage.value)), decodeSig(P, bytes.value)!, keys.value.pk));

// Same numbering as the squares in the drawing: FORS key = bottom leaf.
const forsKey = computed(() => Number(seen.value.idxTree) * 2 ** P.hp + seen.value.idxLeaf);

const COLUMNS = ['WOTS+ input', 'Recovered WOTS+ public key', 'Merkle root'];
const rows = computed(() => seen.value.layers.map(layer => ({
    layer: layer.layer,
    cells: [
        { label: layer.layer === 0 ? 'FORS public key' : `Layer ${layer.layer - 1} root`, value: layer.signed },
        { label: `Tree ${layer.tree}, leaf ${layer.leaf}`, value: layer.wotsPk },
        { label: `Layer ${layer.layer} root`, value: layer.root },
    ],
})));

// How many secret values a key pair stands for: one per WOTS+ chain in every
// tree of every layer, plus every secret of every FORS key.
function secretCount(p: typeof P) {
    let wotsKeys = 0;
    for (let j = 0; j < p.d; j++) wotsKeys += 2 ** (p.hp * (p.d - j));
    const forsKeys = 2 ** p.h, forsPerKey = p.k * 2 ** p.a;
    return { wotsKeys, wots: wotsKeys * p.len, forsKeys, forsPerKey, fors: forsKeys * forsPerKey, total: wotsKeys * p.len + forsKeys * forsPerKey };
}
const toyCount = secretCount(P);
const realBits = Math.log2(secretCount(SHA2_128S).total);
const fmt = (n: number) => n.toLocaleString('en-US');

// The walk through one signature: Back / Next, or point at a part of the
// bar, the tree or the table. Every step is explained with the live values.
const TOP = P.d - 1;
const ORDER = ['msg', 'fors', ...Array.from({ length: P.d }, (_, j) => `l${j}`), 'pk'];
const step = ref('msg');
const stepIndex = computed(() => Math.max(0, ORDER.indexOf(step.value)));
function go(by: number) {
    step.value = ORDER[Math.min(ORDER.length - 1, Math.max(0, stepIndex.value + by))];
}
const segStep = (id: string) => (id.startsWith('ht') ? `l${id.slice(2)}` : id === 'r' ? 'msg' : id);
const hover = (id: string) => ({
    onMouseenter: () => { step.value = id; },
    onClick: () => { step.value = id; },
});

// Four hex digits, like the labels in the drawing.
const short = (b: Uint8Array) => hex(b, 2);
const explain = computed(() => {
    const t = seen.value, picks = t.indices.join(', ');
    const msg = signedMessage.value.length > 28 ? signedMessage.value.slice(0, 27) + '…' : signedMessage.value;
    const out: Record<string, [string, string]> = {
        msg: ['Hash the message', `Hash "${msg}" together with your public key and the first ${P.n} bytes of the signature. The digest picks FORS key ${forsKey.value}, and in it the secrets ${picks}.`],
        fors: ['FORS signs the message', `FORS key ${forsKey.value} reveals the secrets ${picks}, one per row, with their neighbours. Hashing them up gives its public key ${short(t.layers[0].signed)}.`],
        pk: ['Check', t.ok
            ? `The verifier repeats these steps with the signature and ends at ${short(t.root)}. That's your published root, so the signature is valid.`
            : `The verifier repeats these steps with the signature and ends at ${short(t.root)}. That's not your published root. Rejected.`],
    };
    for (const L of t.layers) {
        const what = L.layer === 0 ? `the FORS public key ${short(L.signed)}` : `the layer ${L.layer - 1} root ${short(L.signed)}`;
        const end = L.layer === TOP ? `the top root ${short(L.root)}` : `the root ${short(L.root)}`;
        out[`l${L.layer}`] = [`Layer ${L.layer} signs`, `WOTS+ key ${L.leaf} in tree ${L.tree} signs ${what}. Its neighbours lead up to ${end}.`];
    }
    return out;
});

doSign();
</script>

<template>
    <div class="slh-lab">
        <div class="slh-title">
            <span>A complete signature</span>
            <small>{{ P.sigBytes.toLocaleString('en-US') }} bytes · published root {{ hex(keys.pk.root, 4) }}…</small>
        </div>

        <div class="slh-row">
            <input type="text" v-model="message" aria-label="message to sign" />
            <button @click="doSign">Sign</button>
            <button @click="newKey">New key pair</button>
        </div>

        <div class="bar">
            <span v-for="s in segments" :key="s.id" class="seg" :class="[s.id.replace(/\d/, ''), { on: step === segStep(s.id) }]"
                :style="{ flexGrow: s.end - s.start }" v-bind="hover(segStep(s.id))">
                <span>{{ s.label }}</span>
                <small>{{ s.end - s.start }} B</small>
            </span>
        </div>

        <div class="walk">
            <button @click="go(-1)" :disabled="stepIndex === 0" aria-label="previous step">← Back</button>
            <span class="slh-muted">Step {{ stepIndex + 1 }} of {{ ORDER.length }}</span>
            <button @click="go(1)" :disabled="stepIndex === ORDER.length - 1" aria-label="next step">Next →</button>
        </div>
        <div class="tldr"><strong>{{ explain[step][0] }}.</strong> {{ explain[step][1] }}</div>

        <HyperTree :trace="seen" :public-key="keys.pk.root" :step="step" @step="$event && (step = $event)" />

        <div class="slh-legend">
            <span><i class="slh-swatch" style="background: var(--slh-secret)"></i>everything yellow is sent in the signature</span>
            <span><i class="slh-swatch" style="background: var(--slh-signer)"></i>the key that signs</span>
            <span><i class="slh-swatch" style="outline: 2px solid var(--slh-public); outline-offset: -2px"></i>recomputed by the verifier</span>
        </div>

        <div class="slh-side neutral">
            <div class="slh-role">Verifier</div>
            <div class="slh-muted">
                Digest picks FORS key {{ forsKey }} (under layer 0, tree {{ seen.idxTree }}, leaf {{ seen.idxLeaf }}) and in it secrets {{ seen.indices.join(', ') }}, one per row
            </div>
            <table class="slh-table">
                <thead>
                    <tr>
                        <th scope="col">Layer</th>
                        <th v-for="c in COLUMNS" :key="c" scope="col">{{ c }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="row in rows" :key="row.layer" :class="{ on: step === 'l' + row.layer }" v-bind="hover('l' + row.layer)">
                        <th scope="row">{{ row.layer }}</th>
                        <td v-for="(cell, n) in row.cells" :key="cell.label" :data-column="COLUMNS[n]">
                            <div class="slh-muted">{{ cell.label }}</div>
                            <span class="slh-mono" :title="hex(cell.value)">{{ hex(cell.value, 6) }}…</span>
                        </td>
                    </tr>
                </tbody>
            </table>
            <div class="slh-verdict" :class="[seen.ok ? 'ok' : 'bad', { on: step === 'pk' }]" v-bind="hover('pk')">
                computed top root <span class="slh-mono">{{ hex(seen.root, 6) }}…</span>
                {{ seen.ok ? '=' : '≠' }} published root <span class="slh-mono">{{ hex(keys.pk.root, 6) }}…</span> →
                <span class="slh-ok">{{ seen.ok ? 'valid' : 'rejected' }}</span>
            </div>
        </div>

        <div class="count">
            <div class="slh-role">Secrets in this key</div>
            <div>
                {{ fmt(toyCount.wotsKeys) }} WOTS+ keys × {{ P.len }} chains = {{ fmt(toyCount.wots) }}<br />
                {{ fmt(toyCount.forsKeys) }} FORS keys × {{ toyCount.forsPerKey }} secrets = {{ fmt(toyCount.fors) }}<br />
                <strong>{{ fmt(toyCount.total) }} secrets</strong>, all computed from one {{ P.n }} byte secret seed.
            </div>
            <div class="slh-muted">SLH-DSA-SHA2-128s derives about 2<sup>{{ realBits.toFixed(1) }}</sup> secrets from a 16-byte secret seed.</div>
        </div>
    </div>
</template>

<style scoped>
.bar {
    display: flex;
    gap: 2px;
    min-height: 3rem;
}

.bar .seg {
    flex-basis: 2.2rem;
    padding: 0.2rem 0.1rem;
    display: grid;
    align-content: center;
    justify-items: center;
    overflow: hidden;
    font-size: var(--blog-font-size-xs);
    line-height: 1.2;
    border: 1px solid transparent;
    color: var(--bg-dark);
    white-space: nowrap;
}

.seg small {
    font-weight: 400;
    opacity: 0.8;
}

.seg.r {
    background: var(--text-muted);
}

.seg.fors {
    background: var(--slh-secret);
}

.seg.ht {
    background: var(--slh-signer);
}

@media (max-width: 640px) {
    .seg span {
        font-size: 0.6rem;
        white-space: normal;
        text-align: center;
    }
}

/* flat */
.bar .seg { background: transparent; color: var(--text); border: 1px solid var(--border-color); }
.bar .seg.r { border-top: 2px solid var(--text-muted); flex-basis: 6rem; }
@media (max-width: 640px) { .bar .seg.r { flex-basis: 3.2rem; } }
.bar .seg.fors { border-top: 2px solid var(--slh-secret); }
.bar .seg.ht { border-top: 2px solid var(--slh-signer); }
.walk {
    display: flex;
    align-items: center;
    gap: 0.8rem;
}

.tldr {
    min-height: 3em;
    font-size: 0.9em;
    border-left: 2px solid var(--text);
    padding: 0.2rem 0.7rem;
}


.bar .seg,
.slh-table tbody tr,
.slh-verdict {
    cursor: help;
}

.bar .seg.on,
.slh-lab .slh-table tbody tr.on {
    background: color-mix(in srgb, var(--text) 8%, transparent);
}

.slh-verdict.on {
    outline: 1px solid var(--text);
}

.count {
    display: grid;
    gap: 0.4rem;
    border-top: 1px solid var(--slh-line);
    padding-top: 0.8rem;
    font-size: 0.9em;
}

@media (max-width: 560px) {
    .tldr { min-height: 6em; }
}

/* Phones */
@media (max-width: 640px) {
    .bar { min-height: 3.6rem; }
    .bar .seg span, .bar .seg small { font-size: 0.69rem; }
    .walk { justify-content: space-between; }
    .tldr { font-size: 1em; min-height: 7.5em; }

    /* Four columns leave three letters per line. Each layer becomes a block
       instead, with the column heading written over every value. */
    .slh-lab table.slh-table,
    .slh-lab table.slh-table tbody {
        display: block;
    }

    .slh-lab table.slh-table thead {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
    }

    .slh-lab table.slh-table tbody tr {
        display: grid;
        gap: 0.55rem;
        padding: 0.75rem 0.5rem;
        margin: 0 -0.5rem;
        border-bottom: 1px solid var(--slh-line);
    }

    .slh-lab table.slh-table tbody th,
    .slh-lab table.slh-table tbody td {
        display: grid;
        grid-template-columns: 1fr auto;
        align-items: baseline;
        gap: 0.1rem 0.75rem;
        padding: 0;
        border: 0;
    }

    .slh-lab table.slh-table tbody th {
        display: block;
        color: var(--text);
    }

    .slh-lab table.slh-table tbody th::before {
        content: 'Layer ';
    }

    .slh-lab table.slh-table tbody td::before {
        content: attr(data-column);
        grid-column: 1 / -1;
        font-family: var(--slh-mono);
        font-size: 0.7rem;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: var(--text-muted);
    }
}
</style>
