import { useEffect, type CSSProperties, type FC } from "react";

type SkeletonProps = {
  width: string | number;
  height: string | number;
  isCircle?: boolean;
  background?: boolean;
  className?: string;
};

const styleTagId = "pixel-serve-skeleton-style";

const skeletonClassName = "pixel-serve-skeleton";

/**
 * Class names for an element that is its own skeleton. The circle is a class
 * and not an inline `border-radius`, because React clears a caller's
 * per-corner longhands when it removes an inline shorthand. The radius rules
 * have no specificity (`:where`), so the caller's own class keeps its corners
 * while the image loads. Rules inside a caller's `@layer` still lose to them.
 */
export const getSkeletonClassName = (isCircle: boolean): string =>
  isCircle
    ? `${skeletonClassName} ${skeletonClassName}-circle`
    : skeletonClassName;

export const ensureStyles = (): void => {
  if (typeof document === "undefined") return;
  if (document.getElementById(styleTagId)) return;
  const style = document.createElement("style");
  style.id = styleTagId;
  style.textContent = `
    @keyframes pixelServeShimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    .pixel-serve-skeleton {
      background: linear-gradient(90deg, #eee 25%, #ddd 50%, #eee 75%);
      background-size: 200% 100%;
      animation: pixelServeShimmer 1.5s infinite linear;
    }
    :where(.pixel-serve-skeleton) { border-radius: 4px; }
    :where(.pixel-serve-skeleton-circle) { border-radius: 50%; }
    @media (prefers-reduced-motion: reduce) {
      .pixel-serve-skeleton { animation: none; }
    }
  `;
  document.head.appendChild(style);
};

const Skeleton: FC<SkeletonProps> = ({
  width,
  height,
  isCircle,
  background,
  className,
}) => {
  useEffect(() => {
    ensureStyles();
  }, []);

  const style: CSSProperties = {
    width: typeof width === "number" ? `${width}px` : width,
    height: typeof height === "number" ? `${height}px` : height,
    borderRadius: isCircle ? "50%" : "4px",
    position: background ? "absolute" : undefined,
    inset: background ? 0 : undefined,
    zIndex: background ? 0 : undefined,
  };

  return (
    <div
      className={`${skeletonClassName}${className ? ` ${className}` : ""}`}
      style={style}
      role="presentation"
      aria-hidden="true"
    />
  );
};

export default Skeleton;
