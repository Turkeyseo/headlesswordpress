'use client';

import { createContext, useContext } from 'react';

/**
 * The image hosts the optimizer accepts, published once from the root layout.
 *
 * The list is derived on the server (it reads the environment and the runtime
 * config from disk), while the components that need it — the header logo, the
 * homepage sections — are client components several levels down. A context
 * avoids threading the same value through every section renderer, and means a
 * `SafeImage` added later is covered without touching its callers.
 */
const ImageHostsContext = createContext<string[] | null>(null);

export function useImageHosts(): string[] | null {
    return useContext(ImageHostsContext);
}

export default function ImageHostsProvider({
    hosts,
    children,
}: {
    hosts: string[];
    children: React.ReactNode;
}) {
    return <ImageHostsContext.Provider value={hosts}>{children}</ImageHostsContext.Provider>;
}
