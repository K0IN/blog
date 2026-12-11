import type { MarkdownRenderer } from 'vitepress';

// A code block can say which file it shows:
//
//     ```go [bytes/repeat.go]
//
// The path is set as a heading on the block. It is the syntax VitePress
// already has for the tabs of a code group, there the name stays on the tab.
export function codeTitle(md: MarkdownRenderer) {
    const fence = md.renderer.rules.fence!;
    md.renderer.rules.fence = (tokens, idx, ...rest) => {
        // read it first: the VitePress rule called below removes it from the token
        const title = tokens[idx].info.match(/\[(.*)\]/)?.[1].trim();
        const html = fence(tokens, idx, ...rest);
        if (!title || inCodeGroup(tokens, idx)) return html;
        return html.replace(
            /^<div class="(language-[^"]*)">/,
            (_, classes) => `<div class="${classes} has-file"><span class="file" v-pre>${md.utils.escapeHtml(title)}</span>`,
        );
    };
}

function inCodeGroup(tokens: { type: string }[], idx: number) {
    for (let i = idx - 1; i >= 0; i--) {
        if (tokens[i].type === 'container_code-group_close') return false;
        if (tokens[i].type === 'container_code-group_open') return true;
    }
    return false;
}
