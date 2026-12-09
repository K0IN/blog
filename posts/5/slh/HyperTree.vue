<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { TOY, hex, layerPosition, type VerifyTrace } from './core';

// The whole toy hypertree, drawn so that every WOTS+ leaf sits right above
// the thing it signs: the root of a tree one layer down, or at the bottom
// a FORS key. The verifier's path through it is highlighted.
const props = defineProps<{ trace: VerifyTrace; publicKey: Uint8Array; hostile?: boolean; step?: string | null }>();
const emit = defineEmits<{ step: [id: string | null] }>();

const P = TOY;
const D = P.d, LEAVES = 1 << P.hp; // 3 layers, 4 leaves per tree
const SLOTS = LEAVES ** D; // 64 bottom leaves = 64 FORS keys

// On narrow screens the side labels would be unreadable, so they go and
// the tree gets the full width.
const el = ref<SVGSVGElement | null>(null);
const compact = ref(false);
let ro: ResizeObserver | undefined;
onMounted(() => {
    const parent = el.value?.parentElement;
    if (!parent) return;
    ro = new ResizeObserver(() => { compact.value = parent.clientWidth < 520; });
    ro.observe(parent);
});
onBeforeUnmount(() => ro?.disconnect());

const VB_W = 640;
const LEFT = computed(() => (compact.value ? 4 : 124));
const SLOT = computed(() => (VB_W - LEFT.value - 6) / SLOTS);
const slotX = (s: number) => LEFT.value + SLOT.value * (s + 0.5);

// Rows per layer, top layer first: root, middle, leaves.
const ROWS: Record<number, { y: number[]; size: number }> = {
    2: { y: [34, 62, 90], size: 12 },
    1: { y: [130, 151, 172], size: 9 },
    0: { y: [210, 225, 240], size: 5 },
};
const FORS_Y = 274, MSG_Y = 322, VB_H = 334;

/** x of node `i` at height `z` (0 = leaves) in tree `t` of layer `j` */
function nodeX(j: number, t: number, z: number, i: number) {
    const span = LEAVES ** j; // bottom slots under one leaf
    const first = (t * LEAVES + i * (1 << z)) * span;
    const width = (1 << z) * span;
    return slotX(first + (width - 1) / 2);
}

const pos = computed(() => {
    const out: Record<number, { tree: number; leaf: number }> = {};
    for (let j = 0; j < D; j++) {
        const p = layerPosition(P, props.trace.idxTree, props.trace.idxLeaf, j);
        out[j] = { tree: Number(p.tree), leaf: p.leaf };
    }
    return out;
});
const forsSlot = computed(() => pos.value[0].tree * LEAVES + pos.value[0].leaf);

type Node = { key: string; x: number; y: number; s: number; cls: string[]; tip: string };
type Edge = { key: string; x1: number; y1: number; x2: number; y2: number; cls: string };

const drawing = computed(() => {
    const nodes: Node[] = [], edges: Edge[] = [];
    for (let j = D - 1; j >= 0; j--) {
        const { y, size } = ROWS[j];
        const trees = LEAVES ** (D - 1 - j);
        const here = pos.value[j];
        for (let t = 0; t < trees; t++) {
            const active = t === here.tree;
            for (let z = 0; z <= P.hp; z++) {
                const count = LEAVES >> z;
                for (let i = 0; i < count; i++) {
                    const x = nodeX(j, t, z, i);
                    const ny = y[P.hp - z];
                    const onPath = active && i === here.leaf >> z;
                    const auth = active && z < P.hp && i === ((here.leaf >> z) ^ 1);
                    const cls = ['n', `l${j}`];
                    if (onPath) cls.push(z === 0 ? 'leaf' : 'path');
                    if (auth) cls.push('auth');
                    let tip: string;
                    if (z === 0) {
                        const below = j === 0 ? `the FORS key under bottom leaf ${t * LEAVES + i}` : `the root of layer ${j - 1} tree ${t * LEAVES + i}`;
                        tip = `layer ${j} · tree ${t} · leaf ${i}\nA WOTS+ public key. Its secret key signs ${below}.`;
                    } else if (z === P.hp) {
                        tip = j === D - 1
                            ? `top root\nThis root and the public seed form the SLH-DSA public key.`
                            : `root of layer ${j} tree ${t}\nSigned by layer ${j + 1} tree ${Math.floor(t / LEAVES)}, leaf ${t % LEAVES}.`;
                    } else {
                        tip = `layer ${j} · tree ${t}\nHash of the two nodes below.`;
                    }
                    nodes.push({ key: `${j}-${t}-${z}-${i}`, x, y: ny, s: size, cls, tip });
                    if (z < P.hp) {
                        edges.push({
                            key: `e${j}-${t}-${z}-${i}`, x1: x, y1: ny - size / 2,
                            x2: nodeX(j, t, z + 1, i >> 1), y2: y[P.hp - z - 1] + size / 2,
                            cls: active && (onPath || auth) ? 'tree on' : 'tree',
                        });
                    }
                }
            }
            // every leaf of this tree signs whatever sits right below it
            for (let i = 0; i < LEAVES; i++) {
                const x = nodeX(j, t, 0, i);
                const yTo = j === 0 ? FORS_Y - 3 : ROWS[j - 1].y[0] - ROWS[j - 1].size / 2;
                edges.push({
                    key: `s${j}-${t}-${i}`, x1: x, y1: y[P.hp] + size / 2, x2: x, y2: yTo,
                    cls: active && i === here.leaf ? 'signs on' : 'signs',
                });
            }
        }
    }
    for (let s = 0; s < SLOTS; s++) {
        nodes.push({
            key: `f${s}`, x: slotX(s), y: FORS_Y, s: 5, cls: ['n', 'fors', ...(s === forsSlot.value ? ['leaf'] : [])],
            tip: `FORS key ${s}\nSigns the messages whose hash lands on bottom leaf ${s}.`,
        });
    }
    return { nodes, edges };
});

const msgX = computed(() => Math.min(Math.max(slotX(forsSlot.value), LEFT.value + 40), VB_W - 46));
// Left column: the toy shape, and below it what SLH-DSA-SHA2-128s really has.
// Horizontal bands of the drawing, one per step of the signature.
const BANDS = [
    { id: 'pk', y0: 0, y1: 47 },
    { id: 'l2', y0: 47, y1: 108 },
    { id: 'l1', y0: 108, y1: 190 },
    { id: 'l0', y0: 190, y1: 256 },
    { id: 'fors', y0: 256, y1: 296 },
    { id: 'msg', y0: 296, y1: VB_H },
];
function bandAt(e: MouseEvent) {
    const r = el.value!.getBoundingClientRect();
    const y = ((e.clientY - r.top) / r.height) * VB_H;
    return BANDS.find(b => y >= b.y0 && y < b.y1)?.id ?? null;
}
let last: string | null = null;
function onMove(e: MouseEvent) {
    const id = bandAt(e);
    if (id !== last) { last = id; emit('step', id); }
}
function onLeave() { last = null; emit('step', null); }
function onTap(e: MouseEvent) {
    const id = bandAt(e);
    last = props.step === id ? null : id;
    emit('step', last);
}

const LABELS = [
    { y: 34, t: 'published root' },
    { y: 66, t: 'layer 2 · 1 tree', real: '128s: 1 tree, 512 leaves' },
    { y: 112, t: '↓ signs', dim: true },
    { y: 155, t: 'layer 1 · 4 trees', real: '128s: 5 layers like this' },
    { y: 193, t: '↓ signs', dim: true },
    { y: 229, t: 'layer 0 · 16 trees', real: '128s: 2⁵⁴ trees' },
    { y: 259, t: '↓ signs', dim: true },
    { y: 278, t: 'FORS · 64 keys', real: '128s: 2⁶³ keys' },
    { y: 306, t: '↓ signs', dim: true },
    { y: 324, t: 'message' },
];
</script>

<template>
    <svg ref="el" class="ht" :class="{ hostile, compact }" :viewBox="`0 0 ${VB_W} ${VB_H}`" role="img" @mousemove="onMove" @mouseleave="onLeave" @click="onTap"
        aria-label="The highlighted path starts at the selected FORS key. Its public key is signed by a bottom WOTS+ key. At each higher layer, a WOTS+ key signs the root below it. The path ends at the published root.">
        <rect v-for="b in BANDS" :key="b.id" class="band" :class="{ on: step === b.id }" x="0" :y="b.y0 + 2" :width="VB_W" :height="b.y1 - b.y0 - 4" />
        <template v-for="l in compact ? [] : LABELS" :key="l.t + l.y">
            <text class="side" :class="{ dim: l.dim }" x="0" :y="l.y + 3">{{ l.t }}</text>
            <text v-if="l.real" class="real" x="0" :y="l.y + 15">{{ l.real }}</text>
        </template>

        <line v-for="e in drawing.edges" :key="e.key" :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2" :class="e.cls" />
        <line class="signs on" :x1="slotX(forsSlot)" :y1="FORS_Y + 3" :x2="slotX(forsSlot)" :y2="MSG_Y - 9" />

        <rect v-for="n in drawing.nodes" :key="n.key" :x="n.x - n.s / 2" :y="n.y - n.s / 2" :width="n.s" :height="n.s" :class="n.cls">
            <title>{{ n.tip }}</title>
        </rect>

        <text class="val" :x="nodeX(2, 0, P.hp, 0) + 12" :y="ROWS[2].y[0] + 4">{{ hex(trace.root, 2) }}
            <tspan class="cmp">{{ trace.ok ? '= published root' : `≠ published root ${hex(publicKey, 2)}` }}</tspan>
        </text>
        <text class="msg" :x="msgX" :y="MSG_Y + 3" text-anchor="middle">your message</text>
    </svg>
</template>

<style scoped>
.ht {
    --path: var(--slh-public);
    --pick: var(--slh-signer);
    width: 100%;
    height: auto;
    display: block;
}

.ht.hostile {
    --path: var(--slh-attacker);
    --pick: var(--slh-attacker);
}

text {
    font-family: var(--slh-mono);
    fill: var(--text);
}

.side {
    font-size: 9px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    fill: var(--text-muted);
}

.compact .val { font-size: 16px; }
.compact .val .cmp { font-size: 13px; }
.compact .msg { font-size: 14px; }

.real {
    font-size: 9px;
    fill: var(--text-muted);
    opacity: 0.75;
}

.side.dim {
    opacity: 0.6;
}

.val {
    font-size: 12px;
    font-weight: 700;
    fill: var(--path);
}

.val .cmp {
    font-size: 10px;
    font-weight: 400;
    fill: var(--text-muted);
}

.msg {
    font-size: 10px;
    fill: var(--pick);
}

line.tree {
    stroke: var(--border-color);
    stroke-width: 1;
}

line.tree.on {
    stroke: var(--text-muted);
}

line.signs {
    stroke: var(--border-color);
    stroke-width: 1;
    stroke-dasharray: 2 2;
}

line.signs.on {
    stroke: var(--pick);
    stroke-dasharray: none;
    stroke-width: 1.5;
}

rect.band {
    fill: transparent;
    stroke: none;
}

rect.band.on {
    fill: color-mix(in srgb, var(--text) 6%, transparent);
}

rect.n {
    fill: var(--bg);
    stroke: var(--border-color);
    stroke-width: 1;
}

rect.n:hover {
    stroke: var(--text);
}

rect.path {
    stroke: var(--path);
    stroke-width: 1.5;
}

rect.auth {
    stroke: var(--slh-secret);
    fill: color-mix(in srgb, var(--slh-secret) 25%, var(--bg));
}

rect.leaf {
    stroke: var(--pick);
    fill: color-mix(in srgb, var(--pick) 35%, var(--bg));
}
</style>
