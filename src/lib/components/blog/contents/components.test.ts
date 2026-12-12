import { describe, expect, it } from "vitest";
import { render } from "svelte/server";
import PostLedger from "./PostLedger.svelte";
import type { ContentsPost } from "./contents";

const post = (
  slug: string,
  publishedAt: string | null,
  tags: string[] = [],
): ContentsPost => ({
  slug,
  title: `Title ${slug}`,
  excerpt: `About ${slug}`,
  tags,
  publishedAt,
  coverImageUrl: null,
});

const run = [
  post("newest", "2026-10-04T09:00:00Z", ["notes", "a b"]),
  post("middle", "2026-03-02T09:00:00Z"),
  post("oldest", "2025-12-12T09:00:00Z"),
];

describe("blog post ledger", () => {
  it("lists the run newest first, numbered by place, each title the one link to its post", () => {
    const body = render(PostLedger, {
      props: { posts: run, caption: "Every post" },
    }).body;
    expect(body).toMatch(/<table class="tbl pl/);
    expect(body).toContain("Every post");
    expect(body.match(/href="\/blog\/newest"/g)?.length).toBe(1);
    expect(body.indexOf("/blog/newest")).toBeLessThan(
      body.indexOf("/blog/oldest"),
    );
    expect(body).toMatch(/<td class="num right[^"]*">3<\/td>/);
    expect(body).toContain('href="/blog/tag/a%20b"');
    expect(body).toMatch(/<time datetime="2026-10-04"[^>]*>4 Oct 2026<\/time>/);
  });

  it("drops the run numbers on a tag page", () => {
    const body = render(PostLedger, {
      props: { posts: run, numbered: false, caption: "Tagged" },
    }).body;
    expect(body).not.toMatch(/<td class="num/);
    expect(body).not.toContain(">No.<");
  });
});
