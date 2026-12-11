// Syntax colours for code blocks: the palette of the SLH-DSA figures. Grey
// for the text and four colours that only mark what a word is. The colours
// are CSS variables (see theme/Components/Content/vp-styles.css), so one
// theme serves the dark and the light page.
const v = (name: string) => `var(--blog-code-${name})`;

export const codeTheme = {
    name: 'blog',
    type: 'dark' as const,
    colors: {
        'editor.foreground': v('text'),
        'editor.background': v('bg'),
    },
    tokenColors: [
        {
            // names, operators and brackets stay plain text
            scope: [
                'variable',
                'meta.embedded',
                'meta.template.expression',
                'keyword.operator',
                'punctuation',
                'meta.brace',
                'storage.type.function.arrow',
            ],
            settings: { foreground: v('text') },
        },
        {
            scope: ['comment', 'punctuation.definition.comment', 'string.comment', 'string.quoted.docstring'],
            settings: { foreground: v('comment') },
        },
        {
            // the words of the language itself
            scope: [
                'keyword',
                'storage',
                'storage.type',
                'storage.modifier',
                'variable.language',
                'support.type.primitive',
                'support.type.builtin',
                'entity.name.tag',
                'keyword.operator.new',
                'keyword.operator.delete',
                'keyword.operator.expression',
                'keyword.operator.wordlike',
                'keyword.operator.logical.python',
                'keyword.operator.sizeof',
                'keyword.operator.cast',
                'punctuation.definition.template-expression',
                'punctuation.section.embedded',
                'punctuation.definition.heading',
                'punctuation.definition.list.begin',
            ],
            settings: { foreground: v('keyword') },
        },
        {
            // things that have a name: functions, commands, types
            scope: [
                'entity.name.function',
                'entity.name.command',
                'support.function',
                'meta.function-call.generic',
                'entity.name.type',
                'entity.name.class',
                'entity.name.namespace',
                'entity.other.inherited-class',
                'entity.other.attribute-name',
                'support.class',
                'support.type',
                'markup.heading',
                'entity.name.section',
            ],
            settings: { foreground: v('function') },
        },
        {
            scope: [
                'string',
                'punctuation.definition.string',
                'string.regexp',
                'markup.inline.raw',
                'markup.fenced_code',
                'markup.inserted',
                'punctuation.definition.inserted',
            ],
            settings: { foreground: v('string') },
        },
        {
            // literal values
            scope: [
                'constant',
                'constant.numeric',
                'constant.language',
                'constant.character',
                'constant.other',
                'variable.other.enummember',
                'support.constant',
                'keyword.other.unit',
                'markup.deleted',
                'punctuation.definition.deleted',
                'invalid',
            ],
            settings: { foreground: v('number') },
        },
        { scope: ['markup.underline.link', 'string.other.link'], settings: { foreground: v('keyword'), fontStyle: 'underline' } },
        { scope: ['markup.bold', 'strong'], settings: { fontStyle: 'bold' } },
        { scope: ['markup.italic', 'emphasis'], settings: { fontStyle: 'italic' } },
    ],
};
