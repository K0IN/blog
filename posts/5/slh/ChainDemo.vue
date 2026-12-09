<script setup lang="ts">
import { computed, ref } from 'vue';
import { Adrs, Ctx, TOY, WOTS_HASH, chain, hex, randomBytes } from './core';
import './lab.css';

const W = 16;
const secret = ref(randomBytes(16));
const digit = ref(11); // SHA-256("banana") starts with b.

// One real WOTS+ chain: 15 applications of F with a fresh address per step.
const nodes = computed(() => {
    const ctx = new Ctx(TOY, new Uint8Array(16));
    const adrs = new Adrs().setTypeAndClear(WOTS_HASH);
    const out = [secret.value];
    for (let i = 0; i < W - 1; i++) out.push(chain(ctx, out[i], i, 1, adrs));
    return out;
});

function newSecret() {
    secret.value = randomBytes(16);
}
</script>

<template>
    <div class="slh-lab">
        <div class="slh-title">
            <span>One hash chain</span>
            <small>16 positions, 15 real SHA-256 calls</small>
        </div>

        <div class="slh-row">
            <label for="slh-chain-digit">Index from message hash</label>
            <input id="slh-chain-digit" type="range" min="0" max="15" v-model.number="digit" />
            <strong class="slh-mono">{{ digit }}</strong>
            <button @click="newSecret">New secret</button>
        </div>

        <div class="slh-sides">
            <div class="slh-side">
                <div class="slh-role">Signer</div>
                <div class="chain">
                    <div v-for="(n, i) in nodes" :key="i" class="cell"
                        :class="{ secret: i === 0, sig: i === digit, pub: i === W - 1 }">
                        <span class="pos">{{ i }}</span>
                        <span class="slh-mono">{{ hex(n, 2) }}</span>
                    </div>
                </div>
            </div>

            <div class="slh-side attacker">
                <div class="slh-role">Attacker</div>
                <div class="chain">
                    <div v-for="(n, i) in nodes" :key="i" class="cell"
                        :class="{ unknown: i < digit, sig: i === digit, reach: i > digit, pub: i === W - 1 }">
                        <span class="pos">{{ i }}</span>
                        <span class="slh-mono">{{ i < digit ? '????' : hex(n, 2) }}</span>
                    </div>
                </div>
                <div class="slh-muted">
                    can also sign:
                    <strong class="slh-bad">{{ digit < W - 1 ? (digit + 1) + (digit + 1 < W - 1 ? '–' + (W - 1) : '') : 'nothing' }}</strong>
                </div>
            </div>
        </div>

        <div class="slh-legend">
            <span><i class="slh-swatch" style="background: var(--slh-secret)"></i>secret</span>
            <span><i class="slh-swatch" style="background: var(--slh-signer)"></i>the signature</span>
            <span><i class="slh-swatch" style="background: color-mix(in srgb, var(--slh-attacker) 45%, transparent)"></i>attacker can reach</span>
            <span><i class="slh-swatch" style="background: var(--slh-public)"></i>public key</span>
        </div>
    </div>
</template>

<style scoped>
.chain {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 3px;
}

.cell {
    display: grid;
    justify-items: center;
    padding: 2px 0 3px;
    border-radius: 4px;
    border: 1px solid var(--border-color);
    background: var(--bg);
    font-size: 0.68rem;
    line-height: 1.25;
}

.pos {
    color: var(--text-muted);
    font-size: 0.6rem;
}

.cell.secret {
    border-color: var(--slh-secret);
    box-shadow: inset 0 0 0 1px var(--slh-secret);
}

.cell.reach {
    background: color-mix(in srgb, var(--slh-attacker) 28%, transparent);
}

.cell.unknown {
    color: var(--text-muted);
    border-style: dashed;
}

.cell.pub {
    border-color: var(--slh-public);
    box-shadow: inset 0 0 0 1px var(--slh-public);
}

.cell.sig {
    background: var(--slh-signer);
    border-color: var(--slh-signer);
    color: var(--bg-dark);
    font-weight: 700;
}

.cell.sig .pos {
    color: var(--bg-dark);
}

/* flat */
.cell { background: transparent; }
.cell.secret, .cell.pub { box-shadow: none; }
.cell.reach { background: color-mix(in srgb, var(--slh-attacker) 14%, transparent); border-color: color-mix(in srgb, var(--slh-attacker) 35%, transparent); }
.cell.sig { background: color-mix(in srgb, var(--slh-signer) 14%, transparent); border-color: var(--slh-signer); color: var(--slh-signer); }
.cell.sig .pos { color: var(--slh-signer); }
</style>
