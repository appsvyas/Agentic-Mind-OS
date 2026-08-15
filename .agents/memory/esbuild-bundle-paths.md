---
name: esbuild bundle path resolution
description: api-server is bundled to dist/index.mjs, so import.meta.url-relative asset paths break
---
The API server builds with esbuild into a single `dist/index.mjs`, so any path computed relative to `import.meta.url` resolves from `dist/`, not the source file's directory.

**Why:** Fixed-depth relative asset paths silently break when the bundle layout differs from the source layout.

**How to apply:** When server code needs an on-disk asset, resolve it dynamically (search upward until found) rather than assuming a fixed relative depth.
