/**
 * Path patterns such as `user.password`, `cards[*].number`, `*.ssn` or
 * `**.token`, matched against the paths the walker reports
 * (`user.cards[0].number`).
 *
 * - `name` matches that key; `[0]` that array index; `[*]` any index
 * - `*` matches any one key
 * - `**` matches any number of keys and indexes, including none
 */
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const compile = (pattern: string): RegExp => {
    const tokens = pattern.match(/\*\*|\[\*\]|\[\d+\]|[^.[\]]+/g) ?? [];
    let source = '';
    tokens.forEach((token, index) => {
        const first = index === 0;
        if (token === '**') {
            // any run of segments, then a separator before the next token unless we are at the end
            source += first ? '(?:[^.\\[]+(?:\\.|(?=\\[))|\\[\\d+\\]\\.?)*' : '(?:\\.[^.\\[]+|\\[\\d+\\])*\\.?';
            return;
        }
        const separator = first || source.endsWith('\\.?') || source.endsWith('*') && tokens[index - 1] === '**' ? '' : '\\.';
        if (token === '[*]') {
            source += '\\[\\d+\\]';
        } else if (/^\[\d+\]$/.test(token)) {
            source += escape(token);
        } else if (token === '*') {
            source += `${separator}[^.\\[]+`;
        } else {
            source += `${separator}${escape(token)}`;
        }
    });
    return new RegExp(`^${source}$`);
};

/** Builds a test for a list of path patterns. */
export const pathMatcher = (patterns: string[]): ((path: string) => boolean) => {
    const compiled = patterns.map(compile);
    return (path) => compiled.some((regex) => regex.test(path));
};
