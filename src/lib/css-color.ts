/**
 * Validation for colour values that are interpolated into a stylesheet.
 *
 * `ThemeInjector` renders the site's palette as custom properties inside a
 * `<style>` element, which means every value is written into CSS verbatim. With
 * no validation, a value of
 *
 *     red; } </style><script>...</script><style> .x {
 *
 * closes the style element and opens a script element, and the browser runs it.
 * That is not theoretical: with such a value in `site-config.json`, the script
 * executed on the homepage of a production build -- confirmed by reading the
 * flag it set back out of `window`, and the injected `<script>` was in the DOM.
 *
 * The palette is written by an authenticated manager, and an administrator can
 * already inject code deliberately through the code-injection feature, so this
 * is not an escalation of what an admin may do. It matters because it turns
 * every OTHER way a value can arrive -- an imported theme, a restored backup, a
 * stolen session, a future settings path that forgets to check -- into script
 * that runs for every visitor, and keeps running until someone edits the
 * config. Validating at the point of rendering covers all of those at once,
 * whoever wrote the file.
 *
 * Deliberately strict: a value that is not recognisably a colour is dropped
 * rather than repaired, and the custom property is simply omitted so the
 * stylesheet's own default applies.
 */

/** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`. */
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * `rgb()`, `rgba()`, `hsl()`, `hsla()`, `oklch()`, `lab()` and friends, with
 * only numbers, percentages, separators and the `/` of the modern syntax
 * inside. No `url(`, no nested functions, no escapes, no semicolons.
 */
const COLOR_FUNCTION = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*[0-9a-z%.,\s/+-]*\)$/i;

/**
 * The CSS-wide keywords and the named colours worth supporting. The full CSS
 * named-colour list is 148 entries; this covers the ones a theme realistically
 * uses and anything else can be written as hex.
 */
const KEYWORDS = new Set([
    'transparent',
    'currentcolor',
    'inherit',
    'initial',
    'unset',
    'revert',
    'black',
    'white',
    'red',
    'green',
    'blue',
    'yellow',
    'orange',
    'purple',
    'pink',
    'brown',
    'grey',
    'gray',
    'silver',
    'gold',
    'navy',
    'teal',
    'olive',
    'maroon',
    'lime',
    'aqua',
    'cyan',
    'magenta',
    'fuchsia',
    'beige',
    'ivory',
    'khaki',
    'coral',
    'salmon',
    'crimson',
    'indigo',
    'violet',
    'turquoise',
    'tomato',
    'orchid',
    'plum',
    'tan',
    'wheat',
    'azure',
    'lavender',
    'linen',
    'mintcream',
    'seashell',
    'snow',
    'whitesmoke',
    'gainsboro',
    'slategray',
    'slategrey',
    'darkgray',
    'darkgrey',
    'lightgray',
    'lightgrey',
    'dimgray',
    'dimgrey',
]);

/**
 * The value if it is safe to write into a stylesheet, otherwise null.
 *
 * Length is capped because a colour has no reason to be long, and a cap keeps
 * any future pattern change from having to reason about pathological input.
 */
export function safeCssColor(value: unknown): string | null {
    if (typeof value !== 'string') return null;

    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 64) return null;

    // Nothing that could end a declaration, a rule, a comment or the element
    // itself belongs in a colour, whatever the patterns below would make of it.
    if (/[;{}<>\\"'()]/.test(trimmed.replace(/\((?:[^()]*)\)/g, ''))) return null;
    if (trimmed.includes('/*') || trimmed.includes('*/')) return null;

    if (HEX.test(trimmed)) return trimmed;
    if (COLOR_FUNCTION.test(trimmed)) return trimmed;
    if (KEYWORDS.has(trimmed.toLowerCase())) return trimmed;

    return null;
}

/**
 * A `--name: value;` declaration, or an empty string when the value is not a
 * usable colour -- which leaves the stylesheet's own default in place.
 */
export function cssColorDeclaration(name: string, value: unknown): string {
    const safe = safeCssColor(value);
    return safe === null ? '' : `--${name}: ${safe};`;
}
