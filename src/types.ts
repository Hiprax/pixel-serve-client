import type { CSSProperties, ImgHTMLAttributes } from "react";

export type PixelFolder = "public" | "private";
export type PixelType = "normal" | "avatar";
export type PixelFormat = "jpeg" | "png" | "webp" | "avif" | "gif" | "tiff";

export type SrcGeneratorOptions = {
  src: string;
  width?: number;
  height?: number;
  quality?: number;
  format?: PixelFormat;
  userId?: string;
  backendUrl?: string;
  folder?: PixelFolder;
  type?: PixelType;
  direct?: boolean;
};

export type PixelProps = Omit<SrcGeneratorOptions, "format"> &
  Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "children"> & {
    className?: string;
    alt?: string;
    /**
     * Inline style applied to the rendered `<img>` element. When multiple
     * sources are rendered, the wrapping `<picture>` stays an unstyled,
     * boxless container (`display: contents`) so this style and `className`
     * take effect exactly once, on the `<img>`.
     *
     * Precedence rules:
     * - When `width`/`height` props are set and `dynamicDimension` is false,
     *   they seed the style first and any matching keys in `style` override
     *   them (caller-supplied `style` wins).
     * - When `background` is true, the background positioning styles
     *   intentionally override everything else, including `style`.
     */
    style?: CSSProperties;
    background?: boolean;
    lazy?: boolean;
    avif?: boolean;
    webp?: boolean;
    mimeType?: PixelFormat;
    loader?: boolean;
    /**
     * When true, show no skeleton while the image loads, whatever `loader`
     * says. Loading and fallback work as without it: the browser picks a
     * format, a failing one is replaced by the next, and the bundled
     * placeholder appears when the last one fails. It does not change when
     * the image is requested: that is `lazy` or `loading`.
     *
     * @default false
     */
    eagerLoad?: boolean;
    dynamicDimension?: boolean;
    fallbackSrc?: string;
  };

export type PixelSource = { src: string; type: string };
