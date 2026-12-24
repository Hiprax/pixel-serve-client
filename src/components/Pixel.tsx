import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import type {
  ImgHTMLAttributes,
  ReactElement,
  Ref,
  SyntheticEvent,
} from "react";
import type { PixelProps, PixelSource } from "../types";
import Skeleton, { ensureStyles, getSkeletonClassName } from "./Skeleton";
import { buildPixelSources } from "../functions";

import noimageJpg from "../assets/noimage.jpg";
import noavatarPng from "../assets/noavatar.png";

const getFallbackSource = (type: PixelProps["type"]): PixelSource =>
  type === "avatar"
    ? { src: noavatarPng, type: "image/png" }
    : { src: noimageJpg, type: "image/jpeg" };

const backgroundStyles: CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  width: "100%",
  height: "100%",
  objectFit: "cover",
  objectPosition: "center",
  zIndex: -1,
};

const toPx = (value: number | undefined): string =>
  value !== undefined ? `${value}px` : "auto";

/** `currentSrc` is absolute; most browsers keep an unparsable `src` as written. */
const toAbsoluteUrl = (src: string): string => {
  try {
    return new URL(src, document.baseURI).href;
  } catch {
    return src;
  }
};

const subscribeToNothing = (): (() => void) => () => {};

/** True only while React attaches to server-rendered HTML. */
const useIsHydrating = (): boolean =>
  useSyncExternalStore(
    subscribeToNothing,
    () => false,
    () => true,
  );

type LoadState = {
  /** URLs of the formats that failed; the remaining ones are still tried. */
  failed: string[];
  /** No candidate is left: the bundled placeholder is shown. */
  exhausted: boolean;
  loaded: boolean;
};

/**
 * Records the failure of the source the browser was displaying, reported
 * through `currentSrc`. The last source failing, or a URL that matches no
 * source, means every candidate the browser can decode is gone.
 */
const recordFailure = (
  state: LoadState,
  sources: PixelSource[],
  currentSrc: string,
): LoadState => {
  const source = sources.find(({ src }) => toAbsoluteUrl(src) === currentSrc);
  if (!source || source === sources[sources.length - 1]) {
    return { ...state, exhausted: true };
  }
  return { ...state, failed: [...state.failed, source.src] };
};

type PixelImageProps = Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  "src" | "width" | "height"
> &
  Pick<
    PixelProps,
    | "width"
    | "height"
    | "type"
    | "background"
    | "loader"
    | "eagerLoad"
    | "dynamicDimension"
  > & {
    sources: PixelSource[];
    userRef?: Ref<HTMLImageElement>;
  };

/**
 * Loads one list of sources. `Pixel` mounts a new instance (through `key`)
 * whenever a URL changes, so no state or late event of the previous image can
 * leak into the next one.
 */
const PixelImage = ({
  sources,
  width,
  height,
  type,
  background,
  loader,
  eagerLoad,
  dynamicDimension,
  className,
  style,
  userRef,
  loading,
  onLoad,
  onError,
  ...props
}: PixelImageProps): ReactElement => {
  const [state, setState] = useState<LoadState>({
    failed: [],
    exhausted: false,
    loaded: false,
  });
  const hydrating = useIsHydrating();
  /** The <img> is in its <picture>, or does not have to wait for it. */
  const [attached, setAttached] = useState(hydrating || loading === "lazy");
  /** An event has reported the result, or it was requested again. */
  const settled = useRef(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const setImgRef = useCallback(
    (node: HTMLImageElement | null): (() => void) | void => {
      imgRef.current = node;
      if (typeof userRef === "function") return userRef(node) ?? undefined;
      if (userRef) userRef.current = node;
    },
    [userRef],
  );

  // React 19 leaves an empty `src` out, so the browser would never report a
  // result: without a URL or a caller's `srcSet` there is nothing to wait for.
  const exhausted =
    state.exhausted || !(sources.some(({ src }) => src) || props.srcSet);
  // The placeholder is an inline data URL, so there is nothing to wait for.
  const pending = loader && !eagerLoad && !state.loaded && !exhausted;

  // While loading, the image itself is the skeleton: it keeps its final box, so
  // nothing shifts and native lazy loading sees its real position.
  const shimmer = pending && !background;

  useEffect(() => {
    if (shimmer) ensureStyles();
  }, [shimmer]);

  useEffect(() => {
    setAttached(true);
  }, []);

  useEffect(() => {
    // Server-rendered images can settle before React attaches its handlers.
    // Assigning `src` makes the browser report the result again, so the normal
    // handlers (and the caller's) run exactly as for any other image. An image
    // created in the browser never misses its event and is left alone.
    const img = imgRef.current;
    if (hydrating && img?.complete && !settled.current) {
      // Before the assignment: in StrictMode React may run this effect twice.
      settled.current = true;
      img.src = img.getAttribute("src") ?? "";
    }
    // Mount only: a URL change mounts a new instance.
  }, []);

  const sizeStyle: CSSProperties =
    (width !== undefined || height !== undefined) && !dynamicDimension
      ? { width: toPx(width), height: toPx(height) }
      : {};
  const imageStyle: CSSProperties = shimmer
    ? {
        ...sizeStyle,
        ...style,
        // Hides the alt text, which some browsers paint while loading.
        color: "transparent",
      }
    : { ...sizeStyle, ...style, ...(background ? backgroundStyles : {}) };

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>): void => {
    settled.current = true;
    setState((prev) => (prev.loaded ? prev : { ...prev, loaded: true }));
    onLoad?.(event);
  };

  const handleError = (event: SyntheticEvent<HTMLImageElement>): void => {
    settled.current = true;
    const { currentSrc } = event.currentTarget;
    setState((prev) => recordFailure(prev, sources, currentSrc));
    // The caller hears about the final failure only, not about a format the
    // component recovers from.
    if (recordFailure(state, sources, currentSrc).exhausted) onError?.(event);
  };

  const shown = exhausted
    ? [getFallbackSource(type)]
    : sources.filter(({ src }) => !state.failed.includes(src));
  const image = (
    <img
      {...(width !== undefined ? { width } : {})}
      {...(height !== undefined ? { height } : {})}
      // React writes `src` before the <img> is in its <picture>, and WebKit then
      // requests that URL as well as the format it picks (bugs.webkit.org/190031).
      // A lazy image waits. Above `props`, because React 18 writes attributes in
      // this order and a caller's `srcSet` starts a download too.
      loading={attached || shown.length === 1 ? loading : "lazy"}
      {...props}
      // A caller's `srcSet` would win over the placeholder's `src`.
      {...(exhausted ? { srcSet: undefined, sizes: undefined } : {})}
      className={
        shimmer
          ? [getSkeletonClassName(type === "avatar"), className]
              .filter(Boolean)
              .join(" ")
          : className
      }
      src={shown[shown.length - 1].src}
      style={imageStyle}
      onLoad={handleLoad}
      onError={exhausted ? undefined : handleError}
      ref={setImgRef}
    />
  );

  return (
    <>
      {shown.length === 1 ? (
        image
      ) : (
        <picture style={{ display: "contents" }}>
          {shown.map((source) => (
            <source key={source.type} srcSet={source.src} type={source.type} />
          ))}
          {image}
        </picture>
      )}
      {pending && background ? (
        // The box of the image, behind the content. It comes after the image, so
        // that it covers the parts that have already arrived.
        <div style={backgroundStyles}>
          <Skeleton
            isCircle={type === "avatar"}
            width="100%"
            height="100%"
            background
          />
        </div>
      ) : null}
    </>
  );
};

const Pixel = memo(
  ({
    src,
    className,
    alt = "image",
    style,
    background = false,
    lazy = true,
    width,
    height,
    quality,
    userId,
    avif = true,
    webp = true,
    mimeType = "jpeg",
    direct = false,
    loader = true,
    eagerLoad = false,
    dynamicDimension = false,
    backendUrl = "/api/v1/pixel/serve",
    folder = "public",
    type = "normal",
    fallbackSrc,
    crossOrigin,
    referrerPolicy,
    loading,
    ...rest
  }: PixelProps): ReactElement => {
    // `format` is no longer part of the public PixelProps type (`mimeType` is
    // the one functional format prop — see types.ts), but an untyped caller
    // can still pass it at runtime. Strip it defensively so it can never
    // reach `...props` and leak onto the DOM <img> below.
    // React 19 passes `ref` to function components as a plain prop; take it
    // out so it can be combined with the internal ref instead of replacing it.
    const {
      format: _format,
      ref: userRef,
      ...props
    } = rest as typeof rest & {
      format?: unknown;
      ref?: Ref<HTMLImageElement>;
    };
    void _format;

    const desiredSources = useMemo(
      () =>
        buildPixelSources({
          src: fallbackSrc ?? src,
          width,
          height,
          quality,
          userId,
          backendUrl,
          folder,
          type,
          direct,
          avif,
          webp,
          mimeType,
        }),
      [
        src,
        width,
        height,
        quality,
        userId,
        backendUrl,
        folder,
        type,
        direct,
        avif,
        webp,
        mimeType,
        fallbackSrc,
      ],
    );

    return (
      <PixelImage
        // Compared by value: the memoized array can change while every URL
        // stays the same, and then the image must be left alone. A caller's
        // `srcSet` is one of the URLs.
        key={[...desiredSources.map(({ src }) => src), props.srcSet].join("\n")}
        sources={desiredSources}
        width={width}
        height={height}
        type={type}
        background={background}
        loader={loader}
        eagerLoad={eagerLoad}
        dynamicDimension={dynamicDimension}
        className={className}
        alt={alt}
        style={style}
        // Above `props`: React 18 writes attributes in this order, and in WebKit a
        // caller's `srcSet` starts a request at once, which needs both of them.
        crossOrigin={crossOrigin}
        referrerPolicy={referrerPolicy}
        loading={loading ?? (lazy ? "lazy" : "eager")}
        {...props}
        userRef={userRef}
      />
    );
  },
);

Pixel.displayName = "Pixel";

export default Pixel;
