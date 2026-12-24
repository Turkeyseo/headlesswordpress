/**
 * Bounds on what a contact form submission may relay to WordPress.
 *
 * `submitCF7Action` is a server action, so any anonymous visitor can invoke it,
 * and it forwards the whole FormData to the operator's WordPress untouched.
 * Measured against a mock that logs what it receives: a submission carrying one
 * 2 MiB field and 200 invented fields was relayed in full -- 2,136,713 bytes --
 * and reported success. Neither the action nor `submitContactForm7` bounded it.
 *
 * That makes the site a relay for pushing arbitrary volume at the operator's own
 * WordPress, repeatedly, from an endpoint that needs no credentials.
 *
 * What is deliberately NOT checked here: field names and their meaning. A
 * Contact Form 7 form is defined by the operator in WordPress, so this code
 * cannot know which fields are legitimate, and Contact Form 7's own validation
 * already answers that question properly -- its messages and `invalid_fields`
 * come back through the normal return path. Size and count are the parts that
 * can be bounded without guessing at someone else's form.
 */

/**
 * Total submission size. Contact Form 7 defaults to 1 MB per uploaded file, and
 * WordPress installs commonly allow a few MB, so this leaves room for a form
 * with an attachment while still being a bound.
 */
export const MAX_FORM_BYTES = 10 * 1024 * 1024;

/** A large real form has perhaps thirty fields, counting hidden ones. */
export const MAX_FORM_FIELDS = 100;

/** A long message runs to a few kilobytes; a hundred of those is plenty. */
export const MAX_FIELD_BYTES = 100 * 1024;

export type FormLimitResult = { ok: true } | { ok: false; message: string };

/**
 * An entry's contribution to the payload: its name, plus its value.
 *
 * A File is measured by `size` rather than read, because reading it to measure
 * it would defeat the point of having a limit.
 */
function entryBytes(name: string, value: unknown): number {
    const nameBytes = Buffer.byteLength(name, 'utf-8');
    if (value && typeof value === 'object' && typeof (value as File).size === 'number') {
        return nameBytes + (value as File).size;
    }
    return nameBytes + Buffer.byteLength(String(value), 'utf-8');
}

/** Is this entry a file rather than a text value? */
function isFileEntry(value: unknown): boolean {
    return !!value && typeof value === 'object' && typeof (value as File).size === 'number';
}

/**
 * Check a submission before it is forwarded.
 *
 * Returns a message meant to be shown to the visitor: it says which limit was
 * reached, without naming the form's internals.
 */
export function checkFormDataLimits(formData: {
    entries(): IterableIterator<[string, unknown]>;
}): FormLimitResult {
    let total = 0;
    let fields = 0;

    for (const [name, value] of formData.entries()) {
        fields += 1;
        if (fields > MAX_FORM_FIELDS) {
            return {
                ok: false,
                message: `This form sent more than ${MAX_FORM_FIELDS} fields, which is more than a contact form should have.`,
            };
        }

        // Text values get their own ceiling. Files do not: an attachment is
        // meant to be large, and the total below is what bounds it.
        if (!isFileEntry(value)) {
            const valueBytes = Buffer.byteLength(String(value), 'utf-8');
            if (valueBytes > MAX_FIELD_BYTES) {
                return {
                    ok: false,
                    message: `One of the fields is longer than ${Math.round(MAX_FIELD_BYTES / 1024)} KB. Please shorten it.`,
                };
            }
        }

        total += entryBytes(name, value);
        if (total > MAX_FORM_BYTES) {
            return {
                ok: false,
                message: `This submission is larger than ${Math.round(MAX_FORM_BYTES / (1024 * 1024))} MB and was not sent.`,
            };
        }
    }

    return { ok: true };
}
