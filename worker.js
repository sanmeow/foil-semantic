import { loadFoilWasm } from "./foil.js";

let foilApi = null;

async function init() {
  try {
    const wasmUrl = new URL("./foil_wasm.wasm", import.meta.url);
    const resp = await fetch(wasmUrl);
    if (!resp.ok) throw new Error(`Failed to fetch foil_wasm.wasm (${resp.status})`);
    const bytes = await resp.arrayBuffer();
    foilApi = await loadFoilWasm(bytes);
    self.postMessage({ type: "ready" });
  } catch (err) {
    self.postMessage({ type: "init_error", error: err?.message || String(err) });
  }
}

function analyzeAndBuildGeometry(positions, faces, uvs, faceUvs) {
  const faceCount = faces.length / 3;
  const uvCount = uvs.length / 2;

  // Union-Find over UV indices to identify connected charts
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
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let t = 0; t < faceCount; t++) {
    const u0 = faceUvs[t * 3];
    const u1 = faceUvs[t * 3 + 1];
    const u2 = faceUvs[t * 3 + 2];
    union(u0, u1);
    union(u1, u2);
  }

  const rootToCid = new Map();
  const chartIds = new Uint32Array(faceCount);
  let nextCid = 0;
  let uvAreaSum = 0;

  // First pass: assign chart IDs and accumulate signed 2D area per chart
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

  // Build split indexed buffers (deduplicating (v_idx, uv_idx) pairs) for smooth WebGL & clean GLB export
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

  // Detect UV seam edges in 3D space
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
      let rec = edgeMap.get(ek);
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
    splitPositions: new Float32Array(splitV),
    splitUvs: new Float32Array(splitUv),
    splitIndices,
    seamPositions: new Float32Array(seamList),
  };
}

self.onmessage = (ev) => {
  const msg = ev.data;
  if (msg?.type !== "unwrap") return;
  if (!foilApi) {
    self.postMessage({ type: "error", id: msg.id, error: "WASM is not initialized yet" });
    return;
  }

  try {
    const t0 = performance.now();
    const res = foilApi.unwrapAndPack({
      positions: msg.positions,
      faces: msg.faces,
      marginPx: msg.marginPx,
      resolution: msg.resolution,
      sdLimit: msg.sdLimit,
      fast: msg.fast,
    });
    const timeMs = performance.now() - t0;

    const geo = analyzeAndBuildGeometry(msg.positions, msg.faces, res.uvs, res.faceUvs);

    const payload = {
      type: "result",
      id: msg.id,
      timeMs,
      chartCount: res.stats.chart_count ?? geo.chartCount,
      packScale: res.stats.pack_scale ?? 0,
      coverage: geo.coverage,
      flippedTris: geo.flippedTris,
      faceCount: msg.faces.length / 3,
      inputVertCount: msg.positions.length / 3,
      uvCount: res.uvs.length / 2,
      rawUvs: res.uvs,
      rawFaceUvs: res.faceUvs,
      chartIds: geo.chartIds,
      splitPositions: geo.splitPositions,
      splitUvs: geo.splitUvs,
      splitIndices: geo.splitIndices,
      seamPositions: geo.seamPositions,
    };

    self.postMessage(payload, [
      payload.rawUvs.buffer,
      payload.rawFaceUvs.buffer,
      payload.chartIds.buffer,
      payload.splitPositions.buffer,
      payload.splitUvs.buffer,
      payload.splitIndices.buffer,
      payload.seamPositions.buffer,
    ]);
  } catch (err) {
    self.postMessage({ type: "error", id: msg.id, error: err?.message || String(err) });
  }
};

init();
