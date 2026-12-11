<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
    Adrs, Ctx, FORS_TREE, eq, forsPkFromSig, forsSign, hex, makeParams, randomBytes, sha256, utf8,
    type ForsItem,
} from './core';
import './lab.css';

// One FORS key: 8 rows of 22 secrets each. Real hashes, toy shape.
// A real FORS row has a power of two secrets. Here each row is a 32 leaf
// tree of which only the first 22 leaves can ever be picked: the message
// hash is read as 8 digits in base 22 instead of 8 chunks of 5 bits.
const P = makeParams('fors lab', 16, 6, 3, 5, 8);
const K = P.k, A = P.a, T = 22;
const MD_BYTES = Math.ceil((K * A) / 8);

const seeds = ref({ sk: randomBytes(16), pk: randomBytes(16) });
const message = ref('release v1.0.0');
// The attacker's message is a template. {} is a number, and the brute
// force simply counts it upwards, like in the WOTS+ lab.
const template = ref('release v6.6.6-evil #{}');
const amount = ref(1);
const fill = (t: string, n: number) => (t.includes('{}') ? t.replace('{}', String(n)) : `${t} ${n}`);
const target = computed(() => fill(template.value, amount.value));
const count = ref(0);
const revealed = ref<Map<number, ForsItem>[]>(Array.from({ length: K }, () => new Map()));
const forged = ref<{ msg: string; accepted: boolean } | null>(null);
const grindNote = ref('');
const searching = ref(false);
const tries = ref(0);

const adrs = () => new Adrs().setTypeAndClear(FORS_TREE);
function indicesOf(msg: string): number[] {
    const h = sha256(utf8(msg));
    let n = 0;
    for (let i = 0; i < 6; i++) n = n * 256 + h[i];
    const out: number[] = [];
    for (let t = 0; t < K; t++) { out.push(n % T); n = Math.floor(n / T); }
    return out;
}
// Pack the picks into the A bit chunks the FORS functions read.
function mdFor(indices: number[]): Uint8Array {
    let v = 0n;
    for (const x of indices) v = (v << BigInt(A)) | BigInt(x);
    const md = new Uint8Array(MD_BYTES);
    for (let i = MD_BYTES - 1; i >= 0; i--) { md[i] = Number(v & 255n); v >>= 8n; }
    return md;
}
const mdOf = (msg: string) => mdFor(indicesOf(msg));
// What the signer is about to reveal, shown before anything is signed.
const pick = computed(() => indicesOf(message.value));

const publicKey = computed(() => {
    const ctx = new Ctx(P, seeds.value.pk, seeds.value.sk);
    const md = new Uint8Array(MD_BYTES);
    return forsPkFromSig(ctx, forsSign(ctx, md, adrs()), md, adrs()).pk;
});

function signOne(msg: string) {
    const ctx = new Ctx(P, seeds.value.pk, seeds.value.sk);
    const digest = mdOf(msg);
    const sig = forsSign(ctx, digest, adrs());
    // The attacker is listening and keeps every revealed secret.
    indicesOf(msg).forEach((index, i) => revealed.value[i].set(index, sig[i]));
    count.value++;
    forged.value = null;
    grindNote.value = '';
}

function signMany(n: number) {
    stopSearch();
    for (let i = 0; i < n; i++) signOne(hex(randomBytes(8)));
}

function reset() {
    stopSearch();
    seeds.value = { sk: randomBytes(16), pk: randomBytes(16) };
    revealed.value = Array.from({ length: K }, () => new Map());
    count.value = 0;
    forged.value = null;
    grindNote.value = '';
}

watch(target, () => { forged.value = null; });
// Typing a new template cancels a running search and starts over at 1.
watch(template, () => {
    stopSearch();
    amount.value = 1;
    grindNote.value = '';
});

const targetIdx = computed(() => indicesOf(target.value));
const missing = computed(() => targetIdx.value.map((index, i) => (revealed.value[i].has(index) ? -1 : i)).filter(i => i >= 0));
const chanceBits = computed(() => -revealed.value.reduce((c, r) => c + Math.log2(r.size / T), 0));

function forge() {
    if (missing.value.length) return;
    const sig = targetIdx.value.map((index, i) => revealed.value[i].get(index)!);
    const ctx = new Ctx(P, seeds.value.pk); // public seed only
    const pk = forsPkFromSig(ctx, sig, mdOf(target.value), adrs()).pk;
    forged.value = { msg: target.value, accepted: eq(pk, publicKey.value) };
}

// Count the message up in small chunks so the page stays responsive.
// Like the WOTS+ search it never gives up; Stop ends it.
let timer: ReturnType<typeof setTimeout> | undefined;
function grind() {
    stopSearch();
    const t = template.value;
    tries.value = 0;
    grindNote.value = '';
    searching.value = true;
    const step = () => {
        for (let n = 0; n < 2000; n++) {
            const i = ++tries.value;
            if (indicesOf(fill(t, i)).every((index, row) => revealed.value[row].has(index))) {
                amount.value = i;
                grindNote.value = `Found after ${i.toLocaleString('en-US')} tries.`;
                searching.value = false;
                return;
            }
        }
        amount.value = tries.value; // the grid follows the search live
        timer = setTimeout(step, 0);
    };
    step();
}
function stopSearch() {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (searching.value) grindNote.value = `Stopped after ${tries.value.toLocaleString('en-US')} tries.`;
    searching.value = false;
}
onBeforeUnmount(stopSearch);

function cellClass(t: number, leaf: number) {
    return {
        known: revealed.value[t].has(leaf),
        mine: pick.value[t] === leaf,
        want: count.value > 0 && targetIdx.value[t] === leaf,
        miss: count.value > 0 && targetIdx.value[t] === leaf && !revealed.value[t].has(leaf),
    };
}
</script>

<template>
    <div class="slh-lab">
        <div class="slh-title">
            <span>FORS: {{ K }} rows of {{ T }} secrets</span>
        </div>

        <div class="slh-row">
            <button @click="reset">New key</button>
            <span class="slh-muted">Signatures: <strong>{{ count }}</strong></span>
        </div>

        <div class="slh-sides">
            <div class="slh-side">
                <div class="slh-role">Signer</div>
                <div class="slh-row">
                    <input type="text" v-model="message" aria-label="message to sign" />
                    <button @click="stopSearch(); signOne(message)">Sign</button>
                </div>
                <div class="slh-row">
                    <button @click="signMany(1)">Sign random</button>
                    <button @click="signMany(10)">× 10</button>
                </div>
            </div>

            <div class="slh-side attacker">
                <div class="slh-role">Attacker</div>
                <div class="slh-row">
                    <input type="text" v-model="template" aria-label="message to forge, {} is a number" />
                </div>
                <div class="slh-candidate" :class="{ live: searching }">
                    <span class="slh-muted">trying</span>
                    <strong class="slh-mono">{{ target }}</strong>
                </div>
                <div class="needs">
                    <span class="slh-muted">this try needs</span>
                    <span v-for="(p, t) in targetIdx" :key="t" class="slh-digit"
                        :class="{ miss: count > 0 && !revealed[t].has(p) }">{{ p }}</span>
                </div>
                <template v-if="count > 0">
                    <div>
                        <template v-if="missing.length">
                            <span class="slh-ok">missing</span> {{ missing.length }} of {{ K }} secrets
                        </template>
                        <span v-else class="slh-bad">has every secret it needs</span>
                    </div>
                    <div class="slh-muted">
                        Chance per message:
                        <strong v-if="chanceBits > 20">1 in 2<sup>{{ chanceBits.toFixed(0) }}</sup></strong>
                        <strong v-else>1 in {{ Math.round(2 ** chanceBits).toLocaleString('en-US') }}</strong>
                    </div>
                    <div class="slh-row">
                        <button @click="forge" :disabled="missing.length > 0 || searching">Forge</button>
                        <button v-if="!searching" @click="grind">Brute-force</button>
                        <button v-else @click="stopSearch">Stop</button>
                    </div>
                    <div v-if="searching" class="slh-muted"><strong class="slh-mono">{{ tries.toLocaleString('en-US') }}</strong> tries</div>
                    <div v-else-if="grindNote" class="slh-muted">{{ grindNote }}</div>
                    <div v-if="forged" class="slh-verdict" :class="forged.accepted ? 'bad' : 'ok'">
                        verify("{{ forged.msg }}") →
                        <span :class="forged.accepted ? 'slh-bad' : 'slh-ok'">
                            {{ forged.accepted ? 'accepted' : 'rejected' }}
                        </span>
                    </div>
                </template>
                <div v-else class="slh-muted">No signature yet.</div>
            </div>
        </div>

        <div class="trees">
            <span></span>
            <span v-for="n in T" :key="n" class="colhead">{{ n - 1 }}</span>
            <template v-for="t in K" :key="t">
                <span class="treelabel">row {{ t }}</span>
                <span v-for="leaf in T" :key="leaf" class="leaf" :class="cellClass(t - 1, leaf - 1)"></span>
            </template>
        </div>
        <div class="slh-legend">
            <span><i class="slh-swatch" style="border-color: var(--slh-signer)"></i>signer's message picks</span>
            <span><i class="slh-swatch" style="background: color-mix(in srgb, var(--slh-attacker) 25%, transparent)"></i>revealed</span>
            <span><i class="slh-swatch" style="outline: 2px solid var(--slh-attacker); outline-offset: 1px"></i>needed by the current try</span>
            <span><i class="slh-swatch" style="background: color-mix(in srgb, var(--slh-attacker) 70%, transparent)"></i>needed, never revealed</span>
        </div>
    </div>
</template>

<style scoped>
.trees {
    display: grid;
    grid-template-columns: auto repeat(22, 1fr);
    gap: 3px;
    align-items: center;
}

.colhead,
.treelabel {
    font-size: 0.6rem;
    color: var(--text-muted);
    line-height: 1;
    white-space: nowrap;
}

.colhead { text-align: center; }
.treelabel { text-align: right; padding-right: 0.4rem; }

.leaf {
    aspect-ratio: 1;
    border: 1px solid var(--border-color);
}

.leaf.known {
    background: color-mix(in srgb, var(--slh-attacker) 25%, transparent);
    border-color: color-mix(in srgb, var(--slh-attacker) 35%, transparent);
}

.leaf.mine {
    border-color: var(--slh-signer);
    border-style: dashed;
}

.leaf.mine.known {
    border-style: solid;
    background: color-mix(in srgb, var(--slh-signer) 30%, transparent);
}

.leaf.want {
    outline: 2px solid var(--slh-attacker);
    outline-offset: 1px;
}

.leaf.want.miss {
    background: color-mix(in srgb, var(--slh-attacker) 70%, transparent);
}

.needs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px;
    font-family: var(--slh-mono);
}

.needs .slh-muted {
    margin-right: 0.4rem;
    font-family: var(--vp-font-family-base, inherit);
}

.needs .slh-digit {
    width: 1.7rem;
    border-color: var(--slh-attacker);
    color: var(--slh-attacker);
}

.needs .slh-digit.miss {
    background: color-mix(in srgb, var(--slh-attacker) 70%, transparent);
    color: var(--text);
}

/* Phones: 22 column numbers do not fit next to each other at a readable
   size, so every second one moves up a line. */
@media (max-width: 640px) {
    .trees { gap: 2px; margin-top: 0.9rem; }
    .colhead { display: flex; justify-content: center; font-size: 0.69rem; padding-bottom: 2px; }
    .colhead:nth-child(odd) { transform: translateY(-1.15em); }
    .treelabel { font-size: 0.7rem; padding-right: 0.3rem; }
    .leaf.want { outline-width: 1px; outline-offset: 0; }
    /* the label on its own line, so the eight numbers stay in one row */
    .needs .slh-muted { flex-basis: 100%; }
    .needs .slh-digit { width: 2rem; }
}
</style>
