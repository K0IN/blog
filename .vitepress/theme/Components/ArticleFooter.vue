<script setup lang="ts">
import { useData, useRoute } from 'vitepress';
import { computed } from 'vue';
import { data as posts } from '../posts.data.ts';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { withBase } from '../../build-context.ts';

const base = useData().site.value.base;

const route = useRoute();

function findCurrentIndex() {
    return posts.findIndex((p) => p.url === route.path);
}



// Navigation posts
const nextPost = computed(() => posts[findCurrentIndex() - 1]);
const prevPost = computed(() => posts[findCurrentIndex() + 1]);
</script>

<template>
    <footer class="blog-footer">
        <!-- Next/Previous Post Navigation -->
        <div v-if="prevPost" class="prev">
            <a :href="withBase(prevPost.url, base)" class="blog-nav-link">
                <FontAwesomeIcon :icon="faArrowLeft" />
                <span class="blog-nav-title">{{ prevPost.frontmatter.title }}</span>
            </a>
        </div>

        <div v-if="nextPost" class="next">
            <a :href="withBase(nextPost.url, base)" class="blog-nav-link">
                <span class="blog-nav-title">{{ nextPost.frontmatter.title }}</span>
                <FontAwesomeIcon :icon="faArrowRight" />
            </a>
        </div>
    </footer>
</template>

<style scoped>
.blog-footer {
    width: min(100%, var(--blog-content-max-width));
    margin: 0 auto;
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
}

.blog-nav-link {
    display: flex;
    gap: var(--blog-space-small);
    align-items: center;
}

/* On a phone two titles side by side leave four words per line. Give each
   its own line: the older post on the left, the newer one on the right. */
@media (max-width: 768px) {
    .blog-footer {
        flex-direction: column;
        align-items: stretch;
        gap: var(--blog-space-small);
    }

    .blog-nav-link {
        gap: var(--blog-space-regular);
        padding: 0.6rem 0;
        line-height: 1.4;
    }

    .next .blog-nav-link {
        justify-content: flex-end;
        text-align: right;
    }
}
</style>