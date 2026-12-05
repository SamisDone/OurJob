import { describe, expect, it } from "vitest";
import { pageLayout } from "@/lib/cv/pages";

describe("pageLayout", () => {
  it("returns null before the sheet has a width, never NaN", () => {
    expect(pageLayout(0, 0)).toBeNull();
    expect(pageLayout(0, 500)).toBeNull();
    expect(pageLayout(Number.NaN, 500)).toBeNull();
  });

  it("gives a US Letter page height for the width", () => {
    expect(pageLayout(612, 300)?.pageHeight).toBe(792);
  });

  it("counts one page for short content, at least one for none", () => {
    expect(pageLayout(612, 0)?.pages).toBe(1);
    expect(pageLayout(612, 700)?.pages).toBe(1);
  });

  it("counts a second page when content plus margins pass one page", () => {
    // 612 px wide: 792 px page, 43.2 px of top and bottom margin.
    expect(pageLayout(612, 748)?.pages).toBe(1);
    expect(pageLayout(612, 760)?.pages).toBe(2);
    expect(pageLayout(612, 1600)?.pages).toBe(3);
  });
});
