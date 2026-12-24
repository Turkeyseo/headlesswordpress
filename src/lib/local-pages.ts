import fs from 'fs/promises';
import { writeFileAtomic } from './atomic-write.ts';
import path from 'path';
import type { LocalPage } from './config-types.ts';

const PAGES_FILE = path.join(process.cwd(), 'src/data/pages.json');

/**
 * Read every locally authored page, drafts included.
 *
 * This deliberately lives outside `actions.ts`. Everything exported from that
 * module carries `'use server'`, which makes it a remotely callable endpoint --
 * so exporting an unguarded reader there published every draft to anyone who
 * invoked the action directly. Server-side callers import this instead, and the
 * action that manager screens call applies its own authentication check.
 */
export async function readLocalPages(): Promise<LocalPage[]> {
    try {
        const data = await fs.readFile(PAGES_FILE, 'utf-8');
        const parsed = JSON.parse(data);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

/** Overwrite the stored pages. Callers are responsible for authorising first. */
export async function writeLocalPages(pages: LocalPage[]): Promise<void> {
    // Atomic, for the same reason the config is: a truncated file loses the pages.
    await writeFileAtomic(PAGES_FILE, JSON.stringify(pages, null, 2));
}

/**
 * The pages a visitor may see.
 *
 * A page is withheld only when it is explicitly a draft. Pages written before
 * `status` existed have no such field, and those were visible on the public
 * site already, so treating a missing status as published keeps an upgrade from
 * silently emptying someone's site.
 */
export function publishedOnly(pages: LocalPage[]): LocalPage[] {
    return pages.filter((page) => page.status !== 'draft');
}
