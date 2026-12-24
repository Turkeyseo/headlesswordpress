import type { SiteConfig } from './config-types.ts';

/**
 * A site configuration with the secrets removed, safe to hand to a client
 * component.
 *
 * `auth` is typed `never` rather than simply omitted. `Omit<SiteConfig, 'auth'>`
 * would not have helped: a full `SiteConfig` is structurally assignable to it,
 * so `<Header config={config} />` would still typecheck and the next person to
 * add a client component would reintroduce the leak. With `auth?: never` the
 * compiler refuses a config that still carries it, and `toPublicConfig` is the
 * only way to get one.
 */
export type PublicSiteConfig = Omit<SiteConfig, 'auth'> & { auth?: never };

/**
 * Strip everything from a configuration that a browser must never receive.
 *
 * `site-config.json` holds the manager's password hash and the secret used to
 * sign its session tokens. The manager's own path through `getConfig()` in
 * actions.ts has stripped `auth` all along, for exactly that reason -- but the
 * public pages never did: they read the configuration straight from
 * `getSiteConfig()` and passed it whole to `<Header config={config} />`, which
 * is a client component. Next.js serialises a client component's props into the
 * RSC payload embedded in the HTML, so every anonymous visitor to every page
 * received the scrypt hash of the administrator's password, and the session
 * signing secret with it wherever one was set.
 *
 * Measured against a running build before the fix: the hash appeared in the
 * HTML of the homepage, a category page and a post. After: in none of them.
 */
export function toPublicConfig(config: SiteConfig): PublicSiteConfig {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { auth, ...rest } = config;
    return rest;
}

/**
 * Key names that must never appear anywhere in what reaches a browser.
 *
 * Checked recursively by the tests, so a secret added later under a new path --
 * an API token in an integration block, say -- fails the suite rather than
 * quietly shipping in every page.
 */
export const SECRET_KEY_NAMES = ['passwordHash', 'sessionSecret', 'secret', 'apiKey', 'token'];

/** Every path in `value` whose key is one of SECRET_KEY_NAMES. */
export function findSecretKeys(value: unknown, path = ''): string[] {
    if (Array.isArray(value)) {
        return value.flatMap((v, i) => findSecretKeys(v, `${path}[${i}]`));
    }
    if (value !== null && typeof value === 'object') {
        const out: string[] = [];
        for (const [k, v] of Object.entries(value)) {
            const here = path ? `${path}.${k}` : k;
            if (SECRET_KEY_NAMES.includes(k)) out.push(here);
            out.push(...findSecretKeys(v, here));
        }
        return out;
    }
    return [];
}
