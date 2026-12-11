<script setup lang="ts">
import { computed, ref } from 'vue';
import { lastPointerType, showTip } from '../../../.vitepress/theme/touch';
import { TOY, hex, layerPosition, type VerifyTrace } from './core';
import { balance, useWidth, wrap } from './responsive';

// The whole toy hypertree, drawn so that every WOTS+ leaf sits right above
// the thing it signs: the root of a tree one layer down, or at the bottom
// a FORS key. The verifier's path through it is highlighted.
const props = defineProps<{ trace: VerifyTrace; publicKey: Uint8Array; hostile?: boolean; step?: string | null }>();
const emit = defineEmits<{ step: [id: string | null] }>();

const P = TOY;
const D = P.d, LEAVES = 1 << P.hp; // 3 layers, 4 leaves per tree
const SLOTS = LEAVES ** D; // 64 bottom leaves = 64 FORS keys

// The drawing is made for a 640 wide column. On a phone it is laid out again
// at its real size (one unit of the viewBox is one pixel): it gets taller,
// the labels on the left break into short lines, and where 64 squares in a
// row get too narrow to see they grow upwards instead.
const el = ref<SVGSVGElement | null>(null);
const width = useWidth(el);
type Rows = Record<number, { y: number[]; size: number }>;
const G = computed(() => {
    const small = width.value > 0 && width.value < 640;
    if (!small) {
        // Rows per layer, top layer first: root, middle, leaves.
        const ROWS: Rows = {
            2: { y: [34, 62, 90], size: 12 },
            1: { y: [130, 151, 172], size: 9 },
            0: { y: [210, 225, 240], size: 5 },
        };
        return {
            small, W: 640, H: 334, LEFT: 124, RIGHT: 6, ROWS, FORS_Y: 274, FORS_GAP: 3, MSG_Y: 322, MSG_HALF: 40, MSG_EDGE: 46,
            // Horizontal bands of the drawing, one per step of the signature.
            BANDS: [
                { id: 'pk', y0: 0, y1: 47 },
                { id: 'l2', y0: 47, y1: 108 },
                { id: 'l1', y0: 108, y1: 190 },
                { id: 'l0', y0: 190, y1: 256 },
                { id: 'fors', y0: 256, y1: 296 },
                { id: 'msg', y0: 296, y1: 334 },
            ],
        };
    }
    const ROWS: Rows = {
        2: { y: [32, 72, 104], size: 12 },
        1: { y: [170, 194, 218], size: 9 },
        0: { y: [282, 302, 322], size: 6 },
    };
    return {
        small, W: Math.max(width.value, 260), H: 470, LEFT: 64, RIGHT: 3, ROWS, FORS_Y: 376, FORS_GAP: 5, MSG_Y: 455, MSG_HALF: 44, MSG_EDGE: 44,
        BANDS: [
            { id: 'pk', y0: 0, y1: 52 },
            { id: 'l2', y0: 52, y1: 150 },
            { id: 'l1', y0: 150, y1: 262 },
            { id: 'l0', y0: 262, y1: 356 },
            { id: 'fors', y0: 356, y1: 440 },
            { id: 'msg', y0: 440, y1: 470 },
        ],
    };
});
const SLOT = computed(() => (G.value.W - G.value.LEFT - G.value.RIGHT) / SLOTS);
const slotX = (s: number) => G.value.LEFT + SLOT.value * (s + 0.5);
// A square can be at most as wide as its place in the row. Where that gets
// too narrow to see (64 in a row on a phone) it becomes a taller bar.
const MIN_H = 8;
function box(size: number, across: number) {
    const w = Math.min(size, (SLOT.value * SLOTS) / across - 1.2);
    return { w, h: w < size ? Math.max(size, MIN_H) : size };
}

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

type Node = { key: string; x: number; y: number; w: number; h: number; cls: string[]; tip: string };
type Edge = { key: string; x1: number; y1: number; x2: number; y2: number; cls: string };

const drawing = computed(() => {
    const nodes: Node[] = [], edges: Edge[] = [];
    const { ROWS, FORS_Y, FORS_GAP } = G.value;
    const fors = box(5, SLOTS);
    for (let j = D - 1; j >= 0; j--) {
        const { y, size } = ROWS[j];
        const trees = LEAVES ** (D - 1 - j);
        // the size of a node `z` levels above the leaves of this layer
        const at = (z: number) => box(size, trees * (LEAVES >> z));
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
                    nodes.push({ key: `${j}-${t}-${z}-${i}`, x, y: ny, ...at(z), cls, tip });
                    if (z < P.hp) {
                        edges.push({
                            key: `e${j}-${t}-${z}-${i}`, x1: x, y1: ny - at(z).h / 2,
                            x2: nodeX(j, t, z + 1, i >> 1), y2: y[P.hp - z - 1] + at(z + 1).h / 2,
                            cls: active && (onPath || auth) ? 'tree on' : 'tree',
                        });
                    }
                }
            }
            // every leaf of this tree signs whatever sits right below it
            for (let i = 0; i < LEAVES; i++) {
                const x = nodeX(j, t, 0, i);
                const yTo = j === 0 ? FORS_Y - FORS_GAP : ROWS[j - 1].y[0] - ROWS[j - 1].size / 2;
                edges.push({
                    key: `s${j}-${t}-${i}`, x1: x, y1: y[P.hp] + at(0).h / 2, x2: x, y2: yTo,
                    cls: active && i === here.leaf ? 'signs on' : 'signs',
                });
            }
        }
    }
    for (let s = 0; s < SLOTS; s++) {
        nodes.push({
            key: `f${s}`, x: slotX(s), y: FORS_Y, ...fors, cls: ['n', 'fors', ...(s === forsSlot.value ? ['leaf'] : [])],
            tip: `FORS key ${s}\nSigns the messages whose hash lands on bottom leaf ${s}.`,
        });
    }
    return { nodes, edges };
});

const msgX = computed(() => Math.min(Math.max(slotX(forsSlot.value), G.value.LEFT + G.value.MSG_HALF), G.value.W - G.value.MSG_EDGE));
function bandAt(e: MouseEvent) {
    const r = el.value!.getBoundingClientRect();
    const y = ((e.clientY - r.top) / r.height) * G.value.H;
    return G.value.BANDS.find(b => y >= b.y0 && y < b.y1)?.id ?? null;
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
    describe(e);
}

// Under a mouse every square says what it is in a tooltip. A finger cannot
// hover, and cannot hit a 4px square either: a tap shows the description of
// the square next to it.
const picked = ref<string | null>(null);
function describe(e: MouseEvent) {
    picked.value = null;
    if (lastPointerType() === 'mouse') return;
    const r = el.value!.getBoundingClientRect();
    const scale = r.width / G.value.W;
    const x = (e.clientX - r.left) / scale, y = (e.clientY - r.top) / scale;
    let near: Node | null = null, best = 20 / scale; // nothing further away than 20px
    for (const n of drawing.value.nodes) {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < best) { best = d; near = n; }
    }
    if (!near) return;
    picked.value = near.key;
    showTip(near.tip, {
        left: r.left + (near.x - near.w / 2) * scale, top: r.top + (near.y - near.h / 2) * scale,
        width: near.w * scale, height: near.h * scale,
    }, near.key);
}

// Left column: the toy shape, and below it what SLH-DSA-SHA2-128s really has.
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
// On a phone the same labels, in the narrow column: broken into lines of at
// most 9 letters and set from the top of their band.
const SMALL_Y = [22, 66, 140, 166, 252, 278, 346, 372, 430, 458];
const labels = computed(() => LABELS.map((l, n) => {
    if (!G.value.small) return { ...l, y: l.y + 3, lines: [l.t], realY: l.y + 15, realLines: l.real ? [l.real] : [] };
    const lines = l.t.split(' · ').flatMap(part => wrap(part, 9));
    return { ...l, y: SMALL_Y[n], lines, realY: SMALL_Y[n] + lines.length * 12 + 2, realLines: l.real ? wrap(l.real, 9) : [] };
}));
// What stands next to the top root. On a phone it goes under the value.
const compare = computed(() => {
    const text = props.trace.ok ? '= published root' : `≠ published root ${hex(props.publicKey, 2)}`;
    return G.value.small ? balance(text, 16) : [text];
});
</script>

<template>
    <svg ref="el" class="ht" :class="{ hostile, small: G.small }" :viewBox="`0 0 ${G.W} ${G.H}`" role="img" data-tap-title-off
        @mousemove="onMove" @mouseleave="onLeave" @click="onTap"
        aria-label="The highlighted path starts at the selected FORS key. Its public key is signed by a bottom WOTS+ key. At each higher layer, a WOTS+ key signs the root below it. The path ends at the published root.">
        <rect v-for="b in G.BANDS" :key="b.id" class="band" :class="{ on: step === b.id }" x="0" :y="b.y0 + 2" :width="G.W" :height="b.y1 - b.y0 - 4" />
        <template v-for="l in labels" :key="l.t + l.y">
            <text class="side" :class="{ dim: l.dim }" :y="l.y">
                <tspan v-for="(line, n) in l.lines" :key="n" x="0" :dy="n ? 12 : 0">{{ line }}</tspan>
            </text>
            <text v-if="l.realLines.length" class="real" :y="l.realY">
                <tspan v-for="(line, n) in l.realLines" :key="n" x="0" :dy="n ? 12 : 0">{{ line }}</tspan>
            </text>
        </template>

        <line v-for="e in drawing.edges" :key="e.key" :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2" :class="e.cls" />
        <line class="signs on" :x1="slotX(forsSlot)" :y1="G.FORS_Y + G.FORS_GAP" :x2="slotX(forsSlot)" :y2="G.MSG_Y - 9" />

        <rect v-for="n in drawing.nodes" :key="n.key" :x="n.x - n.w / 2" :y="n.y - n.h / 2" :width="n.w" :height="n.h" :class="[n.cls, { picked: picked === n.key }]">
            <title>{{ n.tip }}</title>
        </rect>

        <text v-if="G.small" class="val" :y="G.ROWS[2].y[0] - 3">
            <tspan :x="nodeX(2, 0, P.hp, 0) + 12">{{ hex(trace.root, 2) }}</tspan>
            <tspan v-for="(line, n) in compare" :key="n" class="cmp" :x="nodeX(2, 0, P.hp, 0) + 12" dy="12">{{ line }}</tspan>
        </text>
        <text v-else class="val" :x="nodeX(2, 0, P.hp, 0) + 12" :y="G.ROWS[2].y[0] + 4">{{ hex(trace.root, 2) }}
            <tspan class="cmp">{{ compare[0] }}</tspan>
        </text>
        <text class="msg" :x="msgX" :y="G.MSG_Y + 3" text-anchor="middle">your message</text>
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

/* laid out for a phone: one unit is one pixel, so these are real sizes */
.small .side,
.small .real {
    font-size: 11px;
    letter-spacing: 0.02em;
}

.small .real {
    opacity: 0.85;
}

.small .val { font-size: 13px; }
.small .val .cmp { font-size: 11px; }
.small .msg { font-size: 11px; }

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

rect.n:hover,
rect.n.picked {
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
