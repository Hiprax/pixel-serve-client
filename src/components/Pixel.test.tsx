import {
  createRef,
  Fragment,
  StrictMode,
  useLayoutEffect,
  type ReactElement,
} from "react";
import { renderToString } from "react-dom/server";
import {
  describe,
  expect,
  it,
  vi,
  afterEach,
  onTestFinished,
  type MockInstance,
} from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import Pixel from "./Pixel";
import { buildPixelSources, buildPixelUrl } from "../functions";
import type { PixelProps } from "../types";
import noimageJpg from "../assets/noimage.jpg";
import noavatarPng from "../assets/noavatar.png";

/** The URLs of the sources, in order, and last the `src` of the <img>. */
const offeredUrls = (): (string | null)[] => [
  ...Array.from(document.querySelectorAll("picture source"), (source) =>
    source.getAttribute("srcset"),
  ),
  screen.getByRole("img").getAttribute("src"),
];

const absolute = (url: string): string => new URL(url, document.baseURI).href;

/**
 * jsdom loads nothing, so the test names the URL the browser failed to show.
 * The element is looked up each time: it is a new one once a single source is
 * left.
 */
const reportError = (url: string): void => {
  const img = screen.getByRole("img");
  Object.defineProperty(img, "currentSrc", {
    configurable: true,
    value: absolute(url),
  });
  fireEvent.error(img);
};

/** Renders as a server does: without a window, a document or an Image. */
const renderOnServer = (element: ReactElement): string => {
  for (const name of [
    "window",
    "document",
    "navigator",
    "location",
    "Image",
    "HTMLImageElement",
  ]) {
    vi.stubGlobal(name, undefined);
  }
  try {
    return renderToString(element);
  } finally {
    vi.unstubAllGlobals();
  }
};

/**
 * Renders on the server, puts the HTML into the page and hydrates it. Fails the
 * test when React finds a mismatch, which it reports in one of two ways.
 * Returns the <img> of the server's HTML.
 */
const hydrate = (element: ReactElement): HTMLImageElement | null => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  container.innerHTML = renderOnServer(element);
  document.body.append(container);
  onTestFinished(() => container.remove());
  const serverImg = container.querySelector("img");
  const onRecoverableError = vi.fn();
  render(element, { container, hydrate: true, onRecoverableError });
  expect(onRecoverableError.mock.calls).toEqual([]);
  expect(consoleError.mock.calls).toEqual([]);
  consoleError.mockRestore();
  return serverImg;
};

/**
 * `complete` is what the browser says about every image from now on. Returns
 * a spy that sees each assignment to the `src` property.
 */
const watchSrc = ({
  complete,
}: {
  complete: boolean;
}): MockInstance<(src: string) => void> => {
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(
    complete,
  );
  return vi.spyOn(HTMLImageElement.prototype, "src", "set");
};

/**
 * Records every attribute React writes to an <img>, with the `loading` value the
 * element had by then and whether it was inside its <picture>.
 */
const watchImgWrites = (): {
  name: string;
  value: string;
  loading: string | null;
  inPicture: boolean;
}[] => {
  const writes: ReturnType<typeof watchImgWrites> = [];
  const setAttribute = Element.prototype.setAttribute;
  vi.spyOn(Element.prototype, "setAttribute").mockImplementation(function (
    this: Element,
    name: string,
    value: string,
  ) {
    if (this.tagName === "IMG") {
      writes.push({
        name: name.toLowerCase(),
        value,
        loading: this.getAttribute("loading"),
        inPicture: this.closest("picture") !== null,
      });
    }
    setAttribute.call(this, name, value);
  });
  return writes;
};

const photo = { src: "/photo.jpg", width: 300, height: 200 };
const [avif, webp, jpeg] = buildPixelSources(photo).map(({ src }) => src);

const reactModes = [
  { mode: "without StrictMode", Mode: Fragment },
  { mode: "in StrictMode", Mode: StrictMode },
];

describe("Pixel component", () => {
  it("renders picture sources and hides skeleton after load", async () => {
    render(
      <Pixel
        src="/image.jpg"
        width={200}
        height={200}
        quality={80}
        backendUrl="/api/v1/pixel/serve"
      />,
    );

    const img = await screen.findByRole("img");
    expect(offeredUrls()).toEqual(
      ["avif", "webp", "jpeg", "jpeg"].map((format) =>
        expect.stringContaining(`format=${format}`),
      ),
    );
    expect(img).toHaveClass("pixel-serve-skeleton");

    fireEvent.load(img);

    expect(document.querySelector(".pixel-serve-skeleton")).toBeNull();
    expect(screen.getByRole("img")).toBe(img);
    expect(document.querySelectorAll("picture source")).toHaveLength(3);
  });

  it("falls back when image fails to load", async () => {
    render(
      <Pixel
        src="photo.jpg"
        width={120}
        height={120}
        backendUrl="/api/v1/pixel/serve"
      />,
    );

    const img = await screen.findByRole("img");
    // An error without a `currentSrc`: the browser could use no source at all.
    fireEvent.error(img);

    expect(offeredUrls()).toEqual([noimageJpg]);
    expect(document.querySelector(".pixel-serve-skeleton")).toBeNull();
  });

  it("supports direct mode with raw src", async () => {
    render(<Pixel src="/raw.jpg" direct alt="raw" />);
    const img = await screen.findByRole("img", { name: "raw" });
    expect(img.getAttribute("src")).toBe("/raw.jpg");
  });

  it("renders background mode without loader", () => {
    render(
      <Pixel
        src="/bg.jpg"
        background
        loader={false}
        width={100}
        height={50}
        dynamicDimension
      />,
    );
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toContain("src=%2Fbg.jpg");
    // Background-fit absolute positioning must land on the <img> — the sole
    // styled/positioned element now that <picture> is a transparent
    // display:contents wrapper (it establishes no containing block, so the
    // <img> positions itself against the real parent, exactly as before).
    expect(img.style.position).toBe("absolute");
    expect(img.style.objectFit).toBe("cover");
    const picture = document.querySelector("picture");
    expect(picture).toBeInTheDocument();
    expect(picture?.style.position).not.toBe("absolute");
    expect(picture?.style.display).toBe("contents");
  });

  it("renders single-source non-direct flow when formats disabled", async () => {
    render(
      <Pixel
        src="/single.jpg"
        avif={false}
        webp={false}
        mimeType="jpeg"
        loader={false}
      />,
    );
    const img = await screen.findByRole("img");
    expect(img.getAttribute("src")).toContain("format=jpeg");
  });

  it("falls back to avatar placeholder when load fails and formats off", async () => {
    render(
      <Pixel
        src="avatar.jpg"
        type="avatar"
        avif={false}
        webp={false}
        mimeType="png"
        loader={false}
      />,
    );
    const img = await screen.findByRole("img");
    reportError(img.getAttribute("src") ?? "");

    expect(offeredUrls()).toEqual([noavatarPng]);
  });

  it("renders with custom className", () => {
    render(<Pixel src="/image.jpg" className="custom-class" loader={false} />);
    // The className lands on the <img> (the sole styled element in the
    // multi-source branch); the <picture> wrapper never receives it.
    const styledEl = document.querySelector(".custom-class");
    expect(styledEl).toBeInTheDocument();
    expect(styledEl?.tagName).toBe("IMG");
  });

  it("applies className/style to exactly one element in the multi-source branch (the <img>, not <picture>)", () => {
    render(
      <Pixel
        src="/styled-multi.jpg"
        className="card"
        style={{ border: "4px solid red" }}
        avif={true}
        webp={true}
        mimeType="jpeg"
        loader={false}
      />,
    );
    const img = screen.getByRole("img");
    const picture = document.querySelector("picture");
    expect(picture).toBeInTheDocument();

    // Styled exactly once: the <img> carries both the className and the
    // border (previously this bug doubled both onto <picture> too).
    expect(img.classList.contains("card")).toBe(true);
    expect(img.style.border).toBe("4px solid red");

    // The <picture> wrapper carries neither — it is a transparent,
    // boxless container.
    expect(picture?.classList.contains("card")).toBe(false);
    expect(picture?.style.border).toBe("");
    expect(picture?.style.display).toBe("contents");

    // Exactly one element in the whole tree ends up with the class.
    expect(document.querySelectorAll(".card")).toHaveLength(1);
  });

  it("renders with custom alt text", async () => {
    render(<Pixel src="/image.jpg" alt="Custom alt text" loader={false} />);
    const img = await screen.findByRole("img", { name: "Custom alt text" });
    expect(img).toBeInTheDocument();
  });

  it("renders with eager loading when lazy is false", () => {
    render(<Pixel src="/image.jpg" lazy={false} loader={false} />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("loading")).toBe("eager");
  });

  it("renders with lazy loading by default", () => {
    render(<Pixel src="/image.jpg" loader={false} />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("loading")).toBe("lazy");
  });

  it("applies custom style to image", () => {
    render(
      <Pixel
        src="/image.jpg"
        style={{ borderRadius: "10px" }}
        loader={false}
      />,
    );
    const img = screen.getByRole("img");
    expect(img.style.borderRadius).toBe("10px");
  });

  it("renders with private folder setting", () => {
    render(
      <Pixel
        src="/image.jpg"
        folder="private"
        userId="user123"
        loader={false}
      />,
    );
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toContain("folder=private");
    expect(img.getAttribute("src")).toContain("userId=user123");
  });

  it("uses fallbackSrc when provided", async () => {
    render(
      <Pixel
        src="photo.jpg"
        fallbackSrc="/fallback.jpg"
        loader={false}
        avif={false}
        webp={false}
      />,
    );
    const img = await screen.findByRole("img");
    // fallbackSrc should be used instead of src
    expect(img.getAttribute("src")).toContain("src=%2Ffallback.jpg");
  });

  it("renders avatar type correctly", () => {
    render(<Pixel src="/avatar.jpg" type="avatar" loader={false} />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toContain("type=avatar");
  });

  it("passes additional props to img element", () => {
    render(
      <Pixel
        src="/image.jpg"
        loader={false}
        data-testid="custom-id"
        title="Image title"
      />,
    );
    const img = screen.getByRole("img");
    expect(img.getAttribute("data-testid")).toBe("custom-id");
    expect(img.getAttribute("title")).toBe("Image title");
  });

  it("renders skeleton with correct dimensions", () => {
    render(
      <Pixel src="/loading-image.jpg" width={300} height={200} loader={true} />,
    );
    const skeleton = screen.getByRole("img");
    expect(skeleton).toHaveClass("pixel-serve-skeleton");
    expect(skeleton.style.width).toBe("300px");
    expect(skeleton.style.height).toBe("200px");
  });

  it("renders circular skeleton for avatar type", () => {
    render(
      <Pixel
        src="/loading-avatar.jpg"
        type="avatar"
        width={100}
        height={100}
        loader={true}
      />,
    );
    const skeleton = screen.getByRole("img");
    expect(skeleton).toHaveClass("pixel-serve-skeleton");
    expect(getComputedStyle(skeleton).borderRadius).toBe("50%");
  });

  it("renders background skeleton positioning", () => {
    render(<Pixel src="/loading-bg.jpg" background loader={true} />);
    const skeleton = screen.getByRole("presentation", { hidden: true });
    expect(skeleton.style.position).toBe("absolute");
  });

  it("renders with custom quality", () => {
    render(<Pixel src="/image.jpg" quality={90} loader={false} />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toContain("quality=90");
  });

  it("renders with custom backendUrl", () => {
    render(<Pixel src="/image.jpg" backendUrl="/custom/api" loader={false} />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toContain("/custom/api");
  });

  it("tells the caller nothing about a result that arrives after unmount", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const onLoad = vi.fn();
    const onError = vi.fn();
    const { unmount } = render(
      <Pixel {...photo} onLoad={onLoad} onError={onError} />,
    );
    const img = screen.getByRole("img");
    unmount();

    // The browser may still finish or drop a download that was under way.
    fireEvent.load(img);
    fireEvent.error(img);

    expect(onLoad).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("re-renders with new sources when src prop changes", async () => {
    const { rerender } = render(
      <Pixel
        src="/image1.jpg"
        loader={false}
        avif={false}
        webp={false}
        mimeType="jpeg"
      />,
    );
    const img1 = await screen.findByRole("img");
    expect(img1.getAttribute("src")).toContain("src=%2Fimage1.jpg");

    rerender(
      <Pixel
        src="/image2.jpg"
        loader={false}
        avif={false}
        webp={false}
        mimeType="jpeg"
      />,
    );
    await waitFor(() => {
      const img2 = screen.getByRole("img");
      expect(img2.getAttribute("src")).toContain("src=%2Fimage2.jpg");
    });
  });

  it("applies fixed dimensions when dynamicDimension is false", () => {
    render(
      <Pixel
        src="/image.jpg"
        width={300}
        height={200}
        dynamicDimension={false}
        loader={false}
      />,
    );
    const img = screen.getByRole("img");
    expect(img.style.width).toBe("300px");
    expect(img.style.height).toBe("200px");
  });

  it.each([
    { given: { width: 300 }, width: "300px", height: "auto" },
    { given: { height: 200 }, width: "auto", height: "200px" },
  ])(
    "sets the other side to auto when only one is given: $given",
    ({ given, width, height }) => {
      render(<Pixel src="/image.jpg" {...given} />);
      const img = screen.getByRole("img");
      expect(img.style.width).toBe(width);
      expect(img.style.height).toBe(height);
    },
  );

  it("does not apply fixed dimensions when dynamicDimension is true", () => {
    render(
      <Pixel
        src="/image.jpg"
        width={300}
        height={200}
        dynamicDimension={true}
        loader={false}
      />,
    );
    const img = screen.getByRole("img");
    expect(img.style.width).not.toBe("300px");
    expect(img.style.height).not.toBe("200px");
  });

  it("renders direct mode with data URL", async () => {
    const dataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    render(<Pixel src={dataUrl} direct loader={false} />);
    const img = await screen.findByRole("img");
    expect(img.getAttribute("src")).toBe(dataUrl);
  });

  it("falls back to normal placeholder when all sources fail and type is normal", async () => {
    render(
      <Pixel
        src="photo.jpg"
        type="normal"
        avif={false}
        webp={false}
        mimeType="jpeg"
        loader={false}
      />,
    );
    const img = await screen.findByRole("img");
    reportError(img.getAttribute("src") ?? "");

    expect(offeredUrls()).toEqual([noimageJpg]);
  });

  it("renders picture element with multiple sources when formats enabled", () => {
    render(
      <Pixel
        src="/image.jpg"
        avif={true}
        webp={true}
        mimeType="jpeg"
        loader={false}
      />,
    );
    const picture = document.querySelector("picture");
    expect(picture).toBeInTheDocument();
    const sources = picture?.querySelectorAll("source");
    expect(sources?.length).toBeGreaterThanOrEqual(2);
  });

  it("renders exactly one image/webp source with no duplicate-key warning when mimeType is webp", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <Pixel
          src="/webp-primary.jpg"
          avif={true}
          webp={true}
          mimeType="webp"
          loader={false}
        />,
      );
      const picture = document.querySelector("picture");
      expect(picture).toBeInTheDocument();
      const sources = picture?.querySelectorAll("source");
      expect(sources?.length).toBe(2);
      const webpSources = picture?.querySelectorAll(
        'source[type="image/webp"]',
      );
      expect(webpSources?.length).toBe(1);
      expect(consoleSpy).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("passes onClick handler to img element", () => {
    const handleClick = vi.fn();
    render(<Pixel src="/image.jpg" onClick={handleClick} loader={false} />);
    const img = screen.getByRole("img");
    img.click();
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it("uses fallbackSrc for source generation instead of src", async () => {
    render(
      <Pixel
        src="/original.jpg"
        fallbackSrc="/override.jpg"
        avif={false}
        webp={false}
        mimeType="jpeg"
        loader={false}
      />,
    );
    const img = await screen.findByRole("img");
    // fallbackSrc should be used in the URL, not original src
    expect(img.getAttribute("src")).toContain("src=%2Foverride.jpg");
    expect(img.getAttribute("src")).not.toContain("src=%2Foriginal.jpg");
  });

  it("hides the alt text and keeps the real box while loading", () => {
    render(
      <Pixel src="/loading-image.jpg" width={300} height={200} loader={true} />,
    );
    const img = screen.getByRole("img");
    // Some browsers paint the alt text while loading; it would cover the
    // shimmer. The box is the real one, for the layout and for lazy loading.
    expect(img).toHaveClass("pixel-serve-skeleton");
    expect(img.style.color).toBe("transparent");
    expect(img.style.width).toBe("300px");
    expect(img.style.height).toBe("200px");

    fireEvent.load(img);
    expect(img.style.color).toBe("");
  });

  it("onError handler triggers fallback for normal type", async () => {
    render(<Pixel src="/will-error.jpg" direct loader={false} type="normal" />);
    const img = await screen.findByRole("img");
    // Initially the image should have the direct src
    expect(img.getAttribute("src")).toBe("/will-error.jpg");

    // Simulate the browser reporting an image load error
    fireEvent.error(img);

    // After the error, the component should switch to the noimage fallback
    await waitFor(() => {
      const updatedImg = screen.getByRole("img");
      expect(updatedImg.getAttribute("src")).toContain("noimage");
    });
  });

  it("onError handler triggers avatar fallback for avatar type", async () => {
    render(
      <Pixel
        src="/will-error-avatar.jpg"
        direct
        loader={false}
        type="avatar"
      />,
    );
    const img = await screen.findByRole("img");
    // Initially the image should have the direct src
    expect(img.getAttribute("src")).toBe("/will-error-avatar.jpg");

    // Simulate the browser reporting an image load error
    fireEvent.error(img);

    // After the error, the component should switch to the noavatar fallback
    await waitFor(() => {
      const updatedImg = screen.getByRole("img");
      expect(updatedImg.getAttribute("src")).toContain("noavatar");
    });
  });

  it("composes a caller-supplied onError with the internal fallback (standalone img)", async () => {
    const callerOnError = vi.fn();
    render(
      <Pixel
        src="/will-error-composed.jpg"
        direct
        loader={false}
        type="normal"
        onError={callerOnError}
      />,
    );
    const img = await screen.findByRole("img");
    expect(img.getAttribute("src")).toBe("/will-error-composed.jpg");

    fireEvent.error(img);

    // The internal graceful-fallback guarantee must still hold even though a
    // caller onError was supplied: the bundled placeholder is swapped in...
    await waitFor(() => {
      const updatedImg = screen.getByRole("img");
      expect(updatedImg.getAttribute("src")).toContain("noimage");
    });
    // ...and the caller's own handler must still fire exactly once.
    expect(callerOnError).toHaveBeenCalledTimes(1);
  });

  it("composes a caller-supplied onError with the internal fallback (picture img)", async () => {
    const callerOnError = vi.fn();
    render(
      <Pixel
        src="/picture-error-composed.jpg"
        avif={true}
        webp={true}
        mimeType="jpeg"
        loader={false}
        onError={callerOnError}
      />,
    );
    const img = await screen.findByRole("img");
    expect(document.querySelector("picture")).toBeInTheDocument();

    fireEvent.error(img);

    await waitFor(() => {
      const updatedImg = screen.getByRole("img");
      expect(updatedImg.getAttribute("src")).toContain("noimage");
    });
    expect(callerOnError).toHaveBeenCalledTimes(1);
  });

  it("collapses the <picture> element to a single placeholder <img> after onError", async () => {
    render(
      <Pixel
        src="/collapse-source.jpg"
        avif={true}
        webp={true}
        mimeType="jpeg"
        loader={false}
      />,
    );
    const img = await screen.findByRole("img");
    expect(document.querySelector("picture")).toBeInTheDocument();
    expect(
      document.querySelectorAll("picture source").length,
    ).toBeGreaterThanOrEqual(2);

    fireEvent.error(img);

    // Only the placeholder is left, and a single source needs no <picture>.
    await waitFor(() => {
      const updatedImg = screen.getByRole("img");
      expect(updatedImg.getAttribute("src")).toContain("noimage");
    });
    expect(document.querySelector("picture")).not.toBeInTheDocument();
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("keeps webp and jpeg but drops avif when only the avif source fails", () => {
    render(
      <Pixel
        src="/partial-fail.jpg"
        avif={true}
        webp={true}
        mimeType="jpeg"
        loader={false}
      />,
    );
    reportError(offeredUrls()[0] ?? "");

    const picture = document.querySelector("picture");
    expect(picture).toBeInTheDocument();
    const sources = picture?.querySelectorAll("source");
    // Only avif failed: the others stay, in their original order.
    expect(Array.from(sources ?? [], (source) => source.type)).toEqual([
      "image/webp",
      "image/jpeg",
    ]);
  });

  it("honors an explicit loading override on the picture inner img", () => {
    render(
      <Pixel
        src="/loading-override.jpg"
        lazy={true}
        loading="eager"
        loader={false}
      />,
    );
    const img = screen.getByRole("img");
    expect(img.getAttribute("loading")).toBe("eager");
  });

  it("honors an explicit loading override on the standalone img (direct mode)", async () => {
    render(
      <Pixel
        src="/direct-loading-override.jpg"
        direct
        lazy={false}
        loading="lazy"
        loader={false}
      />,
    );
    const img = await screen.findByRole("img");
    expect(img.getAttribute("loading")).toBe("lazy");
  });

  it("defaults the standalone img to eager loading when lazy is false and no override given", async () => {
    render(
      <Pixel
        src="/direct-eager-default.jpg"
        direct
        lazy={false}
        loader={false}
      />,
    );
    const img = await screen.findByRole("img");
    expect(img.getAttribute("loading")).toBe("eager");
  });

  it.each(reactModes)(
    "shows only the last of several quick src changes, whatever the earlier images report, $mode",
    ({ Mode }) => {
      const onLoad = vi.fn();
      const onError = vi.fn();
      const view = (src: string): ReactElement => (
        <Mode>
          <Pixel {...photo} src={src} onLoad={onLoad} onError={onError} />
        </Mode>
      );
      const { rerender } = render(view("/first.jpg"));
      const first = screen.getByRole("img");
      rerender(view("/second.jpg"));
      const second = screen.getByRole("img");
      rerender(view("/third.jpg"));

      fireEvent.load(first);
      fireEvent.error(second);

      const urls = buildPixelSources({ ...photo, src: "/third.jpg" }).map(
        ({ src }) => src,
      );
      expect(offeredUrls()).toEqual([...urls, urls[2]]);
      const third = screen.getByRole("img");
      expect(third).toHaveClass("pixel-serve-skeleton");
      expect(onLoad).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();

      fireEvent.load(third);

      expect(third).not.toHaveClass("pixel-serve-skeleton");
      expect(onLoad).toHaveBeenCalledTimes(1);
    },
  );

  it("caller-supplied style.width overrides prop width", () => {
    render(
      <Pixel
        src="/style-prio.jpg"
        width={100}
        height={100}
        style={{ width: "50%", height: "75%" }}
        loader={false}
      />,
    );
    const img = screen.getByRole("img");
    expect(img.style.width).toBe("50%");
    expect(img.style.height).toBe("75%");
  });

  it("renders style props verbatim when width and height are not provided", () => {
    render(
      <Pixel
        src="/no-dims.jpg"
        style={{ width: "75%", margin: "10px" }}
        loader={false}
      />,
    );
    const img = screen.getByRole("img");
    expect(img.style.width).toBe("75%");
    expect(img.style.margin).toBe("10px");
  });

  it("sets numeric width/height HTML attributes on img when provided", async () => {
    render(
      <Pixel
        src="/attrs.jpg"
        width={320}
        height={240}
        loader={false}
        avif={false}
        webp={false}
      />,
    );
    const img = await screen.findByRole("img");
    expect(img.getAttribute("width")).toBe("320");
    expect(img.getAttribute("height")).toBe("240");
  });

  it("requests whole pixels but keeps the caller's fractional size on the img", async () => {
    const { container } = render(
      <Pixel
        src="/computed-size.jpg"
        width={1000 / 3}
        height={62.5}
        quality={82.5}
      />,
    );
    const img = await screen.findByRole("img");

    const requested = [
      ...Array.from(container.querySelectorAll("source"), (source) =>
        source.getAttribute("srcset"),
      ),
      img.getAttribute("src"),
    ].map((url) => {
      const query = new URLSearchParams(url?.split("?")[1]);
      return ["format", "width", "height", "quality"].map((name) =>
        query.get(name),
      );
    });
    expect(requested).toEqual([
      ["avif", "333", "63", "83"],
      ["webp", "333", "63", "83"],
      ["jpeg", "333", "63", "83"],
      ["jpeg", "333", "63", "83"],
    ]);

    // Rounding here too would shift the layout the caller computed.
    expect(img.style.width).toBe("333.3333333333333px");
    expect(img.style.height).toBe("62.5px");
    expect(img.getAttribute("width")).toBe("333.3333333333333");
    expect(img.getAttribute("height")).toBe("62.5");
  });

  it("omits width/height HTML attributes when props are undefined", async () => {
    render(
      <Pixel src="/no-attrs.jpg" loader={false} avif={false} webp={false} />,
    );
    const img = await screen.findByRole("img");
    expect(img.hasAttribute("width")).toBe(false);
    expect(img.hasAttribute("height")).toBe(false);
  });

  // An empty value is valid HTML and means "anonymous". Without the attribute the
  // image loads without CORS, and a canvas that draws it cannot be read.
  it.each(["", "anonymous", "use-credentials"] as const)(
    "forwards crossOrigin=%o as it is",
    (crossOrigin) => {
      render(<Pixel src="/image.jpg" crossOrigin={crossOrigin} />);
      expect(screen.getByRole("img")).toHaveAttribute(
        "crossorigin",
        crossOrigin,
      );
    },
  );

  // React 18 writes attributes in the order of the props, and in WebKit a
  // `srcSet` starts a request at once: without CORS and with a referrer, if the
  // other two are not there yet. The server output shows that order.
  it("puts crossOrigin and referrerPolicy before a srcSet that the caller wrote first", () => {
    const html = renderToString(
      <Pixel
        direct
        src="/image.jpg"
        srcSet="/image-2x.jpg 2x"
        crossOrigin="anonymous"
        referrerPolicy="no-referrer"
      />,
    );
    const names = [...html.matchAll(/ ([\w-]+)="/g)].map(([, name]) =>
      name.toLowerCase(),
    );
    const srcSet = names.indexOf("srcset");
    expect(srcSet).toBeGreaterThan(-1);
    expect(names.slice(0, srcSet)).toEqual(
      expect.arrayContaining(["crossorigin", "referrerpolicy"]),
    );
  });

  it("sends no crossorigin or referrerpolicy attribute of its own", () => {
    render(<Pixel src="/image.jpg" />);
    const img = screen.getByRole("img");
    expect(img).not.toHaveAttribute("crossorigin");
    expect(img).not.toHaveAttribute("referrerpolicy");
  });

  it("forwards crossOrigin and referrerPolicy to the <img> before its src", async () => {
    // Records what the <img> already carries at each assignment of `src`: an
    // attribute that arrives later would not apply to the first request.
    const assignments: Array<{
      crossOrigin: string | null;
      referrerPolicy: string | null;
    }> = [];
    const record = (img: Element): void => {
      assignments.push({
        crossOrigin: img.getAttribute("crossorigin"),
        referrerPolicy: img.getAttribute("referrerpolicy"),
      });
    };
    const setAttribute = Element.prototype.setAttribute;
    vi.spyOn(Element.prototype, "setAttribute").mockImplementation(function (
      this: Element,
      name: string,
      value: string,
    ) {
      if (this.tagName === "IMG" && name === "src") record(this);
      setAttribute.call(this, name, value);
    });

    render(
      <Pixel
        src="/cors.jpg"
        crossOrigin="anonymous"
        referrerPolicy="no-referrer"
        avif={false}
        webp={false}
        mimeType="jpeg"
        loader={false}
      />,
    );

    const img = await screen.findByRole("img");
    expect(img).toHaveAttribute("crossorigin", "anonymous");
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(assignments.length).toBeGreaterThan(0);
    for (const a of assignments) {
      expect(a.crossOrigin).toBe("anonymous");
      expect(a.referrerPolicy).toBe("no-referrer");
    }
  });

  it('treats width=0 / height=0 as explicit dimensions (renders 0px and width="0" attribute)', async () => {
    // Documented behavior: width=0 and height=0 are *valid* numbers, not
    // sentinel falsy values. The dimensions branch (`width !== undefined`)
    // fires, the inline style emits "0px", and the HTML attribute is "0".
    // The schema server-side would reject these at the bounds check, but
    // the client component is permissive and forwards them verbatim.
    render(
      <Pixel
        src="/zero.jpg"
        width={0}
        height={0}
        loader={false}
        avif={false}
        webp={false}
        mimeType="jpeg"
      />,
    );
    const img = await screen.findByRole("img");
    expect(img.getAttribute("width")).toBe("0");
    expect(img.getAttribute("height")).toBe("0");
    expect(img.style.width).toBe("0px");
    expect(img.style.height).toBe("0px");
  });

  it("composes a caller-supplied onError with the internal fallback in eagerLoad mode", async () => {
    const callerOnError = vi.fn();
    render(
      <Pixel
        src="/eager-error-composed.jpg"
        eagerLoad
        loader={false}
        width={100}
        height={100}
        avif={true}
        webp={true}
        mimeType="jpeg"
        onError={callerOnError}
      />,
    );
    const picture = document.querySelector("picture");
    expect(picture).toBeInTheDocument();
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toContain(
      "src=%2Feager-error-composed.jpg",
    );

    fireEvent.error(img);

    await waitFor(() => {
      const updatedImg = screen.getByRole("img");
      expect(updatedImg.getAttribute("src")).toContain("noimage");
    });
    expect(callerOnError).toHaveBeenCalledTimes(1);
  });

  it("eagerLoad uses fallbackSrc instead of src for every source", () => {
    render(
      <Pixel
        src="/eager-original.jpg"
        fallbackSrc="/eager-fallback.jpg"
        eagerLoad
        loader={false}
        width={100}
        height={100}
        avif={true}
        webp={true}
        mimeType="jpeg"
      />,
    );
    const picture = document.querySelector("picture");
    expect(picture).toBeInTheDocument();
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toContain("src=%2Feager-fallback.jpg");
    expect(img.getAttribute("src")).not.toContain("src=%2Feager-original.jpg");
    const sources = picture?.querySelectorAll("source");
    expect(sources?.length).toBeGreaterThanOrEqual(2);
    sources?.forEach((source) => {
      expect(source.getAttribute("srcset")).toContain(
        "src=%2Feager-fallback.jpg",
      );
    });
  });

  it("eagerLoad with a non-jpeg mimeType renders deduped sources with no duplicate-key warning", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <Pixel
          src="/eager-webp.jpg"
          eagerLoad
          loader={false}
          avif={true}
          webp={true}
          mimeType="webp"
        />,
      );
      const picture = document.querySelector("picture");
      expect(picture).toBeInTheDocument();
      const sources = picture?.querySelectorAll("source");
      // avif (flag) + webp (primary; the flag-driven webp push is deduped
      // away since it would equal the primary format) = 2, not 3.
      expect(sources?.length).toBe(2);
      const webpSources = picture?.querySelectorAll(
        'source[type="image/webp"]',
      );
      expect(webpSources?.length).toBe(1);
      expect(consoleSpy).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("does not leak an untyped format prop onto the rendered <img>", async () => {
    // `format` was removed from the public PixelProps type (see types.ts) —
    // `mimeType` is the one functional format prop. This simulates a caller
    // that bypasses the type system (plain JS, or a stale .d.ts) and still
    // passes `format` at runtime; the component must strip it before it ever
    // reaches the DOM.
    type LegacyPixelProps = PixelProps & { format?: string };
    const legacyProps: LegacyPixelProps = {
      src: "/format-leak.jpg",
      format: "webp",
      loader: false,
      avif: false,
      webp: false,
      mimeType: "jpeg",
    };
    render(<Pixel {...legacyProps} />);
    const img = await screen.findByRole("img");
    expect(img.hasAttribute("format")).toBe(false);
    expect(img.getAttribute("src")).toContain("src=%2Fformat-leak.jpg");
  });

  it("renders successfully with the ReactElement return type (smoke test)", async () => {
    render(
      <Pixel
        src="/smoke.jpg"
        width={64}
        height={64}
        alt="smoke test"
        loader={false}
      />,
    );
    const img = await screen.findByRole("img", { name: "smoke test" });
    expect(img).toBeInTheDocument();
    expect(img.getAttribute("width")).toBe("64");
    expect(img.getAttribute("height")).toBe("64");
  });

  describe("native loading", () => {
    it("leaves every download to the <img>: no Image object is ever created", () => {
      const ImageSpy = vi.fn();
      vi.stubGlobal("Image", ImageSpy);
      try {
        const { rerender, unmount } = render(<Pixel {...photo} />);
        rerender(<Pixel {...photo} src="/next.jpg" />);
        rerender(<Pixel {...photo} src="/eager.jpg" eagerLoad />);
        expect(screen.getByRole("img")).toHaveAttribute(
          "src",
          buildPixelUrl({ ...photo, src: "/eager.jpg", format: "jpeg" }),
        );
        unmount();
        expect(ImageSpy).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("offers every format and shimmers in the final box from the first render, then shows the loaded image", () => {
      const onLoad = vi.fn();
      const { container } = render(
        <Pixel {...photo} className="card" onLoad={onLoad} />,
      );

      expect(offeredUrls()).toEqual([avif, webp, jpeg, jpeg]);
      const img = screen.getByRole("img");
      expect(img).toHaveClass("pixel-serve-skeleton", "card");
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveStyle({ width: "300px", height: "200px" });
      // The image is its own skeleton: nothing beside it can take up space.
      expect(container.children).toHaveLength(1);

      fireEvent.load(img);

      expect(screen.getByRole("img")).toBe(img);
      expect(img.className).toBe("card");
      expect(img.style.cssText).toBe("width: 300px; height: 200px;");
      expect(offeredUrls()).toEqual([avif, webp, jpeg, jpeg]);
      expect(onLoad).toHaveBeenCalledTimes(1);
    });

    it.each([
      { mode: "by default", props: {}, shimmers: true },
      { mode: "with eagerLoad", props: { eagerLoad: true }, shimmers: false },
    ])(
      "offers WebP after AVIF fails, without telling the caller, $mode",
      async ({ props, shimmers }) => {
        const onError = vi.fn();
        render(<Pixel {...photo} {...props} onError={onError} />);
        await screen.findByRole("img");

        reportError(avif);

        expect(offeredUrls()).toEqual([webp, jpeg, jpeg]);
        expect(
          screen.getByRole("img").classList.contains("pixel-serve-skeleton"),
        ).toBe(shimmers);
        expect(onError).not.toHaveBeenCalled();
      },
    );

    it("ignores a second error of a format that already failed", async () => {
      const onError = vi.fn();
      render(<Pixel {...photo} onError={onError} />);
      await screen.findByRole("img");

      reportError(avif);
      reportError(avif);

      expect(offeredUrls()).toEqual([webp, jpeg, jpeg]);
      expect(onError).not.toHaveBeenCalled();
    });

    it("shows the placeholder and calls onError once when the last format fails, then onLoad for the placeholder", async () => {
      const events: string[] = [];
      const onError = vi.fn(() => events.push("error"));
      const { container } = render(
        <Pixel
          {...photo}
          onLoad={() => events.push("load")}
          onError={onError}
        />,
      );
      await screen.findByRole("img");

      reportError(avif);
      reportError(webp);
      expect(offeredUrls()).toEqual([jpeg]);
      expect(onError).not.toHaveBeenCalled();

      reportError(jpeg);

      expect(offeredUrls()).toEqual([noimageJpg]);
      expect(container.querySelector(".pixel-serve-skeleton")).toBeNull();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ type: "error" }),
      );

      // The placeholder is an image like any other.
      fireEvent.load(screen.getByRole("img"));

      expect(events).toEqual(["error", "load"]);
    });

    it("does not go back to formats the browser skipped when the last one fails", async () => {
      const onError = vi.fn();
      render(<Pixel {...photo} onError={onError} />);
      await screen.findByRole("img");

      // A browser without AVIF and WebP starts with the last source.
      reportError(jpeg);

      expect(offeredUrls()).toEqual([noimageJpg]);
      expect(onError).toHaveBeenCalledTimes(1);
    });

    it("shimmers again and offers every format again for a new src", async () => {
      const { rerender } = render(<Pixel {...photo} />);
      const first = await screen.findByRole("img");
      reportError(avif);
      fireEvent.load(first);
      expect(first).not.toHaveClass("pixel-serve-skeleton");

      rerender(<Pixel {...photo} src="/next.jpg" />);

      const urls = buildPixelSources({ ...photo, src: "/next.jpg" }).map(
        ({ src }) => src,
      );
      expect(offeredUrls()).toEqual([...urls, urls[2]]);
      const next = screen.getByRole("img");
      expect(next).toHaveClass("pixel-serve-skeleton");
      // A late event of the previous image has nothing left to change.
      expect(next).not.toBe(first);
      expect(first).not.toBeInTheDocument();
    });

    // `src` has its own test above. A prop missing from the dependencies of the
    // sources would leave the old image in place, for example another user's.
    it.each<Partial<PixelProps>>([
      { width: 301 },
      { height: 201 },
      { quality: 90 },
      { userId: "bob" },
      { backendUrl: "/other" },
      { folder: "public" },
      { type: "avatar" },
      { direct: true },
      { avif: false },
      { webp: false },
      { mimeType: "png" },
      { fallbackSrc: "/instead.jpg" },
    ])("requests the new URLs when a prop changes to %o", (change) => {
      const before = {
        ...photo,
        quality: 80,
        userId: "alice",
        folder: "private",
      } as const;
      const { rerender } = render(<Pixel {...before} />);
      const first = screen.getByRole("img");
      const oldUrls = offeredUrls();
      fireEvent.load(first);

      rerender(<Pixel {...before} {...change} />);

      const { fallbackSrc, ...after } = { ...before, ...change };
      const urls = buildPixelSources({
        ...after,
        src: fallbackSrc ?? after.src,
      }).map(({ src }) => src);
      const img = screen.getByRole("img");
      expect(offeredUrls()).toEqual(
        urls.length === 1 ? urls : [...urls, urls[urls.length - 1]],
      );
      expect(offeredUrls()).not.toEqual(oldUrls);
      expect(img).not.toBe(first);
      expect(img).toHaveClass("pixel-serve-skeleton");
    });

    it.each([
      {
        change: "src changes behind a constant fallbackSrc",
        before: { src: "/a.jpg", fallbackSrc: "/same.jpg" },
        after: { src: "/b.jpg", fallbackSrc: "/same.jpg" },
      },
      {
        change: "quality changes in direct mode",
        before: { src: "/raw.jpg", direct: true, quality: 50 },
        after: { src: "/raw.jpg", direct: true, quality: 90 },
      },
    ])(
      "keeps the loaded image when no URL changes: $change",
      async ({ before, after }) => {
        const { container, rerender } = render(
          <Pixel {...before} width={300} height={200} />,
        );
        const img = await screen.findByRole("img");
        fireEvent.load(img);
        const urls = offeredUrls();

        rerender(<Pixel {...after} width={300} height={200} />);

        expect(offeredUrls()).toEqual(urls);
        expect(container.querySelector(".pixel-serve-skeleton")).toBeNull();
        expect(screen.getByRole("img")).toBe(img);
        expect(img.style.width).toBe("300px");
      },
    );

    // React 19 leaves an empty `src` out, so the browser reports nothing at all.
    it.each([
      { name: "an empty", src: "" },
      { name: "a missing", src: undefined as unknown as string },
    ])(
      "shows the placeholder at once for $name direct src",
      async ({ src }) => {
        const onError = vi.fn();
        const { container } = render(
          <Pixel src={src} direct type="avatar" onError={onError} />,
        );
        await screen.findByRole("img");

        expect(offeredUrls()).toEqual([noavatarPng]);
        expect(container.querySelector(".pixel-serve-skeleton")).toBeNull();
        expect(onError).not.toHaveBeenCalled();
      },
    );

    it("lets a caller's srcSet load when the direct src is missing", async () => {
      const missing = undefined as unknown as string;
      render(<Pixel src={missing} direct srcSet="/photo-2x.jpg 2x" />);

      const img = await screen.findByRole("img");
      expect(img).toHaveAttribute("srcset", "/photo-2x.jpg 2x");
      expect(img).not.toHaveAttribute("src");
      expect(img).toHaveClass("pixel-serve-skeleton");
    });

    it("injects the skeleton styles when loader is switched on during loading", () => {
      document.getElementById("pixel-serve-skeleton-style")?.remove();
      const { rerender } = render(<Pixel {...photo} loader={false} />);
      expect(document.getElementById("pixel-serve-skeleton-style")).toBeNull();

      rerender(<Pixel {...photo} loader />);

      const img = screen.getByRole("img");
      expect(img).toHaveClass("pixel-serve-skeleton");
      expect(getComputedStyle(img).animation).toContain("pixelServeShimmer");
    });

    it("keeps a caller's minimum size from CSS while loading", () => {
      const { container } = render(
        <>
          <style>{".hero { min-width: 250px; min-height: 120px; }"}</style>
          <Pixel src="/photo.jpg" className="hero" />
        </>,
      );
      const img = container.querySelector("img") as HTMLImageElement;
      expect(img).toHaveClass("pixel-serve-skeleton");
      expect(getComputedStyle(img).minWidth).toBe("250px");
      expect(getComputedStyle(img).minHeight).toBe("120px");
    });

    it("keeps a caller's corner radius from an earlier stylesheet while loading", () => {
      document.getElementById("pixel-serve-skeleton-style")?.remove();
      const sheet = document.createElement("style");
      sheet.textContent = ".rounded { border-radius: 24px; }";
      document.head.append(sheet);
      try {
        render(<Pixel {...photo} type="avatar" className="rounded" />);
        const img = screen.getByRole("img");
        expect(img).toHaveClass("pixel-serve-skeleton", "rounded");
        expect(getComputedStyle(img).borderRadius).toBe("24px");
        expect(getComputedStyle(img).animation).toContain("pixelServeShimmer");
      } finally {
        sheet.remove();
      }
    });

    it("tries again when the caller replaces a srcSet that failed", async () => {
      const { rerender } = render(
        <Pixel src="/photo.jpg" direct srcSet="/broken.jpg 2x" />,
      );
      await screen.findByRole("img");
      reportError("/broken.jpg");
      expect(offeredUrls()).toEqual([noimageJpg]);
      // It would win over the placeholder.
      expect(screen.getByRole("img")).not.toHaveAttribute("srcset");

      rerender(<Pixel src="/photo.jpg" direct srcSet="/repaired.jpg 2x" />);

      const img = screen.getByRole("img");
      expect(img).toHaveAttribute("srcset", "/repaired.jpg 2x");
      expect(img).toHaveAttribute("src", "/photo.jpg");
      expect(img).toHaveClass("pixel-serve-skeleton");
    });
  });

  // React writes `src` before it puts the <img> into its <picture>. WebKit starts
  // that download at once, on top of the format it picks afterwards
  // (https://bugs.webkit.org/show_bug.cgi?id=190031), but a lazy image waits.
  describe("eager images", () => {
    it.each(reactModes)(
      "stay lazy until they are inside their <picture>, also after a new src, $mode",
      ({ Mode }) => {
        const writes = watchImgWrites();
        const pixel = (src: string): ReactElement => (
          <Mode>
            <Pixel {...photo} src={src} srcSet="/2x.jpg 2x" lazy={false} />
          </Mode>
        );
        const expectWaited = (): void => {
          const early = writes
            .splice(0)
            .filter(
              ({ name, inPicture }) => !inPicture && /^src(set)?$/.test(name),
            )
            .map(({ name, loading }) => `${name} while ${loading}`);
          expect(early.sort()).toEqual(["src while lazy", "srcset while lazy"]);
          const img = screen.getByRole("img");
          expect(img.closest("picture")).not.toBeNull();
          expect(img).toHaveAttribute("loading", "eager");
        };

        const { rerender } = render(pixel("/photo.jpg"));
        expectWaited();

        rerender(pixel("/other.jpg"));
        expectWaited();
      },
    );

    it.each([
      { source: "a single format", props: { avif: false, webp: false } },
      { source: "a direct src", props: { direct: true } },
    ])("with $source are eager from the start", ({ props }) => {
      const writes = watchImgWrites();
      render(<Pixel {...photo} {...props} lazy={false} />);

      const atSrc = writes.filter(({ name }) => name === "src");
      expect(atSrc.map(({ loading }) => loading)).toEqual(["eager"]);
      expect(writes.filter(({ value }) => value === "lazy")).toEqual([]);
    });

    it("are eager in the server HTML, and hydration leaves that alone", () => {
      const element = <Pixel {...photo} lazy={false} />;
      expect(renderOnServer(element)).toContain('loading="eager"');

      const writes = watchImgWrites();
      const serverImg = hydrate(element);

      expect(writes.filter(({ name }) => name === "loading")).toEqual([]);
      expect(screen.getByRole("img")).toBe(serverImg);
      expect(serverImg).toHaveAttribute("loading", "eager");
    });

    it("follow a later change of lazy on the same <img>", () => {
      const { rerender } = render(<Pixel {...photo} />);
      const img = screen.getByRole("img");
      expect(img).toHaveAttribute("loading", "lazy");

      rerender(<Pixel {...photo} lazy={false} />);
      expect(img).toHaveAttribute("loading", "eager");

      rerender(<Pixel {...photo} lazy />);
      expect(img).toHaveAttribute("loading", "lazy");
      expect(screen.getByRole("img")).toBe(img);
    });
  });

  describe("server rendering and hydration", () => {
    it("puts every source and the skeleton class into the server HTML, without a window or a document", () => {
      const container = document.createElement("div");
      container.innerHTML = renderOnServer(
        <Pixel {...photo} className="card" />,
      );
      document.body.append(container);
      onTestFinished(() => container.remove());

      // The browser starts loading from this HTML, before any script runs.
      expect(offeredUrls()).toEqual([avif, webp, jpeg, jpeg]);
      const img = screen.getByRole("img");
      expect(img).toHaveClass("pixel-serve-skeleton", "card");
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveStyle({ width: "300px", height: "200px" });
    });

    // The image can settle before React attaches its handlers. Assigning `src`
    // makes the browser report the result again. In StrictMode React 18.3 and
    // 19.3 run mount effects twice while hydrating, 19.2 does not: only with the
    // former does the second case show that a repeated effect asks once.
    it.each(reactModes)(
      "asks once for the result of an image that loaded before hydration, $mode",
      ({ Mode }) => {
        const assigned = watchSrc({ complete: true });
        const onLoad = vi.fn();
        const serverImg = hydrate(
          <Mode>
            <Pixel {...photo} onLoad={onLoad} />
          </Mode>,
        );

        const img = screen.getByRole("img");
        expect(img).toBe(serverImg);
        expect(assigned.mock.calls).toEqual([[jpeg]]);
        expect(assigned.mock.contexts[0]).toBe(img);
        expect(offeredUrls()).toEqual([avif, webp, jpeg, jpeg]);
        // Only the browser's answer ends the skeleton and reaches the caller.
        expect(img).toHaveClass("pixel-serve-skeleton");
        expect(onLoad).not.toHaveBeenCalled();

        fireEvent.load(img);

        expect(onLoad).toHaveBeenCalledTimes(1);
        expect(img).not.toHaveClass("pixel-serve-skeleton");
        expect(assigned).toHaveBeenCalledTimes(1);
      },
    );

    // An empty `src` is no source of its own, but assigning it makes the browser
    // go through the caller's `srcSet` again.
    it("asks once for the result of an image that has only a srcSet", () => {
      const assigned = watchSrc({ complete: true });
      const missing = undefined as unknown as string;
      hydrate(<Pixel src={missing} direct srcSet="/photo-2x.jpg 2x" />);

      const img = screen.getByRole("img");
      expect(assigned.mock.calls).toEqual([[""]]);
      expect(img).toHaveAttribute("srcset", "/photo-2x.jpg 2x");
      expect(img).toHaveClass("pixel-serve-skeleton");

      fireEvent.load(img);

      expect(img).not.toHaveClass("pixel-serve-skeleton");
    });

    it("offers the next format when one failed before hydration", () => {
      const assigned = watchSrc({ complete: true });
      const onError = vi.fn();
      hydrate(<Pixel {...photo} onError={onError} />);
      expect(assigned).toHaveBeenCalledTimes(1);

      reportError(avif);

      expect(offeredUrls()).toEqual([webp, jpeg, jpeg]);
      expect(onError).not.toHaveBeenCalled();
      expect(assigned).toHaveBeenCalledTimes(1);
    });

    it("leaves a server-rendered image alone while it is still loading", () => {
      const assigned = watchSrc({ complete: false });
      const onLoad = vi.fn();
      hydrate(<Pixel {...photo} onLoad={onLoad} />);

      fireEvent.load(screen.getByRole("img"));

      // A second request would start the download again.
      expect(assigned).not.toHaveBeenCalled();
      expect(onLoad).toHaveBeenCalledTimes(1);
    });

    it.each([
      { result: "load", offered: [avif, webp, jpeg, jpeg], loads: 1 },
      { result: "error", offered: [webp, jpeg, jpeg], loads: 0 },
    ])(
      "does not ask again when the $result event arrives just before it would",
      ({ result, offered, loads }) => {
        const assigned = watchSrc({ complete: true });
        vi.spyOn(
          HTMLImageElement.prototype,
          "currentSrc",
          "get",
        ).mockReturnValue(absolute(avif));
        const onLoad = vi.fn();
        const onError = vi.fn();
        // Layout effects run after React attached the handlers, but before the
        // effect in which the component looks at `complete`.
        const SettlesDuringHydration = (): ReactElement => {
          useLayoutEffect(() => {
            screen.getByRole("img").dispatchEvent(new Event(result));
          }, []);
          return <Pixel {...photo} onLoad={onLoad} onError={onError} />;
        };

        hydrate(<SettlesDuringHydration />);

        expect(assigned).not.toHaveBeenCalled();
        expect(offeredUrls()).toEqual(offered);
        expect(onLoad).toHaveBeenCalledTimes(loads);
        // The next format is still to come.
        expect(onError).not.toHaveBeenCalled();
      },
    );

    // An image from the cache is complete at once, but its event is still to
    // come. React assigns `src` itself when it creates an <img>, so a plain one
    // shows how many assignments are not the component's.
    it.each(reactModes)(
      "never assigns src to an image created in the browser, even a cached one, $mode",
      ({ Mode }) => {
        const assigned = watchSrc({ complete: true });
        const plain = render(
          <Mode>
            <img src={jpeg} alt="" />
          </Mode>,
        );
        const byReact = [...assigned.mock.calls];
        plain.unmount();
        assigned.mockClear();

        const onLoad = vi.fn();
        render(
          <Mode>
            <Pixel {...photo} onLoad={onLoad} />
          </Mode>,
        );
        expect(assigned.mock.calls).toEqual(byReact);
        expect(onLoad).not.toHaveBeenCalled();

        fireEvent.load(screen.getByRole("img"));

        expect(onLoad).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("img")).not.toHaveClass("pixel-serve-skeleton");
        expect(assigned.mock.calls).toEqual(byReact);
      },
    );
  });

  // React 19 passes `ref` as a prop. The public props type does not list it,
  // hence the spread.
  describe("ref", () => {
    it("points an object at the current <img>, and at null after unmount", () => {
      const ref = createRef<HTMLImageElement>();
      const { unmount } = render(<Pixel {...photo} {...{ ref }} />);
      const first = screen.getByRole("img");
      expect(ref.current).toBe(first);

      // The placeholder needs no <picture>, so it is a new element.
      reportError(jpeg);
      expect(screen.getByRole("img")).not.toBe(first);
      expect(ref.current).toBe(screen.getByRole("img"));

      unmount();
      expect(ref.current).toBeNull();
    });

    it("calls a function once with the <img>, not on every render, and with null after unmount", () => {
      const ref = vi.fn();
      const { unmount } = render(<Pixel {...photo} {...{ ref }} />);
      const img = screen.getByRole("img");
      fireEvent.load(img);
      expect(ref).toHaveBeenCalledTimes(1);
      expect(ref.mock.calls[0][0]).toBe(img);

      unmount();
      expect(ref.mock.calls.slice(1)).toEqual([[null]]);
    });

    it("runs the cleanup a function returned instead of calling it with null", () => {
      const cleanup = vi.fn();
      const ref = vi.fn(() => cleanup);
      const { unmount } = render(<Pixel {...photo} {...{ ref }} />);
      const img = screen.getByRole("img");
      fireEvent.load(img);
      expect(ref.mock.calls).toEqual([[img]]);
      expect(cleanup).not.toHaveBeenCalled();

      unmount();
      expect(cleanup).toHaveBeenCalledTimes(1);
      expect(ref).toHaveBeenCalledTimes(1);
    });

    it("gives the caller the server's <img> and still asks for its result", () => {
      const assigned = watchSrc({ complete: true });
      const ref = createRef<HTMLImageElement>();
      const serverImg = hydrate(<Pixel {...photo} {...{ ref }} />);
      expect(ref.current).toBe(serverImg);
      expect(assigned).toHaveBeenCalledTimes(1);
    });
  });

  describe("failures and the placeholder", () => {
    it.each([
      {
        failure: "an unparsable direct URL",
        props: { src: "http://[bad", direct: true },
        // Chrome and WebKit report it as written, Firefox an empty string.
        failing: ["http://[bad"],
      },
      {
        failure: "a failing srcSet",
        props: { direct: true, srcSet: "/broken.jpg 800w", sizes: "50vw" },
        failing: [absolute("/broken.jpg")],
      },
      {
        // The browser reads it only once no <source> is left beside the <img>.
        failure: "a srcSet that fails after AVIF and WebP",
        props: { srcSet: "/broken.jpg 800w", sizes: "50vw" },
        failing: [avif, webp, "/broken.jpg"].map(absolute),
      },
    ])(
      "ends $failure in the placeholder and tells the caller once",
      ({ props, failing }) => {
        const currentSrc = vi.spyOn(
          HTMLImageElement.prototype,
          "currentSrc",
          "get",
        );
        const onError = vi.fn();
        const { container } = render(
          <Pixel {...photo} {...props} onError={onError} />,
        );
        expect(screen.getByRole("img")).toHaveClass("pixel-serve-skeleton");

        for (const url of failing) {
          currentSrc.mockReturnValue(url);
          fireEvent.error(screen.getByRole("img"));
        }

        expect(offeredUrls()).toEqual([noimageJpg]);
        // The browser would choose from a remaining srcset, not the placeholder.
        expect(screen.getByRole("img")).not.toHaveAttribute("srcset");
        expect(screen.getByRole("img")).not.toHaveAttribute("sizes");
        expect(container.querySelector(".pixel-serve-skeleton")).toBeNull();
        expect(onError).toHaveBeenCalledTimes(1);
      },
    );

    // A content security policy without `img-src data:` blocks it, for example.
    it.each([
      {
        shown: "after the source failed",
        src: "/photo.jpg",
        failing: ["/photo.jpg"],
        errors: 1,
      },
      {
        shown: "because there is no source",
        src: "",
        failing: [],
        errors: 0,
      },
    ])(
      "changes nothing when the placeholder itself fails, shown $shown",
      ({ src, failing, errors }) => {
        const onError = vi.fn();
        const { container } = render(
          <Pixel src={src} direct onError={onError} />,
        );
        failing.forEach(reportError);
        expect(offeredUrls()).toEqual([noimageJpg]);
        expect(onError).toHaveBeenCalledTimes(errors);
        const placeholder = screen.getByRole("img");
        const html = container.innerHTML;

        reportError(noimageJpg);

        expect(screen.getByRole("img")).toBe(placeholder);
        expect(container.innerHTML).toBe(html);
        expect(onError).toHaveBeenCalledTimes(errors);
      },
    );
  });

  describe("styles while loading", () => {
    // Removing an inline `borderRadius` clears the single corners too, in every
    // browser but not in jsdom, so the skeleton must never set one.
    it("overrides only the text colour of the caller's inline style, and gives it back", () => {
      render(
        <Pixel
          {...photo}
          type="avatar"
          style={{
            borderTopLeftRadius: 12,
            borderTopRightRadius: 8,
            color: "red",
          }}
        />,
      );
      const img = screen.getByRole("img");
      const rest =
        "width: 300px; height: 200px; border-top-left-radius: 12px; border-top-right-radius: 8px;";
      expect(img).toHaveClass("pixel-serve-skeleton");
      expect(img.style.cssText).toBe(`${rest} color: transparent;`);

      fireEvent.load(img);

      expect(img).not.toHaveClass("pixel-serve-skeleton");
      expect(img.style.cssText).toBe(`${rest} color: red;`);
    });

    it.each([
      { result: "load", shown: [avif, webp, jpeg, jpeg] },
      { result: "error", shown: [noimageJpg] },
    ])(
      "covers a background image with a skeleton until its $result event, in its final style all along",
      ({ result, shown }) => {
        // The background styles win over the caller's, other styles stay.
        const style = {
          opacity: 0.5,
          objectFit: "contain",
          objectPosition: "top",
        } as const;
        render(<Pixel {...photo} background style={style} />);
        const img = screen.getByRole("img");
        const skeleton = screen.getByRole("presentation", { hidden: true });
        expect(skeleton).toHaveClass("pixel-serve-skeleton");
        // The box of the image, which fills its parent whatever size it requests.
        expect(skeleton).toHaveStyle({
          position: "absolute",
          width: "100%",
          height: "100%",
        });
        // Behind the content like the image, but painted over it: later in the
        // document on the same level.
        const cover = skeleton.parentElement;
        expect(cover).toHaveStyle({
          position: "absolute",
          width: "100%",
          height: "100%",
          zIndex: "-1",
        });
        expect(img.compareDocumentPosition(skeleton)).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING,
        );
        // The separate skeleton shimmers, not the image.
        expect(img).not.toHaveClass("pixel-serve-skeleton");
        expect(img).toHaveStyle({
          position: "absolute",
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: "center",
          zIndex: "-1",
          opacity: "0.5",
        });
        const { cssText } = img.style;

        // The error of the last format: there is nothing left to try.
        vi.spyOn(
          HTMLImageElement.prototype,
          "currentSrc",
          "get",
        ).mockReturnValue(absolute(jpeg));
        fireEvent(img, new Event(result));

        expect(offeredUrls()).toEqual(shown);
        expect(screen.getByRole("img").style.cssText).toBe(cssText);
        expect(cover).not.toBeInTheDocument();
      },
    );

    it("covers the whole parent with a round skeleton for a background avatar without a size", () => {
      render(<Pixel src="/photo.jpg" background type="avatar" />);
      expect(screen.getByRole("presentation", { hidden: true })).toHaveStyle({
        position: "absolute",
        width: "100%",
        height: "100%",
        borderRadius: "50%",
      });
    });

    it.each([
      { props: { loader: false } },
      { props: { eagerLoad: true } },
      { props: { loader: false, background: true } },
      { props: { eagerLoad: true, background: true } },
    ])(
      "offers every format without a skeleton or its stylesheet: $props",
      ({ props }) => {
        document.getElementById("pixel-serve-skeleton-style")?.remove();
        const { container } = render(<Pixel {...photo} {...props} />);

        expect(offeredUrls()).toEqual([avif, webp, jpeg, jpeg]);
        expect(container.querySelector(".pixel-serve-skeleton")).toBeNull();
        expect(
          document.getElementById("pixel-serve-skeleton-style"),
        ).toBeNull();
        // The alt text is hidden only while the image is its own skeleton.
        expect(screen.getByRole("img").style.color).toBe("");
      },
    );
  });
});

afterEach(() => {
  // Reset any per-test mutations to globals.
  vi.restoreAllMocks();
});

describe("helpers", () => {
  it("builds pixel urls and sources with defaults", () => {
    const url = buildPixelUrl({ src: "/foo.jpg" });
    expect(url).toContain("src=%2Ffoo.jpg");
    expect(url).toContain("folder=public");

    const sources = buildPixelSources({ src: "/foo.jpg" });
    expect(sources.find((s) => s.type === "image/avif")).toBeDefined();
    expect(sources.find((s) => s.type === "image/webp")).toBeDefined();
  });

  it("builds sources respecting format toggles and user params", () => {
    const sources = buildPixelSources({
      src: "/bar.png",
      avif: false,
      webp: false,
      mimeType: "png",
      userId: "u1",
      folder: "private",
    });
    expect(sources).toHaveLength(1);
    expect(sources[0].type).toBe("image/png");

    const url = buildPixelUrl({
      src: "/bar.png",
      userId: "u1",
      folder: "private",
    });
    expect(url).toContain("userId=u1");
    expect(url).toContain("folder=private");
  });

  it("builds pixel url with dimensions and quality", () => {
    const url = buildPixelUrl({
      src: "/baz.jpg",
      width: 800,
      height: 600,
      quality: 90,
      format: "webp",
    });
    expect(url).toContain("width=800");
    expect(url).toContain("height=600");
    expect(url).toContain("quality=90");
    expect(url).toContain("format=webp");
  });

  it("builds avatar fallbacks and direct source", () => {
    const avatarSources = buildPixelSources({
      src: "/avatar.jpg",
      type: "avatar",
      avif: true,
      webp: true,
      mimeType: "jpeg",
    });
    expect(avatarSources.some((s) => s.type === "image/avif")).toBe(true);
    const directSources = buildPixelSources({
      src: "/only.jpg",
      direct: true,
      mimeType: "png",
    });
    expect(directSources).toHaveLength(1);
    expect(directSources[0].type).toBe("image/png");
  });
});
