import { redirect } from 'next/navigation';
import { getManagerAccess } from '@/lib/auth';
import DashboardClient from './DashboardClient';

export const dynamic = 'force-dynamic';

// Keep the manager out of search results even if robots.txt is ignored.
export const metadata = {
    robots: { index: false, follow: false },
};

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
