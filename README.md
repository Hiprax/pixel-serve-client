# Pixel Serve Client

**A fast, fully typed React 18+ image component** for the [Pixel Serve Server](https://www.npmjs.com/package/pixel-serve-server) backend. Ships ESM & CJS builds with first-class TypeScript IntelliSense.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/pixel-serve-client)](https://www.npmjs.com/package/pixel-serve-client)
[![CI](https://github.com/Hiprax/pixel-serve-client/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Hiprax/pixel-serve-client/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Hiprax/pixel-serve-client/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/Hiprax/pixel-serve-client/actions/workflows/codeql.yml)
[![codecov](https://codecov.io/gh/Hiprax/pixel-serve-client/branch/main/graph/badge.svg)](https://codecov.io/gh/Hiprax/pixel-serve-client)
[![npm provenance](https://img.shields.io/badge/npm%20provenance-built%20%26%20signed-success?logo=npm&logoColor=white)](https://www.npmjs.com/package/pixel-serve-client)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0.3-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18%20%7C%2019-blue.svg)](https://react.dev/)

## Features

- 🖼️ **Multi-format sources**: Offers AVIF, WebP and JPEG (or PNG and others); the browser requests one of them
- ⚡ **Native lazy loading**: An image is requested when it comes near the viewport and shimmers until it has loaded
- 🛟 **Graceful fallbacks**: A failing format is replaced by the next one, and the last one by a bundled placeholder
- 🔒 **SSR-safe**: The server HTML already contains the image and its sources; React server components can render it too
- 📦 **Typed helpers**: `buildPixelUrl`, `buildPixelSources`, `getMimeType` exports for custom use
- 🎨 **Customizable**: Background mode, avatars, direct/raw mode, and private/public folders
- ♻️ **Dual builds**: Works in both ESM and CommonJS environments

## Installation

Requires **Node.js 20 or newer** to install and to render on a server. The component itself runs in any browser that supports `<picture>` and the listed image formats. To work on this package you need Node.js 20.19+, 22.13+ or 24+, see [CONTRIBUTING.md](./CONTRIBUTING.md).

```bash
npm install pixel-serve-client
```

## Peer Dependencies

- React >= 18.0.0
- React DOM >= 18.0.0

> **`@types/react` compatibility.** The component's exported return type is
> `ReactElement` (a named export of `react` itself), not `JSX.Element`.
> `ReactElement` has been available from `@types/react` 16 through 19; the
> `JSX` namespace-based named import only exists from `@types/react` 18.2.6
> onward (and in all 19.x), so it would have quietly narrowed the honest
> `react >=18.0.0` peer range above for anyone pinned to an older exact
> `@types/react` version. This is a types-only change — no rendered output is
> affected.

## Quick Start

### Basic Usage

```tsx
import Pixel from "pixel-serve-client";

const App = () => (
  <Pixel
    src="/uploads/photo.jpg"
    alt="Example Image"
    width={400}
    height={300}
  />
);
```

### With All Options

```tsx
import Pixel from "pixel-serve-client";

const App = () => (
  <Pixel
    src="/uploads/photo.jpg"
    alt="Detailed Image"
    width={800}
    height={600}
    quality={90}
    backendUrl="/api/v1/pixel/serve"
    avif={true}
    webp={true}
    mimeType="jpeg"
    lazy={true}
    loader={true}
    folder="public"
    type="normal"
    className="my-image"
    style={{ borderRadius: "8px" }}
  />
);
```

## Props

| Prop               | Type                    | Default               | Description                                         |
| ------------------ | ----------------------- | --------------------- | --------------------------------------------------- |
| `src`              | `string`                | **required**          | Image path or URL (sent to backend unless `direct`) |
| `alt`              | `string`                | `"image"`             | Alt text for accessibility                          |
| `width`            | `number`                | `undefined`           | Target width in pixels (rounded in the URL)         |
| `height`           | `number`                | `undefined`           | Target height in pixels (rounded in the URL)        |
| `quality`          | `number`                | `undefined`           | Quality for the backend (1-100, rounded in the URL) |
| `backendUrl`       | `string`                | `/api/v1/pixel/serve` | Pixel Serve endpoint                                |
| `avif`             | `boolean`               | `true`                | Generate AVIF source                                |
| `webp`             | `boolean`               | `true`                | Generate WebP source                                |
| `mimeType`         | `PixelFormat`           | `"jpeg"`              | Primary format when not `direct`                    |
| `direct`           | `boolean`               | `false`               | If true, use `src` verbatim without format variants |
| `lazy`             | `boolean`               | `true`                | Enable native lazy loading                          |
| `loader`           | `boolean`               | `true`                | Show a skeleton while the image loads               |
| `eagerLoad`        | `boolean`               | `false`               | Show no skeleton, whatever `loader` says            |
| `background`       | `boolean`               | `false`               | Apply background-fit styling                        |
| `folder`           | `'public' \| 'private'` | `"public"`            | Matches server expectation                          |
| `type`             | `'normal' \| 'avatar'`  | `"normal"`            | Chooses avatar vs image fallbacks                   |
| `userId`           | `string`                | `undefined`           | User ID for private folder access                   |
| `fallbackSrc`      | `string`                | `undefined`           | Used instead of `src` for every generated URL       |
| `dynamicDimension` | `boolean`               | `false`               | Don't apply fixed width/height styles               |
| `className`        | `string`                | `undefined`           | CSS class applied to the rendered `<img>`            |
| `style`            | `CSSProperties`         | `undefined`           | Inline styles applied to the rendered `<img>`        |

All standard `<img>` props (except `src` and `children`) are also supported and forwarded.

> **`onError` runs once, on the final failure.** When one format fails, the
> component offers the browser the next one and does not call your `onError`.
> When the last one fails, it shows the bundled placeholder and calls your
> `onError` once. Your handler never replaces this fallback, in any mode.
> `onLoad` also runs when the placeholder has loaded, after `onError`. With
> `direct` and an empty or missing `src` (and no `srcSet`), the placeholder
> appears without an `onError`, because nothing was requested.
>
> Pixel Serve Server answers a missing or invalid image with a placeholder of its
> own and status 200. For the browser that is a loaded image: `onLoad` runs,
> `onError` does not.

> **`loading` overrides `lazy`.** Pass `loading` explicitly to choose the value
> yourself; omit it to get the one derived from `lazy`.

> **`className`/`style` apply once.** Whether the component renders a single
> `<img>` (`direct` mode or a single format source) or a multi-source
> `<picture>` (the common case — `avif`/`webp` default to `true`), your
> `className` and `style` land on exactly one element: the `<img>` that
> actually paints the image. In the multi-source case, `<picture>` itself is
> an unstyled, boxless wrapper (`display: contents`), so it never introduces
> its own layout box. A decorative `style` (a border, margin, or background
> color) therefore renders once, not twice.

> **`format` is not a `Pixel` prop.** `SrcGeneratorOptions` — the type consumed
> by the exported `buildPixelUrl`/`buildPixelSources` helpers — still has an
> optional `format` field, but `PixelProps` deliberately excludes it
> (`Omit<SrcGeneratorOptions, "format">`): the component's only functional
> format input is `mimeType`. Passing `format` to `<Pixel>` never did anything
> useful — the component read `mimeType`, not `format` — and the unused prop
> used to spread into the DOM as an invalid `format="…"` attribute on `<img>`.
> It is now both a compile-time type error on `<Pixel format="…">` and
> stripped before it can reach the DOM even if forced through via an untyped
> spread. Use `mimeType` to control the primary output format.

## Examples

### Avatar with Fallback

```tsx
<Pixel
  src="/users/avatar.jpg"
  type="avatar"
  width={80}
  height={80}
  folder="private"
  userId="user123"
/>
```

### Background Image

```tsx
<div style={{ position: "relative", isolation: "isolate", height: "400px" }}>
  <Pixel src="/banners/hero.jpg" background width={1920} height={400} />
  <h1>Welcome!</h1>
</div>
```

Give the parent `position: relative` and a height: the image fills it and lies
behind its content. Here `width` and `height` only set the size you request.
`isolation: isolate` keeps the image in front of the background of the parent and
of the elements around it.

### Direct/Raw Mode

Skip the Pixel Serve backend and use the image URL directly:

```tsx
<Pixel
  src="https://cdn.example.com/image.png"
  direct
  alt="External image"
  width={400}
  height={300}
/>
```

### Disable Modern Formats

```tsx
<Pixel
  src="/legacy.jpg"
  avif={false}
  webp={false}
  mimeType="jpeg"
  width={400}
  height={300}
/>
```

### Eager Load (no skeleton)

`eagerLoad` shows no skeleton while the image loads. It does the same as
`loader={false}`, and it wins over `loader`. Everything else stays as it is: the
browser picks a format, a failing one is replaced by the next, and the bundled
placeholder appears when the last one fails.

It does **not** make the browser request the image earlier. `lazy` and `loading`
decide that. An image at the top of the page usually needs `lazy={false}` too:

```tsx
<Pixel
  src="/banners/hero.jpg"
  width={1200}
  height={600}
  eagerLoad
  lazy={false}
/>
```

#### When to use `eagerLoad`

- **For images above the fold**, such as a hero banner or a logo, where a
  shimmer would only flash. Add `lazy={false}`, so that the browser does not
  first check whether the image is near the viewport.
- **Not for images further down the page.** There the skeleton shows that a
  picture is on its way.
- **Keep the size.** `width` and `height` (or your CSS) reserve the space with
  and without a skeleton. Some browsers show the `alt` text in it until the
  picture arrives.

### Custom Backend URL

```tsx
<Pixel
  src="/image.jpg"
  backendUrl="https://api.mysite.com/images"
  width={600}
  height={400}
/>
```

## Helper Functions

For custom implementations, you can use the exported helper functions. They work in
the browser and on the server, in
[React server components](#react-server-components) too.

```typescript
import {
  buildPixelUrl,
  buildPixelSources,
  getMimeType,
} from "pixel-serve-client";

// Build a single URL
const url = buildPixelUrl({
  src: "/image.jpg",
  width: 800,
  height: 600,
  format: "webp",
  quality: 90,
  backendUrl: "/api/v1/pixel/serve",
});
// => "/api/v1/pixel/serve?width=800&height=600&quality=90&format=webp&src=%2Fimage.jpg&folder=public&type=normal"

// Build sources array for <picture>
const sources = buildPixelSources({
  src: "/image.jpg",
  width: 800,
  avif: true,
  webp: true,
  mimeType: "jpeg",
});
// => [
//   { src: "...format=avif...", type: "image/avif" },
//   { src: "...format=webp...", type: "image/webp" },
//   { src: "...format=jpeg...", type: "image/jpeg" },
// ]

// When `mimeType` matches an enabled format flag, the flag's source is
// skipped instead of duplicated — the primary entry already covers it.
buildPixelSources({ src: "/image.jpg", avif: true, webp: true, mimeType: "webp" });
// => [{ type: "image/avif", ... }, { type: "image/webp", ... }]  (2 sources, not 3)

// Get MIME type for a format
const mime = getMimeType("webp"); // => "image/webp"
```

## Integration with Pixel Serve Server

This component is designed to work with [`pixel-serve-server`](https://www.npmjs.com/package/pixel-serve-server):

```typescript
// Server (Express)
import express from "express";
import { registerServe } from "pixel-serve-server";

const app = express();
app.get("/api/v1/pixel/serve", registerServe({
  baseDir: "./public/images",
  allowedNetworkList: ["cdn.example.com"],
}));

// Client (React)
import Pixel from "pixel-serve-client";

<Pixel
  src="/photos/landscape.jpg"
  width={1200}
  height={800}
  backendUrl="/api/v1/pixel/serve"
/>
```

## Skeleton Loader

While it loads, the `<img>` is its own skeleton (except in `background` mode): it
shimmers in its final box, with your `className` and `style`. The skeleton of an
avatar is round. `loader={false}` or `eagerLoad` turns the skeleton off.

**Give every image a size.** The shimmer takes its size from `width` and `height`
or from your CSS. A side that has neither can be 0 pixels long until the image
loads: the skeleton is invisible and the content below jumps. A fluid image keeps
its proportions while it loads if `width` and `height` have the proportions of
the picture and CSS does the scaling. They are also the size you request, and the
server accepts at most 4000 for each:

```tsx
<Pixel
  src="/uploads/photo.jpg"
  width={1200}
  height={800}
  style={{ width: "100%", height: "auto" }}
/>
```

To size the image from a class instead, add `dynamicDimension`. Without it,
`width` and `height` are also inline styles and win over the class, even if you
pass only one of them: the other side is then `auto`.

**Your styles during loading:**

- The shimmer normally replaces a background or an animation from your class
  until the image has loaded. An inline `background`, a more specific rule or a
  stylesheet added later wins over it and hides the shimmer.
- The text colour is transparent until then, so that the `alt` text does not show
  through the shimmer.
- The corners from your class apply from the start, unless their rule sits in a
  CSS `@layer`. Then the skeleton's own corners win until the image has loaded.
- In `background` mode a separate skeleton element, without your `className` and
  `style`, covers the image instead. It fills the parent, also behind your content.

The same skeleton can be used on its own:

```tsx
import { Skeleton } from "pixel-serve-client";

<Skeleton
  width={200}
  height={150}
  isCircle={false}
  background={false}
  className="my-skeleton"
/>;
```

The shimmer stands still for users who prefer reduced motion (`prefers-reduced-motion: reduce`).

### Skeleton Props

| Prop         | Type               | Default      | Description           |
| ------------ | ------------------ | ------------ | --------------------- |
| `width`      | `string \| number` | **required** | Width (px if number)  |
| `height`     | `string \| number` | **required** | Height (px if number) |
| `isCircle`   | `boolean`          | `false`      | Circular shape        |
| `background` | `boolean`          | `false`      | Absolute positioning  |
| `className`  | `string`           | `undefined`  | Additional CSS class  |

## Type Exports

```typescript
import type {
  PixelProps,
  PixelFormat,
  PixelFolder,
  PixelType,
  PixelSource,
  SrcGeneratorOptions,
} from "pixel-serve-client";
```

## Module Formats

```typescript
// ESM
import Pixel from "pixel-serve-client";
import { buildPixelUrl, Skeleton } from "pixel-serve-client";

// CommonJS
const Pixel = require("pixel-serve-client").default;
const { buildPixelUrl, Skeleton } = require("pixel-serve-client");
```

> **`Pixel` named export.** `Pixel` is also available as a named export
> (`export { Pixel }`), in addition to the default export shown
> above — both resolve to the same component. This is purely additive for
> CJS/tooling ergonomics (e.g. `const { Pixel } = require("pixel-serve-client")`
> alongside other named imports like `Skeleton`); the default export is
> unchanged and remains the primary, documented way to import the component.
>
> ```typescript
> // ESM
> import { Pixel } from "pixel-serve-client";
>
> // CommonJS
> const { Pixel } = require("pixel-serve-client");
> ```

## SSR Compatibility

The component renders without `window` or `document`:

- **The image is in the server HTML**, with its sources and its size, so the
  browser can start loading before your JavaScript runs.
- **Nothing is lost before hydration.** An image can load or fail before React
  attaches its handlers. The component then has the browser report the result
  again, so the skeleton ends, the fallback works and your `onLoad` or `onError`
  runs. A source that failed before hydration may be requested once more.
- **The shimmer starts with hydration**, because its styles are added in the
  browser.

## React Server Components

A server component, for example in the Next.js App Router, can render `<Pixel>` and
`<Skeleton>` directly. The package marks both with `"use client"` itself, so your own
file does not need the directive:

```tsx
// app/page.tsx
import Pixel from "pixel-serve-client";

export default function Page() {
  return <Pixel src="/uploads/photo.jpg" alt="Photo" width={400} height={300} />;
}
```

`buildPixelUrl`, `buildPixelSources` and `getMimeType` are not client code, so server
components, `generateMetadata`, server actions and Next.js route handlers can call them.

A server component cannot pass event handlers such as `onLoad` and `onError`. For those,
render `<Pixel>` from a file of your own that starts with `"use client"`.

## Performance Tips

1. **Set explicit dimensions**: Always provide `width` and `height`, or a size in CSS, to prevent layout shift and to give the skeleton its box
2. **Keep lazy loading below the fold**: It is on by default; set `lazy={false}` only for images that are visible at once
3. **Keep modern formats on**: AVIF and WebP are enabled by default for smaller files, and the browser requests only one format unless it fails. Firefox, as with any `<picture>`, may also request the `mimeType` format after the image has been removed or replaced
4. **Use `direct` for external CDNs**: Skip processing for already-optimized images

## License

MIT

## Contributing

Issues and pull requests are welcome at [GitHub](https://github.com/Hiprax/pixel-serve-client).
See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for the local development workflow,
coverage expectations, and PR guidelines.

## Security

See [`SECURITY.md`](./SECURITY.md) for the disclosure policy, supported
versions, and the in-scope / out-of-scope vulnerability classes. Please **do
not** open public GitHub issues for security reports.
