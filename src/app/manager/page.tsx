import { redirect } from 'next/navigation';
import { getManagerAccess } from '@/lib/auth';
import DashboardClient from './DashboardClient';

export const dynamic = 'force-dynamic';

// Robots metadata for everything under /manager lives in ./layout.tsx, so that
// the login page -- a client component, which cannot export metadata -- is
// covered by the same rule rather than inheriting the site-wide default.

export default async function ManagerPage() {
    const access = await getManagerAccess();

    switch (access) {
        case 'authenticated':
        case 'unconfigured':
            // Either a verified signed session, or a brand new deployment that
            // still has to run the wizard.
            return <DashboardClient />;

        case 'setup-required':
            // The site is serving content but has no admin account, so there is
            // no password to check. Granting access here would leave the
            // manager open to anyone; send the operator to the wizard instead,
            // which is where credentials get created.
            redirect('/install?reason=setup-required');
            break;

        case 'unauthenticated':
        default:
            redirect('/manager/login');
    }
}
