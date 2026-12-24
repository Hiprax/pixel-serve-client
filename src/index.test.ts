import { describe, expect, it } from "vitest";
import * as client from "./client";
import * as entry from "./index";
import PixelDefault, { Pixel, Skeleton } from "./index";

describe("index exports", () => {
  it("exposes both the default and named Pixel exports as defined values", () => {
    // Guards against a vacuous pass below: if a bad import path resolved
    // both bindings to `undefined`, a bare `toBe` reference check would
    // still succeed even though the named export is broken.
    expect(PixelDefault).toBeDefined();
    expect(Pixel).toBeDefined();
  });

  it("named Pixel export is reference-equal to the default export", () => {
    expect(Pixel).toBe(PixelDefault);
  });

  it("named Pixel export resolves to the memoized Pixel component", () => {
    expect(Pixel.displayName).toBe("Pixel");
  });

  it("does not disturb the existing named Skeleton export", () => {
    expect(Skeleton).toBeDefined();
  });

  it("exports exactly the documented names, and no internal helper", () => {
    expect(Object.keys(entry).sort()).toEqual([
      "Pixel",
      "Skeleton",
      "buildPixelSources",
      "buildPixelUrl",
      "default",
      "getMimeType",
    ]);
  });

  it("keeps the helpers callable in React server code: only the components are client code", () => {
    // React server code gets a reference that throws when called in place of
    // everything that comes from the file with "use client".
    expect(Object.keys(client).sort()).toEqual(["Pixel", "Skeleton"]);
  });
});
