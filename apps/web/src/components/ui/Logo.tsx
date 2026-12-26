/**
 * The Asetta wordmark. font-extrabold is the brand mark (shared with the
 * landing), deliberately outside the app's two-weight rule. The mark is the path in
 * `public/images/Asetta_Logo.svg`; its own data-accent keeps it amber whatever color the student chose.
 */
const Logo = () => (
  <div className="flex items-center gap-3">
    <svg
      data-accent="amber"
      className="size-7 shrink-0 fill-primary"
      viewBox="0 0 256 256"
      aria-hidden="true"
    >
      <path d="M55.32 210.73A445.61 445.61 0 0 1 220.54 145.63L240.00 111.92A476.08 476.08 0 0 0 62.26 170.84L31.76 127.28L16.00 154.57ZM88.82 124.35A445.61 445.61 0 0 1 220.54 78.98L240.00 45.27A476.08 476.08 0 0 0 115.53 78.09Z" />
    </svg>
    <span className="text-heading font-extrabold tracking-tight text-foreground">Asetta</span>
  </div>
);

export default Logo;
