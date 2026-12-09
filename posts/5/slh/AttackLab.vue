<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import {
    Harvest, TOY, hex, keygen, randomBytes, signInternal, splitDigest, hMsg, utf8, verify, wrapMessage,
    type Signature,
} from './core';
import TreeMap from './TreeMap.vue';
import './lab.css';

const P = TOY;
const LEAVES = 1 << P.h;

const keys = shallowRef(keygen(P, true));
let harvest = new Harvest(keys.value.pk);

// Plain numbers for the template; the harvest itself is not reactive.
const seen = ref(0);
const usage = ref<number[]>(new Array(LEAVES).fill(0));
const chance = ref(0);

const target = ref('transfer 1,000,000 EUR to Mallory');
const running = ref(false);
const tries = ref(0);
const result = ref<{ msg: string; accepted: boolean; r: string; idxTree: bigint; idxLeaf: number; tries: number } | null>(null);
const gaveUp = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

function signerSigns(n: number) {
    // Honest use: the signer signs n different messages. The attacker only
    // watches the (message, signature) pairs go by.
    for (let i = 0; i < n; i++) {
        const m = wrapMessage(utf8(`order #${seen.value + i + 1} ${hex(randomBytes(4))}`));
        harvest.observe(m, signInternal(m, keys.value.sk, randomBytes(P.n)));
    }
    seen.value = harvest.signatures;
    const u = new Array(LEAVES).fill(0);
    for (const leaf of harvest.leaves.values()) u[Number(leaf.idxTree) * (1 << P.hp) + leaf.idxLeaf] = leaf.seen;
    usage.value = u;
    chance.value = harvest.chance();
    result.value = null;
    gaveUp.value = false;
}

function reset() {
    stop();
    keys.value = keygen(P, true);
    harvest = new Harvest(keys.value.pk);
    seen.value = 0;
    usage.value = new Array(LEAVES).fill(0);
    chance.value = 0;
    tries.value = 0;
    result.value = null;
    gaveUp.value = false;
}

function stop() {
    running.value = false;
    if (timer) clearTimeout(timer);
}
onBeforeUnmount(stop);

const BATCH = 20000, LIMIT = 3_000_000;

function forge() {
    if (running.value || !seen.value) return;
    running.value = true;
    tries.value = 0;
    result.value = null;
    gaveUp.value = false;
    const msg = target.value;
    const wrapped = wrapMessage(utf8(msg));

    const step = () => {
        if (!running.value) return;
        let forged: Signature | null = null;
        let n = 0;
        // The attacker is free to pick R. Keep rolling until the digest
        // points at a leaf and FORS secrets that were all seen before.
        while (!forged && n < BATCH) { n++; forged = harvest.tryForge(wrapped, randomBytes(P.n)); }
        tries.value += n;
        if (forged) {
            const parts = splitDigest(P, hMsg(P, forged.r, keys.value.pk.seed, keys.value.pk.root, wrapped));
            result.value = {
                msg,
                // the ordinary verifier, with nothing but the public key
                accepted: verify(utf8(msg), forged, keys.value.pk),
                r: hex(forged.r, 6),
                idxTree: parts.idxTree,
                idxLeaf: parts.idxLeaf,
                tries: tries.value,
            };
            running.value = false;
        } else if (tries.value >= LIMIT) {
            gaveUp.value = true;
            running.value = false;
        } else {
            timer = setTimeout(step, 0);
        }
    };
    timer = setTimeout(step, 0);
}

const leavesUsed = computed(() => usage.value.filter(n => n > 0).length);
const reused = computed(() => usage.value.filter(n => n > 1).length);
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
</script>

<template>
    <div class="slh-lab">
        <div class="slh-title">
            <span>Breaking the toy</span>
            <small>64 leaves · FORS with 4 × 8 secrets · public key {{ hex(keys.pk.root, 4) }}…</small>
        </div>

        <div class="slh-sides">
            <div class="slh-side">
                <div class="slh-role">Signer</div>
                <div class="slh-row">
                    <button @click="signerSigns(1)" :disabled="running">Sign 1</button>
                    <button @click="signerSigns(10)" :disabled="running">Sign 10</button>
                    <button @click="signerSigns(100)" :disabled="running">Sign 100</button>
                    <button @click="reset">New key pair</button>
                </div>
                <div class="slh-muted">
                    Signatures: <strong>{{ seen }}</strong><br />
                    Leaves used: <strong>{{ leavesUsed }}</strong> / {{ LEAVES }}<br />
                    Reused: <strong>{{ reused }}</strong>
                </div>
            </div>

            <div class="slh-side attacker">
                <div class="slh-role">Attacker</div>
                <div class="slh-row">
                    <input type="text" v-model="target" aria-label="message to forge" :disabled="running" />
                </div>
                <div v-if="seen" class="slh-muted">
                    Chance per guess:
                    <strong>{{ chance > 0 ? '1 in ' + fmt(1 / chance) : '0' }}</strong>
                </div>
                <div v-else class="slh-muted">No signature yet.</div>
                <div class="slh-row">
                    <button @click="forge" :disabled="running || !seen">Forge</button>
                    <button v-if="running" @click="stop">Stop</button>
                </div>
                <div v-if="running || tries" class="slh-muted">Guesses: {{ fmt(tries) }}</div>
                <div v-if="gaveUp" class="slh-verdict ok">
                    Nothing after {{ fmt(tries) }} guesses.
                </div>
                <div v-if="result" class="slh-verdict" :class="result.accepted ? 'bad' : 'ok'">
                    verify("{{ result.msg }}") →
                    <span :class="result.accepted ? 'slh-bad' : 'slh-ok'">{{ result.accepted ? 'valid' : 'rejected' }}</span>
                    <div class="slh-muted">tree {{ result.idxTree }} · leaf {{ result.idxLeaf }}</div>
                </div>
            </div>
        </div>

        <TreeMap :usage="usage" :path="result ? { idxTree: result.idxTree, idxLeaf: result.idxLeaf } : null" hostile />
        <div class="slh-legend">
            <span><i class="slh-swatch" style="background: color-mix(in srgb, var(--slh-attacker) 32%, transparent)"></i>used once</span>
            <span><i class="slh-swatch" style="background: color-mix(in srgb, var(--slh-attacker) 85%, transparent)"></i>used often</span>
            <span><i class="slh-swatch" style="background: var(--slh-attacker); outline: 2px solid var(--text); outline-offset: 1px"></i>forgery</span>
        </div>
    </div>
</template>
