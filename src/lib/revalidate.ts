import { revalidatePath } from 'next/cache';

/**
 * Purge the cached render of a path, or of the whole site when none is given.
 *
 * This deliberately performs no authorisation of its own. It has two callers
 * that authenticate in completely different ways -- a manager session for the
 * dashboard button, a shared secret for the WordPress webhook -- so the check
 * belongs to each entry point rather than in here.
 *
 * Folding the work into the server action instead meant the webhook route
 * inherited the action's session check, which a webhook can never satisfy: a
 * request carrying the correct secret was answered with 500 "Unauthorized".
 *
 * Must be called from a Server Action or a Route Handler; `revalidatePath`
 * is not available elsewhere.
 */
export function revalidateSitePaths(path?: string): { success: boolean; message: string } {
    try {
        if (path) {
            revalidatePath(path);
        } else {
            revalidatePath('/');
            revalidatePath('/[...slug]', 'page');
        }
        return { success: true, message: 'Cache revalidated' };
    } catch (error) {
        return {
            success: false,
            message: error instanceof Error ? error.message : 'Revalidation failed',
        };
    }
}
