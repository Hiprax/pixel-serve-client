import type { PixelFormat, PixelSource, SrcGeneratorOptions } from "./types";

const extensionMap: Record<PixelFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  tiff: "image/tiff",
  avif: "image/avif",
};

export const getMimeType = (type: PixelFormat = "jpeg"): string =>
  extensionMap[type] ?? "image/jpeg";

const buildParams = ({
  src,
  width,
  height,
  quality,
  format,
  userId,
  folder = "public",
  type = "normal",
}: SrcGeneratorOptions): string => {
  const params = new URLSearchParams();
  // The server accepts whole numbers only: a computed value such as 1000 / 3
  // would come back as the placeholder.
  if (width !== undefined && width !== null)
    params.set("width", String(Math.round(width)));
  if (height !== undefined && height !== null)
    params.set("height", String(Math.round(height)));
  if (quality !== undefined && quality !== null)
    params.set("quality", String(Math.round(quality)));
  if (format) params.set("format", format);
  params.set("src", src);
  params.set("folder", folder === "private" ? "private" : "public");
  params.set("type", type === "avatar" ? "avatar" : "normal");
  if (userId) params.set("userId", userId);
  return params.toString();
};

export const buildPixelUrl = ({
  backendUrl = "/api/v1/pixel/serve",
  ...options
}: SrcGeneratorOptions): string => `${backendUrl}?${buildParams(options)}`;

export const buildPixelSources = ({
  avif = true,
  webp = true,
  mimeType = "jpeg",
  ...options
}: SrcGeneratorOptions & {
  avif?: boolean;
  webp?: boolean;
  mimeType?: PixelFormat;
}): PixelSource[] => {
  if (options.direct) {
    return [
      {
        src: options.src,
        type: extensionMap[mimeType],
      },
    ];
  }
  const sources: PixelSource[] = [];
  // The primary push below already covers `mimeType`, so skip the flag-driven
  // source when it would duplicate the primary format (same src + type would
  // otherwise produce a duplicate React key and a redundant DOM <source>).
  if (avif && mimeType !== "avif") {
    sources.push({
      src: buildPixelUrl({ ...options, format: "avif" }),
      type: extensionMap.avif,
    });
  }
  if (webp && mimeType !== "webp") {
    sources.push({
      src: buildPixelUrl({ ...options, format: "webp" }),
      type: extensionMap.webp,
    });
  }
  sources.push({
    src: buildPixelUrl({ ...options, format: mimeType }),
    type: extensionMap[mimeType],
  });
  return sources;
};
