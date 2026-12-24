'use client';

import Link from 'next/link';
import SafeImage from '@/components/ui/SafeImage';
import ContactForm7 from '@/components/ui/ContactForm7';
import { UI_STRING_DEFAULTS, type UiStrings } from '@/lib/ui-strings';
import parse from 'html-react-parser';
import {
    HomepageSection,
    CategoryTabsSection,
    HeroSection,
    HeroVideoSection,
    HeroSliderSection,
    CtaSplitSection,
    CtaNewsletterSection,
    FeaturesIconsSection,
    StatsSection,
    LogosSection,
    FaqSection,
    PricingSection,
    TeamSection,
    ContactSection,
    DividerSection,
    SpacerSection,
    ImageGallerySection,
    PostsSection,
    ImageTextSection,
    HtmlBlockSection,
    CtaSection,
    FeaturesSection,
    TestimonialsSection,
    RichTextSection,
    VideoSection,
    asArray,
} from '@/lib/config-types';
import { WPPost, WPCategory } from '@/lib/wordpress';
import { useId, useState, useEffect } from 'react';
import PostGrid from '@/components/ui/PostGrid';
import styles from './SectionRenderer.module.css';
import {
    Check, Plus, Minus, Mail, Phone, MapPin, Play,
    Zap, Shield, Smartphone, Globe, Lock, Server, Database, Cloud, Cpu,
    Code, Terminal, Layout, Activity, TrendingUp, BarChart, PieChart,
    Users, User, Rocket, Target, Award
} from 'lucide-react';
import { parseVideoEmbed, isPlayableMediaUrl } from '@/lib/video-embed';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';
import { asParsableHtml } from '@/lib/parsable-html';
import { readNewsletterAction } from '@/lib/newsletter-action';

const iconMap: Record<string, React.ElementType> = {
    Zap, Shield, Smartphone, Globe, Lock, Server, Database, Cloud, Cpu,
    Code, Terminal, Layout, Activity, TrendingUp, BarChart, PieChart,
    Users, User, Rocket, Target, Award, Check, Mail, Phone, MapPin, Play
};

interface SectionRendererProps {
    section: HomepageSection;
    posts?: WPPost[];
    categories?: WPCategory[];
    /** Interface strings, so an empty category reads in the site's language. */
    strings?: Pick<UiStrings, 'noPostsInCategory' | 'readingTime' | 'readStory'>;
    /**
     * Whether this section owns the page's single `<h1>`.
     *
     * Every hero type used to render one unconditionally, and the slider rendered
     * one per slide -- all of them in the document at once, since inactive slides
     * are hidden with CSS rather than removed. A homepage with a hero and a
     * three-slide slider served four `<h1>` elements. The caller decides which
     * section gets it; the rest render `<h2>` with the same styling.
     */
    ownsPageHeading?: boolean;
}

export default function SectionRenderer({ section, posts = [], categories = [], strings, ownsPageHeading = false }: SectionRendererProps) {

    switch (section.type) {
        case 'hero':
            return <HeroRenderer section={section} ownsPageHeading={ownsPageHeading} />;
        case 'posts-grid':
        case 'posts-list':
        case 'posts-magazine':
        case 'posts-carousel':
        case 'posts-masonry':
        case 'posts-cards':
        case 'posts-minimal':
        case 'posts-overlay':
            return <PostsRenderer section={section} posts={posts} strings={strings} />;
        case 'image-text':
            return <ImageTextRenderer section={section} />;
        case 'html-block':
            return <HtmlBlockRenderer section={section} />;
        case 'cta':
            return <CtaRenderer section={section} />;
        case 'features':
            return <FeaturesRenderer section={section} />;
        case 'testimonials':
            return <TestimonialsRenderer section={section} />;
        case 'category-tabs':
            return <CategoryTabsRenderer section={section} posts={posts} categories={categories} strings={strings} />;
        case 'hero-video': return <HeroVideoRenderer section={section} ownsPageHeading={ownsPageHeading} />;
        case 'hero-slider': return <HeroSliderRenderer section={section} ownsPageHeading={ownsPageHeading} />;
        case 'cta-split': return <CtaSplitRenderer section={section} />;
        case 'cta-newsletter': return <CtaNewsletterRenderer section={section} />;
        case 'features-icons': return <FeaturesIconsRenderer section={section} />;
        case 'stats': return <StatsRenderer section={section} />;
        case 'logos': return <LogosRenderer section={section} />;
        case 'faq': return <FaqRenderer section={section} />;
        case 'pricing': return <PricingRenderer section={section} />;
        case 'team': return <TeamRenderer section={section} />;
        case 'contact': return <ContactRenderer section={section} />;
        case 'divider': return <DividerRenderer section={section} />;
        case 'spacer': return <SpacerRenderer section={section} />;
        case 'image-gallery': return <ImageGalleryRenderer section={section} />;
        case 'rich-text': return <RichTextRenderer section={section} />;
        case 'video': return <VideoRenderer section={section} />;
        default:
            return null;
    }
}

// Hero Section
function HeroRenderer({ section, ownsPageHeading = false }: { section: HeroSection; ownsPageHeading?: boolean }) {
    // Same class either way: the level changes, the look does not.
    const HeroHeading = ownsPageHeading ? 'h1' : 'h2';
    // Centre is what the editor offers first, and what the CSS falls back to.
    const alignment = section.alignment ?? 'center';
    return (
        <section
            className={styles.heroSection}
            style={section.backgroundImage ? { backgroundImage: `url(${section.backgroundImage})` } : {}}
        >
            <div className={styles.heroOverlay} />
            <div className={`${styles.heroContent} ${styles[`align${alignment.charAt(0).toUpperCase() + alignment.slice(1)}`]}`}>
                <HeroHeading className={styles.heroTitle}>{section.title}</HeroHeading>
                {section.subtitle && (
                    <p className={styles.heroSubtitle}>{section.subtitle}</p>
                )}
                {section.buttonText && section.buttonUrl && (
                    <Link href={section.buttonUrl} className={styles.heroButton}>
                        {section.buttonText}
                    </Link>
                )}
            </div>
        </section>
    );
}

// Posts Section
function PostsRenderer({ section, posts, strings }: { section: PostsSection; posts: WPPost[]; strings?: Pick<UiStrings, 'readingTime' | 'readStory'> }) {
    const getLayout = () => {
        switch (section.type) {
            case 'posts-list': return 'list';
            case 'posts-magazine': return 'magazine';
            case 'posts-carousel': return 'carousel';
            case 'posts-masonry': return 'masonry';
            case 'posts-cards': return 'cards';
            case 'posts-overlay': return 'overlay';
            case 'posts-minimal': return 'minimal';
            default: return 'grid';
        }
    };
    const layout = getLayout();

    return (
        <section className={styles.postsSection}>
            <div className={styles.container}>
                {section.title && (
                    <div className={styles.sectionHeader}>
                        <h2 className={styles.sectionTitle}>{section.title}</h2>
                        {section.showViewAll && (
                            <Link href={section.categoryId ? `/category/${section.categoryId}` : '/'} className={styles.viewAllLink}>
                                View All →
                            </Link>
                        )}
                    </div>
                )}
                <PostGrid posts={posts.slice(0, section.postCount)} layout={layout} readingTimeLabel={strings?.readingTime ?? UI_STRING_DEFAULTS.readingTime} readStoryLabel={strings?.readStory ?? UI_STRING_DEFAULTS.readStory} />
            </div>
        </section>
    );
}

// Image + Text Section
function ImageTextRenderer({ section }: { section: ImageTextSection }) {
    return (
        <section className={styles.imageTextSection}>
            <div className={styles.container}>
                <div className={`${styles.imageTextGrid} ${section.imagePosition === 'left' ? styles.imageLeft : styles.imageRight}`}>
                    <div className={styles.imageTextImage}>
                        {section.imageUrl ? (
                            <SafeImage
                                src={section.imageUrl}
                                alt={section.title}
                                width={600}
                                height={400}
                                className={styles.image}
                            />
                        ) : (
                            <div className={styles.imagePlaceholder}>
                                <span>Add an image</span>
                            </div>
                        )}
                    </div>
                    <div>
                        <h2 className={styles.imageTextTitle}>{section.title}</h2>
                        <div className={styles.imageTextBody}>
                            {parse(asParsableHtml(section.content))}
                        </div>
                        {section.buttonText && section.buttonUrl && (
                            <Link href={section.buttonUrl} className={styles.imageTextButton}>
                                {section.buttonText}
                            </Link>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}

// HTML Block Section
function HtmlBlockRenderer({ section }: { section: HtmlBlockSection }) {
    return (
        <section className={`${styles.htmlBlockSection} ${section.fullWidth ? styles.fullWidth : ''}`}>
            {!section.fullWidth && <div className={styles.container}>
                {section.title && <h2 className={styles.sectionTitle}>{section.title}</h2>}
                <div className={styles.htmlContent}>
                    {parse(asParsableHtml(section.content))}
                </div>
            </div>}
            {section.fullWidth && (
                <div className={styles.htmlContent}>
                    {parse(asParsableHtml(section.content))}
                </div>
            )}
        </section>
    );
}

// CTA Section
function CtaRenderer({ section }: { section: CtaSection }) {
    return (
        <section
            className={styles.ctaSection}
            style={{ backgroundColor: section.backgroundColor || '#0070f3' }}
        >
            <div className={styles.container}>
                <div className={styles.ctaContent}>
                    <h2 className={styles.ctaTitle}>{section.title}</h2>
                    {section.subtitle && (
                        <p className={styles.ctaSubtitle}>{section.subtitle}</p>
                    )}
                    {/* Guarded like every other button in this file. Next's Link
                        throws on an undefined href, and the message it produces
                        names neither this section nor the field, so a config
                        missing one key took the whole page down with it. */}
                    {section.buttonText && section.buttonUrl && (
                        <Link href={section.buttonUrl} className={styles.ctaButton}>
                            {section.buttonText}
                        </Link>
                    )}
                </div>
            </div>
        </section>
    );
}

// Features Section
function FeaturesRenderer({ section }: { section: FeaturesSection }) {
    return (
        <section className={styles.featuresSection}>
            <div className={styles.container}>
                <div className={styles.featuresHeader}>
                    <h2 className={styles.sectionTitle}>{section.title}</h2>
                    {section.subtitle && (
                        <p className={styles.featuresSubtitle}>{section.subtitle}</p>
                    )}
                </div>
                <div className={styles.featuresGrid}>
                    {asArray(section.features).map((feature, index) => (
                        <div key={index} className={styles.featureCard}>
                            <span className={styles.featureIcon}>{feature.icon}</span>
                            <h3 className={styles.featureTitle}>{feature.title}</h3>
                            <p className={styles.featureDescription}>{feature.description}</p>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

// Testimonials Section
function TestimonialsRenderer({ section }: { section: TestimonialsSection }) {
    return (
        <section className={styles.testimonialsSection}>
            <div className={styles.container}>
                <h2 className={styles.sectionTitle}>{section.title}</h2>
                <div className={styles.testimonialsGrid}>
                    {asArray(section.testimonials).map((testimonial, index) => (
                        <div key={index} className={styles.testimonialCard}>
                            <blockquote className={styles.testimonialQuote}>
                                &ldquo;{testimonial.quote}&rdquo;
                            </blockquote>
                            <div className={styles.testimonialAuthor}>
                                {testimonial.avatar && (
                                    <SafeImage
                                        src={testimonial.avatar}
                                        alt={testimonial.author}
                                        width={48}
                                        height={48}
                                        className={styles.testimonialAvatar}
                                    />
                                )}
                                <div>
                                    <div className={styles.testimonialName}>{testimonial.author}</div>
                                    {testimonial.role && (
                                        <div className={styles.testimonialRole}>{testimonial.role}</div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

// Category Tabs Section
function CategoryTabsRenderer({ section, posts, categories, strings }: { section: CategoryTabsSection; posts: WPPost[]; categories: WPCategory[]; strings?: Pick<UiStrings, 'noPostsInCategory' | 'readingTime' | 'readStory'> }) {
    const [activeTab, setActiveTab] = useState<number>(asArray(section.categories)[0] || 0);

    const activePosts = posts.filter(post =>
        post.categories?.nodes.some(cat => cat.databaseId === activeTab)
    );

    // Get category objects for the tabs
    const sectionCategories = asArray(section.categories)
        .map(id => categories.find(c => c.databaseId === id))
        .filter((c): c is WPCategory => !!c);

    // If no categories found or no categories configured, don't render tabs properly or show empty
    if (sectionCategories.length === 0 && asArray(section.categories).length > 0) {
        // Fallback if categories data isn't available but IDs are
        return null;
    }

    return (
        <section className={styles.categoryTabsSection}>
            <div className={styles.container}>
                <div className={styles.categoryTabsHeader}>
                    <h2 className={styles.sectionTitle}>{section.title}</h2>
                    <div className={styles.tabsContainer}>
                        {sectionCategories.map(category => (
                            <button
                                key={category.id}
                                className={`${styles.tabButton} ${activeTab === category.databaseId ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab(category.databaseId)}
                            >
                                {category.name}
                            </button>
                        ))}
                    </div>
                </div>

                <div className={styles.tabContent}>
                    {activePosts.length > 0 ? (
                        <PostGrid posts={activePosts.slice(0, section.postCount)} layout={section.layout} readingTimeLabel={strings?.readingTime ?? UI_STRING_DEFAULTS.readingTime} readStoryLabel={strings?.readStory ?? UI_STRING_DEFAULTS.readStory} />
                    ) : (
                        <div className={styles.emptyTab}>
                            <p>{strings?.noPostsInCategory ?? UI_STRING_DEFAULTS.noPostsInCategory}</p>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

// Hero With Video Section
function HeroVideoRenderer({ section, ownsPageHeading = false }: { section: HeroVideoSection; ownsPageHeading?: boolean }) {
    // Same class either way: the level changes, the look does not.
    const HeroHeading = ownsPageHeading ? 'h1' : 'h2';
    // Same rule as the slider: a looping background video is motion nobody asked
    // for. Someone whose system requests less of it gets the poster frame
    // instead, and that is the whole of it -- the element carries no controls, so
    // there is no way to start it by hand. Nothing is lost by that: this video is
    // muted, looping decoration behind the hero text, never content, and the
    // poster is the frame the operator chose to represent it.
    const prefersReducedMotion = usePrefersReducedMotion();
    return (
        <section className={styles.heroVideoSection}>
            <div className={styles.videoBackground}>
                {section.videoUrl && (
                    <video autoPlay={!prefersReducedMotion} loop muted playsInline poster={section.posterImage}>
                        <source src={section.videoUrl} type="video/mp4" />
                    </video>
                )}
                <div className={styles.videoOverlay} />
            </div>
            <div className={styles.container}>
                <div className={styles.heroContent}>
                    <HeroHeading className={styles.heroTitle}>{section.title}</HeroHeading>
                    {section.subtitle && <p className={styles.heroSubtitle}>{section.subtitle}</p>}
                    {section.buttonText && section.buttonUrl && (
                        <Link href={section.buttonUrl} className={styles.heroButton}>
                            {section.buttonText}
                        </Link>
                    )}
                </div>
            </div>
        </section>
    );
}

// Hero Slider Section
function HeroSliderRenderer({ section, ownsPageHeading = false }: { section: HeroSliderSection; ownsPageHeading?: boolean }) {
    // Same class either way: the level changes, the look does not.
    const HeroHeading = ownsPageHeading ? 'h1' : 'h2';
    const [currentSlide, setCurrentSlide] = useState(0);
    const slideCount = asArray(section.slides).length;

    // A carousel that advances itself with no way to stop it fails WCAG 2.2.2:
    // anything that moves on its own for more than five seconds needs a pause,
    // stop or hide mechanism. Two were added that cost the operator's design
    // nothing. Someone whose system asks for less motion never gets the movement
    // at all -- they see the first slide and can still reach the rest -- and
    // anyone can hold a slide still by putting the pointer on it or tabbing into
    // it, which is how a reader stops a carousel that is about to move off the
    // sentence they are reading.
    const [paused, setPaused] = useState(false);
    const prefersReducedMotion = usePrefersReducedMotion();

    useEffect(() => {
        if (!section.autoPlay || slideCount === 0) return;
        if (prefersReducedMotion || paused) return;
        const interval = setInterval(() => {
            setCurrentSlide((prev) => (prev + 1) % slideCount);
        }, section.interval || 5000);
        return () => clearInterval(interval);
    }, [section.autoPlay, section.interval, slideCount, prefersReducedMotion, paused]);

    if (slideCount === 0) return null;

    return (
        <section
            className={styles.heroSliderSection}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocusCapture={() => setPaused(true)}
            onBlurCapture={() => setPaused(false)}
        >
            {asArray(section.slides).map((slide, index) => (
                <div
                    key={index}
                    // A slide that is not showing is hidden with opacity alone, which hides
                    // it from the eye and from nobody else: measured before this, the page's
                    // text carried all three slides one after another for a screen reader,
                    // and Tab walked into the buttons of slides that were not on screen, so
                    // focus simply vanished. `inert` takes the slide out of the tab order
                    // and the accessibility tree together, which is the pair of problems.
                    aria-hidden={index !== currentSlide}
                    inert={index !== currentSlide}
                    className={`${styles.heroSlide} ${index === currentSlide ? styles.activeSlide : ''}`}
                    style={slide.backgroundImage ? { backgroundImage: `url(${slide.backgroundImage})` } : {}}
                >
                    <div className={styles.heroOverlay} />
                    <div className={styles.container}>
                        <div className={styles.heroContent}>
                            {index === 0 ? (
                                    <HeroHeading className={styles.heroTitle}>{slide.title}</HeroHeading>
                                ) : (
                                    <h2 className={styles.heroTitle}>{slide.title}</h2>
                                )}
                            {slide.subtitle && <p className={styles.heroSubtitle}>{slide.subtitle}</p>}
                            {slide.buttonText && slide.buttonUrl && (
                                <Link href={slide.buttonUrl} className={styles.heroButton}>
                                    {slide.buttonText}
                                </Link>
                            )}
                        </div>
                    </div>
                </div>
            ))}
            {asArray(section.slides).length > 1 && (
                <div className={styles.sliderDots}>
                    {asArray(section.slides).map((_, index) => (
                        <button
                            key={index}
                            type="button"
                            className={`${styles.sliderDot} ${index === currentSlide ? styles.activeDot : ''}`}
                            onClick={() => setCurrentSlide(index)}
                            // These carried no text and no label, so the ARIA tree
                            // read "button, button, button" with nothing to say
                            // which slide each one went to, and no way to tell
                            // which was current. Found by reading the tree itself:
                            // an earlier sweep missed them because the pages it
                            // measured had no slider on them.
                            aria-label={`${UI_STRING_DEFAULTS.sliderGoToSlide} ${index + 1}`}
                            aria-current={index === currentSlide}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}

// CTA Split Section
function CtaSplitRenderer({ section }: { section: CtaSplitSection }) {
    return (
        <section className={styles.ctaSplitSection}>
            <div className={styles.container}>
                <div className={`${styles.ctaSplitGrid} ${section.imagePosition === 'right' ? styles.imageRight : ''}`}>
                    <div className={styles.ctaSplitContent}>
                        <h2 className={styles.ctaSplitTitle}>{section.title}</h2>
                        <div className={styles.ctaSplitBody}>{parse(asParsableHtml(section.content))}</div>
                        {section.buttonText && section.buttonUrl && (
                            <Link href={section.buttonUrl} className={styles.ctaSplitButton}>
                                {section.buttonText}
                            </Link>
                        )}
                    </div>
                    <div className={styles.ctaSplitImageWrapper}>
                        {section.imageUrl ? (
                            <SafeImage
                                src={section.imageUrl}
                                alt={section.title}
                                width={600}
                                height={400}
                                className={styles.ctaSplitImage}
                            />
                        ) : (
                            <div className={styles.imagePlaceholder}>Image</div>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}

// CTA Newsletter Section
function CtaNewsletterRenderer({ section }: { section: CtaNewsletterSection }) {
    const uid = useId();
    const newsletterAction = readNewsletterAction(section.actionUrl);
    return (
        <section className={styles.newsletterSection} style={{ backgroundColor: section.backgroundColor || 'var(--primary)' }}>
            <div className={styles.container}>
                <div className={styles.newsletterContent}>
                    <h2 className={styles.newsletterTitle}>{section.title}</h2>
                    {section.subtitle && <p className={styles.newsletterSubtitle}>{section.subtitle}</p>}
                    {/* Only rendered with somewhere to post it. This form used to
                        call preventDefault() and stop there, so a visitor's address
                        went nowhere and they were told nothing -- a form that
                        quietly discards what it collects is worse than no form. */}
                    {newsletterAction && (
                    <form className={styles.newsletterForm} action={newsletterAction} method="post">
                        <label htmlFor={`${uid}-newsletter-email`} className={styles.srOnly}>
                            {section.placeholder || 'Enter your email'}
                        </label>
                        <input
                            id={`${uid}-newsletter-email`}
                            name="email"
                            type="email"
                            required
                            autoComplete="email"
                            placeholder={section.placeholder || 'Enter your email'}
                            className={styles.newsletterInput}
                        />
                        <button type="submit" className={styles.newsletterButton}>{section.buttonText || 'Subscribe'}</button>
                    </form>
                    )}
                </div>
            </div>
        </section>
    );
}

// Features Icons Section
function FeaturesIconsRenderer({ section }: { section: FeaturesIconsSection }) {
    return (
        <section className={styles.featuresIconsSection}>
            <div className={styles.container}>
                {section.title && <h2 className={styles.sectionTitle}>{section.title}</h2>}
                <div className={styles.featuresIconsGrid}>
                    {asArray(section.items).map((item, index) => {
                        const IconComponent = iconMap[item.icon] || (() => <span style={{ fontSize: '1.5rem' }}>{item.icon}</span>);
                        const isLucide = !!iconMap[item.icon];

                        return (
                            <div key={index} className={styles.featureIconItem}>
                                <div className={styles.iconCircle}>
                                    {isLucide ? <IconComponent size={32} strokeWidth={1.5} /> : <IconComponent />}
                                </div>
                                <span className={styles.featureIconLabel}>{item.label}</span>
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}

// Stats Section
function StatsRenderer({ section }: { section: StatsSection }) {
    return (
        <section className={styles.statsSection}>
            <div className={styles.container}>
                {section.title && <h2 className={styles.sectionTitle}>{section.title}</h2>}
                <div className={styles.statsGrid}>
                    {asArray(section.stats).map((stat, index) => (
                        <div key={index} className={styles.statItem}>
                            <div className={styles.statValue}>
                                {stat.prefix}{stat.value}{stat.suffix}
                            </div>
                            <div className={styles.statLabel}>{stat.label}</div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

// Logos Section
function LogosRenderer({ section }: { section: LogosSection }) {
    return (
        <section className={`${styles.logosSection} ${section.style === 'grayscale' ? styles.logosGrayscale : ''}`}>
            <div className={styles.container}>
                {section.title && <h3 className={styles.logosTitle}>{section.title}</h3>}
                <div className={styles.logosGrid}>
                    {asArray(section.logos).map((logo, index) => (
                        <Link href={logo.link || '#'} key={index} className={styles.logoItem}>
                            <SafeImage
                                src={logo.url}
                                alt={logo.alt || 'Logo'}
                                width={120}
                                height={60}
                                className={styles.logoImage}
                            />
                        </Link>
                    ))}
                </div>
            </div>
        </section>
    );
}

// FAQ Section
function FaqRenderer({ section }: { section: FaqSection }) {
    const [openIndex, setOpenIndex] = useState<number | null>(0);

    return (
        <section className={styles.faqSection}>
            <div className={styles.container}>
                <div className={styles.faqHeader}>
                    <h2 className={styles.sectionTitle}>{section.title}</h2>
                    {section.subtitle && <p className={styles.sectionSubtitle}>{section.subtitle}</p>}
                </div>
                <div className={styles.faqList}>
                    {asArray(section.items).map((item, index) => (
                        <div key={index} className={`${styles.faqItem} ${openIndex === index ? styles.faqOpen : ''}`}>
                            <button
                                className={styles.faqQuestion}
                                onClick={() => setOpenIndex(openIndex === index ? null : index)}
                            >
                                {item.question}
                                {openIndex === index ? <Minus size={20} /> : <Plus size={20} />}
                            </button>
                            <div className={styles.faqAnswer} style={{ display: openIndex === index ? 'block' : 'none' }}>
                                <p>{item.answer}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

// Pricing Section
function PricingRenderer({ section }: { section: PricingSection }) {
    return (
        <section className={styles.pricingSection}>
            <div className={styles.container}>
                <div className={styles.pricingHeader}>
                    <h2 className={styles.sectionTitle}>{section.title}</h2>
                    {section.subtitle && <p className={styles.sectionSubtitle}>{section.subtitle}</p>}
                </div>
                <div className={styles.pricingGrid}>
                    {asArray(section.plans).map((plan, index) => (
                        <div key={index} className={`${styles.pricingCard} ${plan.highlighted ? styles.pricingPopular : ''}`}>
                            {plan.highlighted && <span className={styles.popularTag}>Most Popular</span>}
                            <h3 className={styles.planName}>{plan.name}</h3>
                            <div className={styles.planPrice}>
                                <span className={styles.priceAmount}>{plan.price}</span>
                                {plan.period && <span className={styles.pricePeriod}>/{plan.period}</span>}
                            </div>
                            <ul className={styles.planFeatures}>
                                {plan.features.map((feature, fIndex) => (
                                    <li key={fIndex}>
                                        <Check size={16} className={styles.featureCheck} />
                                        {feature}
                                    </li>
                                ))}
                            </ul>
                            {/* Same guard: a plan with no URL used to end the build. */}
                            {plan.buttonText && plan.buttonUrl && (
                                <Link href={plan.buttonUrl} className={`${styles.planButton} ${plan.highlighted ? styles.buttonPrimary : styles.buttonOutline}`}>
                                    {plan.buttonText}
                                </Link>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

// Team Section
function TeamRenderer({ section }: { section: TeamSection }) {
    return (
        <section className={styles.teamSection}>
            <div className={styles.container}>
                <div className={styles.teamHeader}>
                    <h2 className={styles.sectionTitle}>{section.title}</h2>
                    {section.subtitle && <p className={styles.sectionSubtitle}>{section.subtitle}</p>}
                </div>
                <div className={styles.teamGrid} style={{ gridTemplateColumns: `repeat(${section.columns || 4}, 1fr)` }}>
                    {asArray(section.members).map((member, index) => (
                        <div key={index} className={styles.teamMember}>
                            <div className={styles.memberImageWrapper}>
                                {member.image ? (
                                    <SafeImage
                                        src={member.image}
                                        alt={member.name}
                                        width={300}
                                        height={300}
                                        className={styles.memberImage}
                                    />
                                ) : (
                                    <div className={styles.memberPlaceholder} />
                                )}
                            </div>
                            <h3 className={styles.memberName}>{member.name}</h3>
                            <p className={styles.memberRole}>{member.role}</p>
                            {member.bio && <p className={styles.memberBio}>{member.bio}</p>}
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

// Contact Section
function ContactRenderer({ section }: { section: ContactSection }) {
    return (
        <section className={styles.contactSection}>
            <div className={styles.container}>
                <div className={styles.contactWrapper}>
                    <div className={styles.contactInfo}>
                        <h2 className={styles.contactTitle}>{section.title}</h2>
                        {section.subtitle && <p className={styles.contactSubtitle}>{section.subtitle}</p>}
                        <div className={styles.contactDetails}>
                            {section.email && (
                                <div className={styles.contactDetail}>
                                    <Mail className={styles.contactIcon} />
                                    <span>{section.email}</span>
                                </div>
                            )}
                            {section.phone && (
                                <div className={styles.contactDetail}>
                                    <Phone className={styles.contactIcon} />
                                    <span>{section.phone}</span>
                                </div>
                            )}
                            {section.address && (
                                <div className={styles.contactDetail}>
                                    <MapPin className={styles.contactIcon} />
                                    <span>{section.address}</span>
                                </div>
                            )}
                        </div>
                    </div>
                    {/* A form only when it has somewhere to send to. This used to be a
                        placeholder wired to nothing -- `type="button"`, no handler -- so a
                        visitor typed their name, email and message, pressed Send, and got
                        no request, no error and no acknowledgement. Contact Form 7 is
                        already integrated and the action is already here; the section just
                        needs the form's id. */}
                    {section.formId ? (
                        <div>
                            <ContactForm7 formId={section.formId} className={styles.contactForm} />
                        </div>
                    ) : null}
                </div>
            </div>
        </section>
    );
}

// Divider Section
function DividerRenderer({ section }: { section: DividerSection }) {
    const getBorderStyle = () => {
        if (section.style === 'line') return 'solid';
        if (section.style === 'gradient' || section.style === 'wave') return 'solid'; // Fallback
        return section.style;
    };

    return (
        <div className={styles.dividerSection}>
            {section.style === 'gradient' ? (
                <div style={{ height: 2, background: 'linear-gradient(to right, transparent, var(--foreground), transparent)' }} />
            ) : (
                <hr
                    className={styles.divider}
                    style={{
                        borderTopStyle: getBorderStyle(),
                        borderColor: section.color || 'var(--border)'
                    }}
                />
            )}
        </div>
    );
}

// Spacer Section
function SpacerRenderer({ section }: { section: SpacerSection }) {
    return <div style={{ height: section.height || 50 }} />;
}

// Image Gallery Section
function ImageGalleryRenderer({ section }: { section: ImageGallerySection }) {
    return (
        <section className={styles.gallerySection}>
            <div className={styles.container}>
                {section.title && <h2 className={styles.sectionTitle}>{section.title}</h2>}
                <div className={styles.galleryGrid} style={{
                    gridTemplateColumns: `repeat(${section.columns || 3}, 1fr)`,
                    gap: section.gap || 16
                }}>
                    {asArray(section.images).map((img, index) => (
                        <div key={index} className={styles.galleryItem}>
                            <SafeImage
                                src={typeof img === 'string' ? img : img.url}
                                alt={typeof img === 'string' ? `Gallery ${index}` : img.caption || ''}
                                width={400}
                                height={300}
                                className={styles.galleryImage}
                            />
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

// Rich Text Section
function RichTextRenderer({ section }: { section: RichTextSection }) {
    return (
        <section
            className={styles.richTextSection}
            style={{
                backgroundColor: section.backgroundColor || 'transparent',
                color: section.textColor || 'inherit',
                paddingBlock: section.paddingY === 'small' ? '2rem' : section.paddingY === 'large' ? '6rem' : '4rem',
                textAlign: section.alignment
            }}
        >
            <div className={styles.container}>
                {section.title && <h2 className={styles.sectionTitle}>{section.title}</h2>}
                <div className={styles.richTextContent}>
                    {parse(asParsableHtml(section.content))}
                </div>
            </div>
        </section>
    );
}

// Video Section
function VideoRenderer({ section }: { section: VideoSection }) {
    // A config written by hand, or by an older version of this project, can
    // leave any of these out. Reading them straight off the section used to
    // throw during render, and because the homepage is one render, a single
    // missing field took the whole page -- and the production build -- down.
    const videoUrl = section.videoUrl ?? '';

    // Which host a link belongs to is decided by parsing it, not by searching it
    // for a substring: `https://evil.example/?youtube.com` contains "youtube.com"
    // and used to be embedded as though it were one, in an iframe carrying
    // autoplay, clipboard-write and sensor permissions. parseVideoEmbed matches
    // the hostname exactly and rebuilds the URL from the extracted id, so a
    // timestamp no longer runs into it either.
    const embed = parseVideoEmbed(videoUrl);

    // Nothing to show for a link that is neither embeddable nor playable: a
    // `<video>` pointing at a data: document or a file: path can only fail.
    if (!embed && !isPlayableMediaUrl(videoUrl)) return null;

    return (
        <section className={styles.videoEmbedSection}>
            <div className={`${styles.container} ${section.fullWidth ? styles.fullWidthContainer : ''}`}>
                {section.title && <h2 className={styles.sectionTitle}>{section.title}</h2>}
                <div className={styles.videoWrapper} style={{ aspectRatio: (typeof section.aspectRatio === 'string' ? section.aspectRatio : '16:9').replace(':', '/') }}>
                    {embed ? (
                        <iframe
                            src={embed.embedUrl}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className={styles.videoIframe}
                        />
                    ) : (
                        <video
                            src={section.videoUrl}
                            controls
                            autoPlay={section.autoPlay}
                            loop={section.autoPlay}
                            muted={section.autoPlay}
                            playsInline
                            poster={section.coverImage}
                            className={styles.videoElement}
                        />
                    )}
                </div>
            </div>
        </section>
    );
}
