# Local Diffusers Studio

Zero-server WebGPU image generation in your browser using `diffusers.js` pipelines.

## What this project is

Local Diffusers Studio is a 100% client-side static web app designed for GitHub Pages. It runs text-to-image generation in the browser over WebGPU, caches model weights locally, and requires no backend and no API keys.

## Repository structure

- `/home/runner/work/LocalDiffuserStudio/LocalDiffuserStudio/index.html` — main single-page UI shell
- `/home/runner/work/LocalDiffuserStudio/LocalDiffuserStudio/styles.css` — dark studio design system and layout
- `/home/runner/work/LocalDiffuserStudio/LocalDiffuserStudio/models.config.js` — curated model registry + ratio presets
- `/home/runner/work/LocalDiffuserStudio/LocalDiffuserStudio/app.js` — model lifecycle, WebGPU checks, generation flow

## Deploy to GitHub Pages

1. Push repository contents to your default branch.
2. In GitHub, open **Settings → Pages**.
3. Set source to **Deploy from a branch** and select your branch root (`/`).
4. Save and open the Pages URL once deployment completes.

Because this is a static app, no server runtime is needed.

## Run locally

Do **not** open `index.html` directly with `file://` for normal usage.

Use a local static server instead:

```bash
npx serve .
# or
python -m http.server 8080
```

Then open `http://localhost:3000` (or your chosen port). The app shows an inline warning banner when loaded via `file://` because ES module loading and persistent cache behavior can be restricted there.

## WebGPU compatibility

Generation requires WebGPU (`navigator.gpu`).

Recommended:
- Chrome desktop (recent version)
- Edge desktop (recent version)

If WebGPU is unavailable, the app disables generation controls and shows a notice.

## Curated model registry

Defined centrally in `models.config.js`:

| Model | Download Size | Est. VRAM / RAM | Default Steps | Role |
|---|---:|---:|---:|---|
| DreamLite (Fast / Default) | 3.6 GB | ~5–6 GB | 4 | Default text-to-image |
| Bonsai Image (Ultra-Light) | 3.9 GB | ~5–6 GB | 4 | Compact tier |
| Qwen-Image 2.1 (All-Rounder) | 9.3 GB | ~12–14 GB | 8 | Balanced tier |
| FLUX.3 Klein (Max Quality) | 13.1 GB | ~16–18 GB | 4 | Heavyweight tier |
| Kandinsky ImageSR 2.0 (optional upscaler) | 4.4 GB | ~6–7 GB | 1 | On-demand upscale action |

## Memory/storage behavior

- Requests storage persistence (`navigator.storage.persist()`) when first downloading a model.
- Displays browser free quota from `navigator.storage.estimate()`.
- Uses a strict model lifecycle:
  1. `not_downloaded`
  2. `downloading`
  3. `cached_unloaded`
  4. `ready`
- Disposes any currently loaded pipeline before switching to another model to reduce WebGPU OOM risk.
- Provides per-model cache clear action and resets model state accordingly.

## Hardware expectations

VRAM needs vary by browser, driver, and model precision. Expect larger models (like FLUX tier) to require high-memory desktop GPUs and ample system RAM.
