import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';

/**
 * The width the drawing gets, in CSS pixels (0 until it is mounted).
 * The SVG figures use it to lay themselves out again for a phone instead of
 * shrinking a desktop sized drawing until nobody can read it.
 */
export function useWidth(el: Ref<Element | null>): Ref<number> {
    const width = ref(0);
    let ro: ResizeObserver | undefined;
    onMounted(() => {
        const box = el.value?.parentElement;
        if (!box) return;
        const read = () => {
            const s = getComputedStyle(box);
            width.value = Math.round(box.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight));
        };
        read();
        ro = new ResizeObserver(read);
        ro.observe(box);
    });
    onBeforeUnmount(() => ro?.disconnect());
    return width;
}

/** Break a label into lines of at most `max` characters, at spaces. */
export function wrap(text: string, max: number): string[] {
    const lines: string[] = [];
    for (const word of text.split(' ')) {
        const last = lines[lines.length - 1];
        if (last !== undefined && (last + ' ' + word).length <= max) lines[lines.length - 1] = last + ' ' + word;
        else lines.push(word);
    }
    return lines;
}

/** Like wrap(), but with lines of about the same length. */
export function balance(text: string, max: number): string[] {
    let best = wrap(text, max);
    for (let m = max - 1; m >= Math.ceil(text.length / best.length); m--) {
        const tighter = wrap(text, m);
        if (tighter.length > best.length) break;
        best = tighter;
    }
    return best;
}

/**
 * Pointing at one thing to light up another. A mouse points by hovering,
 * a finger by tapping: tap again, or anywhere else, to let go.
 */
export function usePoint<T>(same: (a: T, b: T) => boolean) {
    const hot = ref<T | null>(null) as Ref<T | null>;
    const point = (v: T) => ({
        'data-slh-point': '',
        onPointerenter: (e: PointerEvent) => { if (e.pointerType === 'mouse') hot.value = v; },
        onPointerleave: (e: PointerEvent) => { if (e.pointerType === 'mouse') hot.value = null; },
        onClick: () => { hot.value = hot.value !== null && same(hot.value, v) ? null : v; },
    });
    const letGo = (e: Event) => {
        if (!(e.target as Element | null)?.closest?.('[data-slh-point]')) hot.value = null;
    };
    watch(hot, v => {
        if (v !== null) document.addEventListener('pointerdown', letGo);
        else document.removeEventListener('pointerdown', letGo);
    });
    onBeforeUnmount(() => {
        if (typeof document !== 'undefined') document.removeEventListener('pointerdown', letGo);
    });
    return { hot, point };
}
