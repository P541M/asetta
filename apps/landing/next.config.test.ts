import {
  getRedirectUrl,
  unstable_getResponseFromNextConfig as respond,
} from "next/experimental/testing/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "./next.config";
import { APP_URL, SITE_URL, SITEMAP_PATHS } from "./src/lib/site";

async function redirect(path: string, vercelEnv = "production") {
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  const response = await respond({ url: `${SITE_URL}${path}`, nextConfig });
  return { status: response.status, to: getRedirectUrl(response) };
}

afterEach(() => vi.unstubAllEnvs());

describe("redirects", () => {
  it.each([
    "/login",
    "/register",
    "/reset-password",
    "/onboarding",
    "/settings",
    "/confirm-email?uid=abc123&token=tok_EN-1",
    "/dashboard",
    "/dashboard/overview",
    "/dashboard/abc123/grades?course=CIS+2750",
    "/images/email-logo.png",
  ])("sends %s to the platform for good, query included", async (path) => {
    expect(await redirect(path)).toEqual({ status: 308, to: `${APP_URL}${path}` });
  });

  it.each([
    ["/legal/terms", "/terms"],
    ["/legal/privacy", "/privacy"],
  ])("sends %s to %s", async (path, to) => {
    expect(await redirect(path)).toEqual({ status: 308, to: `${SITE_URL}${to}` });
  });

  it.each([...SITEMAP_PATHS, "/api/contact", "/api/cron/notifications"])(
    "leaves %s alone",
    async (path) => {
      expect(await redirect(path)).toEqual({ status: 200, to: null });
    },
  );

  it.each(["preview", ""])("is temporary outside production (VERCEL_ENV %j)", async (env) => {
    expect(await redirect("/login", env)).toEqual({ status: 307, to: `${APP_URL}/login` });
  });

  it("keeps the two apps on different hosts, so neither redirects to itself", () => {
    expect(new URL(APP_URL).host).not.toBe(new URL(SITE_URL).host);
  });
});
