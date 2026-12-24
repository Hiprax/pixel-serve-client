import { describe, expect, it, beforeEach, vi } from "vitest";
import { render } from "@testing-library/react";
import Skeleton, { ensureStyles, getSkeletonClassName } from "./Skeleton";

describe("Skeleton", () => {
  beforeEach(() => {
    // Clean up any existing style tags between tests
    const existingStyle = document.getElementById("pixel-serve-skeleton-style");
    if (existingStyle) {
      existingStyle.remove();
    }
  });

  it("renders with default rect style", () => {
    const { container } = render(<Skeleton width={50} height={20} />);
    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div).toBeInTheDocument();
    expect(div?.style.width).toBe("50px");
    expect(div?.style.height).toBe("20px");
    expect(div?.style.borderRadius).toBe("4px");
  });

  it("reuses injected styles without duplicating tag", () => {
    render(<Skeleton width={10} height={10} />);
    const initialStyleCount = document.querySelectorAll(
      "#pixel-serve-skeleton-style",
    ).length;
    expect(initialStyleCount).toBe(1);

    render(<Skeleton width={12} height={12} />);
    const newStyleCount = document.querySelectorAll(
      "#pixel-serve-skeleton-style",
    ).length;
    expect(newStyleCount).toBe(1);
  });

  it("renders circle with background positioning", () => {
    const { container } = render(
      <Skeleton
        width={40}
        height={40}
        isCircle
        background
        className="custom-class"
      />,
    );
    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div?.style.borderRadius).toBe("50%");
    expect(div?.style.position).toBe("absolute");
    expect(div?.style.inset).toMatch(/^0(px)?$/);
    expect(div?.className.includes("custom-class")).toBe(true);
  });

  it("renders with string width and height", () => {
    const { container } = render(<Skeleton width="100%" height="50vh" />);
    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div?.style.width).toBe("100%");
    expect(div?.style.height).toBe("50vh");
  });

  it("renders without background class when not background mode", () => {
    const { container } = render(
      <Skeleton width={100} height={100} background={false} />,
    );
    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div?.style.position).toBe("");
    expect(div?.style.inset).toBe("");
  });

  it("renders without isCircle for rect shape", () => {
    const { container } = render(
      <Skeleton width={100} height={50} isCircle={false} />,
    );
    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div?.style.borderRadius).toBe("4px");
  });

  it("has correct accessibility attributes", () => {
    const { container } = render(<Skeleton width={100} height={100} />);
    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div?.getAttribute("role")).toBe("presentation");
    expect(div?.getAttribute("aria-hidden")).toBe("true");
  });

  it("renders without custom className", () => {
    const { container } = render(<Skeleton width={100} height={100} />);
    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div?.className).toBe("pixel-serve-skeleton");
  });

  it("applies zIndex when in background mode", () => {
    const { container } = render(
      <Skeleton width={100} height={100} background />,
    );
    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div?.style.zIndex).toBe("0");
  });

  it("skips style injection when document is unavailable (ensureStyles SSR guard)", () => {
    // React resolves the owner document for new host nodes from
    // `container.ownerDocument` (this is how it supports rendering into
    // iframes/other documents) rather than by re-reading the bare
    // `document` global at mount time. So we can build the container
    // against the real jsdom document first, then stub `document` away,
    // and the mount below still succeeds while ensureStyles()'s own
    // `typeof document === "undefined"` check flips true.
    //
    // If the guard failed to return early here, the very next line inside
    // ensureStyles (`document.getElementById(...)`) would throw a
    // ReferenceError from inside the effect and this render would throw
    // too - so a clean, non-throwing render is direct evidence the guard
    // fired, not just incidental coverage.
    const container = document.createElement("div");
    document.body.appendChild(container);

    try {
      vi.stubGlobal("document", undefined);
      render(<Skeleton width={10} height={10} />, { container });
    } finally {
      // Restore unconditionally - even if render() or an assertion above
      // throws - so a stubbed-out `document` can never leak into later
      // tests.
      vi.unstubAllGlobals();
    }

    const div = container.querySelector(
      ".pixel-serve-skeleton",
    ) as HTMLDivElement | null;
    expect(div).toBeInTheDocument();
    expect(document.getElementById("pixel-serve-skeleton-style")).toBeNull();
  });

  describe("styles for an element that is its own skeleton", () => {
    it("names the base class alone, and adds the circle class for a circle", () => {
      expect(getSkeletonClassName(false)).toBe("pixel-serve-skeleton");
      expect(getSkeletonClassName(true)).toBe(
        "pixel-serve-skeleton pixel-serve-skeleton-circle",
      );
    });

    // Both rules have the same specificity, so the circle works only while its
    // rule comes after the base rule.
    it.each([
      { shape: "rectangle", isCircle: false, radius: "4px" },
      { shape: "circle", isCircle: true, radius: "50%" },
    ])(
      "rounds a $shape by $radius and lets it shimmer, by its class names alone",
      ({ isCircle, radius }) => {
        ensureStyles();
        const { container } = render(
          <img className={getSkeletonClassName(isCircle)} alt="" />,
        );
        const img = container.querySelector("img") as HTMLImageElement;
        expect(getComputedStyle(img).borderRadius).toBe(radius);
        expect(getComputedStyle(img).animation).toContain("pixelServeShimmer");
      },
    );

    // If one of these is missing the skeleton stands still or is invisible, and
    // nothing else reports it.
    it("moves a gradient that is wider than its box with the animation it names", () => {
      ensureStyles();
      const tag = document.getElementById(
        "pixel-serve-skeleton-style",
      ) as HTMLStyleElement;
      const css = tag.textContent ?? "";
      const [, rule = ""] = css.split(".pixel-serve-skeleton {");
      expect(rule).toMatch(/^\s*background: linear-gradient\(/);
      // At 100% there is nothing left to move: a position in percent refers to
      // the difference between the two sizes.
      const [, size] = rule.match(/background-size: (\d+)% /) ?? [];
      expect(Number(size)).toBeGreaterThan(100);

      const [, used] = rule.match(/animation: (\w+) /) ?? [];
      expect(used).toBeTruthy();
      const [, frames = ""] = css.split(`@keyframes ${used} {`);
      const [, from] =
        frames.match(/^\s*0% { background-position: (.+?); }/) ?? [];
      const [, to] =
        frames.match(/^\s*100% { background-position: (.+?); }/m) ?? [];
      expect(from).toBeTruthy();
      expect(to).toBeTruthy();
      expect(to).not.toBe(from);
    });

    // jsdom never applies this media query, so the rules are read instead.
    it("stops the shimmer for users who prefer reduced motion, and changes nothing else", () => {
      ensureStyles();
      const tag = document.getElementById(
        "pixel-serve-skeleton-style",
      ) as HTMLStyleElement;
      const rules = Array.from(tag.sheet?.cssRules ?? []);
      const base = rules.findIndex(
        (rule) =>
          (rule as CSSStyleRule).selectorText === ".pixel-serve-skeleton",
      );
      const reduced = rules.findIndex(
        (rule) =>
          (rule as CSSMediaRule).conditionText ===
          "(prefers-reduced-motion: reduce)",
      );

      // Same specificity again: before the base rule it would have no effect.
      expect(base).not.toBe(-1);
      expect(reduced).toBeGreaterThan(base);
      expect(
        Array.from((rules[reduced] as CSSMediaRule).cssRules, (rule) => [
          (rule as CSSStyleRule).selectorText,
          (rule as CSSStyleRule).style.cssText,
        ]),
      ).toEqual([[".pixel-serve-skeleton", "animation: none;"]]);
    });
  });
});
