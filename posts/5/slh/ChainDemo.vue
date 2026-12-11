<script setup lang="ts">
import { computed, ref } from 'vue';
import { Adrs, Ctx, TOY, WOTS_HASH, chain, hex, randomBytes, sha256, utf8 } from './core';
import './lab.css';

const W = 16;
const secret = ref(randomBytes(16));

// The index is the first hex digit of SHA-256(message): "banana" → b493… → b → 11.
function derive(msg: string) {
    const digest = hex(sha256(utf8(msg)), 4);
    return { digest, digit: parseInt(digest[0], 16) };
}

const message = ref('banana');
const signer = computed(() => derive(message.value));
const digit = computed(() => signer.value.digit);

// The attacker's box follows the signer's until someone types into it.
const attackerOwn = ref<string | null>(null);
const attackerMsg = computed(() => attackerOwn.value ?? message.value);
const attacker = computed(() => derive(attackerMsg.value));
const need = computed(() => attacker.value.digit);

const verdict = computed(() => {
    const x = digit.value, y = need.value;
    if (attackerMsg.value === message.value) return { kind: 'same' };
    if (y > x) return { kind: 'works', steps: y - x };
    if (y === x) return { kind: 'reuse' };
    return { kind: 'fails' };
});

// One real WOTS+ chain: 15 applications of F with a fresh address per step.
const nodes = computed(() => {
    const ctx = new Ctx(TOY, new Uint8Array(16));
    const adrs = new Adrs().setTypeAndClear(WOTS_HASH);
    const out = [secret.value];
    for (let i = 0; i < W - 1; i++) out.push(chain(ctx, out[i], i, 1, adrs));
    return out;
});

const forging = computed(() => verdict.value.kind !== 'same');

// What each position is called on the right-hand side.
function tag(i: number) {
    return [
        i === 0 && 'secret',
        i === digit.value && 'signature',
        forging.value && i === need.value && 'attacker needs',
        i === W - 1 && 'public key',
    ].filter(Boolean).join(' · ');
}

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
            <button @click="newSecret">New secret</button>
        </div>

        <div class="slh-sides">
            <div class="slh-side">
                <div class="slh-role">Signer</div>
                <div class="slh-row">
                    <input id="slh-chain-msg" type="text" v-model="message" aria-label="message the signer signs" />
                </div>
                <div class="derive">
                    <span class="slh-muted">SHA-256("<span class="msg">{{ message }}</span>") =</span>
                    <span class="slh-mono"><b>{{ signer.digest[0] }}</b>{{ signer.digest.slice(1) }}…</span>
                    <span class="slh-muted">→ first hex digit</span>
                    <span class="slh-mono"><b>{{ signer.digest[0] }}</b></span>
                    <span class="slh-muted">→ position</span>
                    <span class="slh-mono"><b>{{ digit }}</b></span>
                </div>
                <div class="slh-muted">One chain signs one digit.</div>
            </div>

            <div class="slh-side attacker">
                <div class="slh-role">Attacker</div>
                <div class="slh-row">
                    <input id="slh-chain-attack" type="text" :value="attackerMsg"
                        @input="attackerOwn = ($event.target as HTMLInputElement).value"
                        aria-label="message the attacker wants to sign" />
                </div>
                <div class="derive">
                    <span class="slh-muted">SHA-256("<span class="msg">{{ attackerMsg }}</span>") =</span>
                    <span class="slh-mono"><b>{{ attacker.digest[0] }}</b>{{ attacker.digest.slice(1) }}…</span>
                    <span class="slh-muted">→ first hex digit</span>
                    <span class="slh-mono"><b>{{ attacker.digest[0] }}</b></span>
                    <span class="slh-muted">→ position</span>
                    <span class="slh-mono"><b>{{ need }}</b></span>
                </div>

                <div v-if="verdict.kind === 'same'" class="slh-muted">
                    Same message as the signer. Type a different one to try a forgery.
                </div>
                <div v-else class="slh-verdict" :class="verdict.kind === 'fails' ? 'ok' : 'bad'">
                    <template v-if="verdict.kind === 'works'">
                        <span class="slh-bad">Forgery works.</span>
                        Position {{ need }} is below your signature at {{ digit }}.
                        Hash the signature {{ verdict.steps }} {{ verdict.steps === 1 ? 'time' : 'times' }} and you get it.
                    </template>
                    <template v-else-if="verdict.kind === 'reuse'">
                        <span class="slh-bad">Forgery works.</span>
                        Its hash starts with the same digit, and this chain only signs that one digit. They just copy your signature. Step 2 signs every digit.
                    </template>
                    <template v-else>
                        <span class="slh-ok">Forgery fails.</span>
                        It needs position {{ need }}, above your signature at {{ digit }}.
                        That means hashing backwards. Practically impossible.
                    </template>
                </div>
            </div>
        </div>

        <div class="chain">
            <span class="head">pos</span>
            <span class="head">value</span>
            <span class="head signer">signer</span>
            <span class="head attacker">attacker</span>
            <!-- Only one direction works: down from the signature, never up. -->
            <span v-if="digit > 0" class="flow back" :style="{ gridRow: `2 / ${digit + 2}` }"><span>✗ no way back</span></span>
            <span v-if="digit < W - 1" class="flow fwd" :style="{ gridRow: `${digit + 2} / ${W + 2}` }"><span>hash ↓ works</span></span>
            <template v-for="(n, i) in nodes" :key="i">
                <span class="pos" :style="{ gridRow: i + 2 }">{{ i }}</span>
                <span class="f" :class="{ secret: i === 0 }" :style="{ gridRow: i + 2 }">
                    <template v-if="i === 0">secret</template>
                    <template v-else-if="i === 1">hash(secret)</template>
                    <template v-else>hash<sup>{{ i }}</sup>(secret)</template>
                </span>
                <span class="cell s" :class="{ secret: i === 0, sig: i === digit, pub: i === W - 1 }" :style="{ gridRow: i + 2 }">{{ hex(n, 2) }}</span>
                <span class="cell a" :style="{ gridRow: i + 2 }"
                    :class="{ unknown: i < digit, sig: i === digit, reach: i > digit, pub: i === W - 1, need: forging && i === need }">{{ i < digit ? '????' : hex(n, 2) }}</span>
                <span class="tag" :class="{ sig: i === digit, need: forging && i === need }" :style="{ gridRow: i + 2 }">{{ tag(i) }}</span>
            </template>
        </div>

        <div class="slh-legend">
            <span><i class="slh-swatch" style="border-color: var(--slh-secret)"></i>secret</span>
            <span><i class="slh-swatch" style="border-color: var(--slh-signer); background: color-mix(in srgb, var(--slh-signer) 14%, transparent)"></i>the signature</span>
            <span><i class="slh-swatch" style="background: color-mix(in srgb, var(--slh-attacker) 14%, transparent); border-color: color-mix(in srgb, var(--slh-attacker) 35%, transparent)"></i>attacker can reach</span>
            <span><i class="slh-swatch" style="outline: 2px solid var(--slh-attacker); outline-offset: 1px"></i>attacker needs</span>
            <span><i class="slh-swatch" style="border-color: var(--slh-public)"></i>public key</span>
        </div>
    </div>
</template>

<style scoped>
.slh-side .slh-row input { flex: 1; min-width: 0; }

/* message → hash → first hex digit → position */
.derive {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.5rem;
    font-size: 0.8rem;
}

.derive .msg {
    color: var(--text);
    overflow-wrap: anywhere;
}

.derive b {
    color: var(--slh-signer);
    font-weight: 700;
}

/* One row per position, top to bottom, like the WOTS+ grids in step 2. */
.chain {
    display: grid;
    grid-template-columns: 1.6rem max-content 4.4rem 4.4rem 6.2rem 1fr;
    align-items: center;
    gap: 3px 0.6rem;
    font-family: var(--slh-mono);
    font-size: 0.7rem;
}

.pos { grid-column: 1; }
.f { grid-column: 2; }
.cell.s { grid-column: 3; }
.cell.a { grid-column: 4; }
.flow { grid-column: 5; }
.tag { grid-column: 6; }

.head {
    color: var(--text-muted);
    font-family: var(--vp-font-family-base, inherit);
    font-size: 0.6rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
}

.head.signer { color: var(--slh-signer); }
.head.attacker { color: var(--slh-attacker); }

.pos {
    color: var(--text-muted);
    text-align: right;
}

.f { color: var(--text-muted); }
.f.secret { color: var(--slh-secret-ink); }

.f sup {
    font-size: 0.75em;
    line-height: 0;
}

.cell {
    padding: 2px 0;
    text-align: center;
    border-radius: 4px;
    border: 1px solid var(--border-color);
}

.cell.secret { border-color: var(--slh-secret); }
.cell.pub { border-color: var(--slh-public); }

.cell.unknown {
    color: var(--text-muted);
    border-style: dashed;
}

.cell.reach {
    background: color-mix(in srgb, var(--slh-attacker) 14%, transparent);
    border-color: color-mix(in srgb, var(--slh-attacker) 35%, transparent);
}

.cell.sig {
    background: color-mix(in srgb, var(--slh-signer) 14%, transparent);
    border-color: var(--slh-signer);
    color: var(--slh-signer);
    font-weight: 700;
}

/* The arrows next to the attacker column. */
.flow {
    position: relative;
    align-self: stretch;
    display: flex;
    align-items: center;
    margin: 0.55rem 0;
    padding-left: 0.5rem;
    border-left: 2px solid var(--slh-attacker);
    color: var(--slh-attacker);
    font-family: var(--vp-font-family-base, inherit);
    font-size: 0.62rem;
    white-space: nowrap;
}

.flow::after {
    content: '';
    position: absolute;
    left: -6px;
    bottom: -7px;
    border: 5px solid transparent;
    border-top: 7px solid var(--slh-attacker);
    border-bottom: 0;
}

.flow.back {
    border-left-style: dashed;
    border-left-color: var(--text-muted);
    color: var(--text-muted);
}

.flow.back::after {
    top: -7px;
    bottom: auto;
    border-top: 0;
    border-bottom: 7px solid var(--text-muted);
}

.flow.back span {
    color: var(--slh-ok, var(--text-muted));
}

.tag {
    color: var(--text-muted);
    font-family: var(--vp-font-family-base, inherit);
    font-size: 0.62rem;
    white-space: nowrap;
}

.tag.sig { color: var(--slh-signer); }
.tag.need { color: var(--slh-attacker); }

/* The position the attacker's message needs. */
.cell.a.need {
    outline: 2px solid var(--slh-attacker);
    outline-offset: 1px;
}

.cell.a.need.unknown {
    background: color-mix(in srgb, var(--slh-attacker) 45%, transparent);
    color: var(--text);
}

.attacker .derive b { color: var(--slh-attacker); }

@media (max-width: 640px) {
    .derive { font-size: 0.875rem; }
    .head, .flow, .tag { font-size: 0.69rem; }
}

/* Phones: no room for the last column (the legend says the same), larger
   letters, and the arrow labels may break into two lines. */
@media (max-width: 480px) {
    .chain { grid-template-columns: 1.7rem max-content 3.9rem 3.9rem 1fr; gap: 4px 0.4rem; font-size: 0.75rem; }
    .cell { padding: 4px 0; }
    .head { font-size: 0.69rem; letter-spacing: 0.04em; white-space: nowrap; }
    .flow { font-size: 0.69rem; white-space: normal; line-height: 1.25; }
    .tag { display: none; }
}

@media (max-width: 350px) {
    .chain { grid-template-columns: 1.6rem max-content 3.6rem 3.6rem 1fr; font-size: 0.69rem; }
    .head { letter-spacing: 0; }
}
</style>
