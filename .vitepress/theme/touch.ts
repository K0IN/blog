// Touch screens have no hover. This makes the hover-only parts of the site
// reachable with a tap:
//   - anything with a title="" (or an SVG <title>) shows it in a small bubble
//   - a code block shows its copy button, like it does under a mouse
// Mouse users keep the native behaviour, nothing here runs for them.

let pointer = 'mouse';
let bubble: HTMLElement | null = null;
let owner: unknown = null;
/** what the bubble belonged to when the current tap closed it */
let dismissed: unknown = null;

/** 'mouse', 'touch' or 'pen': the kind of pointer that was used last. */
export function lastPointerType(): string {
    return pointer;
}

/** True when a click came from a mouse (which already has hover). */
export function isMouseClick(e: Event): boolean {
    const type = (e as PointerEvent).pointerType;
    // keyboard "clicks" report an empty type, old browsers none at all
    return type === 'mouse' || (type === undefined && pointer === 'mouse');
}

export function hideTip() {
    bubble?.remove();
    bubble = null;
    owner = null;
}

/**
 * Show `text` in a bubble next to `rect` (viewport coordinates). `key` says
 * what the text belongs to: tapping the same thing again closes the bubble.
 */
export function showTip(text: string, rect: { left: number; top: number; width: number; height: number }, key?: unknown) {
    if (typeof document === 'undefined') return;
    const again = key !== undefined && key === dismissed;
    hideTip();
    dismissed = null;
    if (again || !text.trim()) return;

    const el = document.createElement('div');
    el.className = 'tap-title';
    el.setAttribute('role', 'tooltip');
    el.textContent = text;
    document.body.appendChild(el);

    const gap = 8, edge = 8;
    const vw = document.documentElement.clientWidth;
    const w = el.offsetWidth, h = el.offsetHeight;
    const left = Math.min(Math.max(rect.left + rect.width / 2 - w / 2, edge), Math.max(edge, vw - w - edge));
    const above = rect.top - h - gap;
    const top = above >= edge ? above : rect.top + rect.height + gap;
    el.style.left = `${left + window.scrollX}px`;
    el.style.top = `${top + window.scrollY}px`;
    bubble = el;
    owner = key ?? el;
}

const INTERACTIVE = 'a[href], button, input, select, textarea, summary, label';

/** The nearest element that carries a tooltip, and its text. */
function titled(target: Element | null): { el: Element; text: string } | null {
    for (let el = target; el && el !== document.body; el = el.parentElement) {
        if (el.matches(INTERACTIVE) || el.hasAttribute('data-tap-title-off')) return null;
        const attr = el.getAttribute('title');
        if (attr) return { el, text: attr };
        if (el instanceof SVGElement) {
            const child = Array.from(el.children).find(c => c.tagName.toLowerCase() === 'title');
            if (child?.textContent) return { el, text: child.textContent };
        }
    }
    return null;
}

let installed = false;
export function installTouch() {
    if (typeof document === 'undefined' || installed) return;
    installed = true;

    let start: { x: number; y: number; target: EventTarget | null } | null = null;

    document.addEventListener('pointerdown', e => {
        pointer = e.pointerType || 'mouse';
        start = { x: e.clientX, y: e.clientY, target: e.target };
        dismissed = owner;
        hideTip();
    }, true);

    // pointerup rather than click: iOS does not send clicks for plain elements
    document.addEventListener('pointerup', e => {
        const down = start;
        start = null;
        if (e.pointerType === 'mouse' || !down || down.target !== e.target) return;
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) return; // a scroll, not a tap
        const target = e.target instanceof Element ? e.target : null;

        const block = target?.closest('.vp-doc div[class*="language-"]') ?? null;
        document.querySelectorAll('.vp-doc div[class*="language-"].tapped').forEach(b => { if (b !== block) b.classList.remove('tapped'); });
        block?.classList.add('tapped');

        const hit = titled(target);
        if (hit) showTip(hit.text, hit.el.getBoundingClientRect(), hit.el);
        else dismissed = null;
    }, true);

    document.addEventListener('pointercancel', () => { start = null; }, true);
    window.addEventListener('resize', hideTip);
}
