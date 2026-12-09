<script setup lang="ts">
import { computed } from 'vue';
import { TOY, layerPosition } from './core';

// The toy hypertree: 3 layers of trees with 4 leaves each, 64 bottom leaves.
const props = defineProps<{
    /** bottom position to highlight, with the route up to the root */
    path?: { idxTree: bigint; idxLeaf: number } | null;
    /** how often each of the 64 bottom leaves was used */
    usage?: number[];
    /** colour the path as the attacker's */
    hostile?: boolean;
}>();

const P = TOY;
const LEAVES = 1 << P.hp;

const layers = computed(() => {
    const out = [];
    for (let j = P.d - 1; j >= 0; j--) {
        const trees = 1 << (P.hp * (P.d - 1 - j));
        const pos = props.path ? layerPosition(P, props.path.idxTree, props.path.idxLeaf, j) : null;
        out.push({ layer: j, trees, pos: pos ? { tree: Number(pos.tree), leaf: pos.leaf } : null });
    }
    return out;
});

function heat(layer: number, tree: number, leaf: number) {
    if (layer !== 0 || !props.usage) return undefined;
    const n = props.usage[tree * LEAVES + leaf];
    if (!n) return undefined;
    const pct = Math.min(85, 18 + n * 14);
    return { background: `color-mix(in srgb, var(--slh-attacker) ${pct}%, transparent)` };
}
</script>

<template>
    <div class="map" :class="{ hostile }">
        <div v-for="l in layers" :key="l.layer" class="layer">
            <div class="name">
                layer {{ l.layer }}
            </div>
            <div class="trees" :class="'n' + l.trees">
                <div v-for="t in l.trees" :key="t" class="tree" :class="{ on: l.pos?.tree === t - 1 }">
                    <span v-for="leaf in LEAVES" :key="leaf" class="leaf"
                        :class="{ on: l.pos?.tree === t - 1 && l.pos?.leaf === leaf - 1 }"
                        :style="heat(l.layer, t - 1, leaf - 1)"></span>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
.map {
    --path: var(--slh-signer);
    display: grid;
    gap: 0.6rem;
}

.map.hostile {
    --path: var(--slh-attacker);
}

.name {
    font-size: var(--blog-font-size-xs);
    color: var(--text-muted);
    margin-bottom: 3px;
}

.trees {
    display: grid;
    gap: 5px;
    justify-content: center;
}

.trees.n1 {
    grid-template-columns: minmax(0, 6rem);
}

.trees.n4 {
    grid-template-columns: repeat(4, minmax(0, 6rem));
}

.trees.n16 {
    grid-template-columns: repeat(16, minmax(0, 1fr));
}

@media (max-width: 640px) {
    .trees.n16 {
        grid-template-columns: repeat(8, minmax(0, 1fr));
    }
}

.tree {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 2px;
    padding: 2px;
    border-radius: 4px;
    border: 1px solid var(--border-color);
    background: var(--bg-light);
}

.tree.on {
    border-color: var(--path);
}

.leaf {
    height: 14px;
    border-radius: 2px;
    background: var(--bg);
}

.leaf.on {
    background: var(--path) !important;
}

.map.hostile .leaf.on {
    outline: 2px solid var(--text);
    outline-offset: 1px;
}

/* flat */
.tree { background: transparent; }
.leaf { background: transparent; border: 1px solid var(--border-color); height: 12px; }
.leaf.on { border-color: var(--path); }
.map.hostile .leaf.on { outline-width: 1px; }
</style>
