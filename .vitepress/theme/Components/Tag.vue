<script setup lang="ts">
import { VPBadge } from 'vitepress/theme'
import { data as posts } from '../posts.data.ts'
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useData, useRoute } from 'vitepress';
import { withBase } from '../../build-context.ts';
import { isMouseClick } from '../touch';

const route = useRoute();

const base = useData().site.value.base;
const props = defineProps<{
    tag: string;
    type?: 'tip' | 'info' | 'warning' | 'error';
    showRelatedPosts?: boolean;
}>()

const postWithSameTag = computed(() => {
    return posts.filter(post => post.frontmatter.tags && post.frontmatter.tags.includes(props.tag) && withBase(post.url, base) !== route.path);
});

// The list of related posts opens on hover. A finger has no hover, so a tap
// (or Enter) on the tag opens and closes it instead.
const hasList = computed(() => !!props.showRelatedPosts && postWithSameTag.value.length > 0);
const root = ref<HTMLElement | null>(null);
const open = ref(false);
function toggle(e: Event) {
    // a mouse already has hover: only keys and fingers open the list this way
    if (!hasList.value || (e.type === 'click' && isMouseClick(e))) return;
    open.value = !open.value;
}
function closeOutside(e: Event) {
    if (!root.value?.contains(e.target as Node)) open.value = false;
}
function onFocusOut(e: FocusEvent) {
    if (e.relatedTarget && !root.value?.contains(e.relatedTarget as Node)) open.value = false;
}
watch(open, isOpen => {
    if (isOpen) document.addEventListener('pointerdown', closeOutside);
    else document.removeEventListener('pointerdown', closeOutside);
});
watch(() => route.path, () => { open.value = false; });
onBeforeUnmount(() => {
    if (typeof document !== 'undefined') document.removeEventListener('pointerdown', closeOutside);
});
</script>

<template>
    <div ref="root" :class="[$style.tagsContainer, { [$style.open]: open, [$style.hasList]: hasList }]" @focusout="onFocusOut">
        <VPBadge :key="props.tag" :text="props.tag" type="tip" :role="hasList ? 'button' : undefined"
            :tabindex="hasList ? 0 : undefined" :aria-expanded="hasList ? open : undefined" @click="toggle"
            @keydown.enter.prevent="toggle" @keydown.esc="open = false" />
        <div :class="$style.hover" v-if="hasList">
            <span>Posts with this tag:</span>
            <a v-for="post in postWithSameTag" :key="post.url" :href="withBase(post.url, base)">
                {{ post.frontmatter.title }}
            </a>
        </div>
    </div>
</template>

<style module>
.tagsContainer {
    display: flex;
    flex-wrap: wrap;
    gap: var(--blog-space-small);
    margin: 0;
    align-items: center;
    position: relative;
    user-select: none;
}

.tagsContainer :deep(.VPBadge) {
    border: 1px solid var(--blog-color-border);
}

.tagsContainer :deep(.VPBadge) {
    font-size: var(--blog-font-size-xs);
    padding: var(--blog-space-small) var(--blog-space-regular);
    border-radius: var(--blog-radius-regular);
    font-weight: 500;
    opacity: 0.9;
    transition: opacity var(--blog-transition-fast);
    display: inline-flex;
    align-items: center;
}

.tagsContainer :deep(.VPBadge:hover) {
    opacity: 1;
}

.hover {
    position: absolute;
    top: 100%;
    left: 0;
    background-color: var(--bg);
    padding: var(--blog-space-small);
    border-radius: var(--blog-radius-regular);
    display: none;
    z-index: 10;
    width: 250px;
    border: 1px solid var(--blog-color-border);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.hover a {
    display: block;
    padding: var(--blog-space-small);
    text-decoration: underline;
    border-radius: var(--blog-radius-small);
    transition: background-color var(--blog-transition-fast);
}

.hover a:hover {
    background-color: var(--vp-c-default-soft);
}

/* Hover where there is a mouse, .open for taps and the keyboard. */
@media (hover: hover) {

    .tagsContainer:hover .hover,
    .hover:hover {
        display: block;
    }
}

.open .hover {
    display: block;
}

.hasList :global(.VPBadge) {
    cursor: pointer;
}

/* On a phone the list hangs under the whole row of tags, as wide as the
   text column. Hanging under its own tag it would leave the screen. */
@media (max-width: 768px) {
    .tagsContainer {
        position: static;
    }

    .hover {
        left: 0;
        right: 0;
        width: auto;
        margin-top: var(--blog-space-small);
    }

    .hover a {
        padding: 0.65rem var(--blog-space-small);
    }
}

a {
    color: var(--text);
    text-decoration: underline;
}
</style>