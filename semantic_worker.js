import { AutoModel, Tensor, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/dist/transformers.min.js";
import { loadFoilWasm } from "./foil.js";

const MODEL_ID = "onnx-community/dinov2-with-registers-small";
const IMAGENET_MEAN = [0.485, 0.456, 0.406];
const IMAGENET_STD = [0.229, 0.224, 0.225];
const IMG_SIZE = 224;
const PATCH_SIZE = 14;
const GRID_SIZE = IMG_SIZE / PATCH_SIZE; // 16
const PROJ_DIM = 48;

env.allowLocalModels = false;
env.useBrowserCache = true;

let foilApi = null;
let dinoModel = null;
let dinoLoadingPromise = null;
let activeBackend = null; // { device: "webgpu" | "wasm", dtype: string }

function postProgress(id, stage, pct, detail = "") {
  self.postMessage({ type: "progress", id, stage, pct, detail, backend: activeBackend });
}

async function ensureFoil() {
  if (foilApi) return foilApi;
  const wasmUrl = new URL("./foil_wasm.wasm", import.meta.url);
  const resp = await fetch(wasmUrl);
  if (!resp.ok) throw new Error(`Failed to fetch foil_wasm.wasm (${resp.status})`);
  const bytes = await resp.arrayBuffer();
  foilApi = await loadFoilWasm(bytes);
  return foilApi;
}

async function detectPreferredBackend() {
  if (typeof navigator !== "undefined" && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        const hasF16 = Boolean(adapter.features && adapter.features.has("shader-f16"));
        return { device: "webgpu", dtype: hasF16 ? "fp16" : "fp32" };
      }
    } catch (_) {
      // Fallback to WASM below
    }
  }
  return { device: "wasm", dtype: "q8" };
}

async function ensureDino(id) {
  if (dinoModel) return dinoModel;
  if (dinoLoadingPromise) return dinoLoadingPromise;

  dinoLoadingPromise = (async () => {
    const preferred = await detectPreferredBackend();
    const candidates =
      preferred.device === "webgpu"
        ? [preferred, { device: "wasm", dtype: "q8" }]
        : [preferred];

    let lastErr = null;
    for (const cfg of candidates) {
      try {
        activeBackend = cfg;
        postProgress(
          id,
          "loading_model",
          10,
          `${MODEL_ID} (${cfg.device.toUpperCase()} / ${cfg.dtype})`,
        );
        const model = await AutoModel.from_pretrained(MODEL_ID, {
          device: cfg.device,
          dtype: cfg.dtype,
          progress_callback: (ev) => {
            if (ev?.status === "progress" && ev.total > 0) {
              const p = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
              postProgress(
                id,
                "downloading_model",
                10 + Math.round(p * 0.25),
                `${ev.file || "onnx"} (${p}%)`,
              );
            }
          },
        });
        dinoModel = model;
        self.postMessage({ type: "backend", backend: activeBackend });
        return model;
      } catch (err) {
        lastErr = err;
        console.warn(`[semantic_worker] ${cfg.device} (${cfg.dtype}) failed, falling back:`, err);
      }
    }
    dinoLoadingPromise = null;
    throw lastErr || new Error("Failed to load DINOv2 model");
  })();

  return dinoLoadingPromise;
}

function buildNormalizedImageTensor(rgbaAllViews, numViews) {
  const hw = IMG_SIZE * IMG_SIZE;
  const out = new Float32Array(numViews * 3 * hw);
  const inv255 = 1 / 255;

  for (let v = 0; v < numViews; v++) {
    const srcBase = v * hw * 4;
    const dstR = v * 3 * hw;
    const dstG = dstR + hw;
    const dstB = dstG + hw;

    for (let y = 0; y < IMG_SIZE; y++) {
      // Flip Y so top-down image matches WebGL readPixels bottom-up layout consistently with faceId flip
      const srcRow = (IMG_SIZE - 1 - y) * IMG_SIZE;
      const dstRow = y * IMG_SIZE;
      for (let x = 0; x < IMG_SIZE; x++) {
        const s = srcBase + (srcRow + x) * 4;
        const d = dstRow + x;
        out[dstR + d] = (rgbaAllViews[s] * inv255 - IMAGENET_MEAN[0]) / IMAGENET_STD[0];
        out[dstG + d] = (rgbaAllViews[s + 1] * inv255 - IMAGENET_MEAN[1]) / IMAGENET_STD[1];
        out[dstB + d] = (rgbaAllViews[s + 2] * inv255 - IMAGENET_MEAN[2]) / IMAGENET_STD[2];
      }
    }
  }
  return new Tensor("float32", out, [numViews, 3, IMG_SIZE, IMG_SIZE]);
}

function decodeFaceIdViews(idRgbaAllViews, numViews) {
  const hw = IMG_SIZE * IMG_SIZE;
  const out = new Int32Array(numViews * hw);
  for (let v = 0; v < numViews; v++) {
    const srcBase = v * hw * 4;
    const dstBase = v * hw;
    for (let y = 0; y < IMG_SIZE; y++) {
      const srcRow = (IMG_SIZE - 1 - y) * IMG_SIZE;
      const dstRow = y * IMG_SIZE;
      for (let x = 0; x < IMG_SIZE; x++) {
        const s = srcBase + (srcRow + x) * 4;
        const r = idRgbaAllViews[s];
        const g = idRgbaAllViews[s + 1];
        const b = idRgbaAllViews[s + 2];
        const rawId = r | (g << 8) | (b << 16);
        out[dstBase + dstRow + x] = rawId === 0 ? -1 : rawId - 1;
      }
    }
  }
  return out;
}

function buildAdjacencyAndGeometry(positions, faces) {
  const faceCount = faces.length / 3;
  const centroids = new Float32Array(faceCount * 3);
  const normals = new Float32Array(faceCount * 3);

  for (let t = 0; t < faceCount; t++) {
    const a = faces[t * 3] * 3;
    const b = faces[t * 3 + 1] * 3;
    const c = faces[t * 3 + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];

    centroids[t * 3] = (ax + bx + cx) / 3;
    centroids[t * 3 + 1] = (ay + by + cy) / 3;
    centroids[t * 3 + 2] = (az + bz + cz) / 3;

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    normals[t * 3] = nx / nLen;
    normals[t * 3 + 1] = ny / nLen;
    normals[t * 3 + 2] = nz / nLen;
  }

  // Edge map -> dual triangle adjacency + shared vertex pairs for forcedSeams
  const nVerts = positions.length / 3;
  const edgeMap = new Map();
  const nbrs = Array.from({ length: faceCount }, () => []);
  const edgePairs = [];

  for (let t = 0; t < faceCount; t++) {
    const fv = [faces[t * 3], faces[t * 3 + 1], faces[t * 3 + 2]];
    for (let e = 0; e < 3; e++) {
      const va = fv[e];
      const vb = fv[(e + 1) % 3];
      if (va === vb) continue;
      const lo = va < vb ? va : vb;
      const hi = va < vb ? vb : va;
      const key = lo * nVerts + hi;
      const prev = edgeMap.get(key);
      if (prev === undefined) {
        edgeMap.set(key, { t0: t, va: lo, vb: hi });
      } else if (prev.t0 !== t && !prev.closed) {
        const t0 = prev.t0;
        const cos =
          normals[t0 * 3] * normals[t * 3] +
          normals[t0 * 3 + 1] * normals[t * 3 + 1] +
          normals[t0 * 3 + 2] * normals[t * 3 + 2];
        const w = 0.25 + 1.75 * Math.pow(Math.max(0, cos), 4);
        nbrs[t0].push({ nbr: t, w });
        nbrs[t].push({ nbr: t0, w });
        edgePairs.push({ t0, t1: t, va: prev.va, vb: prev.vb });
        prev.closed = true;
      }
    }
  }

  return { centroids, normals, nbrs, edgePairs };
}

function projectToLowDim(faceFeats, faceCount, hiddenDim, outDim) {
  // Deterministic seeded Gaussian orthogonalized projection (Johnson-Lindenstrauss)
  let seed = 0x5f3759df;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const randNormal = () => {
    const u1 = Math.max(1e-7, nextRand());
    const u2 = nextRand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  // Build [outDim x hiddenDim] random orthonormal basis via modified Gram-Schmidt
  const basis = new Float32Array(outDim * hiddenDim);
  for (let i = 0; i < outDim; i++) {
    const rowOff = i * hiddenDim;
    for (let j = 0; j < hiddenDim; j++) basis[rowOff + j] = randNormal();
    for (let k = 0; k < i; k++) {
      const prevOff = k * hiddenDim;
      let dot = 0;
      for (let j = 0; j < hiddenDim; j++) dot += basis[rowOff + j] * basis[prevOff + j];
      for (let j = 0; j < hiddenDim; j++) basis[rowOff + j] -= dot * basis[prevOff + j];
    }
    let norm = 0;
    for (let j = 0; j < hiddenDim; j++) norm += basis[rowOff + j] * basis[rowOff + j];
    norm = Math.sqrt(norm) || 1;
    for (let j = 0; j < hiddenDim; j++) basis[rowOff + j] /= norm;
  }

  // Center features first
  const mean = new Float32Array(hiddenDim);
  for (let t = 0; t < faceCount; t++) {
    const off = t * hiddenDim;
    for (let d = 0; d < hiddenDim; d++) mean[d] += faceFeats[off + d];
  }
  const invF = 1 / Math.max(1, faceCount);
  for (let d = 0; d < hiddenDim; d++) mean[d] *= invF;

  const proj = new Float32Array(faceCount * outDim);
  for (let t = 0; t < faceCount; t++) {
    const fOff = t * hiddenDim;
    const pOff = t * outDim;
    let sq = 0;
    for (let k = 0; k < outDim; k++) {
      const bOff = k * hiddenDim;
      let acc = 0;
      for (let d = 0; d < hiddenDim; d++) {
        acc += (faceFeats[fOff + d] - mean[d]) * basis[bOff + d];
      }
      proj[pOff + k] = acc;
      sq += acc * acc;
    }
    const invN = 1 / (Math.sqrt(sq) || 1);
    for (let k = 0; k < outDim; k++) proj[pOff + k] *= invN;
  }
  return proj;
}

function aggregateDinoToFaces(hiddenStateData, dims, faceIdViews, faceCount, nbrs) {
  const [numViews, seqLen, hiddenDim] = dims;
  const numPatchTokens = GRID_SIZE * GRID_SIZE;
  const tokenOffset = seqLen - numPatchTokens; // 1 CLS + 4 registers = 5
  const hw = IMG_SIZE * IMG_SIZE;

  const accum = new Float32Array(faceCount * hiddenDim);
  const counts = new Float32Array(faceCount);
  const scale = GRID_SIZE / IMG_SIZE;

  for (let v = 0; v < numViews; v++) {
    const viewTokBase = v * seqLen + tokenOffset;
    const idBase = v * hw;
    for (let y = 0; y < IMG_SIZE; y++) {
      const gy = (y + 0.5) * scale - 0.5;
      const y0 = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(gy)));
      const y1 = Math.max(0, Math.min(GRID_SIZE - 1, y0 + 1));
      const fy = Math.max(0, Math.min(1, gy - y0));

      for (let x = 0; x < IMG_SIZE; x++) {
        const fid = faceIdViews[idBase + y * IMG_SIZE + x];
        if (fid < 0 || fid >= faceCount) continue;

        const gx = (x + 0.5) * scale - 0.5;
        const x0 = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(gx)));
        const x1 = Math.max(0, Math.min(GRID_SIZE - 1, x0 + 1));
        const fx = Math.max(0, Math.min(1, gx - x0));

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const p00 = (viewTokBase + y0 * GRID_SIZE + x0) * hiddenDim;
        const p10 = (viewTokBase + y0 * GRID_SIZE + x1) * hiddenDim;
        const p01 = (viewTokBase + y1 * GRID_SIZE + x0) * hiddenDim;
        const p11 = (viewTokBase + y1 * GRID_SIZE + x1) * hiddenDim;

        const dst = fid * hiddenDim;
        for (let d = 0; d < hiddenDim; d++) {
          accum[dst + d] +=
            hiddenStateData[p00 + d] * w00 +
            hiddenStateData[p10 + d] * w10 +
            hiddenStateData[p01 + d] * w01 +
            hiddenStateData[p11 + d] * w11;
        }
        counts[fid] += 1;
      }
    }
  }

  let seenFaces = 0;
  for (let t = 0; t < faceCount; t++) {
    if (counts[t] > 0) {
      seenFaces++;
      const off = t * hiddenDim;
      let sq = 0;
      for (let d = 0; d < hiddenDim; d++) {
        const val = accum[off + d] / counts[t];
        accum[off + d] = val;
        sq += val * val;
      }
      const inv = 1 / (Math.sqrt(sq) || 1);
      for (let d = 0; d < hiddenDim; d++) accum[off + d] *= inv;
    }
  }

  // Propagate features to unseen crevice faces via BFS/iterative neighbor averaging
  let missing = faceCount - seenFaces;
  for (let pass = 0; pass < 16 && missing > 0; pass++) {
    const newlyFilled = [];
    for (let t = 0; t < faceCount; t++) {
      if (counts[t] > 0) continue;
      const list = nbrs[t];
      let found = 0;
      const buf = new Float32Array(hiddenDim);
      for (let i = 0; i < list.length; i++) {
        const nb = list[i].nbr;
        if (counts[nb] > 0) {
          const nOff = nb * hiddenDim;
          for (let d = 0; d < hiddenDim; d++) buf[d] += accum[nOff + d];
          found++;
        }
      }
      if (found > 0) newlyFilled.push({ t, buf });
    }
    if (newlyFilled.length === 0) break;
    for (const item of newlyFilled) {
      const off = item.t * hiddenDim;
      let sq = 0;
      for (let d = 0; d < hiddenDim; d++) sq += item.buf[d] * item.buf[d];
      const inv = 1 / (Math.sqrt(sq) || 1);
      for (let d = 0; d < hiddenDim; d++) accum[off + d] = item.buf[d] * inv;
      counts[item.t] = 1;
      missing--;
    }
  }

  return { faceFeats: accum, seenFaces, hiddenDim };
}

function kmeansAndSmooth({ projFeats, centroids, normals, nbrs, faceCount, kParts, geoWeight }) {
  const k = Math.max(2, Math.min(kParts, Math.max(2, Math.floor(faceCount / 12))));
  const fullDim = PROJ_DIM + 6;
  const vecs = new Float32Array(faceCount * fullDim);

  for (let t = 0; t < faceCount; t++) {
    const pOff = t * PROJ_DIM;
    const vOff = t * fullDim;
    for (let d = 0; d < PROJ_DIM; d++) vecs[vOff + d] = projFeats[pOff + d];
    vecs[vOff + PROJ_DIM] = centroids[t * 3] * geoWeight;
    vecs[vOff + PROJ_DIM + 1] = centroids[t * 3 + 1] * geoWeight;
    vecs[vOff + PROJ_DIM + 2] = centroids[t * 3 + 2] * geoWeight;
    const normW = geoWeight * 0.35;
    vecs[vOff + PROJ_DIM + 3] = normals[t * 3] * normW;
    vecs[vOff + PROJ_DIM + 4] = normals[t * 3 + 1] * normW;
    vecs[vOff + PROJ_DIM + 5] = normals[t * 3 + 2] * normW;
  }

  // Deterministic K-Means++ initialization
  const centers = new Float32Array(k * fullDim);
  const minDist = new Float32Array(faceCount).fill(Infinity);
  const firstIdx = Math.floor(faceCount * 0.37) % faceCount;
  centers.set(vecs.subarray(firstIdx * fullDim, (firstIdx + 1) * fullDim), 0);

  for (let c = 1; c < k; c++) {
    const prevOff = (c - 1) * fullDim;
    let bestIdx = 0;
    let bestD = -1;
    for (let t = 0; t < faceCount; t++) {
      const vOff = t * fullDim;
      let d2 = 0;
      for (let d = 0; d < fullDim; d++) {
        const diff = vecs[vOff + d] - centers[prevOff + d];
        d2 += diff * diff;
      }
      if (d2 < minDist[t]) minDist[t] = d2;
      if (minDist[t] > bestD) {
        bestD = minDist[t];
        bestIdx = t;
      }
    }
    centers.set(vecs.subarray(bestIdx * fullDim, (bestIdx + 1) * fullDim), c * fullDim);
  }

  const labels = new Uint32Array(faceCount);
  const clusterSums = new Float32Array(k * fullDim);
  const clusterCounts = new Uint32Array(k);

  for (let iter = 0; iter < 18; iter++) {
    clusterSums.fill(0);
    clusterCounts.fill(0);
    let changed = 0;

    for (let t = 0; t < faceCount; t++) {
      const vOff = t * fullDim;
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const cOff = c * fullDim;
        let d2 = 0;
        for (let d = 0; d < fullDim; d++) {
          const diff = vecs[vOff + d] - centers[cOff + d];
          d2 += diff * diff;
        }
        if (d2 < bestD) {
          bestD = d2;
          bestC = c;
        }
      }
      if (labels[t] !== bestC) {
        labels[t] = bestC;
        changed++;
      }
      clusterCounts[bestC]++;
      const sOff = bestC * fullDim;
      for (let d = 0; d < fullDim; d++) clusterSums[sOff + d] += vecs[vOff + d];
    }

    for (let c = 0; c < k; c++) {
      if (clusterCounts[c] > 0) {
        const inv = 1 / clusterCounts[c];
        const cOff = c * fullDim;
        for (let d = 0; d < fullDim; d++) centers[cOff + d] = clusterSums[cOff + d] * inv;
      }
    }
    if (iter > 2 && changed < Math.max(4, faceCount * 0.001)) break;
  }

  // Crease-aware MRF / Potts smoothing
  const nextLabels = new Uint32Array(labels);
  for (let pass = 0; pass < 6; pass++) {
    let flipped = 0;
    for (let t = 0; t < faceCount; t++) {
      const list = nbrs[t];
      if (!list.length) continue;

      const votes = new Float32Array(k);
      const curL = labels[t];
      // Data fidelity keeps affinity to own K-Means center
      votes[curL] += 1.05;
      for (let i = 0; i < list.length; i++) {
        const nb = list[i];
        votes[labels[nb.nbr]] += nb.w;
      }

      let bestL = curL;
      let bestW = -1;
      for (let c = 0; c < k; c++) {
        if (votes[c] > bestW) {
          bestW = votes[c];
          bestL = c;
        }
      }
      nextLabels[t] = bestL;
      if (bestL !== curL) flipped++;
    }
    labels.set(nextLabels);
    if (flipped === 0) break;
  }

  // Absorb tiny disconnected components so forcedSeams never shatter into noise
  const minCompFaces = Math.max(8, Math.floor(faceCount * 0.004));
  const visited = new Uint8Array(faceCount);
  const queue = new Int32Array(faceCount);
  for (let s = 0; s < faceCount; s++) {
    if (visited[s]) continue;
    const curL = labels[s];
    let head = 0, tail = 0;
    queue[tail++] = s;
    visited[s] = 1;
    while (head < tail) {
      const t = queue[head++];
      const list = nbrs[t];
      for (let i = 0; i < list.length; i++) {
        const nb = list[i].nbr;
        if (!visited[nb] && labels[nb] === curL) {
          visited[nb] = 1;
          queue[tail++] = nb;
        }
      }
    }
    if (tail < minCompFaces) {
      const borderVotes = new Map();
      for (let q = 0; q < tail; q++) {
        const list = nbrs[queue[q]];
        for (let i = 0; i < list.length; i++) {
          const nbl = labels[list[i].nbr];
          if (nbl !== curL) {
            borderVotes.set(nbl, (borderVotes.get(nbl) || 0) + list[i].w);
          }
        }
      }
      if (borderVotes.size > 0) {
        let bestL = curL, bestScore = -1;
        for (const [lbl, sc] of borderVotes.entries()) {
          if (sc > bestScore) { bestScore = sc; bestL = lbl; }
        }
        for (let q = 0; q < tail; q++) labels[queue[q]] = bestL;
      }
    }
  }

  // Compact part IDs 0..M-1
  const remap = new Map();
  let compactK = 0;
  for (let t = 0; t < faceCount; t++) {
    const raw = labels[t];
    let idx = remap.get(raw);
    if (idx === undefined) {
      idx = compactK++;
      remap.set(raw, idx);
    }
    labels[t] = idx;
  }

  return { partIds: labels, partCount: compactK };
}

function extractForcedSeams(partIds, edgePairs) {
  const seams = [];
  for (let i = 0; i < edgePairs.length; i++) {
    const ep = edgePairs[i];
    if (partIds[ep.t0] !== partIds[ep.t1]) {
      seams.push(ep.va, ep.vb);
    }
  }
  return new Uint32Array(seams);
}

function analyzeAndBuildGeometry(positions, faces, uvs, faceUvs, partIds = null) {
  const faceCount = faces.length / 3;
  const uvCount = uvs.length / 2;

  const parent = new Int32Array(uvCount);
  for (let i = 0; i < uvCount; i++) parent[i] = i;
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let t = 0; t < faceCount; t++) {
    union(faceUvs[t * 3], faceUvs[t * 3 + 1]);
    union(faceUvs[t * 3 + 1], faceUvs[t * 3 + 2]);
  }

  const rootToCid = new Map();
  const chartIds = new Uint32Array(faceCount);
  let nextCid = 0;
  let uvAreaSum = 0;
  const chartSignedSum = [];
  const triSigned = new Float64Array(faceCount);

  for (let t = 0; t < faceCount; t++) {
    const r = find(faceUvs[t * 3]);
    let cid = rootToCid.get(r);
    if (cid === undefined) {
      cid = nextCid++;
      rootToCid.set(r, cid);
      chartSignedSum.push(0);
    }
    chartIds[t] = cid;

    const ia = faceUvs[t * 3] * 2;
    const ib = faceUvs[t * 3 + 1] * 2;
    const ic = faceUvs[t * 3 + 2] * 2;
    const ax = uvs[ia], ay = uvs[ia + 1];
    const bx = uvs[ib], by = uvs[ib + 1];
    const cx = uvs[ic], cy = uvs[ic + 1];
    const sArea = 0.5 * ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay));
    triSigned[t] = sArea;
    chartSignedSum[cid] += sArea;
    uvAreaSum += Math.abs(sArea);
  }

  let flippedTris = 0;
  for (let t = 0; t < faceCount; t++) {
    const sign = chartSignedSum[chartIds[t]] >= 0 ? 1 : -1;
    if (triSigned[t] * sign <= -1e-12) flippedTris++;
  }

  let leakageFaces = 0;
  if (partIds && partIds.length === faceCount) {
    const chartPartCounts = Array.from({ length: nextCid }, () => new Map());
    for (let t = 0; t < faceCount; t++) {
      const m = chartPartCounts[chartIds[t]];
      const p = partIds[t];
      m.set(p, (m.get(p) || 0) + 1);
    }
    const domPart = new Int32Array(nextCid);
    for (let c = 0; c < nextCid; c++) {
      let bestP = -1, bestN = -1;
      for (const [p, n] of chartPartCounts[c].entries()) {
        if (n > bestN) { bestN = n; bestP = p; }
      }
      domPart[c] = bestP;
    }
    for (let t = 0; t < faceCount; t++) {
      if (partIds[t] !== domPart[chartIds[t]]) leakageFaces++;
    }
  }

  const pairMap = new Map();
  const splitV = [];
  const splitUv = [];
  const splitIndices = new Uint32Array(faceCount * 3);

  for (let i = 0; i < faceCount * 3; i++) {
    const vi = faces[i];
    const ui = faceUvs[i];
    const key = vi * 16777216 + ui;
    let outIdx = pairMap.get(key);
    if (outIdx === undefined) {
      outIdx = splitV.length / 3;
      pairMap.set(key, outIdx);
      splitV.push(positions[vi * 3], positions[vi * 3 + 1], positions[vi * 3 + 2]);
      splitUv.push(uvs[ui * 2], uvs[ui * 2 + 1]);
    }
    splitIndices[i] = outIdx;
  }

  // Seam edges in 3D space
  const qPos = (vi) =>
    `${Math.round(positions[vi * 3] * 1e4)},${Math.round(positions[vi * 3 + 1] * 1e4)},${Math.round(positions[vi * 3 + 2] * 1e4)}`;
  const qUv = (ui) =>
    `${Math.round(uvs[ui * 2] * 1e5)},${Math.round(uvs[ui * 2 + 1] * 1e5)}`;

  const edgeMap = new Map();
  for (let t = 0; t < faceCount; t++) {
    const fv = [faces[t * 3], faces[t * 3 + 1], faces[t * 3 + 2]];
    const fu = [faceUvs[t * 3], faceUvs[t * 3 + 1], faceUvs[t * 3 + 2]];
    for (let e = 0; e < 3; e++) {
      const a = fv[e], b = fv[(e + 1) % 3];
      const ua = fu[e], ub = fu[(e + 1) % 3];
      const ka = qPos(a), kb = qPos(b);
      const swap = ka > kb;
      const ek = swap ? `${kb}|${ka}` : `${ka}|${kb}`;
      const uk = swap ? `${qUv(ub)}|${qUv(ua)}` : `${qUv(ua)}|${qUv(ub)}`;
      const rec = edgeMap.get(ek);
      if (!rec) {
        edgeMap.set(ek, { a, b, uk, count: 1, seam: false });
      } else {
        rec.count++;
        if (rec.uk !== uk) rec.seam = true;
      }
    }
  }

  const seamList = [];
  for (const rec of edgeMap.values()) {
    if (rec.seam || rec.count === 1) {
      const a3 = rec.a * 3, b3 = rec.b * 3;
      seamList.push(
        positions[a3], positions[a3 + 1], positions[a3 + 2],
        positions[b3], positions[b3 + 1], positions[b3 + 2],
      );
    }
  }

  return {
    chartIds,
    chartCount: nextCid,
    coverage: uvAreaSum * 100,
    flippedTris,
    leakageFaces,
    leakagePct: faceCount > 0 ? (leakageFaces / faceCount) * 100 : 0,
    splitPositions: new Float32Array(splitV),
    splitUvs: new Float32Array(splitUv),
    splitIndices,
    seamPositions: new Float32Array(seamList),
  };
}

function buildPartBoundaryLines(positions, edgePairs, partIds) {
  const pts = [];
  for (let i = 0; i < edgePairs.length; i++) {
    const ep = edgePairs[i];
    if (partIds[ep.t0] !== partIds[ep.t1]) {
      const a = ep.va * 3, b = ep.vb * 3;
      pts.push(
        positions[a], positions[a + 1], positions[a + 2],
        positions[b], positions[b + 1], positions[b + 2],
      );
    }
  }
  return new Float32Array(pts);
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === "warmup") {
    try {
      await ensureFoil();
      const pref = await detectPreferredBackend();
      self.postMessage({ type: "ready", preferredBackend: pref });
    } catch (err) {
      self.postMessage({ type: "init_error", error: err?.message || String(err) });
    }
    return;
  }

  if (msg.type !== "run_semantic") return;

  const {
    id,
    positions,
    faces,
    beautyViewsRgba,
    faceIdViewsRgba,
    numViews,
    kParts = 10,
    geoWeight = 0.55,
    marginPx = 4,
    resolution = 1024,
    sdLimit = 4.2,
    fast = false,
    runBaseline = true,
  } = msg;

  try {
    const tTotal0 = performance.now();
    await ensureFoil();
    const model = await ensureDino(id);

    postProgress(id, "dino_infer", 40, `DINOv2-reg-small × ${numViews} views (${activeBackend.device.toUpperCase()})`);
    const tDino0 = performance.now();
    const pixelValues = buildNormalizedImageTensor(beautyViewsRgba, numViews);
    const outputs = await model({ pixel_values: pixelValues });
    const hidden = outputs.last_hidden_state;
    const hiddenData = hidden.data instanceof Float32Array ? hidden.data : new Float32Array(hidden.data);
    const dims = hidden.dims; // [N, 261, 384]
    const dinoMs = performance.now() - tDino0;

    postProgress(id, "cluster_3d", 62, "Projecting features to 3D faces + Potts MRF…");
    const tCluster0 = performance.now();
    const faceIdViews = decodeFaceIdViews(faceIdViewsRgba, numViews);
    const faceCount = faces.length / 3;
    const { centroids, normals, nbrs, edgePairs } = buildAdjacencyAndGeometry(positions, faces);
    const { faceFeats, seenFaces, hiddenDim } = aggregateDinoToFaces(
      hiddenData,
      dims,
      faceIdViews,
      faceCount,
      nbrs,
    );
    const projFeats = projectToLowDim(faceFeats, faceCount, hiddenDim, PROJ_DIM);
    const { partIds, partCount } = kmeansAndSmooth({
      projFeats,
      centroids,
      normals,
      nbrs,
      faceCount,
      kParts,
      geoWeight,
    });
    const forcedSeams = extractForcedSeams(partIds, edgePairs);
    const partBoundaryPositions = buildPartBoundaryLines(positions, edgePairs, partIds);
    const clusterMs = performance.now() - tCluster0;

    postProgress(id, "foil_semantic", 78, `foil WASM unwrapping with ${forcedSeams.length / 2} semantic seams…`);
    const tFoil0 = performance.now();
    const semRes = foilApi.unwrapAndPack({
      positions,
      faces,
      forcedSeams,
      marginPx,
      resolution,
      sdLimit,
      fast,
    });
    const semFoilMs = performance.now() - tFoil0;
    const semGeo = analyzeAndBuildGeometry(positions, faces, semRes.uvs, semRes.faceUvs, partIds);

    let baseline = null;
    if (runBaseline) {
      postProgress(id, "foil_baseline", 90, "Running pure geometric foil baseline for comparison…");
      const tBase0 = performance.now();
      const baseRes = foilApi.unwrapAndPack({
        positions,
        faces,
        forcedSeams: null,
        marginPx,
        resolution,
        sdLimit,
        fast,
      });
      const baseFoilMs = performance.now() - tBase0;
      const baseGeo = analyzeAndBuildGeometry(positions, faces, baseRes.uvs, baseRes.faceUvs, partIds);
      baseline = {
        foilMs: baseFoilMs,
        chartCount: baseRes.stats.chart_count ?? baseGeo.chartCount,
        coverage: baseGeo.coverage,
        flippedTris: baseGeo.flippedTris,
        leakageFaces: baseGeo.leakageFaces,
        leakagePct: baseGeo.leakagePct,
        chartIds: baseGeo.chartIds,
        splitPositions: baseGeo.splitPositions,
        splitUvs: baseGeo.splitUvs,
        splitIndices: baseGeo.splitIndices,
        seamPositions: baseGeo.seamPositions,
        rawUvs: baseRes.uvs,
        rawFaceUvs: baseRes.faceUvs,
      };
    }

    const totalMs = performance.now() - tTotal0;
    const payload = {
      type: "semantic_result",
      id,
      backend: activeBackend,
      totalMs,
      dinoMs,
      clusterMs,
      foilMs: semFoilMs,
      seenFaces,
      faceCount,
      inputVertCount: positions.length / 3,
      partCount,
      forcedSeamEdges: forcedSeams.length / 2,
      chartCount: semRes.stats.chart_count ?? semGeo.chartCount,
      packScale: semRes.stats.pack_scale ?? 0,
      coverage: semGeo.coverage,
      flippedTris: semGeo.flippedTris,
      leakageFaces: semGeo.leakageFaces,
      leakagePct: semGeo.leakagePct,
      partIds,
      partBoundaryPositions,
      rawUvs: semRes.uvs,
      rawFaceUvs: semRes.faceUvs,
      chartIds: semGeo.chartIds,
      splitPositions: semGeo.splitPositions,
      splitUvs: semGeo.splitUvs,
      splitIndices: semGeo.splitIndices,
      seamPositions: semGeo.seamPositions,
      baseline,
    };

    const transfers = [
      payload.partIds.buffer,
      payload.partBoundaryPositions.buffer,
      payload.rawUvs.buffer,
      payload.rawFaceUvs.buffer,
      payload.chartIds.buffer,
      payload.splitPositions.buffer,
      payload.splitUvs.buffer,
      payload.splitIndices.buffer,
      payload.seamPositions.buffer,
    ];
    if (baseline) {
      transfers.push(
        baseline.chartIds.buffer,
        baseline.splitPositions.buffer,
        baseline.splitUvs.buffer,
        baseline.splitIndices.buffer,
        baseline.seamPositions.buffer,
        baseline.rawUvs.buffer,
        baseline.rawFaceUvs.buffer,
      );
    }
    self.postMessage(payload, transfers);
  } catch (err) {
    self.postMessage({ type: "error", id, error: err?.message || String(err) });
  }
};
