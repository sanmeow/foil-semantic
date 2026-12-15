import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

const PALETTE = [
  "#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa",
  "#f97316", "#22d3ee", "#84cc16", "#e879f9", "#60a5fa",
  "#2dd4bf", "#facc15", "#f43f5e", "#818cf8", "#4ade80",
];

const PART_PALETTE = [
  "#f97316", "#38bdf8", "#a855f7", "#22c55e", "#facc15",
  "#ec4899", "#14b8a6", "#6366f1", "#ef4444", "#84cc16",
  "#06b6d4", "#f59e0b", "#d946ef", "#10b981", "#3b82f6", "#fb7185",
];

const VIEW_SIZE = 224;
const VIEW_ANGLES = [
  { az: 0, el: 20 },
  { az: 60, el: -8 },
  { az: 120, el: 22 },
  { az: 180, el: -10 },
  { az: 240, el: 20 },
  { az: 300, el: -8 },
  { az: 35, el: 64 },
  { az: 215, el: -52 },
];

const I18N = {
  zh: {
    privacy: "100% 瀏覽器本地 AI + WASM · 模型不上傳伺服器",
    subtitle: "先用瀏覽器本地 DINOv2 (WebGPU / WASM 自動切換) 多視角辨識 3D 語意部位邊界，再鎖定 forcedSeams 交由 foil WebAssembly 展開 0 跨區漏色的乾淨 UV 圖集。",
    dropTitle: "拖放 3D 檔案到這裡（支援 .glb / .gltf / .obj / .stl）",
    dropHint: "或點右側按鈕選取本機檔案／載入內建 CC0 示範模型",
    chooseFile: "選擇 3D 檔案",
    sampleSpot: "示範：Spot 小牛",
    sampleSuzanne: "示範：猴頭",
    sampleTorus: "示範：環面",
    bigFast: "用快速模式展開 (推薦)",
    bigFull: "仍以完整模式展開",
    modeSemIslands: "語意 UV 一島一色",
    modeParts: "AI 語意分件部位",
    modeBaseline: "純幾何 foil 對照",
    modeChecker: "純棋盤格",
    showSeams: "顯示紅線接縫",
    resetCam: "重設視角",
    pane3d: "3D 模型預覽（WebGL）",
    pane3dHint: "拖曳旋轉 · 滾輪縮放 · 紅線 = UV 接縫 / 語意邊界",
    paneUv: "2D UV 圖集展開結果（0..1 空間）",
    paneUvHint: "同色區塊 = 同一張 UV 島嶼",
    working: "正在執行語意分件＋展開 UV…",
    stParts: "AI 語意部位 / 強制縫線",
    stCharts: "UV 島嶼數 (語意 / 純幾何)",
    stCov: "圖集空間利用率",
    stLeak: "跨部位漏色面 (目標 0%)",
    stTime: "總耗時 (DINO + foil)",
    stFaces: "焊接後三角面數 / 翻轉",
    advTitle: "進階 AI 分件與 UV 參數（選填，一般使用者可直接用預設值）",
    lblParts: "目標語意部位數 (K)",
    lblGeo: "3D 幾何連續權重",
    lblRes: "目標貼圖解析度",
    lblMargin: "島嶼間距 (px)",
    lblSd: "拉伸上限 (sdLimit)",
    lblFast: "快速模式 (fast)",
    lblBaseline: "同步跑純幾何 foil 對照",
    btnRerun: "重新分析並拆 UV",
    dlGlb: "下載語意 UV .glb",
    dlColoredGlb: "下載一島一色 .glb",
    dlObj: "下載 .obj",
    dlPng: "下載 UV 佈局圖 .png",
    footerNote: "純靜態網頁 · 支援 GitHub Pages / Vercel 一鍵部署（DINOv2-reg-small WebGPU + foil WASM）",
  },
  en: {
    privacy: "100% Local WebGPU AI + WASM · Models Never Leave Your Device",
    subtitle: "DINOv2-reg-small (WebGPU with auto WASM fallback) detects 3D semantic part boundaries from multi-view renders, then locks forcedSeams inside foil WASM for zero-leakage UV islands.",
    dropTitle: "Drop a 3D file here (.glb / .gltf / .obj / .stl)",
    dropHint: "Or pick a local file / load a built-in CC0 sample mesh",
    chooseFile: "Choose 3D File",
    sampleSpot: "Sample: Spot Cow",
    sampleSuzanne: "Sample: Suzanne",
    sampleTorus: "Sample: Torus",
    bigFast: "Unwrap in Fast Mode (Recommended)",
    bigFull: "Unwrap in Full Quality",
    modeSemIslands: "Semantic UV Islands",
    modeParts: "AI Semantic Parts",
    modeBaseline: "Pure Geo Baseline",
    modeChecker: "UV Checker",
    showSeams: "Show Red Seams",
    resetCam: "Reset Camera",
    pane3d: "3D Preview (WebGL)",
    pane3dHint: "Drag to orbit · Scroll to zoom · Red = UV Seams / Part Borders",
    paneUv: "2D UV Atlas (0..1 space)",
    paneUvHint: "Each color = one connected UV island",
    working: "Running DINOv2 segmentation + foil UV unwrap…",
    stParts: "AI Parts / Forced Seams",
    stCharts: "UV Islands (Sem / Geo)",
    stCov: "Atlas Coverage",
    stLeak: "Cross-Part Leakage (0% ideal)",
    stTime: "Total Runtime (AI + foil)",
    stFaces: "Welded Faces / Flips",
    advTitle: "Advanced Semantic & UV Options (Optional)",
    lblParts: "Target Semantic Parts (K)",
    lblGeo: "3D Continuity Weight",
    lblRes: "Target Texture Size",
    lblMargin: "Island Margin (px)",
    lblSd: "Stretch Limit (sdLimit)",
    lblFast: "Fast Preview Mode",
    lblBaseline: "Also Run Pure Geometric Baseline",
    btnRerun: "Re-analyze & Unwrap",
    dlGlb: "Download Semantic UV .glb",
    dlColoredGlb: "Download Island-Colored .glb",
    dlObj: "Download .obj",
    dlPng: "Download UV Layout .png",
    footerNote: "Pure Static Site · Ready for GitHub Pages / Vercel (DINOv2-reg-small WebGPU + foil WASM)",
  },
};

const el = (id) => document.getElementById(id);

const state = {
  lang: "zh",
  worker: null,
  workerReady: false,
  reqId: 0,
  viewMode: "semantic_islands",
  meshName: "spot.obj",
  rawPositions: null,
  rawFaces: null,
  normCenter: [0, 0, 0],
  normScale: 1,
  beautySourceGroup: null,
  result: null,
  meshGroup: null,
  threeMesh: null,
  seamLines: null,
  partLines: null,
  materials: {},
};

// --- Main Three.js Viewport ---
const canvas3d = el("canvas3d");
const wrap3d = el("wrap3d");
const renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b101b);

const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
camera.position.set(1.6, 1.1, 2.2);

const controls = new OrbitControls(camera, canvas3d);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.15));
const dir1 = new THREE.DirectionalLight(0xffffff, 1.4);
dir1.position.set(2.5, 4.0, 3.0);
scene.add(dir1);
const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.75);
dir2.position.set(-3.0, -1.0, -2.5);
scene.add(dir2);

function resize3d() {
  const w = wrap3d.clientWidth || 600;
  const h = wrap3d.clientHeight || 430;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
resize3d();
animate();
window.addEventListener("resize", () => {
  resize3d();
  drawUvCanvas();
});

// --- Language Toggle ---
function applyLang(lang) {
  state.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.dataset.i18n;
    if (I18N[lang]?.[key]) node.textContent = I18N[lang][key];
  });
}
el("langBtn").addEventListener("click", () => applyLang(state.lang === "zh" ? "en" : "zh"));

// --- Mesh Welding & Normalization ---
function weldAndNormalize(flatPositions, rawTris, beautyRoot = null) {
  const nRawTri = Math.floor(rawTris.length / 3);
  const vertMap = new Map();
  const weldedPos = [];
  const weldedFaces = [];

  for (let t = 0; t < nRawTri; t++) {
    const i0 = rawTris[t * 3];
    const i1 = rawTris[t * 3 + 1];
    const i2 = rawTris[t * 3 + 2];
    const tri = [i0, i1, i2];
    const outIdx = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const vi = tri[k];
      const x = flatPositions[vi * 3];
      const y = flatPositions[vi * 3 + 1];
      const z = flatPositions[vi * 3 + 2];
      const key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
      let wIdx = vertMap.get(key);
      if (wIdx === undefined) {
        wIdx = weldedPos.length / 3;
        vertMap.set(key, wIdx);
        weldedPos.push(x, y, z);
      }
      outIdx[k] = wIdx;
    }
    if (outIdx[0] !== outIdx[1] && outIdx[1] !== outIdx[2] && outIdx[2] !== outIdx[0]) {
      weldedFaces.push(outIdx[0], outIdx[1], outIdx[2]);
    }
  }

  const nV = weldedPos.length / 3;
  if (!nV || !weldedFaces.length) throw new Error("Mesh has no valid triangles");

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < nV; i++) {
    const x = weldedPos[i * 3], y = weldedPos[i * 3 + 1], z = weldedPos[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  let maxR = 1e-6;
  for (let i = 0; i < nV; i++) {
    const d = Math.hypot(weldedPos[i * 3] - cx, weldedPos[i * 3 + 1] - cy, weldedPos[i * 3 + 2] - cz);
    if (d > maxR) maxR = d;
  }

  const outPos = new Float32Array(weldedPos.length);
  for (let i = 0; i < nV; i++) {
    outPos[i * 3] = (weldedPos[i * 3] - cx) / maxR;
    outPos[i * 3 + 1] = (weldedPos[i * 3 + 1] - cy) / maxR;
    outPos[i * 3 + 2] = (weldedPos[i * 3 + 2] - cz) / maxR;
  }

  let wrappedBeauty = null;
  if (beautyRoot) {
    const offsetGrp = new THREE.Group();
    offsetGrp.position.set(-cx, -cy, -cz);
    offsetGrp.add(beautyRoot);
    const scaleGrp = new THREE.Group();
    scaleGrp.scale.setScalar(1 / maxR);
    scaleGrp.add(offsetGrp);
    scaleGrp.updateMatrixWorld(true);
    wrappedBeauty = scaleGrp;
  }

  return {
    positions: outPos,
    faces: new Uint32Array(weldedFaces),
    center: [cx, cy, cz],
    scale: 1 / maxR,
    beautyRoot: wrappedBeauty,
  };
}

function parseObjText(text) {
  const pos = [];
  const faces = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === "#") continue;
    if (line.startsWith("v ")) {
      const p = line.split(/\s+/);
      if (p.length >= 4) pos.push(parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3]));
    } else if (line.startsWith("f ")) {
      const p = line.split(/\s+/).slice(1);
      const vCount = pos.length / 3;
      const idx = [];
      for (const tok of p) {
        const v = parseInt(tok.split("/")[0], 10);
        if (Number.isFinite(v)) idx.push(v > 0 ? v - 1 : vCount + v);
      }
      for (let k = 1; k + 1 < idx.length; k++) faces.push(idx[0], idx[k], idx[k + 1]);
    }
  }
  return weldAndNormalize(new Float32Array(pos), new Uint32Array(faces), null);
}

function extractIndexedMesh(rootOrGeom, preserveBeauty = false) {
  const worldPos = [];
  const rawTris = [];
  let vertOffset = 0;

  const pushGeom = (geom, mat) => {
    const posAttr = geom.getAttribute("position");
    if (!posAttr) return;
    const v = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i);
      if (mat) v.applyMatrix4(mat);
      worldPos.push(v.x, v.y, v.z);
    }
    if (geom.index) {
      const idx = geom.index.array;
      for (let i = 0; i + 2 < idx.length; i += 3) {
        rawTris.push(vertOffset + idx[i], vertOffset + idx[i + 1], vertOffset + idx[i + 2]);
      }
    } else {
      for (let i = 0; i + 2 < posAttr.count; i += 3) {
        rawTris.push(vertOffset + i, vertOffset + i + 1, vertOffset + i + 2);
      }
    }
    vertOffset += posAttr.count;
  };

  if (rootOrGeom.isBufferGeometry) {
    pushGeom(rootOrGeom, null);
  } else {
    rootOrGeom.updateMatrixWorld(true);
    rootOrGeom.traverse((obj) => {
      if (obj.isMesh && obj.geometry) pushGeom(obj.geometry, obj.matrixWorld);
    });
  }
  return weldAndNormalize(
    new Float32Array(worldPos),
    new Uint32Array(rawTris),
    preserveBeauty && !rootOrGeom.isBufferGeometry ? rootOrGeom : null,
  );
}

function makeTorus(majorSeg = 48, minorSeg = 24, R = 0.7, r = 0.28) {
  const pos = [];
  const faces = [];
  for (let i = 0; i < majorSeg; i++) {
    const u = (i / majorSeg) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j < minorSeg; j++) {
      const v = (j / minorSeg) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      pos.push((R + r * cv) * cu, r * sv, (R + r * cv) * su);
    }
  }
  for (let i = 0; i < majorSeg; i++) {
    const ni = (i + 1) % majorSeg;
    for (let j = 0; j < minorSeg; j++) {
      const nj = (j + 1) % minorSeg;
      const a = i * minorSeg + j, b = ni * minorSeg + j, c = ni * minorSeg + nj, d = i * minorSeg + nj;
      faces.push(a, b, c, a, c, d);
    }
  }
  return weldAndNormalize(new Float32Array(pos), new Uint32Array(faces), null);
}

// --- Offscreen 8-View Rendering for DINOv2 (Beauty + 24-bit Face IDs) ---
function captureMultiViewBuffers(positions, faces, beautyRoot) {
  const numViews = VIEW_ANGLES.length;
  const hw = VIEW_SIZE * VIEW_SIZE;
  const beautyViewsRgba = new Uint8Array(numViews * hw * 4);
  const faceIdViewsRgba = new Uint8Array(numViews * hw * 4);

  const prevTarget = renderer.getRenderTarget();
  const prevClearColor = renderer.getClearColor(new THREE.Color());
  const prevClearAlpha = renderer.getClearAlpha();
  const prevToneMapping = renderer.toneMapping;
  const prevOutputCs = renderer.outputColorSpace;

  const beautyTarget = new THREE.WebGLRenderTarget(VIEW_SIZE, VIEW_SIZE, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.UnsignedByteType,
    colorSpace: THREE.SRGBColorSpace,
    depthBuffer: true,
  });
  const idTarget = new THREE.WebGLRenderTarget(VIEW_SIZE, VIEW_SIZE, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    type: THREE.UnsignedByteType,
    colorSpace: THREE.LinearSRGBColorSpace,
    depthBuffer: true,
  });

  // 1) Beauty scene
  const bScene = new THREE.Scene();
  bScene.background = new THREE.Color(0xdce4ee);
  bScene.add(new THREE.AmbientLight(0xffffff, 0.75));
  bScene.add(new THREE.HemisphereLight(0xf8fafc, 0x64748b, 0.9));
  const kl = new THREE.DirectionalLight(0xffffff, 1.35);
  kl.position.set(2.5, 4.0, 3.0);
  bScene.add(kl);
  const fl = new THREE.DirectionalLight(0xe2e8f0, 0.85);
  fl.position.set(-3.0, -1.5, -2.5);
  bScene.add(fl);

  let tempBeautyGeom = null;
  let tempBeautyMat = null;
  if (beautyRoot) {
    bScene.add(beautyRoot);
  } else {
    tempBeautyGeom = new THREE.BufferGeometry();
    tempBeautyGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    tempBeautyGeom.setIndex(new THREE.BufferAttribute(faces, 1));
    tempBeautyGeom.computeVertexNormals();
    tempBeautyMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.48,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    bScene.add(new THREE.Mesh(tempBeautyGeom, tempBeautyMat));
  }

  // 2) Exact 24-bit Face-ID scene (non-indexed flat color per triangle)
  const faceCount = faces.length / 3;
  const idPos = new Float32Array(faceCount * 9);
  const idCol = new Float32Array(faceCount * 9);
  for (let t = 0; t < faceCount; t++) {
    const a = faces[t * 3] * 3, b = faces[t * 3 + 1] * 3, c = faces[t * 3 + 2] * 3;
    const o = t * 9;
    idPos[o] = positions[a]; idPos[o + 1] = positions[a + 1]; idPos[o + 2] = positions[a + 2];
    idPos[o + 3] = positions[b]; idPos[o + 4] = positions[b + 1]; idPos[o + 5] = positions[b + 2];
    idPos[o + 6] = positions[c]; idPos[o + 7] = positions[c + 1]; idPos[o + 8] = positions[c + 2];

    const enc = t + 1;
    const cr = (enc & 255) / 255;
    const cg = ((enc >> 8) & 255) / 255;
    const cb = ((enc >> 16) & 255) / 255;
    for (let k = 0; k < 3; k++) {
      idCol[o + k * 3] = cr;
      idCol[o + k * 3 + 1] = cg;
      idCol[o + k * 3 + 2] = cb;
    }
  }
  const idGeom = new THREE.BufferGeometry();
  idGeom.setAttribute("position", new THREE.BufferAttribute(idPos, 3));
  idGeom.setAttribute("aFaceColor", new THREE.BufferAttribute(idCol, 3));
  const idMat = new THREE.ShaderMaterial({
    vertexShader: `
      attribute vec3 aFaceColor;
      varying vec3 vFaceColor;
      void main() {
        vFaceColor = aFaceColor;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vFaceColor;
      void main() {
        gl_FragColor = vec4(vFaceColor, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    toneMapped: false,
    blending: THREE.NoBlending,
  });
  const idScene = new THREE.Scene();
  idScene.background = null;
  idScene.add(new THREE.Mesh(idGeom, idMat));

  const viewCam = new THREE.PerspectiveCamera(40, 1, 0.05, 50);
  const viewBuf = new Uint8Array(hw * 4);
  renderer.toneMapping = THREE.NoToneMapping;

  const dist = 2.65;
  for (let v = 0; v < numViews; v++) {
    const { az, el: elev } = VIEW_ANGLES[v];
    const phi = (az * Math.PI) / 180;
    const theta = (elev * Math.PI) / 180;
    const rCos = Math.cos(theta) * dist;
    viewCam.position.set(rCos * Math.sin(phi), Math.sin(theta) * dist, rCos * Math.cos(phi));
    viewCam.lookAt(0, 0, 0);
    viewCam.updateMatrixWorld(true);

    // Beauty pass
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setRenderTarget(beautyTarget);
    renderer.setClearColor(0xdce4ee, 1);
    renderer.clear();
    renderer.render(bScene, viewCam);
    renderer.readRenderTargetPixels(beautyTarget, 0, 0, VIEW_SIZE, VIEW_SIZE, viewBuf);
    beautyViewsRgba.set(viewBuf, v * hw * 4);

    // Face-ID pass
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setRenderTarget(idTarget);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(idScene, viewCam);
    renderer.readRenderTargetPixels(idTarget, 0, 0, VIEW_SIZE, VIEW_SIZE, viewBuf);
    faceIdViewsRgba.set(viewBuf, v * hw * 4);
  }

  // Restore viewport renderer state & cleanup
  if (beautyRoot) bScene.remove(beautyRoot);
  if (tempBeautyGeom) tempBeautyGeom.dispose();
  if (tempBeautyMat) tempBeautyMat.dispose();
  idGeom.dispose();
  idMat.dispose();
  beautyTarget.dispose();
  idTarget.dispose();

  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClearColor, prevClearAlpha);
  renderer.toneMapping = prevToneMapping;
  renderer.outputColorSpace = prevOutputCs;

  return { beautyViewsRgba, faceIdViewsRgba, numViews };
}

// --- Texture Generators ---
function buildCheckerCanvas(size = 1024, cells = 32) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const ctx = cv.getContext("2d");
  const step = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = ((x + y) & 1) === 0 ? "#e2e8f0" : "#475569";
      ctx.fillRect(x * step, y * step, step, step);
    }
  }
  return cv;
}

function buildIslandAtlasCanvas(rawUvs, rawFaceUvs, chartIds, size = 1024, withChecker = true) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#1c222e";
  ctx.fillRect(0, 0, size, size);

  const faceCount = rawFaceUvs.length / 3;
  for (let t = 0; t < faceCount; t++) {
    const i0 = rawFaceUvs[t * 3] * 2;
    const i1 = rawFaceUvs[t * 3 + 1] * 2;
    const i2 = rawFaceUvs[t * 3 + 2] * 2;
    const x0 = rawUvs[i0] * size, y0 = (1 - rawUvs[i0 + 1]) * size;
    const x1 = rawUvs[i1] * size, y1 = (1 - rawUvs[i1 + 1]) * size;
    const x2 = rawUvs[i2] * size, y2 = (1 - rawUvs[i2 + 1]) * size;
    const col = PALETTE[chartIds[t] % PALETTE.length];
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }

  if (withChecker) {
    const cells = 32;
    const step = size / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        ctx.fillStyle = ((x + y) & 1) === 0 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.14)";
        ctx.fillRect(x * step, y * step, step, step);
      }
    }
  }
  return cv;
}

function buildPartVertexColoredGeometry(positions, faces, partIds) {
  const faceCount = faces.length / 3;
  const outPos = new Float32Array(faceCount * 9);
  const outCol = new Float32Array(faceCount * 9);
  const c = new THREE.Color();
  for (let t = 0; t < faceCount; t++) {
    c.set(PART_PALETTE[partIds[t] % PART_PALETTE.length]);
    const a = faces[t * 3] * 3, b = faces[t * 3 + 1] * 3, d = faces[t * 3 + 2] * 3;
    const o = t * 9;
    outPos[o] = positions[a]; outPos[o + 1] = positions[a + 1]; outPos[o + 2] = positions[a + 2];
    outPos[o + 3] = positions[b]; outPos[o + 4] = positions[b + 1]; outPos[o + 5] = positions[b + 2];
    outPos[o + 6] = positions[d]; outPos[o + 7] = positions[d + 1]; outPos[o + 8] = positions[d + 2];
    for (let k = 0; k < 3; k++) {
      outCol[o + k * 3] = c.r;
      outCol[o + k * 3 + 1] = c.g;
      outCol[o + k * 3 + 2] = c.b;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(outPos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(outCol, 3));
  g.computeVertexNormals();
  return g;
}

// --- 2D UV Canvas ---
function drawUvCanvas() {
  const cv = el("canvasUv");
  const rect = cv.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.max(1, Math.floor(rect.width * dpr));
  cv.height = Math.max(1, Math.floor(rect.height * dpr));
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const w = rect.width, h = rect.height;
  ctx.fillStyle = "#0a0e16";
  ctx.fillRect(0, 0, w, h);

  const pad = 18;
  const size = Math.max(10, Math.min(w, h) - pad * 2);
  const ox = (w - size) * 0.5, oy = (h - size) * 0.5;

  ctx.fillStyle = "#111827";
  ctx.fillRect(ox, oy, size, size);
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 8; i++) {
    const p = (i / 8) * size;
    ctx.beginPath();
    ctx.moveTo(ox + p, oy); ctx.lineTo(ox + p, oy + size);
    ctx.moveTo(ox, oy + p); ctx.lineTo(ox + size, oy + p);
    ctx.stroke();
  }
  ctx.strokeStyle = state.viewMode === "baseline_islands" ? "#fbbf24" : "#38bdf8";
  ctx.strokeRect(ox, oy, size, size);

  const r = state.result;
  if (!r) return;

  const useBase = state.viewMode === "baseline_islands" && r.baseline;
  const rawUvs = useBase ? r.baseline.rawUvs : r.rawUvs;
  const rawFaceUvs = useBase ? r.baseline.rawFaceUvs : r.rawFaceUvs;
  const colorIds =
    state.viewMode === "semantic_parts"
      ? r.partIds
      : useBase
        ? r.baseline.chartIds
        : r.chartIds;
  const pal = state.viewMode === "semantic_parts" ? PART_PALETTE : PALETTE;

  const faceCount = rawFaceUvs.length / 3;
  for (let t = 0; t < faceCount; t++) {
    const i0 = rawFaceUvs[t * 3] * 2;
    const i1 = rawFaceUvs[t * 3 + 1] * 2;
    const i2 = rawFaceUvs[t * 3 + 2] * 2;
    const x0 = ox + rawUvs[i0] * size, y0 = oy + (1 - rawUvs[i0 + 1]) * size;
    const x1 = ox + rawUvs[i1] * size, y1 = oy + (1 - rawUvs[i1 + 1]) * size;
    const x2 = ox + rawUvs[i2] * size, y2 = oy + (1 - rawUvs[i2 + 1]) * size;
    ctx.fillStyle = pal[colorIds[t] % pal.length] + "cc";
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath();
    ctx.fill();
    if (faceCount < 6000) {
      ctx.strokeStyle = "rgba(10,14,22,0.28)";
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }
}

function disposePreview() {
  if (state.meshGroup) {
    scene.remove(state.meshGroup);
    state.meshGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
  Object.values(state.materials).forEach((m) => {
    if (m?.map) m.map.dispose();
    m?.dispose();
  });
  state.materials = {};
  state.meshGroup = null;
}

function buildIndexedGeo(resSubset) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(resSubset.splitPositions, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(resSubset.splitUvs, 2));
  g.setIndex(new THREE.BufferAttribute(resSubset.splitIndices, 1));
  g.computeVertexNormals();
  return g;
}

function updateThreePreview(res) {
  disposePreview();

  const semGeom = buildIndexedGeo(res);
  const partsGeom = buildPartVertexColoredGeometry(state.rawPositions, state.rawFaces, res.partIds);
  const baseGeom = res.baseline ? buildIndexedGeo(res.baseline) : semGeom;

  const semTex = new THREE.CanvasTexture(buildIslandAtlasCanvas(res.rawUvs, res.rawFaceUvs, res.chartIds, 1024, true));
  semTex.colorSpace = THREE.SRGBColorSpace;
  const checkerTex = new THREE.CanvasTexture(buildCheckerCanvas(1024, 32));
  checkerTex.colorSpace = THREE.SRGBColorSpace;

  let baseTex = semTex;
  if (res.baseline) {
    baseTex = new THREE.CanvasTexture(
      buildIslandAtlasCanvas(res.baseline.rawUvs, res.baseline.rawFaceUvs, res.baseline.chartIds, 1024, true),
    );
    baseTex.colorSpace = THREE.SRGBColorSpace;
  }

  state.materials = {
    semantic_islands: new THREE.MeshStandardMaterial({ map: semTex, roughness: 0.62, metalness: 0.05 }),
    semantic_parts: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.05 }),
    baseline_islands: new THREE.MeshStandardMaterial({ map: baseTex, roughness: 0.62, metalness: 0.05 }),
    checker: new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.58, metalness: 0.05 }),
  };

  const meshSem = new THREE.Mesh(semGeom, state.materials.semantic_islands);
  const meshParts = new THREE.Mesh(partsGeom, state.materials.semantic_parts);
  const meshBase = res.baseline ? new THREE.Mesh(baseGeom, state.materials.baseline_islands) : null;
  const meshChecker = new THREE.Mesh(semGeom, state.materials.checker);

  const seamGeom = new THREE.BufferGeometry();
  seamGeom.setAttribute("position", new THREE.BufferAttribute(res.seamPositions, 3));
  const seamLines = new THREE.LineSegments(
    seamGeom,
    new THREE.LineBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.92 }),
  );
  seamLines.scale.setScalar(1.0015);

  const partBndGeom = new THREE.BufferGeometry();
  partBndGeom.setAttribute("position", new THREE.BufferAttribute(res.partBoundaryPositions, 3));
  const partLines = new THREE.LineSegments(
    partBndGeom,
    new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 }),
  );
  partLines.scale.setScalar(1.0022);

  let baseLines = null;
  if (res.baseline) {
    const blG = new THREE.BufferGeometry();
    blG.setAttribute("position", new THREE.BufferAttribute(res.baseline.seamPositions, 3));
    baseLines = new THREE.LineSegments(
      blG,
      new THREE.LineBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.92 }),
    );
    baseLines.scale.setScalar(1.0015);
  }

  const grp = new THREE.Group();
  grp.add(meshSem, meshParts, meshChecker, seamLines, partLines);
  if (meshBase) grp.add(meshBase);
  if (baseLines) grp.add(baseLines);
  scene.add(grp);

  state.meshGroup = grp;
  state.threeMesh = { meshSem, meshParts, meshBase, meshChecker };
  state.seamLines = { seamLines, partLines, baseLines };
  applyViewModeVisibility();
}

function applyViewModeVisibility() {
  if (!state.threeMesh || !state.seamLines) return;
  const mode = state.viewMode;
  const showSeams = el("seamToggle").checked;
  const { meshSem, meshParts, meshBase, meshChecker } = state.threeMesh;
  const { seamLines, partLines, baseLines } = state.seamLines;

  meshSem.visible = mode === "semantic_islands";
  meshParts.visible = mode === "semantic_parts";
  if (meshBase) meshBase.visible = mode === "baseline_islands";
  else if (mode === "baseline_islands") meshSem.visible = true;
  meshChecker.visible = mode === "checker";

  seamLines.visible = showSeams && (mode === "semantic_islands" || mode === "checker");
  partLines.visible = showSeams && mode === "semantic_parts";
  if (baseLines) baseLines.visible = showSeams && mode === "baseline_islands";

  drawUvCanvas();
}

// --- Dispatch Semantic Analysis + UV Unwrap ---
function setProgress(pct, sub = "") {
  el("progFill").style.width = `${Math.max(4, Math.min(100, pct))}%`;
  if (sub) el("progSub").textContent = sub;
}

function updateBackendBadge(b) {
  if (!b) return;
  const badge = el("backendBadge");
  badge.classList.remove("webgpu", "wasm");
  badge.classList.add(b.device === "webgpu" ? "webgpu" : "wasm");
  badge.textContent = `AI: ${b.device.toUpperCase()} (${b.dtype})`;
}

function dispatchSemantic(forceFast = null) {
  if (!state.workerReady || !state.rawPositions || !state.rawFaces) return;
  el("bigMeshBanner").classList.remove("show");
  const fast = forceFast !== null ? forceFast : el("fastChk").checked;
  if (forceFast !== null) el("fastChk").checked = forceFast;

  const id = ++state.reqId;
  el("loadingOverlay").classList.add("show");
  setProgress(6, "Rendering 8 multi-view beauty + Face-ID buffers…");
  el("statusMsg").textContent = `${state.meshName} — rendering 8 views & running DINOv2…`;

  const { beautyViewsRgba, faceIdViewsRgba, numViews } = captureMultiViewBuffers(
    state.rawPositions,
    state.rawFaces,
    state.beautySourceGroup,
  );

  const posCopy = new Float32Array(state.rawPositions);
  const faceCopy = new Uint32Array(state.rawFaces);

  state.worker.postMessage(
    {
      type: "run_semantic",
      id,
      positions: posCopy,
      faces: faceCopy,
      beautyViewsRgba,
      faceIdViewsRgba,
      numViews,
      kParts: parseInt(el("kPartsRange").value, 10),
      geoWeight: parseFloat(el("geoRange").value),
      marginPx: parseInt(el("marginRange").value, 10),
      resolution: parseInt(el("resSelect").value, 10),
      sdLimit: parseFloat(el("sdRange").value),
      fast,
      runBaseline: el("baselineChk").checked,
    },
    [
      posCopy.buffer,
      faceCopy.buffer,
      beautyViewsRgba.buffer,
      faceIdViewsRgba.buffer,
    ],
  );
}

function setMeshAndRun(name, geom) {
  state.meshName = name;
  state.rawPositions = geom.positions;
  state.rawFaces = geom.faces;
  state.normCenter = geom.center;
  state.normScale = geom.scale;
  state.beautySourceGroup = geom.beautyRoot;

  const faceCount = geom.faces.length / 3;
  if (faceCount > 50000) {
    el("bigMeshText").textContent = `${name} (${faceCount.toLocaleString()} tris) is large for browser execution.`;
    el("bigMeshBanner").classList.add("show");
    el("statusMsg").textContent = `${name}: ${faceCount.toLocaleString()} tris loaded — select mode above`;
  } else {
    dispatchSemantic();
  }
}

async function handleFile(file) {
  if (!file) return;
  const ext = file.name.split(".").pop().toLowerCase();
  el("statusMsg").textContent = `Loading ${file.name}…`;
  try {
    if (ext === "obj") {
      setMeshAndRun(file.name, parseObjText(await file.text()));
    } else if (ext === "glb" || ext === "gltf") {
      const buf = await file.arrayBuffer();
      const gltf = await new GLTFLoader().parseAsync(buf, "");
      setMeshAndRun(file.name, extractIndexedMesh(gltf.scene, true));
    } else if (ext === "stl") {
      const buf = await file.arrayBuffer();
      const geom = new STLLoader().parse(buf);
      setMeshAndRun(file.name, extractIndexedMesh(geom, false));
    } else {
      throw new Error(`Unsupported file extension: .${ext}`);
    }
  } catch (err) {
    el("statusMsg").textContent = `Load error: ${err.message}`;
  }
}

async function loadSample(name) {
  document.querySelectorAll("[data-sample]").forEach((b) => {
    b.classList.toggle("active", b.dataset.sample === name);
  });
  if (name === "torus") {
    setMeshAndRun("torus.obj", makeTorus());
    return;
  }
  const resp = await fetch(`./samples/${name}.obj`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  setMeshAndRun(`${name}.obj`, parseObjText(await resp.text()));
}

// --- Downloads ---
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportGlb(colored) {
  if (!state.result) return;
  const r = state.result;
  const geom = buildIndexedGeo(r);

  let mat;
  if (colored) {
    const texCanvas = buildIslandAtlasCanvas(r.rawUvs, r.rawFaceUvs, r.chartIds, 2048, true);
    const tex = new THREE.CanvasTexture(texCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.0 });
  } else {
    mat = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.65, metalness: 0.0 });
  }

  const mesh = new THREE.Mesh(geom, mat);
  const stem = state.meshName.replace(/\.[^.]+$/, "");
  new GLTFExporter().parse(
    mesh,
    (buf) => {
      triggerDownload(new Blob([buf], { type: "model/gltf-binary" }), `${stem}_${colored ? "semantic_islands" : "semantic_uv"}.glb`);
      geom.dispose();
      if (mat.map) mat.map.dispose();
      mat.dispose();
    },
    (err) => {
      el("statusMsg").textContent = `GLB export failed: ${err}`;
    },
    { binary: true },
  );
}

el("dlGlbBtn").addEventListener("click", () => exportGlb(false));
el("dlColoredGlbBtn").addEventListener("click", () => exportGlb(true));

el("dlObjBtn").addEventListener("click", () => {
  if (!state.result || !state.rawPositions || !state.rawFaces) return;
  const pos = state.rawPositions, faces = state.rawFaces;
  const { rawUvs, rawFaceUvs } = state.result;
  const lines = ["# Unwrapped by foil-semantic-uv (DINOv2 + foil WASM)"];
  for (let i = 0; i < pos.length; i += 3) {
    lines.push(`v ${pos[i].toFixed(6)} ${pos[i + 1].toFixed(6)} ${pos[i + 2].toFixed(6)}`);
  }
  for (let i = 0; i < rawUvs.length; i += 2) {
    lines.push(`vt ${rawUvs[i].toFixed(6)} ${rawUvs[i + 1].toFixed(6)}`);
  }
  for (let t = 0; t < faces.length; t += 3) {
    lines.push(
      `f ${faces[t] + 1}/${rawFaceUvs[t] + 1} ${faces[t + 1] + 1}/${rawFaceUvs[t + 1] + 1} ${faces[t + 2] + 1}/${rawFaceUvs[t + 2] + 1}`,
    );
  }
  const stem = state.meshName.replace(/\.[^.]+$/, "");
  triggerDownload(new Blob([lines.join("\n") + "\n"], { type: "text/plain" }), `${stem}_semantic_uv.obj`);
});

el("dlPngBtn").addEventListener("click", () => {
  if (!state.result) return;
  const r = state.result;
  const cv = buildIslandAtlasCanvas(r.rawUvs, r.rawFaceUvs, r.chartIds, 2048, false);
  const ctx = cv.getContext("2d");
  const fCount = r.rawFaceUvs.length / 3;
  ctx.strokeStyle = "rgba(11,15,23,0.45)";
  ctx.lineWidth = 1;
  for (let t = 0; t < fCount; t++) {
    const i0 = r.rawFaceUvs[t * 3] * 2, i1 = r.rawFaceUvs[t * 3 + 1] * 2, i2 = r.rawFaceUvs[t * 3 + 2] * 2;
    ctx.beginPath();
    ctx.moveTo(r.rawUvs[i0] * 2048, (1 - r.rawUvs[i0 + 1]) * 2048);
    ctx.lineTo(r.rawUvs[i1] * 2048, (1 - r.rawUvs[i1 + 1]) * 2048);
    ctx.lineTo(r.rawUvs[i2] * 2048, (1 - r.rawUvs[i2 + 1]) * 2048);
    ctx.closePath();
    ctx.stroke();
  }
  const stem = state.meshName.replace(/\.[^.]+$/, "");
  cv.toBlob((blob) => {
    if (blob) triggerDownload(blob, `${stem}_semantic_uv_2k.png`);
  }, "image/png");
});

// --- UI Events ---
document.querySelectorAll("[data-sample]").forEach((btn) => {
  btn.addEventListener("click", () => loadSample(btn.dataset.sample));
});
document.querySelectorAll("#viewModes button").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.viewMode = btn.dataset.mode;
    document.querySelectorAll("#viewModes button").forEach((b) => b.classList.toggle("active", b === btn));
    applyViewModeVisibility();
  });
});
el("seamToggle").addEventListener("change", () => applyViewModeVisibility());
el("resetCamBtn").addEventListener("click", () => {
  camera.position.set(1.6, 1.1, 2.2);
  controls.target.set(0, 0, 0);
  controls.update();
});
el("kPartsRange").addEventListener("input", (e) => { el("kPartsLbl").textContent = e.target.value; });
el("geoRange").addEventListener("input", (e) => { el("geoLbl").textContent = parseFloat(e.target.value).toFixed(2); });
el("marginRange").addEventListener("input", (e) => { el("marginLbl").textContent = `${e.target.value} px`; });
el("resSelect").addEventListener("change", (e) => { el("resLbl").textContent = e.target.value; });
el("sdRange").addEventListener("input", (e) => { el("sdLbl").textContent = parseFloat(e.target.value).toFixed(1); });
el("rerunBtn").addEventListener("click", () => dispatchSemantic());
el("runFastBigBtn").addEventListener("click", () => dispatchSemantic(true));
el("runFullBigBtn").addEventListener("click", () => dispatchSemantic(false));
el("fileInput").addEventListener("change", (e) => handleFile(e.target.files?.[0]));

const dz = el("dropZone");
dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
dz.addEventListener("drop", (e) => {
  e.preventDefault();
  dz.classList.remove("dragover");
  handleFile(e.dataTransfer?.files?.[0]);
});

// --- Boot Semantic Worker ---
state.worker = new Worker("./semantic_worker.js", { type: "module" });
state.worker.onmessage = (ev) => {
  const m = ev.data;
  if (m.type === "ready") {
    state.workerReady = true;
    updateBackendBadge(m.preferredBackend);
    loadSample("spot");
  } else if (m.type === "backend") {
    updateBackendBadge(m.backend);
  } else if (m.type === "progress") {
    if (m.id !== state.reqId) return;
    setProgress(m.pct, m.detail);
    if (m.backend) updateBackendBadge(m.backend);
  } else if (m.type === "init_error") {
    el("statusMsg").textContent = `Init error: ${m.error}`;
  } else if (m.type === "semantic_result") {
    if (m.id !== state.reqId) return;
    state.result = m;
    el("loadingOverlay").classList.remove("show");
    updateBackendBadge(m.backend);

    el("valParts").textContent = `${m.partCount} / ${m.forcedSeamEdges}`;
    el("valCharts").textContent = m.baseline
      ? `${m.chartCount} vs ${m.baseline.chartCount}`
      : `${m.chartCount}`;
    el("valCov").textContent = m.baseline
      ? `${m.coverage.toFixed(1)}% (geo ${m.baseline.coverage.toFixed(1)}%)`
      : `${m.coverage.toFixed(1)}%`;
    el("valLeak").textContent = `${m.leakagePct.toFixed(1)}%`;
    el("valLeak").className = `stat-v ${m.leakageFaces === 0 ? "good" : "bad"}`;
    el("valTime").textContent = `${(m.totalMs / 1000).toFixed(2)}s (${Math.round(m.dinoMs)}ms AI)`;
    el("valFaces").textContent = `${m.faceCount.toLocaleString()} / ${m.flippedTris} flips`;

    if (m.baseline) {
      el("compareStrip").classList.add("show");
      el("compareSummary").textContent =
        `${state.meshName}: DINOv2-reg-small (${m.backend.device.toUpperCase()}) 切出 ${m.partCount} 個語意部位 (${m.forcedSeamEdges} 條 forcedSeams)`;
      el("cmpSemBadge").textContent = `語意引導 Leakage: ${m.leakagePct.toFixed(1)}% (${m.leakageFaces} 面)`;
      el("cmpBaseBadge").textContent = `純幾何 foil Leakage: ${m.baseline.leakagePct.toFixed(1)}% (${m.baseline.leakageFaces} 面)`;
    } else {
      el("compareStrip").classList.remove("show");
    }

    el("statusMsg").textContent =
      `${state.meshName} — ${m.partCount} parts, ${m.chartCount} islands, ${m.coverage.toFixed(1)}% packed, ${m.leakagePct.toFixed(1)}% leak (${(m.totalMs / 1000).toFixed(2)}s)`;
    ["dlGlbBtn", "dlColoredGlbBtn", "dlObjBtn", "dlPngBtn"].forEach((id) => { el(id).disabled = false; });

    window.__FOIL_SEMANTIC_STATE__ = {
      meshName: state.meshName,
      reqId: m.id,
      backend: m.backend,
      totalMs: m.totalMs,
      dinoMs: m.dinoMs,
      clusterMs: m.clusterMs,
      foilMs: m.foilMs,
      seenFaces: m.seenFaces,
      faceCount: m.faceCount,
      inputVertCount: m.inputVertCount,
      partCount: m.partCount,
      forcedSeamEdges: m.forcedSeamEdges,
      chartCount: m.chartCount,
      coverage: m.coverage,
      flippedTris: m.flippedTris,
      leakageFaces: m.leakageFaces,
      leakagePct: m.leakagePct,
      baseline: m.baseline
        ? {
            foilMs: m.baseline.foilMs,
            chartCount: m.baseline.chartCount,
            coverage: m.baseline.coverage,
            flippedTris: m.baseline.flippedTris,
            leakageFaces: m.baseline.leakageFaces,
            leakagePct: m.baseline.leakagePct,
          }
        : null,
    };

    updateThreePreview(m);
  } else if (m.type === "error") {
    el("loadingOverlay").classList.remove("show");
    el("statusMsg").textContent = `Error: ${m.error}`;
    window.__FOIL_SEMANTIC_ERROR__ = m.error;
  }
};
state.worker.postMessage({ type: "warmup" });
