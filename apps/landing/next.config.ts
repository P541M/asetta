import type { NextConfig } from "next";
import { APP_URL } from "./src/lib/site";

// Paths of the platform that emails, bookmarks and old tabs still open on this domain.
// `/dashboard/:path*` covers `/dashboard` too. Never add `/api`: a redirect to another host drops
// the Authorization header.
const PLATFORM_PATHS = [
  "/login",
  "/register",
  "/reset-password",
  "/onboarding",
  "/confirm-email",
  "/dashboard/:path*",
  "/settings",
  // The logo in emails already sent
  "/images/email-logo.png",
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Agent rules live in the root CLAUDE.md; stop `next dev` writing its own AGENTS.md here.
  // Either setting alone still lets it write one.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async redirects() {
    // Browsers cache a 308, and on localhost the platform uses these same paths, so only
    // production's are permanent.
    const permanent = process.env.VERCEL_ENV === "production";
    return [
      ...PLATFORM_PATHS.map((path) => ({
        source: path,
        destination: `${APP_URL}${path}`,
        permanent,
      })),
      // The platform's old addresses for the legal pages.
      { source: "/legal/terms", destination: "/terms", permanent },
      { source: "/legal/privacy", destination: "/privacy", permanent },
      // The story and founder's note are part of /about.
      {
        source: "/story",
        destination: "/about",
        permanent: true,
      },
      {
        source: "/founders-note",
        destination: "/about",
        permanent: true,
      },
      // There is no pricing page; the product is free.
      {
        source: "/pricing",
        destination: "/",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
