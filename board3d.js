// Rook Citadelle: the realistic 3D chessboard behind the site.
// Served as /js/board3d.js. site.js loads it only after the page has finished loading,
// so it never delays the visitor. No build step: edit and save.
// Uses Three.js 0.187 (three.module.js + three.core.js in this folder),
// MIT licensed (c) three.js authors, see three.LICENSE.txt, https://threejs.org

import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector2, Color, Fog,
  LatheGeometry, BoxGeometry, SphereGeometry, ExtrudeGeometry, PlaneGeometry, Shape,
  MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, ShadowMaterial,
  CanvasTexture, SRGBColorSpace, RepeatWrapping, BackSide, DoubleSide,
  DirectionalLight, HemisphereLight, PCFShadowMap, ACESFilmicToneMapping, PMREMGenerator,
} from "./three.module.js";

/* ---------- small helpers ---------- */

const rng = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Procedural wood: soft growth rings bent by low-frequency waves, plus fine fibres.
function woodTile(size, light, dark, seed, fibre) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const g = cv.getContext("2d");
  const img = g.createImageData(size, size);
  const d = img.data, r = rng(seed);
  const a = r() * 6, b = r() * 6, k = 2.2 + r() * 2.2, ph = r() * 9, L = hex(light), D = hex(dark);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // gentle, mostly straight grain with a slow drift, like quarter-sawn veneer
      const warp = Math.sin(v * 2.1 + a) * 0.035 + Math.sin(v * 6.3 + b) * 0.008;
      let ring = 0.5 + 0.5 * Math.sin((u + warp) * k * Math.PI * 2 + ph);
      ring = Math.pow(ring, 3);
      // fine fibres: many thin streaks of slightly different tone
      const f = 0.5 + 0.5 * Math.sin(u * size * 0.9 + Math.sin(u * 40 + b) * 2 + Math.sin(v * 3 + a) * 1.5);
      const n = Math.abs((Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453) % 1);
      const m = Math.min(1, Math.max(0, 0.18 + ring * 0.32 + f * fibre + n * 0.05));
      const i = (y * size + x) * 4;
      d[i] = L[0] + (D[0] - L[0]) * m;
      d[i + 1] = L[1] + (D[1] - L[1]) * m;
      d[i + 2] = L[2] + (D[2] - L[2]) * m;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return cv;
}

// 8 x 8 inlaid squares: maple for light, burgundy-stained wood for dark, each square cut differently.
function boardTexture(px) {
  const sq = px / 8, tile = Math.min(256, sq);
  const lights = [0, 1, 2, 3].map((i) => woodTile(tile, 0xf0dcb4, 0xcfaa76, 11 + i, 0.16));
  const darks = [0, 1, 2, 3].map((i) => woodTile(tile, 0x86182d, 0x4e0816, 31 + i, 0.18));
  const cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const g = cv.getContext("2d");
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const light = (row + col) % 2 === 0, set = light ? lights : darks;
      const src = set[(row * 3 + col * 5) % 4];
      g.save();
      g.translate(col * sq + sq / 2, row * sq + sq / 2);
      if ((row + col) % 4 < 2) g.rotate(Math.PI / 2);
      g.drawImage(src, -sq / 2, -sq / 2, sq, sq);
      g.restore();
    }
  }
  // hairline seams between the inlays
  g.strokeStyle = "rgba(30, 6, 10, .35)";
  g.lineWidth = Math.max(1, px / 1024);
  for (let i = 1; i < 8; i++) {
    g.beginPath(); g.moveTo(i * sq, 0); g.lineTo(i * sq, px); g.stroke();
    g.beginPath(); g.moveTo(0, i * sq); g.lineTo(px, i * sq); g.stroke();
  }
  return cv;
}

// Gold inlay line and engraved coordinates for the frame.
function decalTexture(px, frame) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const g = cv.getContext("2d"), u = px / frame, mid = px / 2;
  const at = (w) => mid + w * u;
  g.strokeStyle = "rgba(214, 168, 86, .95)";
  g.lineWidth = 0.035 * u;
  g.strokeRect(at(-4.13), at(-4.13), 8.26 * u, 8.26 * u);
  g.lineWidth = 0.012 * u;
  g.strokeRect(at(-4.5), at(-4.5), 9 * u, 9 * u);
  g.fillStyle = "rgba(214, 168, 86, .9)";
  g.font = "600 " + (0.22 * u).toFixed(0) + "px Georgia, 'Times New Roman', serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  for (let i = 0; i < 8; i++) {
    g.fillText("abcdefgh"[i], at(i - 3.5), at(4.32));
    g.fillText(String(8 - i), at(-4.32), at(i - 3.5));
  }
  return cv;
}

// A warm photo-studio "room" baked into an environment map: this is what the lacquer reflects.
function studio(renderer) {
  const env = new Scene();
  env.add(new Mesh(new BoxGeometry(24, 14, 24), new MeshBasicMaterial({ color: 0x2a1814, side: BackSide })));
  const panel = (w, h, pos, rot, glow, color) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(glow), side: DoubleSide }));
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], 0);
    env.add(m);
  };
  panel(10, 4, [0, 6.8, 0], [Math.PI / 2, 0], 5, 0xfff0dc);         // overhead softbox
  panel(3, 7, [-11.8, 2, -2], [0, Math.PI / 2], 3.2, 0xffe6c8);      // left strip light
  panel(4, 6, [11.8, 1.5, 3], [0, -Math.PI / 2], 1.6, 0xf2b98c);     // warm right fill
  panel(12, 2.5, [0, 3, -11.8], [0, 0], 1.4, 0xfff3e6);             // back bounce
  const pm = new PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.035).texture;
  pm.dispose();
  return tex;
}

/* ---------- Staunton pieces, turned on a virtual lathe ---------- */

const arc = (cx, cy, rx, ry, a0, a1, n) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = (a0 + (a1 - a0) * (i / n)) * Math.PI / 180;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
};
const base = (R) => [
  [0, 0], [R * 0.97, 0], [R, 0.012], [R, 0.045], [R * 0.95, 0.06], [R * 0.88, 0.066], [R * 0.88, 0.078],
  [R * 0.93, 0.092], [R * 0.91, 0.112], [R * 0.82, 0.126], [R * 0.76, 0.132],
];
const PROFILES = {
  p: [...base(0.29), [0.2, 0.16], [0.15, 0.22], [0.12, 0.3], [0.105, 0.38], [0.1, 0.42], [0.17, 0.44], [0.176, 0.468], [0.15, 0.488], [0.085, 0.5],
    ...arc(0, 0.6, 0.122, 0.122, -48, 90, 14)],
  r: [...base(0.33), [0.245, 0.17], [0.222, 0.25], [0.2, 0.42], [0.198, 0.58], [0.215, 0.63], [0.27, 0.655], [0.272, 0.695], [0.236, 0.718],
    [0.242, 0.74], [0.252, 0.86], [0.258, 0.88], [0.17, 0.88], [0.17, 0.845], [0, 0.845]],
  b: [...base(0.32), [0.215, 0.17], [0.155, 0.27], [0.112, 0.43], [0.096, 0.55], [0.16, 0.57], [0.166, 0.6], [0.12, 0.62], [0.098, 0.64],
    ...arc(0, 0.82, 0.142, 0.2, -66, 84, 16), [0.028, 1.03], ...arc(0, 1.065, 0.042, 0.042, -60, 90, 8)],
  q: [...base(0.35), [0.24, 0.17], [0.172, 0.28], [0.124, 0.5], [0.104, 0.7], [0.104, 0.8], [0.185, 0.822], [0.19, 0.858], [0.125, 0.88],
    [0.112, 0.9], [0.142, 0.98], [0.2, 1.08], [0.214, 1.12], [0.17, 1.132], [0.12, 1.11], [0.07, 1.125], ...arc(0, 1.2, 0.075, 0.075, -60, 90, 10)],
  k: [...base(0.36), [0.25, 0.17], [0.182, 0.28], [0.132, 0.55], [0.112, 0.78], [0.112, 0.86], [0.192, 0.882], [0.198, 0.918], [0.132, 0.94],
    [0.122, 0.97], [0.162, 1.05], [0.204, 1.16], [0.204, 1.2], [0.152, 1.25], [0.062, 1.28], [0.05, 1.3], [0, 1.3]],
  n: [...base(0.33), [0.24, 0.17], [0.222, 0.215], [0.245, 0.25], [0, 0.25]],
};

// Knight head: a carved horse profile, extruded and bevelled.
function knightHead(segs) {
  const s = 0.05, X = (x) => (x - 12) * s, Y = (y) => (18 - y) * s + 0.24;
  const sh = new Shape();
  sh.moveTo(X(8), Y(18));
  sh.bezierCurveTo(X(8), Y(15), X(9.8), Y(13.4), X(11.8), Y(11.4));
  sh.bezierCurveTo(X(10), Y(12), X(8.4), Y(12.1), X(7.2), Y(13.2));
  sh.lineTo(X(5), Y(11));
  sh.bezierCurveTo(X(5.7), Y(8.7), X(7.6), Y(6.7), X(9), Y(5.4));
  sh.lineTo(X(9.6), Y(3));
  sh.lineTo(X(11.4), Y(4.8));
  sh.bezierCurveTo(X(15.8), Y(5), X(19), Y(8.4), X(19), Y(13));
  sh.bezierCurveTo(X(19), Y(15), X(18.7), Y(16.6), X(18), Y(18));
  sh.closePath();
  const g = new ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.03, bevelSegments: 4, curveSegments: segs });
  g.translate(0, 0, -0.08);
  return g;
}

function buildPieces(segs) {
  const lathe = {};
  for (const k in PROFILES) lathe[k] = new LatheGeometry(PROFILES[k].map(([x, y]) => new Vector2(x, y)), segs);
  const head = knightHead(Math.max(6, segs / 6));
  const merlon = new BoxGeometry(0.115, 0.11, 0.09);
  const ball = new SphereGeometry(0.03, 12, 8);
  const crossV = new BoxGeometry(0.06, 0.24, 0.06), crossH = new BoxGeometry(0.19, 0.06, 0.06);

  return (kind, mat) => {
    const g = new Group();
    const add = (geo, m, x, y, z, ry, rz) => {
      const mesh = new Mesh(geo, m || mat);
      mesh.position.set(x || 0, y || 0, z || 0);
      mesh.rotation.set(0, ry || 0, rz || 0);
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.add(mesh);
    };
    add(lathe[kind]);
    if (kind === "r") for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(merlon, null, Math.sin(a) * 0.212, 0.93, Math.cos(a) * 0.212, a); }
    if (kind === "q") for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; add(ball, null, Math.sin(a) * 0.19, 1.14, Math.cos(a) * 0.19); }
    if (kind === "k") { add(crossV, null, 0, 1.41); add(crossH, null, 0, 1.44); }
    if (kind === "n") add(head);
    return g;
  };
}

/* ---------- the scene ---------- */

export function start(opt) {
  opt = opt || {};
  const calm = !!opt.calm;
  const small = Math.min(innerWidth, innerHeight) < 700 || matchMedia("(pointer: coarse)").matches;

  const canvas = document.createElement("canvas");
  canvas.className = "fx-gl";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: "high-performance" });
  } catch (e) { canvas.remove(); return; }
  let dpr = Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.environment = studio(renderer);
  scene.environmentIntensity = 0.85;
  scene.fog = new Fog(0xf2dfc2, 24, 46);

  /* lights: a warm key light that casts soft shadows, a hemisphere fill and a cool rim */
  scene.add(new HemisphereLight(0xfff2e2, 0x3a1612, 0.45));
  const key = new DirectionalLight(0xfff0dc, 2.6);
  key.position.set(-6, 13, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 40 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 4;
  scene.add(key);
  const rim = new DirectionalLight(0xffd2b0, 1.3);
  rim.position.set(7, 5, -9);
  scene.add(rim);

  /* the board: bevelled lacquered frame, inlaid squares, gold inlay and coordinates */
  const FRAME = 9.4, texPx = small ? 1024 : 2048;
  const board = new Group();
  scene.add(board);

  const frameWood = new CanvasTexture(woodTile(512, 0x4a1220, 0x1f050b, 77, 0.2));
  frameWood.colorSpace = SRGBColorSpace;
  frameWood.wrapS = frameWood.wrapT = RepeatWrapping;
  frameWood.repeat.set(0.16, 0.16);
  const fs = new Shape(), h = FRAME / 2, rr = 0.22;
  fs.moveTo(-h + rr, -h); fs.lineTo(h - rr, -h); fs.quadraticCurveTo(h, -h, h, -h + rr);
  fs.lineTo(h, h - rr); fs.quadraticCurveTo(h, h, h - rr, h); fs.lineTo(-h + rr, h);
  fs.quadraticCurveTo(-h, h, -h, h - rr); fs.lineTo(-h, -h + rr); fs.quadraticCurveTo(-h, -h, -h + rr, -h);
  const slabGeo = new ExtrudeGeometry(fs, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 5, curveSegments: 6 });
  slabGeo.rotateX(-Math.PI / 2);
  const slab = new Mesh(slabGeo, new MeshPhysicalMaterial({ map: frameWood, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12 }));
  slab.castShadow = true; slab.receiveShadow = true;
  board.add(slab);
  const TOP = 0.37;

  const squaresTex = new CanvasTexture(boardTexture(texPx));
  squaresTex.colorSpace = SRGBColorSpace;
  squaresTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const squares = new Mesh(new PlaneGeometry(8, 8), new MeshPhysicalMaterial({ map: squaresTex, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }));
  squares.rotation.x = -Math.PI / 2;
  squares.position.y = TOP + 0.002;
  squares.receiveShadow = true;
  board.add(squares);

  const decalTex = new CanvasTexture(decalTexture(small ? 1024 : 2048, FRAME));
  decalTex.colorSpace = SRGBColorSpace;
  decalTex.anisotropy = squaresTex.anisotropy;
  const decal = new Mesh(new PlaneGeometry(FRAME, FRAME), new MeshStandardMaterial({ map: decalTex, transparent: true, metalness: 0.75, roughness: 0.28, depthWrite: false }));
  decal.rotation.x = -Math.PI / 2;
  decal.position.y = TOP + 0.004;
  decal.receiveShadow = true;
  board.add(decal);

  // soft shadow of the whole set falling onto the page itself
  const floor = new Mesh(new PlaneGeometry(80, 80), new ShadowMaterial({ color: 0x4a0012, opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.08;
  floor.receiveShadow = true;
  scene.add(floor);

  /* the pieces */
  const ivory = new MeshPhysicalMaterial({ color: 0xf0e1c4, roughness: 0.34, clearcoat: 0.75, clearcoatRoughness: 0.16, sheen: 0.4, sheenColor: new Color(0xfff4e0), sheenRoughness: 0.5 });
  const wine = new MeshPhysicalMaterial({ color: 0x5e0819, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.07 });
  const make = buildPieces(small ? 40 : 64);
  const pieces = [];
  let at = {};
  const toXZ = (sq) => [sq.charCodeAt(0) - 97 - 3.5, 3.5 - (+sq[1] - 1)];
  const place = (color, kind, sq) => {
    const g = make(kind, color === "w" ? ivory : wine);
    const [x, z] = toXZ(sq);
    g.position.set(x, TOP, z);
    // knights look across the board, other pieces get a tiny random turn like a real set
    g.rotation.y = kind === "n" ? (color === "w" ? Math.PI / 2 : -Math.PI / 2) : (Math.random() - 0.5) * 0.6;
    board.add(g);
    const p = { g, home: sq, sq, anim: null, ry: g.rotation.y };
    pieces.push(p); at[sq] = p;
  };
  "rnbqkbnr".split("").forEach((k, i) => {
    const f = String.fromCharCode(97 + i);
    place("w", k, f + "1"); place("w", "p", f + "2");
    place("b", k, f + "8"); place("b", "p", f + "7");
  });

  /* a real opening, played on a loop: the Italian Game, both sides castle */
  const game = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d3", "d7d6", "e1g1 h1f1", "e8g8 h8f8"];
  let step = 0, nextAt = 1800;
  const glide = (p, to, now, dur, hop) => {
    const [tx, tz] = toXZ(to);
    p.anim = { fx: p.g.position.x, fz: p.g.position.z, tx, tz, t0: now, dur, hop };
    p.sq = to;
  };
  const playNext = (now) => {
    if (step < game.length) {
      game[step].split(" ").forEach((mv) => {
        const p = at[mv.slice(0, 2)];
        if (!p) return;
        delete at[mv.slice(0, 2)]; at[mv.slice(2)] = p;
        glide(p, mv.slice(2), now, 1050, true);
      });
      step++;
      nextAt = now + (step < game.length ? 1900 : 5000);
    } else {
      at = {};
      pieces.forEach((p) => { at[p.home] = p; if (p.sq !== p.home) glide(p, p.home, now, 1500, false); });
      step = 0; nextAt = now + 2600;
    }
  };

  /* camera: a slow, product-shot orbit that leans with the pointer and scroll */
  const camera = new PerspectiveCamera(28, 1, 0.5, 90);
  let W = 0, H = 0, radius = 17;
  const resize = () => {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    radius = 19.5 * Math.min(1.75, Math.max(1, 1.3 / camera.aspect));
    // wide screens: set the board to the right so the text column stays clear
    if (camera.aspect > 1.2) camera.setViewOffset(W, H, -W * 0.17, -H * 0.1, W, H);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  resize();
  addEventListener("resize", () => { resize(); if (calm) draw(performance.now()); }, { passive: true });

  let mx = 0, my = 0, cx = 0, cy = 0, sy = scrollY;
  addEventListener("pointermove", (e) => { mx = e.clientX / W * 2 - 1; my = e.clientY / H * 2 - 1; }, { passive: true });
  addEventListener("scroll", () => { sy = scrollY; }, { passive: true });

  const draw = (now) => {
    cx += (mx - cx) * 0.045; cy += (my - cy) * 0.045;
    const t = calm ? 0 : now / 1000;
    const theta = 0.55 + t * 0.045 + cx * 0.32 + sy * 0.0005;
    const height = 10.2 - cy * 1.6 + Math.sin(t * 0.21) * 0.35 - Math.min(sy * 0.0012, 1.6);
    camera.position.set(Math.sin(theta) * radius, height, Math.cos(theta) * radius);
    camera.lookAt(0, 0.35, 0);

    if (!calm) {
      if (now >= nextAt) playNext(now);
      for (const p of pieces) {
        const a = p.anim;
        if (!a) continue;
        const k = Math.min(1, (now - a.t0) / a.dur), e = easeInOut(k);
        const x = a.fx + (a.tx - a.fx) * e, z = a.fz + (a.tz - a.fz) * e;
        const lift = a.hop ? Math.sin(k * Math.PI) * 0.55 : 0;
        p.g.position.set(x, TOP + lift, z);
        // a slight lean in the direction of travel, like a hand moving it
        const lean = a.hop ? Math.sin(k * Math.PI) * 0.16 : 0, dx = a.tx - a.fx, dz = a.tz - a.fz, len = Math.hypot(dx, dz) || 1;
        p.g.rotation.set(dz / len * lean, p.ry, -dx / len * lean);
        if (k >= 1) { p.anim = null; p.g.position.y = TOP; p.g.rotation.set(0, p.ry, 0); }
      }
    }
    renderer.render(scene, camera);
  };

  /* adaptive quality: if the first second is slow, render fewer pixels */
  let frames = 0, t0 = 0, shown = false;
  const loop = (now) => {
    draw(now);
    if (!shown) { shown = true; requestAnimationFrame(() => canvas.classList.add("is-on")); }
    if (frames < 60) {
      if (frames === 0) t0 = now;
      if (++frames === 60) {
        const avg = (now - t0) / 59;
        if (avg > 22 && dpr > 1) { dpr = 1; renderer.setPixelRatio(dpr); resize(); }
        if (avg > 34) { dpr = 0.75; renderer.setPixelRatio(dpr); resize(); key.shadow.mapSize.set(1024, 1024); key.shadow.map && key.shadow.map.dispose(); key.shadow.map = null; }
      }
    }
    requestAnimationFrame(loop);
  };
  if (calm) { draw(performance.now()); canvas.classList.add("is-on"); }
  else requestAnimationFrame(loop);
}
