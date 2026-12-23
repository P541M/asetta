import type { NextConfig } from "next";
import { MARKETING_URL } from "./src/constants/links";

// The legal pages live only on the marketing site, so every environment sends them there.
const LEGAL_PATHS = [
  ["/legal/terms", "/terms"],
  ["/legal/privacy", "/privacy"],
  ["/terms", "/terms"],
  ["/privacy", "/privacy"],
];

const config: NextConfig = {
  reactStrictMode: true,
  // Agent rules live in the root CLAUDE.md; stop `next dev` writing its own AGENTS.md here.
  // Either setting alone still lets it write one.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async redirects() {
    // VERCEL_ENV, not NODE_ENV: Vercel builds previews with NODE_ENV=production too, and a
    // preview's "/" must open its own login page, not the live marketing site. Locally it is unset.
    const isProduction = process.env.VERCEL_ENV === "production";
    // Browsers cache a 308, so only production's are permanent.
    const permanent = isProduction;
    return [
      // While the marketing site's domain still points at this app, sending these paths to it
      // would redirect them to themselves forever; www is the address that answers then.
      ...[["/", "/"], ...LEGAL_PATHS].map(([source, path]) => ({
        source,
        has: [{ type: "host" as const, value: "asetta\\.me" }],
        destination: `https://www.asetta.me${path}`,
        permanent: false,
      })),
      {
        source: "/",
        destination: isProduction ? MARKETING_URL : "/login",
        permanent,
      },
      ...LEGAL_PATHS.map(([source, path]) => ({
        source,
        destination: `${MARKETING_URL}${path}`,
        permanent,
      })),
    ];
  },
};

export default config;
