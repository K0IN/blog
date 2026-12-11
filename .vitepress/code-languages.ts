import type { MarkdownOptions } from 'vitepress';

// Languages for code blocks that the highlighter does not bring along.
// Their colours come from the scopes code-theme.ts already maps.

// A terminal session:
//
//     ```console
//     $ go test ./...
//     ok  example.com/login  0.002s
//
// A line that starts with a prompt is a shell command and gets the shell
// colours, a "\" at its end continues it on the next line. Every other line is
// output and stays plain. (The bundled "console" leaves the command plain.)
const terminal = {
    name: 'terminal',
    aliases: ['console', 'shellsession'],
    scopeName: 'text.terminal',
    embeddedLangs: ['shellscript'],
    repository: {},
    patterns: [
        {
            name: 'meta.command.terminal',
            begin: '^[ \\t]*([$%>❯])[ \\t]+(?=\\S)',
            beginCaptures: { 1: { name: 'comment.prompt.terminal' } },
            end: '(?<!\\\\)\\n',
            patterns: [
                {
                    // The shell grammar starts a statement at the start of a line
                    // or after ; | & ( and so on. Here it starts after the prompt.
                    name: 'meta.statement.shell',
                    begin: '\\G',
                    end: '(?=;|\\||&|\\n|\\)|`|\\{|\\}|[ \\t]*#|\\])(?<!\\\\)',
                    patterns: [{ include: 'source.shell#typical_statements' }],
                },
                { include: 'source.shell' },
            ],
        },
        { match: '^\\s*#.*$', name: 'comment.line.number-sign.terminal' },
        { match: '^.+$', name: 'meta.output.terminal' },
    ],
};

// Gobra, the verifier for Go: a .gobra file, or a .go file whose proof
// annotations sit in "// @" comments.
//
//     ```gobra
//     // @ requires n >= 0
//     func Sqrt(n int) (r int) {
//
// It is Go plus the words of the specification. Go's grammar nests through
// its own rules, so the extra words are injected: that way they also apply
// inside a function body, but never inside a comment or a string.
const word = (words: string) => `(?<![.\\w])(?:${words})(?![\\w])`;
const gobra = {
    name: 'gobra',
    scopeName: 'source.gobra',
    embeddedLangs: ['go'],
    repository: {},
    patterns: [{ include: 'source.go' }],
    injections: {
        'L:source.gobra -comment -string': {
            patterns: [
                // the marker of an annotation: what follows it is code, not a comment
                { match: '//\\s*@(?=\\s|$)|/\\*@|@\\*/', name: 'punctuation.definition.comment.annotation.gobra' },
                {
                    match: `(${word('pred')})\\s+([A-Za-z_]\\w*)`,
                    captures: { 1: { name: 'keyword.other.gobra' }, 2: { name: 'entity.name.function.gobra' } },
                },
                {
                    // contracts and modifiers
                    match: word('requires|ensures|preserves|invariant|decreases|pure|ghost|trusted|opaque|pred|implements'),
                    name: 'keyword.other.gobra',
                },
                {
                    // proof statements and quantifiers
                    match: word('assert|assume|inhale|exhale|refute|fold|unfold|unfolding|forall|exists'),
                    name: 'keyword.other.gobra',
                },
                {
                    // A function without a body, a lemma that is taken as given, ends
                    // with its line. Go's own rule would wait for the "{" of a body
                    // and read the lines in between as part of the signature.
                    begin: '^(func)\\b(?=[^{]*[\\w)\\]*]\\s*(?://.*)?$)',
                    beginCaptures: { 1: { name: 'keyword.function.go' } },
                    end: '(?=//)|$',
                    patterns: [
                        { match: '\\w+(?=\\()', name: 'entity.name.function.go' },
                        {
                            begin: '\\(',
                            beginCaptures: { 0: { name: 'punctuation.definition.begin.bracket.round.go' } },
                            end: '\\)',
                            endCaptures: { 0: { name: 'punctuation.definition.end.bracket.round.go' } },
                            patterns: [{ include: 'source.go#function_param_types' }],
                        },
                        {
                            // a result without parentheses: func f(x int) bool
                            match: '(?<=\\))\\s*([\\w*.\\[\\]]+)\\s*(?=//|$)',
                            captures: {
                                1: {
                                    patterns: [
                                        { include: 'source.go#type-declarations-without-brackets' },
                                        { include: 'source.go#parameter-variable-types' },
                                        { match: '\\w+', name: 'entity.name.type.go' },
                                    ],
                                },
                            },
                        },
                    ],
                },
                // old(x), acc(p), and the ghost collections seq[int], set[int], ...
                { match: `${word('old|acc')}(?=\\s*[(\\[])`, name: 'keyword.other.gobra' },
                { match: `${word('seq|set|mset|dict|option')}(?=\\[)`, name: 'storage.type.gobra' },
            ],
        },
    },
};

export const codeLanguages: NonNullable<MarkdownOptions['shikiSetup']> = async shiki => {
    // the two build on bundled grammars, those have to be there first
    await shiki.loadLanguage('shellscript', 'go');
    await shiki.loadLanguage(terminal, gobra);
};
