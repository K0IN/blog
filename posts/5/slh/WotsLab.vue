<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
    Adrs, Ctx, TOY, WOTS_HASH, base2b, chain, checksumDigits, eq, hex, randomBytes, sha256, utf8,
    wotsAdvance, wotsCompress, wotsPkFromDigits, wotsSignDigits, type KnownNode,
} from './core';
import SearchWorker from './wotsSearch.worker.ts?worker';
import type { SearchJob, SearchUpdate } from './wotsSearch.worker';
import './lab.css';

// A short WOTS+: 4 message digits (the first 16 bits of SHA-256(message))
// and 2 checksum digits. Chain values are real 128 bit hashes.
const LEN1 = 4, LEN2 = 2, W = 16;

const useChecksum = ref(false);
const seed = ref(randomBytes(16));
const inputs = ref(['pay Bob 10 EUR', 'pay Carol 25 EUR']);
const signatures = ref<{ msg: string; digits: number[]; sig: Uint8Array[] }[]>([]);
// The attacker's message is a template. {} is the amount, and the brute
// force simply counts it upwards.
const template = ref('pay Mallory {} EUR');
const amount = ref(1);
const fill = (t: string, n: number) => (t.includes('{}') ? t.replace('{}', String(n)) : `${t} ${n}`);
const target = computed(() => fill(template.value, amount.value));
const forged = ref<{ msg: string; sig: Uint8Array[] } | null>(null);
const grindNote = ref('');
const searching = ref(false);
const searchWithChecksum = ref(false);
const tries = ref(0);

const chains = computed(() => (useChecksum.value ? LEN1 + LEN2 : LEN1));
const signed = computed(() => signatures.value.map(({ msg, digits, sig }) => ({
    msg, digits: digits.slice(0, chains.value), sig: sig.slice(0, chains.value),
})));
const signerCtx = computed(() => new Ctx(TOY, new Uint8Array(16), seed.value));
const publicCtx = new Ctx(TOY, new Uint8Array(16)); // what the attacker and verifier have
const adrs = () => new Adrs().setTypeAndClear(WOTS_HASH);
const view = ref<'signer' | 'attacker'>('signer');

// Every node of every chain. Only the signer can compute this table: row 0
// is the secret key, row 15 holds the public end values.
const table = computed(() => {
    const zero = new Array(LEN1 + LEN2).fill(0);
    const a = adrs();
    const rows = [wotsSignDigits(signerCtx.value, zero, a)];
    for (let pos = 0; pos < W - 1; pos++) {
        rows.push(rows[pos].map((v, c) => { a.setChain(c); return chain(publicCtx, v, pos, 1, a); }));
    }
    return rows;
});

function cellText(c: number, pos: number) {
    if (view.value === 'attacker') {
        const k = known.value?.[c];
        if (!k || pos < k.digit) return '????';
    }
    return hex(table.value[pos][c], 2);
}
const publicEnds = computed(() => table.value[W - 1]);
const keyId = computed(() => wotsCompress(publicCtx, adrs(), publicEnds.value.slice(0, chains.value)));

function digitsOf(msg: string, withChecksum: boolean): number[] {
    const d = base2b(sha256(utf8(msg)), 4, LEN1);
    return withChecksum ? d.concat(checksumDigits(d, 4, LEN2)) : d;
}

function newKey() {
    seed.value = randomBytes(16);
    stopSearch();
    signatures.value = [];
    forged.value = null;
    grindNote.value = '';
}
// Typing a new template cancels a running search and starts over at 1.
watch(template, () => {
    stopSearch();
    amount.value = 1;
    grindNote.value = '';
});
watch(target, () => { forged.value = null; });

function sign(i: number) {
    const msg = inputs.value[i];
    const digits = digitsOf(msg, true);
    stopSearch();
    signatures.value.push({ msg, digits, sig: wotsSignDigits(signerCtx.value, digits, adrs()) });
    forged.value = null;
    grindNote.value = '';
}

// The lowest node the attacker has seen on every chain.
const known = computed<KnownNode[] | null>(() => {
    if (!signed.value.length) return null;
    return Array.from({ length: chains.value }, (_, c) => {
        let best = signed.value[0];
        for (const s of signed.value) if (s.digits[c] < best.digits[c]) best = s;
        return { digit: best.digits[c], value: best.sig[c] };
    });
});

const targetDigits = computed(() => digitsOf(target.value, useChecksum.value));
const blocked = computed(() => {
    if (!known.value) return [];
    return targetDigits.value.map((t, i) => (t < known.value![i].digit ? i : -1)).filter(i => i >= 0);
});
const isReplay = computed(() => signed.value.some(s => s.msg === target.value));
// The lab only looks at 16 bits of the message hash, so two messages can
// share all digits. That is a hash collision, not a break of WOTS+.
const sameDigits = (d: number[]) => signed.value.some(s => s.digits.join() === d.join());
const isCollision = computed(() => !isReplay.value && sameDigits(targetDigits.value));

function forge() {
    if (!known.value) return;
    const { sig } = wotsAdvance(publicCtx, known.value, targetDigits.value, adrs());
    if (!sig) return;
    forged.value = { msg: target.value, sig };
}

const forgeAccepted = computed(() => {
    const attempt = forged.value;
    if (!attempt || attempt.sig.length < chains.value) return false;
    const digits = digitsOf(attempt.msg, useChecksum.value);
    const pk = wotsPkFromDigits(publicCtx, attempt.sig, digits, adrs());
    const expected = wotsCompress(publicCtx, adrs(), publicEnds.value.slice(0, chains.value));
    return eq(pk, expected);
});

// Brute force in a second thread, so the page stays usable. It runs until it
// finds a message or somebody stops it.
let worker: Worker | null = null;
const fmt = (n: number) => n.toLocaleString('en-US');

function stopSearch() {
    worker?.terminate();
    worker = null;
    if (searching.value) grindNote.value = `Stopped after ${fmt(tries.value)} tries.`;
    searching.value = false;
}
onBeforeUnmount(stopSearch);

function grind() {
    if (!known.value || searching.value) return;
    const job: SearchJob = {
        template: template.value,
        min: known.value.map(k => k.digit),
        len1: LEN1,
        len2: useChecksum.value ? LEN2 : 0,
        exclude: signed.value.map(s => s.digits.join()),
    };
    tries.value = 0;
    grindNote.value = '';
    searchWithChecksum.value = useChecksum.value;
    searching.value = true;
    const currentWorker = new SearchWorker();
    worker = currentWorker;
    currentWorker.onmessage = (e: MessageEvent<SearchUpdate>) => {
        if (worker !== currentWorker) return;
        tries.value = e.data.tries;
        amount.value = e.data.tries; // the grid follows the search live
        if (e.data.found) {
            searching.value = false;
            currentWorker.terminate();
            worker = null;
            grindNote.value = `Found after ${fmt(e.data.tries)} tries.`;
        }
    };
    currentWorker.postMessage(job);
}

function cellClass(c: number, pos: number) {
    const k = known.value?.[c];
    return {
        csum: c >= LEN1,
        pub: pos === W - 1,
        secret: pos === 0,
        hidden: view.value === 'attacker' && (!k || pos < k.digit),
        reach: !!k && pos >= k.digit,
        m1: signed.value[0]?.digits[c] === pos,
        m2: signed.value[1]?.digits[c] === pos,
        want: !!k && targetDigits.value[c] === pos,
        blocked: !!k && targetDigits.value[c] === pos && pos < k.digit,
    };
}
</script>

<template>
    <div class="slh-lab">
        <div class="slh-title">
            <span>WOTS+ forge lab</span>
            <small>{{ chains }} chains · key ID {{ hex(keyId, 4) }}…</small>
        </div>

        <div class="slh-row">
            <label><input type="checkbox" v-model="useChecksum" /> Checksum chains</label>
            <button @click="newKey">New key</button>
        </div>

        <div class="slh-sides">
            <div class="slh-side">
                <div class="slh-role">Signer</div>
                <div v-for="i in [0, 1]" :key="i" class="slh-row">
                    <template v-if="i === 0 || signed.length >= 1">
                        <input type="text" v-model="inputs[i]" :disabled="signed.length > i"
                            :aria-label="'message ' + (i + 1)" />
                        <button @click="sign(i)" :disabled="signed.length !== i">
                            {{ i === 0 ? 'Sign' : 'Sign again, same key' }}
                        </button>
                    </template>
                </div>
                <div v-for="(s, i) in signed" :key="i" :class="'m' + (i + 1)">
                    <div class="tag">message {{ i + 1 }}</div>
                    <div class="slh-digits">
                        <span v-for="(d, c) in s.digits" :key="c" class="slh-digit" :class="{ csum: c >= LEN1 }">
                            {{ d.toString(16) }}
                        </span>
                    </div>
                </div>
            </div>

            <div class="slh-side attacker">
                <div class="slh-role">Attacker</div>
                <div class="slh-row">
                    <input type="text" v-model="template" aria-label="message to forge, {} is the amount" />
                </div>
                <div class="slh-candidate" :class="{ live: searching }">
                    <span class="slh-muted">trying</span>
                    <strong class="slh-mono">{{ target }}</strong>
                </div>
                <div class="needle">
                    <div class="tag">this try needs</div>
                    <div class="slh-digits">
                        <span v-for="(d, c) in targetDigits" :key="c" class="slh-digit"
                            :class="{ csum: c >= LEN1, need: known && blocked.includes(c) }">
                            {{ d.toString(16) }}
                        </span>
                    </div>
                </div>
                <template v-if="known">
                    <div v-if="isReplay" class="slh-muted">Already signed.</div>
                    <div v-else-if="isCollision" class="slh-muted">
                        Same digits as a signed message.
                    </div>
                    <div v-else-if="blocked.length">
                        <span class="slh-ok">Blocked</span> at chain {{ blocked.map(b => b + 1).join(', ') }}
                    </div>
                    <div v-else>
                        <span class="slh-bad">Reachable</span>
                    </div>
                    <div class="slh-row">
                        <button @click="forge" :disabled="blocked.length > 0 || isReplay || isCollision || searching">Forge</button>
                        <button v-if="!searching" @click="grind">Brute-force</button>
                        <button v-else @click="stopSearch">Stop</button>
                    </div>
                    <div v-if="searching || grindNote" class="slh-muted">
                        <template v-if="searching"><strong class="slh-mono">{{ fmt(tries) }}</strong> tries</template>
                        <template v-else>{{ grindNote }}</template>
                        <span v-if="searchWithChecksum !== useChecksum">
                            Search started {{ searchWithChecksum ? 'with' : 'without' }} checksum chains.
                        </span>
                    </div>
                    <div v-if="forged" class="slh-verdict" :class="forgeAccepted ? 'bad' : 'ok'">
                        verify("{{ forged.msg }}") →
                        <span :class="forgeAccepted ? 'slh-bad' : 'slh-ok'">
                            {{ forgeAccepted ? 'accepted' : 'rejected' }}
                        </span>
                    </div>
                </template>
                <div v-else class="slh-muted">No signature yet.</div>
            </div>
        </div>

        <div class="slh-row">
            <span class="slh-muted">View:</span>
            <label><input type="radio" value="signer" v-model="view" /> signer</label>
            <label><input type="radio" value="attacker" v-model="view" /> attacker</label>
        </div>

        <div class="grid" :style="{ gridTemplateColumns: `auto repeat(${LEN1 + LEN2}, 1fr)` }">
            <span></span>
            <span v-for="c in LEN1 + LEN2" :key="c" class="colhead">
                {{ c <= LEN1 ? 'digit ' + c : 'check ' + (c - LEN1) }}
            </span>
            <template v-for="pos in W" :key="pos">
                <span class="rowlabel">
                    {{ pos - 1 }}<span v-if="pos === 1" class="what"><span class="dot"> · </span>secret key</span><span v-if="pos === W" class="what"><span class="dot"> · </span>chain end</span>
                </span>
                <template v-for="c in LEN1 + LEN2" :key="c">
                    <span v-if="c <= chains" class="node slh-mono" :class="cellClass(c - 1, pos - 1)">
                        {{ cellText(c - 1, pos - 1) }}
                    </span>
                    <span v-else class="node off" title="checksum chains are switched off"></span>
                </template>
            </template>
        </div>

        <div class="pkline">
            <span class="slh-muted">hash( the {{ chains }} chain ends ) =</span>
            <strong class="slh-mono pk" :title="hex(keyId)">{{ hex(keyId, 2) }}</strong>
            <span class="slh-muted">the WOTS+ public key</span>
        </div>

        <div class="slh-legend">
            <span><i class="slh-swatch" style="border: 1px solid var(--slh-secret)"></i>secret key</span>
            <span><i class="slh-swatch" style="border: 1px solid var(--slh-m1); background: color-mix(in srgb, var(--slh-m1) 14%, transparent)"></i>message 1</span>
            <span v-if="signed.length > 1"><i class="slh-swatch" style="border: 1px solid var(--slh-m2); background: color-mix(in srgb, var(--slh-m2) 14%, transparent)"></i>message 2</span>
            <span><i class="slh-swatch" style="background: color-mix(in srgb, var(--slh-attacker) 14%, transparent)"></i>attacker can compute</span>
            <span><i class="slh-swatch" style="outline: 1px solid var(--slh-attacker)"></i>needed by the current try</span>
            <span><i class="slh-swatch" style="outline: 2px solid var(--slh-attacker); outline-offset: -1px; background: color-mix(in srgb, var(--slh-attacker) 40%, transparent)"></i>needed, out of reach</span>
            <span v-if="useChecksum"><i class="slh-swatch" style="border: 1px dashed var(--slh-line)"></i>checksum chain</span>
        </div>
    </div>
</template>

<style scoped>
.grid {
    display: grid;
    gap: 2px;
    align-items: center;
}

.colhead {
    font-size: 0.65rem;
    color: var(--text-muted);
    text-align: center;
}

.rowlabel {
    font-size: 0.65rem;
    color: var(--text-muted);
    text-align: right;
    padding-right: 4px;
    line-height: 1;
    white-space: nowrap;
}

.node {
    display: grid;
    place-items: center;
    height: 1.25rem;
    font-size: 0.7rem;
    border-radius: 3px;
    background: var(--bg-light);
    border: 1px solid var(--border-color);
}

.node.off {
    border-style: dashed;
    opacity: 0.35;
}

.node.secret {
    border-color: var(--slh-secret);
    box-shadow: inset 0 0 0 1px var(--slh-secret);
}

.node.pub {
    border-color: var(--slh-public);
}

.node.hidden {
    color: var(--text-muted);
    opacity: 0.6;
}

.node.csum {
    border-style: dashed;
    border-color: color-mix(in srgb, var(--slh-secret) 60%, var(--border-color));
}

.node.reach {
    background: color-mix(in srgb, var(--slh-attacker) 30%, transparent);
}

.node.sig {
    background: var(--slh-signer);
    border-color: var(--slh-signer);
    border-style: solid;
    color: var(--bg-dark);
    font-weight: 700;
}

.node.want {
    outline: 1px solid var(--text);
}

.node.want.blocked {
    outline: 2px solid var(--slh-attacker);
    outline-offset: -1px;
    opacity: 1;
}

.slh-digit.need {
    border-color: var(--slh-attacker);
    font-weight: 700;
}

/* flat */
.slh-lab { --slh-m1: var(--slh-signer); --slh-m2: var(--slh-second); }
.node { background: transparent; color: var(--text-muted); }
.node.secret { box-shadow: none; }
.node.csum { border-color: var(--slh-line); }
.node.csum.secret { border-color: var(--slh-secret); }
.node.csum.pub { border-color: var(--slh-public); }
.node.reach { background: color-mix(in srgb, var(--slh-attacker) 14%, transparent); color: var(--text); }
.node.m1, .node.m2 { font-weight: 700; border-style: solid; }
.node.m1 { background: color-mix(in srgb, var(--slh-m1) 14%, transparent); border-color: var(--slh-m1); color: var(--slh-m1); }
.node.m2 { background: color-mix(in srgb, var(--slh-m2) 14%, transparent); border-color: var(--slh-m2); color: var(--slh-m2); }
.node.m1.m2 { color: var(--slh-m1); box-shadow: inset 0 0 0 1px var(--slh-m1); }
.node.want { outline: 1px solid var(--slh-attacker); }
.node.want.blocked { background: color-mix(in srgb, var(--slh-attacker) 40%, transparent); color: var(--text); }

.tag { font-size: 0.85em; }
.m1 { --c: var(--slh-m1); }
.m2 { --c: var(--slh-m2); }
.needle { --c: var(--slh-attacker); }
.m1 .tag, .m2 .tag, .needle .tag { color: var(--c); }
.m1 .slh-digit, .m2 .slh-digit, .needle .slh-digit { border-color: var(--c); color: var(--c); }
.needle .slh-digit.need { background: color-mix(in srgb, var(--slh-attacker) 40%, transparent); color: var(--text); }

.pkline { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.5rem; font-size: 0.85em; }
.pk { border: 1px solid var(--slh-public); color: var(--slh-public); padding: 0.1rem 0.5rem; }

/* Phones: taller rows and larger letters. "secret key" and "chain end" go
   under their row number, so the six chains get the width. */
@media (max-width: 640px) {
    .node { height: 1.6rem; font-size: 0.75rem; }
    .colhead { font-size: 0.7rem; padding-bottom: 2px; }
    .rowlabel { font-size: 0.7rem; white-space: normal; line-height: 1.05; }
    .rowlabel .what { display: block; white-space: nowrap; }
    .rowlabel .dot { display: none; }
    .pk { padding: 0.2rem 0.55rem; }
}
</style>
