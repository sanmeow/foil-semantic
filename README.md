# foil-semantic-uv (GitHub Pages / Static Site)

Pure-browser **AI Semantic Part-Aware UV Unwrapper**: runs **DINOv2-with-registers-small** in WebGPU (with automatic WASM `q8` fallback) via Transformers.js v3 to segment 3D semantic part boundaries from 8 rendered viewpoints + 24-bit Face-ID projection, then enforces `forcedSeams` inside **foil WebAssembly** for zero cross-part UV leakage.

## Features
- **Zero backend server**: 100% client-side AI + WebAssembly. Meshes never leave the user's browser.
- **WebGPU accelerated**: Uses `onnx-community/dinov2-with-registers-small` (`fp16`/`fp32`) when `navigator.gpu` is available, falling back cleanly to ONNX Runtime WASM (`q8`).
- **4 Interactive Views**: Semantic UV Islands, AI Semantic Parts (+ boundary curves), Pure Geometric `foil` baseline comparison, and Checkerboard.
- **Ready for GitHub Pages / Vercel**: Upload all files cleanly (includes `.nojekyll` and uses `./three/`, never `./vendor/`).

## Built-in Samples
- `samples/spot.obj` — Keenan Crane's Spot (CC0)
- `samples/suzanne.obj` — Blender Suzanne (CC0)
