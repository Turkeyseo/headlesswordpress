/**
 * Narrows a configured HTML field to something html-react-parser will accept.
 *
 * site-config.json is read at runtime as untyped JSON, so a field the types
 * declare as `string` can arrive as undefined from a hand-edited file, a config
 * written before that field existed, or a restored backup. parse(undefined)
 * throws "First argument must be a string", and because these fields are read
 * during render, that single missing key takes down the whole page -- measured:
 * a homepage with a cta-split section whose content key was absent failed the
 * production build outright, naming neither the section nor the field.
 *
 * An absent field should render as nothing, which is what an operator means by
 * leaving it out, so everything that is not a string becomes the empty string.
 * Note that the manager cannot produce this: every section type it creates is
 * seeded with content, and clearing the textarea gives '' rather than undefined.
 * This guards the file, not the UI.
 */
export function asParsableHtml(value: unknown): string {
    return typeof value === 'string' ? value : '';
}
