<template>
    <span :title="live ? formattedDate : absoluteDate">{{ live ? timeAgoText : absoluteDate }}</span>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { format } from 'timeago.js';

const props = defineProps({
    date: {
        type: [String, Date],
        required: true
    },
    fallbackText: {
        type: String,
        default: 'Loading...'
    }
});

const formattedDate = computed(() => {
    const date = typeof props.date === 'string' ? new Date(props.date) : props.date;
    return date.toLocaleDateString();
});

const date = computed(() => {
    return typeof props.date === 'string' ? new Date(props.date) : props.date;
});
const timeAgoText = computed(() => {
    try {
        return format(date.value);
    } catch (error) {
        console.error('Failed to format date:', error);
        return props.fallbackText;
    }
});

// "2 days ago" is only true at the moment it is worked out. The pages are
// built once and read for years, so the built page carries the date itself
// (the same text on the build machine and in every browser), and the reader's
// browser turns it into "2 days ago" once the page runs.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const absoluteDate = computed(() => {
    const d = date.value;
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return props.fallbackText;
    return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
});
const live = ref(false);
onMounted(() => { live.value = true; });
</script>
