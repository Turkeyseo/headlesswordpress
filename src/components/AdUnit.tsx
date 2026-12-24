'use client';

import { useEffect, useRef } from 'react';
import { reservedAdHeight } from '@/lib/ad-size';

interface AdUnitProps {
    slotId: string;
    className?: string;
    config: {
        id: string;
        code: string;
        active: boolean;
        /**
         * The slot's declared size, e.g. "728x90". Used to reserve the right
         * amount of space before the ad fills in; see reservedAdHeight.
         */
        size?: string;
    } | undefined;
}

export default function AdUnit({ slotId, className = '', config }: AdUnitProps) {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!config?.active || !config?.code || !containerRef.current) return;

        const container = containerRef.current;

        // Clear previous content
        container.innerHTML = '';

        // Create a temporary container
        const temp = document.createElement('div');
        temp.innerHTML = config.code;

        // Execute scripts
        Array.from(temp.querySelectorAll('script')).forEach(oldScript => {
            const newScript = document.createElement('script');
            Array.from(oldScript.attributes).forEach(attr => newScript.setAttribute(attr.name, attr.value));
            newScript.appendChild(document.createTextNode(oldScript.innerHTML));
            oldScript.parentNode?.replaceChild(newScript, oldScript);
        });

        // Append processed content
        Array.from(temp.childNodes).forEach(node => container.appendChild(node));

    }, [config?.active, config?.code]);

    if (!config?.active || !config?.code) return null;

    return (
        <div
            className={`ad-unit ad-unit-${slotId} ${className}`}
            ref={containerRef}
            style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                margin: '1.5rem 0',
                // Reserve the slot's own height rather than a flat 90px. The box
                // used to reserve 90px whatever the slot said, so a 300x250 unit
                // pushed everything below it down 160px as it filled: measured at
                // CLS 0.0901 on the homepage and 0.0927 on a post, against 0 with
                // no ads. A "Responsive" slot has no height to reserve, so it
                // keeps the 90px fallback.
                minHeight: `${reservedAdHeight(config.size)}px`,
                overflow: 'hidden'
            }}
        />
    );
}
