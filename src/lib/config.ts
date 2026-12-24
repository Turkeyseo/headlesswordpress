// Server-only config utilities
// This file should only be imported in server components or API routes

import fs from 'fs';
import { writeFileAtomicSync } from './atomic-write.ts';
import path from 'path';

// Re-export types from config-types (safe for both client and server)
export * from './config-types.ts';
export type { SiteConfig, MenuItem, HomepageSection, SectionType } from './config-types.ts';

import type { SiteConfig, MenuItem } from './config-types.ts';

const CONFIG_PATH = path.join(process.cwd(), 'site-config.json');

const DEFAULT_CONFIG: SiteConfig = {
  wordpressUrl: "",
  installed: false,
  colors: {
    background: "#ffffff",
    foreground: "#0a0a0a",
    primary: "#0a0a0a",
    primaryForeground: "#fafafa",
    secondary: "#f4f4f5",
    secondaryForeground: "#18181b",
    // indigo-600, not indigo-500 (#6366f1): white text on #6366f1 measures
    // 4.47:1, just under the 4.5:1 WCAG AA needs, which made the category
    // chips on post cards fail an accessibility audit.
    accent: "#4f46e5",
    accentForeground: "#ffffff",
    muted: "#f4f4f5",
    border: "#e4e4e7",
    card: "#ffffff",
  },
  siteName: "My Headless WP",
  logoUrl: "",
  homeTemplate: "grid",
  homeCategory: 0,
  homepageSections: [],
  menus: { primary: [], footer: [] },
  language: "en",
  topBar: {
    // Enabled, but with nothing to announce, so the bar renders only once the
    // operator writes something. It used to ship reading "New features
    // available! Explore now." on every site built with this project, which is
    // not an announcement anyone made.
    enabled: true,
    statusText: "",
    statusLinkText: "",
    statusLinkUrl: "",
  },
  headerCta: {
    // No URL until the operator sets one. /contact does not exist on a fresh
    // install, so the homepage's primary button was a link to a 404.
    text: "Get Started",
    url: "",
  },
  // Empty on purpose. These used to default to https://twitter.com,
  // https://facebook.com and https://instagram.com, which are not anyone's
  // profile: the header linked a new site's visitors to the bare sites, and
  // buildOrganizationSchema published them as the organisation's `sameAs`,
  // telling Google the brand is also those three domains.
  socialLinks: [],
  seo: {
    homepageTitle: '',
    homepageDescription: '',
    categoryBase: 'category',
    tagBase: 'tag'
  },
  postSettings: {
    relatedPosts: {
      enabled: true,
      title: "Related Posts",
      count: 3
    }
  },
};

/** Plain JSON object (not an array, not null) – safe to merge recursively. */
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Recursively merge `override` onto `base` without mutating either argument.
 *
 * A shallow spread would drop defaults for nested groups: a saved config
 * containing only `{ "colors": { "primary": "#fff" } }` would otherwise wipe
 * every other colour, breaking the theme. Arrays are replaced wholesale, which
 * is what menus and homepage sections want.
 */
/**
 * Keys that must never be written while merging.
 *
 * `JSON.parse` creates a real own property for `__proto__`, and assigning to
 * it with bracket notation retargets the object's prototype rather than
 * storing a value. `constructor` and `prototype` are refused for the same
 * reason: the merged object is config the whole app then reads.
 */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function deepMerge<T>(base: T, override: unknown): T {
  if (!isPlainObject(override)) return base;
  if (!isPlainObject(base)) return override as T;

  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (value === undefined) continue;
    const current = result[key];
    result[key] = isPlainObject(value) && isPlainObject(current)
      ? deepMerge(current, value)
      : value;
  }
  return result as T;
}

/**
 * Set when site-config.json exists but could not be parsed -- a half-written or
 * damaged file, as distinct from no file at all. Read it with
 * {@link isConfigUnreadable}; the install flow uses it to refuse rather than
 * offer a fresh setup over an existing site.
 */
let configUnreadable = false;

/** Whether the saved config exists but is unreadable. See {@link configUnreadable}. */
export function isConfigUnreadable(): boolean {
  // getSiteConfig sets the flag, so make sure a read has happened.
  getSiteConfig();
  return configUnreadable;
}

export const getSiteConfig = (): SiteConfig => {
  // Start from a structural clone: the previous implementation assigned
  // DEFAULT_CONFIG by reference and then mutated it, so the first request that
  // set `wordpressUrl` from the environment permanently poisoned the module
  // level defaults for every later request in the same process.
  let config: SiteConfig = structuredClone(DEFAULT_CONFIG);

  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const fileContent = fs.readFileSync(CONFIG_PATH, 'utf-8');
      const parsed: unknown = JSON.parse(fileContent);
      if (!isPlainObject(parsed)) {
        throw new Error('site-config.json must contain a JSON object');
      }
      config = deepMerge(config, parsed);
      // A later read that succeeds clears a failure the operator has since fixed.
      configUnreadable = false;
    } catch (error) {
      console.error('Failed to parse site-config.json:', error);
      // A file that exists but cannot be read is NOT a fresh install.
      //
      // Treating it as one was a takeover route: the defaults carry
      // `installed: false`, so /install served "Set up your site" and anyone who
      // reached the site during that window could complete the wizard and write
      // their own administrator credentials over the real config. Measured by
      // truncating site-config.json: every page answered 200 with the
      // not-installed screen and /install offered the setup form.
      //
      // The flag below lets the installer refuse, while the rest of the app
      // keeps serving the not-configured screen rather than crashing.
      configUnreadable = true;
    }
  }

  // Environment variables win over the saved file. This is what makes
  // read-only deployments (Vercel, containers) work without an install wizard.
  const envUrl = process.env.WORDPRESS_URL || process.env.NEXT_PUBLIC_WORDPRESS_URL;
  if (envUrl) {
    config.wordpressUrl = envUrl;
    // A configured endpoint means the site is usable, so skip the wizard.
    // NOTE: this does NOT imply an admin account exists. Manager access is
    // gated separately in `lib/auth.ts` precisely because of this path.
    config.installed = true;
  }

  return config;
};

/**
 * Merge an update over the stored config.
 *
 * Like `deepMerge`, but an explicitly `undefined` value removes the key rather
 * than being ignored. Callers clear a field by sending `undefined` for it (the
 * manager does exactly this for the analytics id), so the two rules have to
 * coexist: nested objects merge, and an explicit undefined deletes.
 *
 * A plain `{ ...current, ...update }` was wrong for the same reason the read
 * path deep-merges. It replaced a nested object wholesale, so an update
 * carrying `{ uiStrings: { readMore: 'x' } }` dropped every other interface
 * string -- permanently, for the keys that have no entry in DEFAULT_CONFIG to
 * restore them. Nothing in the app sends a partial nested object today, but
 * the signature invites one.
 */
export function mergeUpdate<T>(base: T, update: unknown): T {
  if (!isPlainObject(update)) return base;
  if (!isPlainObject(base)) return update as T;

  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(update)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (value === undefined) {
      delete result[key];
      continue;
    }
    const current = result[key];
    result[key] = isPlainObject(value) && isPlainObject(current)
      ? mergeUpdate(current, value)
      : value;
  }
  return result as T;
}

export const updateSiteConfig = (newConfig: Partial<SiteConfig>): SiteConfig => {
  const currentConfig = getSiteConfig();
  const updatedConfig = mergeUpdate(currentConfig, newConfig);

  try {
    // Atomic: a half-written config is a site that offers its installer again.
    writeFileAtomicSync(CONFIG_PATH, JSON.stringify(updatedConfig, null, 2));
  } catch (error) {
    console.error("Failed to write site-config.json:", error);
    throw new Error("Failed to save configuration");
  }

  return updatedConfig;
};

// Helper to auto-fetch menu if empty
export const getEnhancedSiteConfig = async (): Promise<SiteConfig> => {
  const config = getSiteConfig();

  // If menu is empty, fetch top categories
  if ((!config.menus.primary || config.menus.primary.length === 0) && config.wordpressUrl) {
    try {
      // Dynamic import to avoid circular dep issues if any
      const { getCategories } = await import('@/lib/wordpress');
      const categories = await getCategories(config.wordpressUrl);

      const topCategories = categories
        .filter(c => (c.count || 0) > 0)
        .sort((a, b) => (b.count || 0) - (a.count || 0))
        .slice(0, 5);

      // The base is configurable, and this used to hardcode "category": an
      // operator who renamed it got an automatic menu whose every link went
      // through a redirect, or -- before that redirect existed -- to a
      // duplicate of the archive.
      const categoryBase = config.seo?.categoryBase || 'category';

      const autoMenu: MenuItem[] = topCategories.map(cat => ({
        id: `cat-${cat.databaseId}`,
        label: cat.name,
        url: `/${categoryBase}/${cat.slug}`,
      }));

      return {
        ...config,
        menus: {
          ...config.menus,
          primary: autoMenu,
        },
      };

    } catch (e) {
      console.error('Failed to auto-fetch menu:', e);
    }
  }

  return config;
};
