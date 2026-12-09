<script setup lang="ts">
import { ref } from 'vue';
import { SHA2_128F, decodeSig, encodeSig, hex, keygen, sign, stats, utf8, verify } from './core';
import './lab.css';

const P = SHA2_128F;
const message = ref('this one is the real thing');
const running = ref(false);
const rows = ref<{ step: string; ms: number; hashes: number; note: string }[]>([]);
const preview = ref('');

// Let the browser paint between the steps.
const pause = () => new Promise(resolve => setTimeout(resolve, 30));

async function timed<T>(step: string, note: (r: T) => string, fn: () => T): Promise<T> {
    await pause();
    stats.compress = 0;
    const t = performance.now();
    const r = fn();
    rows.value.push({ step, ms: performance.now() - t, hashes: stats.compress, note: note(r) });
    return r;
}

async function run() {
    running.value = true;
    rows.value = [];
    preview.value = '';
    const m = utf8(message.value);
    const keys = await timed('Key generation', k => `public key ${hex(k.pk.seed, 4)}… ${hex(k.pk.root, 4)}… (32 bytes)`, () => keygen(P));
    const sig = await timed('Sign', s => `${s.length.toLocaleString('en-US')} byte signature`, () => encodeSig(sign(m, keys.sk)));
    preview.value = hex(sig, 48);
    await timed('Verify', ok => (ok ? 'valid' : 'REJECTED'), () => verify(m, decodeSig(P, sig)!, keys.pk));
    await timed('Verify with one flipped bit', ok => (ok ? 'ACCEPTED?!' : 'rejected'), () => {
        const bad = sig.slice();
        bad[1000] ^= 4;
        return verify(m, decodeSig(P, bad)!, keys.pk);
    });
    running.value = false;
}
</script>

<template>
    <div class="slh-lab">
        <div class="slh-title">
            <span>{{ P.name }}</span>
            <small>h={{ P.h }}, d={{ P.d }}, k={{ P.k }}, a={{ P.a }}</small>
        </div>
        <div class="slh-row">
            <input type="text" v-model="message" aria-label="message to sign" :disabled="running" />
            <button @click="run" :disabled="running">{{ running ? 'Working…' : 'Run' }}</button>
        </div>
        <table v-if="rows.length" class="slh-table">
            <thead>
                <tr><th>Step</th><th>Time</th><th>SHA-256 blocks</th><th>Result</th></tr>
            </thead>
            <tbody>
                <tr v-for="r in rows" :key="r.step">
                    <td>{{ r.step }}</td>
                    <td class="slh-mono">{{ r.ms.toFixed(0) }} ms</td>
                    <td class="slh-mono">{{ r.hashes.toLocaleString('en-US') }}</td>
                    <td>{{ r.note }}</td>
                </tr>
            </tbody>
        </table>
        <div v-if="preview" class="slh-muted slh-mono">{{ preview }}…</div>
    </div>
</template>
