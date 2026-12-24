"use client";

// The part of the package that needs a browser. `index.ts` stays free of the
// directive, so that React server code can still call the helpers it exports.
export { default as Pixel } from "./components/Pixel";
export { default as Skeleton } from "./components/Skeleton";
