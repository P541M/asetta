import Head from "next/head";
import Image, { getImageProps } from "next/image";
import { cn } from "@/lib/utils";

/** The captures in `public/images/product/`, at their pixel sizes (2x desktop, 3x phone). */
export const SHOTS = {
  overview: { src: "/images/product/overview.png", width: 2880, height: 2000 },
  overviewDark: { src: "/images/product/overview-dark.png", width: 2880, height: 2000 },
  course: { src: "/images/product/course.png", width: 2880, height: 2000 },
  courseDark: { src: "/images/product/course-dark.png", width: 2880, height: 2000 },
  calendar: { src: "/images/product/calendar.png", width: 2880, height: 2000 },
  assessments: { src: "/images/product/assessments.png", width: 2880, height: 2000 },
  courses: { src: "/images/product/courses.png", width: 2880, height: 2000 },
  add: { src: "/images/product/add.png", width: 2880, height: 2000 },
  phoneOverview: { src: "/images/product/phone-overview.png", width: 1170, height: 2532 },
  phoneCourse: { src: "/images/product/phone-course.png", width: 1170, height: 2532 },
  phoneCalendar: { src: "/images/product/phone-calendar.png", width: 1170, height: 2532 },
} as const;

export type ShotName = keyof typeof SHOTS;

interface ProductShotProps {
  shot: ShotName;
  alt: string;
  /** The `sizes` hint: how wide the frame is at each breakpoint. */
  sizes: string;
  /**
   * Fetches the capture early, only on screens that match this media query. Give the condition the
   * CSS shows the shot under.
   */
  preloadMedia?: string;
  className?: string;
  /** Shows only the top of a capture, cut to this aspect ratio ("16 / 9"). */
  crop?: string;
}

/**
 * A screenshot of the platform as it is, in a frame: a faint ring and one long, soft shadow, so
 * the white app reads against a white page. The captures are of a sample term.
 */
export default function ProductShot({
  shot,
  alt,
  sizes,
  preloadMedia,
  className,
  crop,
}: ProductShotProps) {
  const { src, width, height } = SHOTS[shot];
  const phone = shot.startsWith("phone");
  const imageProps = { src, width, height, sizes };
  const preload = preloadMedia ? getImageProps({ ...imageProps, alt }).props : null;

  return (
    <>
      {preload && (
        <Head>
          {/* No href: a browser that can't read imageSrcSet would fetch the wrong size */}
          <link
            key={`preload-${shot}`}
            rel="preload"
            as="image"
            media={preloadMedia}
            imageSrcSet={preload.srcSet}
            imageSizes={preload.sizes}
            fetchPriority="high"
          />
        </Head>
      )}
      <div
        className={cn(
          "overflow-hidden bg-surface shadow-frame ring-1 ring-black/[0.06]",
          phone ? "rounded-[calc(32px*var(--corner-scale))]" : "rounded-panel",
          className,
        )}
        style={crop ? { aspectRatio: crop } : undefined}
      >
        {/* Always lazy: React's server renderer adds a preload with no media condition for every
            eager image, so a screen that hides this one would download it */}
        <Image
          {...imageProps}
          alt={alt}
          className={cn("block h-auto w-full", crop && "h-full object-cover object-top")}
        />
      </div>
    </>
  );
}
