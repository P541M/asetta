import Link from "next/link";
import { AsettaMark } from "@/components/icons";
import { cn } from "@/lib/utils";

interface LogoProps {
  /** Wraps the logo in a link when provided. */
  href?: string;
  className?: string;
}

export default function Logo({ href, className }: LogoProps) {
  const logo = (
    <span className={cn("flex items-center gap-2", className)}>
      <AsettaMark className="size-7 shrink-0 text-amber" />
      <span className="text-[19px] font-semibold tracking-tight text-ink">Asetta</span>
    </span>
  );

  if (!href) return logo;

  return (
    <Link href={href} aria-label="Asetta home" className="-m-1 inline-flex rounded-control p-1">
      {logo}
    </Link>
  );
}
