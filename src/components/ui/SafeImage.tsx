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
        const { width, height, className, style } = rest;
        return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={src}
                alt={alt}
                width={typeof width === 'number' ? width : undefined}
                height={typeof height === 'number' ? height : undefined}
                className={className}
                style={style as React.CSSProperties}
            />
        );
    }

    return <Image src={src} alt={alt} {...rest} />;
}
