<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import {
    SHA2_128S, TOY, decodeSig, encodeSig, hex, keygen, sigSegments, sign, utf8, verifyTrace, wrapMessage,
} from './core';
import HyperTree from './HyperTree.vue';
import './lab.css';

const P = TOY;
const segments = sigSegments(P);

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

// A one line TL;DR for every step. Hover (or tap) a part of the signature
// bar, a band of the tree or a row of the table.
const TOP = P.d - 1;
const TLDR: Record<string, [string, string]> = {
    r: ['R', 'The message randomizer. This demo signs deterministically, so the same key and message give the same R.'],
    msg: ['Message', 'Hash R, the public seed, the published root and your message. The digest selects a FORS key and one secret in each row.'],
    fors: ['FORS', `Reveals one secret per row and its Merkle path. The verifier rebuilds the ${P.k} row roots and hashes them together to get the FORS public key.`],
    pk: ['Published root', 'Compare the computed top root with the root in your SLH-DSA public key. If they match, the signature is valid.'],
};
for (let j = 0; j <= TOP; j++) {
    const signs = j === 0 ? 'the FORS public key' : `the root of the layer ${j - 1} tree`;
    const end = j === TOP ? 'Climbing up gives the top root.' : `Climbing up gives the root that layer ${j + 1} signs.`;
    TLDR[`l${j}`] = [`Layer ${j}${j === TOP ? ' (top)' : ''}`, `A WOTS+ key signs ${signs}. The verifier recovers its public key from the signed value and the signature. ${end}`];
}
const step = ref<string | null>(null);
const segStep = (id: string) => (id.startsWith('ht') ? `l${id.slice(2)}` : id);
const hover = (id: string) => ({
    onMouseenter: () => { step.value = id; },
    onMouseleave: () => { step.value = null; },
    onClick: () => { step.value = step.value === id ? null : id; },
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

        <HyperTree :trace="seen" :public-key="keys.pk.root" :step="step" @step="step = $event" />

        <div class="tldr" :class="{ idle: !step }">
            <template v-if="step"><strong>{{ TLDR[step][0] }}</strong> {{ TLDR[step][1] }}</template>
            <template v-else>Hover a part of the signature, the tree or the table to see what it does.</template>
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
                        <th scope="col">WOTS+ input</th>
                        <th scope="col">Recovered WOTS+ public key</th>
                        <th scope="col">Merkle root</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="row in rows" :key="row.layer" :class="{ on: step === 'l' + row.layer }" v-bind="hover('l' + row.layer)">
                        <th scope="row">{{ row.layer }}</th>
                        <td v-for="cell in row.cells" :key="cell.label">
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
.bar .seg.r { border-top: 2px solid var(--text-muted); }
.bar .seg.fors { border-top: 2px solid var(--slh-secret); }
.bar .seg.ht { border-top: 2px solid var(--slh-signer); }
.tldr {
    min-height: 3.2em;
    font-size: 0.9em;
    border-left: 2px solid var(--text);
    padding: 0.2rem 0.7rem;
}

.tldr.idle {
    color: var(--text-muted);
    border-left-color: var(--slh-line);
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
</style>
