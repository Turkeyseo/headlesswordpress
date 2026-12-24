'use client';

import { ThemeColors } from '@/lib/config-types';
import { cssColorDeclaration } from '@/lib/css-color';

/**
 * Publishes the site's palette as CSS custom properties.
 *
 * Every value here is written into a `<style>` element, so every value is
 * validated first. Interpolated raw, a colour of
 * `red; } </style><script>...</script><style> .x {` closed the element and the
 * browser ran the script -- measured on a production build, flag read back out
 * of `window`. See src/lib/css-color.ts for why that is worth guarding even
 * though only an authenticated manager writes these.
 *
 * A value that is not a usable colour is omitted rather than replaced, so the
 * stylesheet's own default for that property stays in effect.
 */
export default function ThemeInjector({ colors }: { colors?: ThemeColors }) {
    if (!colors) return null;

    const declarations = [
        cssColorDeclaration('background', colors.background),
        cssColorDeclaration('foreground', colors.foreground),
        cssColorDeclaration('primary', colors.primary),
        cssColorDeclaration('primary-foreground', colors.primaryForeground),
        cssColorDeclaration('secondary', colors.secondary),
        cssColorDeclaration('secondary-foreground', colors.secondaryForeground),
        cssColorDeclaration('accent', colors.accent),
        cssColorDeclaration('accent-foreground', colors.accentForeground),
        cssColorDeclaration('muted', colors.muted),
        cssColorDeclaration('border', colors.border),
        cssColorDeclaration('card', colors.card),
        cssColorDeclaration('card-foreground', colors.foreground),
        cssColorDeclaration('muted-foreground', colors.secondaryForeground),
    ].filter(Boolean);

    if (declarations.length === 0) return null;

    const cssVariables = `:root{${declarations.join('')}}`;

    return <style dangerouslySetInnerHTML={{ __html: cssVariables }} />;
}
