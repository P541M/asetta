import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import HeroShowcase from "./HeroShowcase";

vi.mock("next/head", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));

function parseTags(html: string, tagName: string): Record<string, string>[] {
  const tags: Record<string, string>[] = [];
  const tagPattern = new RegExp(`<${tagName}\\b([^>]*)>`, "gi");

  for (const tagMatch of html.matchAll(tagPattern)) {
    const attrs: Record<string, string> = {};
    const attrPattern = /([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g;

    for (const attrMatch of tagMatch[1].matchAll(attrPattern)) {
      attrs[attrMatch[1]] = attrMatch[2] ?? "";
    }
    tags.push(attrs);
  }

  return tags;
}

describe("HeroShowcase", () => {
  it("preloads only the first desktop and phone captures with matching media queries", () => {
    const html = renderToStaticMarkup(createElement(HeroShowcase));

    const preloads = parseTags(html, "link").filter(
      (link) => link.rel === "preload" && link.as === "image",
    );
    expect(preloads).toHaveLength(2);

    const desktopPreload = preloads.find((link) =>
      link.imageSrcSet?.includes("product%2Foverview.png"),
    );
    const phonePreload = preloads.find((link) =>
      link.imageSrcSet?.includes("product%2Fphone-overview.png"),
    );

    expect(desktopPreload).toBeDefined();
    expect(phonePreload).toBeDefined();

    expect(desktopPreload?.media).toBe("(min-width: 40rem)");
    expect(phonePreload?.media).toBe("not all and (min-width: 40rem)");

    for (const link of [desktopPreload, phonePreload]) {
      expect(link?.fetchPriority).toBe("high");
      expect(link?.href).toBeUndefined();
    }

    const images = parseTags(html, "img");
    expect(images.length).toBeGreaterThan(0);

    for (const image of images) {
      expect(image.loading).toBe("lazy");
    }

    const desktopImage = images.find((image) => image.srcSet?.includes("product%2Foverview.png"));
    const phoneImage = images.find((image) =>
      image.srcSet?.includes("product%2Fphone-overview.png"),
    );

    expect(desktopImage).toBeDefined();
    expect(phoneImage).toBeDefined();

    expect(desktopPreload?.imageSrcSet).toBe(desktopImage?.srcSet);
    expect(desktopPreload?.imageSizes).toBe(desktopImage?.sizes);
    expect(phonePreload?.imageSrcSet).toBe(phoneImage?.srcSet);
    expect(phonePreload?.imageSizes).toBe(phoneImage?.sizes);
  });
});
