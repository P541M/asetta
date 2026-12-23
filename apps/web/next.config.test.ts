import {
  getRedirectUrl,
  unstable_getResponseFromNextConfig as respond,
} from "next/experimental/testing/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "./next.config";

async function redirect(url: string, vercelEnv = "production") {
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  const response = await respond({ url, nextConfig, headers: { host: new URL(url).host } });
  return { status: response.status, to: getRedirectUrl(response) };
}

afterEach(() => vi.unstubAllEnvs());

describe("redirects", () => {
  it.each([
    ["/", "https://asetta.me/"],
    ["/terms", "https://asetta.me/terms"],
    ["/privacy", "https://asetta.me/privacy"],
    ["/legal/terms", "https://asetta.me/terms"],
    ["/legal/privacy", "https://asetta.me/privacy"],
  ])("sends %s to the marketing site for good in production", async (path, to) => {
    expect(await redirect(`https://app.asetta.me${path}`)).toEqual({ status: 308, to });
  });

  it.each([
    ["/", "https://www.asetta.me/"],
    ["/terms", "https://www.asetta.me/terms"],
    ["/privacy", "https://www.asetta.me/privacy"],
    ["/legal/terms", "https://www.asetta.me/terms"],
    ["/legal/privacy", "https://www.asetta.me/privacy"],
  ])("never sends %s on asetta.me back to asetta.me", async (path, to) => {
    expect(await redirect(`https://asetta.me${path}`)).toEqual({ status: 307, to });
  });

  it.each(["/login", "/dashboard", "/confirm-email", "/api/cron/notifications"])(
    "answers %s itself",
    async (path) => {
      expect(await redirect(`https://app.asetta.me${path}`)).toEqual({ status: 200, to: null });
    },
  );

  it.each([
    ["a preview", "https://asetta-git-x.vercel.app", "preview"],
    ["a local server", "http://localhost:3000", ""],
  ])("opens the login page of %s, not the live site", async (_name, origin, vercelEnv) => {
    expect(await redirect(`${origin}/`, vercelEnv)).toEqual({
      status: 307,
      to: `${origin}/login`,
    });
  });
});
