'use client';

import Image, { ImageProps } from 'next/image';
import { isOptimizableSrc } from '@/lib/image-src';
import {
    buildOptimizableImageHosts,
    hostOf,
    isOptimizableImageHost,
} from '@/lib/image-hosts';
import { useImageHosts } from './ImageHostsProvider';

interface SafeImageProps extends Omit<ImageProps, 'src'> {
    src: string;
    /**
     * Fallback source for the host list when no `ImageHostsProvider` is above
     * this image: the attached WordPress URL from the config the caller holds.
     */
    wordpressUrl?: string;
}

/**
 * `next/image` that cannot take the page down with it.
 *
 * The optimizer THROWS — during render — both on a src it cannot parse and on a
 * host missing from `images.remotePatterns`. Site settings such as the logo and
 * the homepage section images are URLs someone types into the manager, and they
 * are rendered on every page, so one URL pointing at an unlisted host returned
 * HTTP 500 for the entire site rather than showing a broken image.
 *
 * Anything the optimizer would reject renders as a plain `<img>` instead.
 */
export default function SafeImage({ src, wordpressUrl, alt, ...rest }: SafeImageProps) {
    const published = useImageHosts();
    const hosts = published ?? buildOptimizableImageHosts(hostOf(wordpressUrl || ''));

    const host = hostOf(src);
    const optimizable =
        isOptimizableSrc(src) &&
        // A root-relative src is same-origin, so there is no host to check.
        (host === null || isOptimizableImageHost(host, hosts));

    if (!optimizable) {
        const { width, height, className, style, fill, loading, sizes } = rest;

        // `fill` images are laid out by the optimizer, which stretches them to
        // the positioned ancestor. A bare <img> would fall back to its
        // intrinsic size and break the layout -- the post hero and the card
        // thumbnails all use `fill` -- so reproduce what next/image applies.
        const fillStyle: React.CSSProperties = fill
            ? { position: 'absolute', inset: 0, width: '100%', height: '100%' }
            : {};

        return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={src}
                alt={alt}
                width={!fill && typeof width === 'number' ? width : undefined}
                height={!fill && typeof height === 'number' ? height : undefined}
                sizes={sizes}
                // `priority` has no <img> equivalent, but its opposite does:
                // never lazy-load an image the caller marked as priority.
                loading={loading ?? (rest.priority ? 'eager' : undefined)}
                className={className}
                style={{ ...fillStyle, ...(style as React.CSSProperties) }}
            />
        );
    }

    return <Image src={src} alt={alt} {...rest} />;
}
