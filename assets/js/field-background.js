// ASCII zinnia hillside — animated website background.
// Drop <script src="field-background.js"></script> into any page. It adds a fixed full-window
// canvas behind everything (or uses an existing <canvas id="ascii-bg">).
// The same file also runs as the background-thread renderer (a Web Worker loads it again).
(() => {
"use strict";
const IN_WORKER = typeof document === "undefined";
const SCRIPT_URL = IN_WORKER ? "" : (document.currentScript && document.currentScript.src) || "";
// ================================================================ settings
const FONT_SIZE = 10, FPS = 24, ROWS = 150;
const FONT = `bold ${FONT_SIZE}px Menlo, Consolas, "DejaVu Sans Mono", "Courier New", monospace`;
const settings = {
  wind: 1.0,     // how hard the field sways
  mouseWind: 0.5, // (framed look) how hard moving the mouse, or dragging a finger, blows the field and clouds (0 = off)
  letters: 1,    // (framed look) letters under the mouse shuffle and change colour: petal colours in the sky, sky colours in the field (0 = off)
  lettersReach: 2, // how far around the mouse, in rows of letters
  lettersFade: 0.4, // seconds for a touched letter to go back
  dragScatter: 1.0, // (framed look) pressing the mouse, or holding and dragging, throws letters aside: how far (0 = off)
  dragReach: 8,  // how wide a path that clears, in rows of letters
  dragBurst: 5.0, // a click sends out a ring that reaches this many times further than that
  dragNoise: 0.6, // how uneven its shape is: 0 = a neat circle, 1 = very ragged. A new shape every press
  dragChurn: 0.5, // how fast that shape keeps changing while the mouse is held down (0 = it holds still)
  dragFade: 0.5, // roughly how many seconds thrown letters take to spring back
  clickPunch: 1.15, // how far a click's ring throws letters (they always land on the letter grid)
  clickTravel: 0.28, // seconds the ring takes to reach its edge: lower = hits harder
  clickKick: 4, // how explosively it starts: 1 = a steady speed, higher = bursts out at once, then slows toward its edge
  clickFocus: 0.45, // how much harder it hits in the middle than at the edge (0 = the same all over)
  clickFade: 0.2, // roughly how many seconds its letters take to snap back
  clickNoise: 0.35, // how uneven the ring is: 0 = a neat circle, 1 = very ragged
  clouds: 1.0,   // how fast the clouds drift and churn
  bg: "#fdfdfd",  // colour behind the glyphs; light or dark both work (e.g. "#000")
  skyHue: -10,   // degrees to rotate the sky colour: negative = more cyan/teal, positive = more violet
  skySat: 1.5,   // sky saturation multiplier (1 = as sampled from the photo)
  grassHue: 15,  // leaves/grass: negative = yellower, positive = bluer
  grassSat: 2,
  flowerHue: 0,  // petals: negative = toward magenta/purple, positive = toward red/orange
  flowerSat: 1.5,
  flicker: 4,    // frames between glyph reshuffles (higher = calmer)
  skyFlicker: 24, // frames each sky glyph holds before changing (higher = calmer, 0 = still)
  skyGroups: 4,   // timing groups: 0 = every cell on its own clock, 1 = whole sky in sync, 4 = four random groups, ...
  night: 0,      // 1 = night: starry sky, moonlit field (framed look: night_scene in the config turns it on for dark mode; needs a dark bg)
  bright: 1.0,   // overall brightness multiplier (lower it if text on top is hard to read)
  lightShape: "letters", // "letters" = clear only the cells right around each letter's ink; "box" = pale rectangle behind lightSelector elements
  letterSelector: ".site-header, .content",  // ("letters") text inside these clears the field around it
  letterPad: 2,       // ("letters") px around each letter's ink that also gets cleared
  lightSelector: "[data-ascii-light]",  // ("box") elements whose area gets lighter, sparser glyphs behind them
  lightAmount: 0.65,  // how much paler glyphs get around the text (0 = same colour, 1 = background colour, i.e. blank)
  lightGroundOnly: false, // only lighten over the grass and flowers; text over the sky is left alone
  edgeNoise: 15,      // px past the pale area the edge can wander out to (0 = crisp edge hugging each letter's box)
  edgeWave: 1,       // ("letters") size in px of the edge's wobbles: smaller = choppier, bigger = broader lumps (0 = old straight-edged band)
  edgeRag: 6,         // ("letters") px just outside the wavy edge where cells randomly flicker pale
  edgeChance: 0.45,   // share of the flickering edge cells that are pale at any moment
  edgeAmount: 0.5,    // how pale a flickering edge cell gets, relative to lightAmount
  edgeFlicker: 6,     // frames between edge reshuffles (higher = calmer)
  lightLevel: 3,      // densest glyph allowed there: 1 = only . ' `   2 = also : ; , - ~   3 = also ! / | ( ) ...
  lightPad: 24,       // ("box") extra px around those elements that also gets the lighter glyphs
  selectColor: "#b6bfc1", // selected text: the glyphs behind it are drawn in this colour instead of the browser's highlight ("" = normal highlight)
  selectLevel: 5,     // how dense those glyphs are: 3 = ! / | ( )   4 = t f j r x   5 = X Y U J C   6 = # M W & 8   7 = @ $
  selectNoise: 0.08,  // random lighter/darker variation per glyph, evenly balanced so the strokes still average to selectColor (0 = flat)
  selectPad: 1,       // px around each selected line that also changes
  introPaths: ["/", "/index.html"],  // fade-in plays when a visit starts on one of these pages, or when one is refreshed (not when clicking between pages)
};

// ================================================================ shared kit (glyph shapes, grid size, maths)
// used by the renderer and, on the page, by the selection overlay
const mkCanvas = (w, h) => {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas"); c.width = w; c.height = h; return c;
};
const BUCKETS = [" ", ".'`", ":;,-~", "!/\\|()[]{}<>?+=", "tfjrxnuvczil", "XYUJCLQ0OZmwqpdbkhao", "#MW&8%B", "@$"];
const LEVELS = [0.06, 0.15, 0.30, 0.45, 0.60, 0.75, 0.90];

// ================================================================ colors (sampled from the photo)
const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
// sky sampled from the clear parts of the photo (top-left, top-right, middle, near the hill)
const SKY_ZEN_L = hex("#7aacd1"), SKY_ZEN_R = hex("#4e8dbd"), SKY_MID = hex("#93c4e3"), SKY_HOR = hex("#bcdeef");
const CLOUD = hex("#f5f8f8"), CLOUD_UNDER = hex("#c9d8e0"), HAZE = hex("#e2eff4");
// ground sampled from the in-focus middle of the photo (leaf shadows -> highlights, petal hue clusters)
const SOIL_D = hex("#081e0c"), SOIL_L = hex("#2f4d2d");
const LEAF_D = hex("#112e15"), LEAF_M = hex("#2f4d2d"), LEAF_L = hex("#4a6a3e");
const STEM = hex("#38552f"), TREE = hex("#4f7a4c"), FAR_HAZE = hex("#a85a72");
const FLORET = hex("#d08c26"), FLORET_O = hex("#ac6418"), DISK = hex("#4a1c12");
const PETALS = [                                            // [color, share of flowers in the photo]
  [hex("#b64f6f"), 0.38],   // rose (the most common)
  [hex("#c65963"), 0.16],   // coral-red
  [hex("#b46b35"), 0.12],   // orange
  [hex("#c46c56"), 0.10],   // salmon
  [hex("#a54c7f"), 0.10],   // raspberry
  [hex("#a84b8d"), 0.08],   // magenta-purple
  [hex("#d98aa6"), 0.06],   // pale pink (foreground right; too pale for the sampler, eyeballed)
];

// ================================================================ math
const TAU = Math.PI * 2;
const clamp = (x, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x);
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }
const mix = (a, b, k) => { k = clamp(k); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
function hash3(a, b, c) {
  let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const LAT = new Float32Array(65536);                         // value-noise lattice
{ const rr = mulberry32(7); for (let i = 0; i < LAT.length; i++) LAT[i] = rr(); }
function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let xf = x - xi, yf = y - yi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
  const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) << 8, y1 = ((yi + 1) & 255) << 8;
  const a = LAT[y0 | x0], b = LAT[y0 | x1], c = LAT[y1 | x0], d = LAT[y1 | x1];
  return a + (b - a) * xf + (c - a + (a - b + d - c) * xf) * yf;
}
function fbm(x, y, oct) {
  let s = 0, amp = 0.5, n = 0;
  for (let k = 0; k < oct; k++) { s += amp * vn(x, y); n += amp; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; amp *= 0.5; }
  return s / n;
}

// ================================================================ glyph metrics
const probe = mkCanvas(1, 1).getContext("2d");
probe.font = FONT;
const CW = Math.max(1, Math.round(probe.measureText("M").width)), CH = FONT_SIZE;   // tight rows = more ink per cell = truer colours
const ASPECT = CW / CH;                                      // cell width in row units
const colsFor = (vw, vh) => Math.round(clamp(ROWS / ASPECT * vw / Math.max(1, vh), 120, 720));

const CHARS = BUCKETS.join(""), START = [], COUNT = BUCKETS.map((b) => b.length);
BUCKETS.reduce((s, b, k) => { START[k] = s; return s + b.length; }, 0);
const MASKS = [...CHARS].map((ch) => {
  const g = mkCanvas(CW, CH), gx = g.getContext("2d", { willReadFrequently: true });
  gx.font = FONT; gx.textBaseline = "top"; gx.fillStyle = "#fff"; gx.fillText(ch, 0, 0);
  const d = gx.getImageData(0, 0, CW, CH).data, m = new Uint8Array(CW * CH);
  for (let k = 0; k < m.length; k++) m[k] = d[k * 4 + 3];
  return m;
});
// how much of its cell each bucket's glyphs actually ink (0..1) — used to correct colours
const BCOV = BUCKETS.map((b, k) => {
  let sum = 0;
  for (let q = 0; q < b.length; q++) for (const v of MASKS[START[k] + q]) sum += v;
  return sum / 255 / (CW * CH * b.length);
});

// ================================================================ renderer
// Everything in createRenderer only draws. When the browser can hand the canvas to a background thread
// (OffscreenCanvas), it runs inside a Web Worker, so the animation never holds up scrolling, clicking or
// selecting text; otherwise it runs on the page. Either way it never touches the DOM: the page side (further
// down) measures the text, scroll position, window size and selection, and sends them in as messages.
function createRenderer(view, env, notify) {
const REDUCED = env.reduced;
// ================================================================ canvas
const ctx = view.getContext("2d");

// ================================================================ state (rebuilt on resize)
let COLS, N, WU, Xc, HOR, DEPTH, lum, rgb;
let skyBase, skyLum, bandW, bandK, bandTx, bandTy, cumW;
let gL, gRGB, gA, isSky, FADE = 0;
let W, H, img, px32;                                           // the picture's pixels, kept between frames: only letters that changed are redrawn
let shown, shownBits, shownG, dirty, src, sway, redrawAll = true;   // per cell: glyph / colour / shuffle on screen, needs a look, field cell it shows, sway size
let INK, skyPhase, skyPhaseKey = "";   // per-glyph inked pixels; per-cell sky twinkle offsets

// sweeping cirrus strands, in (fraction of width, fraction of height)
const WISPS = [
  { p: [[0.20, 0.42], [0.46, 0.36], [0.55, 0.08]], w: 0.075, k: 1.00 },  // main plume rising off the hill
  { p: [[0.30, 0.44], [0.50, 0.34], [0.67, 0.20]], w: 0.040, k: 0.75 },
  { p: [[0.41, 0.33], [0.32, 0.25], [0.19, 0.22]], w: 0.035, k: 0.60 },  // feathers fanning up-left
  { p: [[0.47, 0.23], [0.38, 0.15], [0.27, 0.08]], w: 0.030, k: 0.50 },
  { p: [[0.00, 0.33], [0.12, 0.29], [0.27, 0.37]], w: 0.050, k: 0.75 },  // low streaks over the crest
  { p: [[0.00, 0.10], [0.18, 0.04], [0.40, 0.11]], w: 0.070, k: 0.45 },  // soft veil top-left
  { p: [[0.58, 0.52], [0.76, 0.47], [0.92, 0.49]], w: 0.035, k: 0.55 },  // haze band near right horizon
];
// puffy cumulus at the right edge: [dx, dy, radius] in height units
const PUFFS = [[0, 0, 0.065], [-0.075, 0.018, 0.045], [0.06, -0.025, 0.06], [-0.03, -0.035, 0.05], [0.11, 0.01, 0.05], [-0.13, 0.03, 0.03]];

// hill line as a fraction of screen height: crest at the left, rolling down to the right.
// Highest point stays below 2/3 so the ground never takes more than the bottom third.
const horizonAt = (nx) => 0.68 + 0.15 * Math.pow(nx, 1.4);
// cloud shapes below were laid out against an older, higher hill; slide them down so they keep
// the same position relative to the hill
const skyY = (nx, y) => {                      // low points move with the hill, high ones only partly
  const oldH = 0.41 + 0.25 * Math.pow(clamp(nx), 1.4);
  return y + (horizonAt(nx) - oldH) * Math.sqrt(clamp(y / oldH));
};

// lite: only the canvases and glyphs (for drawing a saved frame, which already holds every cell's colour)
function setup(lite = false) {
  COLS = colsFor(env.vw, env.vh); N = COLS * ROWS; WU = COLS * ASPECT;
  Xc = new Float32Array(COLS);
  for (let c = 0; c < COLS; c++) Xc[c] = (c + 0.5) * ASPECT;
  lum = new Float32Array(N); rgb = new Float32Array(N * 3); isSky = new Uint8Array(N);

  // ---- hill line: high on the left, rolling down to the right
  if (!lite) {
  HOR = new Float32Array(COLS); DEPTH = new Float32Array(N);
  for (let c = 0; c < COLS; c++) {
    const nx = c / COLS;
    HOR[c] = ROWS * horizonAt(nx) + 2.2 * (fbm(Xc[c] * 0.03, 3.3, 3) - 0.5);
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
    DEPTH[r * COLS + c] = clamp((r + 0.5 - HOR[c]) / (ROWS - HOR[c]));
  sway = DEPTH.map((d) => 0.15 + 2.4 * Math.pow(d, 1.5));
  buildSky(); buildGround(); nightRGB = null; setupWind();
  }
  [heat, grip, shove, shoveV, shoveX, shoveY, blast, wait] = Array(8).fill(0).map(() => new Float32Array(N));
  [reach, wasReach] = [0, 0].map(() => ({ lo: new Int16Array(ROWS).fill(COLS), hi: new Int16Array(ROWS).fill(-1) }));
  clicked = new Uint8Array(N); pressed = null;
  hot = shoved = false; hotBox = shoveBox = thrown = wasThrown = drawBox = null;

  W = COLS * CW; H = ROWS * CH;
  view.width = W; view.height = H;
  img = new ImageData(W, H); px32 = new Uint32Array(img.data.buffer);
  shown = new Int16Array(N); shownBits = new Int32Array(N); shownG = new Int32Array(N);
  dirty = new Uint8Array(N).fill(1); src = new Int32Array(N).fill(-1); redrawAll = true;
  // each glyph as a list of its inked pixels only: offsets into the canvas row layout + how solid each is (0..256)
  INK = MASKS.map((m) => {
    const off = [], a = [];
    for (let yy = 0, mi = 0; yy < CH; yy++) for (let x = 0; x < CW; x++, mi++) if (m[mi]) { off.push(yy * W + x); a.push(Math.round(m[mi] * 256 / 255)); }
    return { off: Int32Array.from(off), a: Uint16Array.from(a) };
  });
  skyPhaseKey = "";
  notify({ type: "geometry", cols: COLS });              // the page lines its selection overlay up with this grid
}

// ================================================================ wind from the mouse
// A coarse grid of points laid over the picture, each on a spring. Moving the mouse gives nearby points a push; the
// scene is then sampled that much off-centre. Grass springs back and sways a few times; clouds curl and drift back.
// While nothing is moving windOn is false and none of this runs. Distances are in rows of the picture.
const WX = 8, WY = 5, REACH = 12;                              // columns / rows per grid square, radius of a push
let windOn = false, windLast = 0, GC = 0, GR = 0, wdx, wdy, wvx, wvy, wSky, wOn;
function setupWind() {
  GC = Math.ceil(COLS / WX) + 2; GR = Math.ceil(ROWS / WY) + 2;
  [wdx, wdy, wvx, wvy] = [0, 0, 0, 0].map(() => new Float32Array(GC * GR));
  wSky = new Uint8Array(GC * GR); wOn = new Uint8Array(GC * GR); windOn = false;
  for (let b = 0; b < GR; b++) for (let a = 0; a < GC; a++) wSky[b * GC + a] = b * WY < HOR[Math.min(COLS - 1, a * WX)] - 2 ? 1 : 0;
}
// the mouse went from (x0, y0) to (x1, y1), as fractions of the picture, in ms milliseconds
function blow(x0, y0, x1, y1, ms) {
  if (!wdx || !(settings.mouseWind > 0)) return;
  x0 *= WU; x1 *= WU; y0 *= ROWS; y1 *= ROWS;
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (!(len > 0)) return;
  const speed = len / Math.max(4, ms) * 1000;                  // rows per second
  const steps = Math.min(40, Math.ceil(len / (REACH / 2)));
  const k = settings.mouseWind * 2.8 * (0.2 + 0.8 * smoothstep(20, 260, speed)) / steps;   // fast sweeps push harder
  const ux = (x1 - x0) * k, uy = (y1 - y0) * k, R2 = REACH * REACH, far = REACH * 2.2;
  for (let q = 0; q < steps; q++) {
    const x = x0 + (x1 - x0) * (q + 0.5) / steps, y = y0 + (y1 - y0) * (q + 0.5) / steps;
    const a0 = Math.max(0, Math.floor((x - far) / (WX * ASPECT))), a1 = Math.min(GC - 1, Math.ceil((x + far) / (WX * ASPECT)));
    const b0 = Math.max(0, Math.floor((y - far) / WY)), b1 = Math.min(GR - 1, Math.ceil((y + far) / WY));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const i = b * GC + a, dx = a * WX * ASPECT - x, dy = b * WY - y, g = Math.exp(-(dx * dx + dy * dy) / R2);
      let vx = ux * g, vy = uy * g;
      if (wSky[i]) {                                           // air flows around the push and back, which makes the clouds curl
        const s = 2 * (ux * dy - uy * dx) * g / R2;
        vx = 0.6 * (vx - s * dy); vy = 0.6 * (vy + s * dx);
      }
      vx += wvx[i]; vy += wvy[i];
      const v = Math.hypot(vx, vy), f = v > 60 ? 60 / v : 1;   // however wild the mouse, the field only bends so far
      wvx[i] = vx * f; wvy[i] = vy * f;
    }
  }
  if (!windOn) { windOn = true; windLast = 0; }
}
function stepWind() {
  const now = performance.now(), dt = windLast ? Math.min(0.1, (now - windLast) / 1000) : 1 / FPS;
  windLast = now;
  const n = 2, h = dt / n;
  const kG = 5 * 5 * h, cG = Math.exp(-2 * 0.2 * 5 * h), kS = 1.7 * 1.7 * h, cS = Math.exp(-2 * 0.9 * 1.7 * h);
  let most = 0;
  for (let i = 0; i < wdx.length; i++) {
    const k = wSky[i] ? kS : kG, c = wSky[i] ? cS : cG;
    for (let q = 0; q < n; q++) {
      wvx[i] = (wvx[i] - k * wdx[i]) * c; wvy[i] = (wvy[i] - k * wdy[i]) * c;
      wdx[i] += wvx[i] * h; wdy[i] += wvy[i] * h;
    }
    most = Math.max(most, Math.abs(wdx[i]), Math.abs(wdy[i]), Math.abs(wvx[i]) * 0.2, Math.abs(wvy[i]) * 0.2);
  }
  for (let b = 0; b < GR - 1; b++) for (let a = 0; a < GC - 1; a++) {
    const g = b * GC + a, h = g + GC;
    wOn[g] = Math.max(Math.abs(wdx[g]), Math.abs(wdx[g + 1]), Math.abs(wdx[h]), Math.abs(wdx[h + 1]),
      Math.abs(wdy[g]), Math.abs(wdy[g + 1]), Math.abs(wdy[h]), Math.abs(wdy[h + 1])) > 0.03 ? 1 : 0;
  }
  if (most < 0.08) { windOn = false; wdx.fill(0); wdy.fill(0); wvx.fill(0); wvy.fill(0); }
}

// ---- touched letters: each letter remembers how recently the mouse was on it (1 = right now, fading to 0).
// heat: the mouse passed over it (colour). grip: the pressed mouse is on it, pushing it away. shove: how far it has gone (1 = all
// the way), shoveX/Y = which way, shoveV = its speed. Let go of, a letter springs home and a little past, like water settling.
// A click sends out a ring: blast = how hard it will hit a letter, wait = seconds until it gets there. clicked = 1 while a letter is
// moving because of a click: those jump in whole letter spaces, so the ring is drawn at the picture's own resolution.
let blast, wait, clicked, pressed = null;                      // pressed: a press that may still turn out to be just a click
let heat, grip, shove, shoveV, shoveX, shoveY, hot = false, shoved = false, heatLast = 0, mouse = null, hotBox = null, shoveBox = null, thrown = null, wasThrown = null, reach = null, wasReach = null, drawBox = null, blot = 0;   // blot: picks the shape of this press
// boxes of cells, [first row, last row, first column, last column], so each step only visits letters that are doing something
const join = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3])]);
function touch(x0, y0, x1, y1, down, burst = 0) {              // mark the letters along a line, in rows of the picture
  if (!(down ? settings.dragScatter > 0 : settings.letters)) return;
  const R = Math.max(1, down ? settings.dragReach * (1 + (settings.dragBurst - 1) * burst) : settings.lettersReach), mark = down ? grip : heat;
  const rough = down ? clamp(burst ? settings.clickNoise : settings.dragNoise) : 0, rag = burst ? Math.min(1, rough / 0.6) : 1, far = R * (1 + 0.9 * rough), T = performance.now() / 1000 * settings.dragChurn;
  const steps = Math.min(60, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (R / 3)) || 1);
  for (let q = 1; q <= steps; q++) {
    const x = x0 + (x1 - x0) * q / steps, y = y0 + (y1 - y0) * q / steps;
    const r0 = Math.max(0, Math.floor(y - far)), r1 = Math.min(ROWS - 1, Math.ceil(y + far));
    const c0 = Math.max(0, Math.floor((x - far) / ASPECT)), c1 = Math.min(COLS - 1, Math.ceil((x + far) / ASPECT));
    if (r0 > r1 || c0 > c1) continue;
    if (down) shoveBox = join(shoveBox, [r0, r1, c0, c1]); else hotBox = join(hotBox, [r0, r1, c0, c1]);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const dx = Xc[c] - x, dy = r + 0.5 - y;
      let d = Math.hypot(dx, dy), turn = 0;
      if (d > far) continue;
      if (rough) {                                             // big lobes plus smaller bumps, sliding past each other so the shape keeps changing
        const n = 0.4 * vn(Xc[c] * 0.16 + blot + T * 0.9, r * 0.16 + blot) + 0.35 * vn(Xc[c] * 0.19 - blot - T * 0.7, r * 0.19 + T * 0.6) + 0.25 * vn(Xc[c] * 0.45, r * 0.45 + blot - T * 1.6);
        d /= Math.max(0.25, 1 + rough * 3.2 * (n - 0.5));
        if (!burst) turn = rough * 0.9 * Math.sin((hash3(r, c, 65) % 628) / 100 + T * 2.2);   // radians off straight-out
      }
      const h = (1 - smoothstep(0.45, 1, d / R + 0.2 + ((hash3(r, c, 61) % 100) / 250 - 0.2) * rag)) * (1 + 0.35 * (settings.dragBurst - 1) * burst);   // ragged edge: neighbours let go at different times
      const i = r * COLS + c;
      if (burst) {
        const near = Math.min(1, d / R), L = Math.hypot(dx, dy) + 0.5;
        if (h < 0.02) continue;
        blast[i] = h * (1 - settings.clickFocus * near); shoveX[i] = dx / L; shoveY[i] = dy / L;
        const when = settings.clickTravel * (1 - Math.pow(1 - near, 1 / Math.max(1, settings.clickKick))) + (hash3(r, c, 68) % 100) / 100 * 0.03 * near;
        wait[i] = Math.max(1e-4, Math.floor(when / 0.03) * 0.03);   // it advances in small ticks; the middle goes at once
      } else if (h > mark[i]) { mark[i] = h; if (down) { clicked[i] = 0; const L = Math.hypot(dx, dy) + 0.5, cs = Math.cos(turn), sn = Math.sin(turn); shoveX[i] = (dx * cs - dy * sn) / L; shoveY[i] = (dx * sn + dy * cs) / L; } }
    }
  }
  if (down) shoved = !!shoveBox; else hot = !!hotBox;           // (nothing, if the mouse is just outside the picture)
}
// a press only starts holding letters aside once it has lasted a moment or moved; until then it's a click
function justClick() {
  if (pressed && (performance.now() - pressed.time > 180 || Math.hypot(mouse.x - pressed.x, mouse.y - pressed.y) > 2)) pressed = null;
  return !!pressed;
}
function coolLetters() {
  const now = performance.now(), dt = Math.min(0.1, (now - heatLast) / 1000);
  heatLast = now;
  if (mouse && !(mouse.down && justClick())) touch(mouse.x, mouse.y, mouse.x, mouse.y, mouse.down);   // a resting mouse keeps hold of its letters
  if (hot) coolHeat(dt / Math.max(0.05, settings.lettersFade));
  if (shoved) springBack(dt);
}
function coolHeat(by) {
  const [r0, r1, c0, c1] = hotBox;
  hotBox = null;
  for (let r = r0; r <= r1; r++) for (let c = c0, i = r * COLS + c0; c <= c1; c++, i++) {
    if (!(heat[i] > 0)) continue;
    heat[i] = Math.max(0, heat[i] - by); dirty[i] = 1;
    hotBox = join(hotBox, [r, r, c, c]);
  }
  hot = !!hotBox;
}
const rowLo = new Int16Array(ROWS), rowHi = new Int16Array(ROWS);
function springBack(dt) {
  const w0 = 6 / Math.max(0.1, settings.dragFade), wC = 6 / Math.max(0.1, settings.clickFade), out = 1 - Math.exp(-dt * 35), outC = 1 - Math.exp(-dt * 120), h = dt / 3, [r0, r1, c0, c1] = shoveBox;
  let a0 = ROWS, a1 = -1, b0 = COLS, b1 = -1, most = 0;
  rowLo.fill(COLS); rowHi.fill(-1);
  for (let r = r0; r <= r1; r++) for (let c = c0, i = r * COLS + c0; c <= c1; c++, i++) {
    if (wait[i] > 0 && (wait[i] -= dt) <= 0) { wait[i] = 0; grip[i] = Math.max(grip[i], blast[i]); clicked[i] = 1; }
    const g = grip[i], byClick = clicked[i];
    if (!g && !shove[i] && !wait[i]) continue;
    dirty[i] = 1;
    if (r < a0) a0 = r; if (r > a1) a1 = r; if (c < b0) b0 = c; if (c > b1) b1 = c;
    if (c < rowLo[r]) rowLo[r] = c; if (c > rowHi[r]) rowHi[r] = c;
    if (g > shove[i]) { shove[i] += (g - shove[i]) * (byClick ? outC : out); shoveV[i] = 0; }
    else {
      const w = (byClick ? wC : w0) * (0.85 + (i * 7919 % 31) / 100), k = w * w * h, f = Math.exp(-2 * (byClick ? 0.9 : 0.38) * w * h);   // each letter at its own pace
      let a = shove[i], v = shoveV[i];
      for (let q = 0; q < 3; q++) { v = (v - k * (a - g)) * f; a += v * h; }
      if (!g && Math.abs(a) < 0.012 && Math.abs(v) < 0.1) a = v = 0;
      shove[i] = a; shoveV[i] = v;
    }
    most = Math.max(most, Math.abs(shove[i]) * (byClick ? settings.clickPunch : settings.dragScatter));
    grip[i] = Math.max(0, g - dt / 0.15 * (byClick ? Math.max(1, g * g) : 1));                      // lets go soon after the mouse does (long enough for a quick click to show)
  }
  shoved = a1 >= 0; shoveBox = shoved ? [a0, a1, b0, b1] : null;
  // everywhere those letters can land: a box, and within it the stretch of each row (reach)
  const far = most * 36, y = Math.ceil(far / CH) + 1, x = Math.ceil(far / CW) + 1;
  thrown = shoved ? [Math.max(0, a0 - y), Math.min(ROWS - 1, a1 + y), Math.max(0, b0 - x), Math.min(COLS - 1, b1 + x)] : null;
  reach.lo.fill(COLS); reach.hi.fill(-1);
  for (let r = a0; r <= a1; r++) {
    if (rowHi[r] < 0) continue;
    const lo = Math.max(0, rowLo[r] - x), hi = Math.min(COLS - 1, rowHi[r] + x);
    for (let q = Math.max(0, r - y); q <= Math.min(ROWS - 1, r + y); q++) { if (lo < reach.lo[q]) reach.lo[q] = lo; if (hi > reach.hi[q]) reach.hi[q] = hi; }
  }
}
const TOUCH_SKY = ["#f03570", "#f03570", "#f03570", "#e87731", "#d82c8a", "#f23457", "#da2c98"].map(hex), TOUCH_FIELD = ["#028fc9", "#04abe4", "#04abe4", "#35bdec"].map(hex);

// ================================================================ sky (static part)
function buildSky() {
  skyBase = new Float32Array(N * 3); skyLum = new Float32Array(N);
  bandW = new Float32Array(N); bandK = new Float32Array(N); bandTx = new Float32Array(N); bandTy = new Float32Array(N);
  cumW = new Float32Array(N);
  const sx = WU / ROWS;                                        // width in height units
  const wisps = WISPS.map((w) => {                              // sample each bezier into a polyline
    const P = 41, px = new Float64Array(P), py = new Float64Array(P);
    for (let k = 0; k < P; k++) {
      const u = k / (P - 1), a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d = u * u;
      const nx = a * w.p[0][0] + b * w.p[1][0] + d * w.p[2][0];
      px[k] = nx * sx; py[k] = skyY(nx, a * w.p[0][1] + b * w.p[1][1] + d * w.p[2][1]);
    }
    // past this distance a strand adds under 0.1% (even at its most ragged), and the sky only draws a strand
    // where it's over 6%, so cells outside this box can skip it
    const ww = w.w * 1.3, reach = ww * 3.5;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let k = 0; k < P; k++) { x0 = Math.min(x0, px[k]); x1 = Math.max(x1, px[k]); y0 = Math.min(y0, py[k]); y1 = Math.max(y1, py[k]); }
    return { px, py, P, w: ww, k: w.k, x0: x0 - reach, x1: x1 + reach, y0: y0 - reach, y1: y1 + reach };
  });
  const cu = [sx - 0.13, skyY(1, 0.50)];
  const ZL = SKY_ZEN_L, ZR = SKY_ZEN_R, SM = SKY_MID, SH = SKY_HOR;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    if (r > HOR[c] + 6) continue;
    const t = clamp((r + 0.5) / HOR[c]), nx = c / COLS;
    const zk = Math.pow(nx, 0.8);
    const z0 = ZL[0] + (ZR[0] - ZL[0]) * zk, z1 = ZL[1] + (ZR[1] - ZL[1]) * zk, z2 = ZL[2] + (ZR[2] - ZL[2]) * zk;
    if (t < 0.6) {
      const k = t / 0.6;
      skyBase[i * 3] = z0 + (SM[0] - z0) * k; skyBase[i * 3 + 1] = z1 + (SM[1] - z1) * k; skyBase[i * 3 + 2] = z2 + (SM[2] - z2) * k;
    } else {
      const k = (t - 0.6) / 0.4;
      skyBase[i * 3] = SM[0] + (SH[0] - SM[0]) * k; skyBase[i * 3 + 1] = SM[1] + (SH[1] - SM[1]) * k; skyBase[i * 3 + 2] = SM[2] + (SH[2] - SM[2]) * k;
    }
    skyLum[i] = 0.5 + 0.1 * t;

    const ux = Xc[c] / ROWS, uy = (r + 0.5) / ROWS;
    let bw = 0, bk = 0, tx = 1, ty = 0;
    for (let q = 0; q < wisps.length; q++) {
      const w = wisps[q];
      if (ux < w.x0 || ux > w.x1 || uy < w.y0 || uy > w.y1) continue;
      const px = w.px, py = w.py;
      let best = 1e9, bj = 0;
      for (let j = 0; j < w.P; j++) {
        const dx = ux - px[j], dy = uy - py[j], d2 = dx * dx + dy * dy;
        if (d2 < best) { best = d2; bj = j; }
      }
      const ragged = 0.7 + 0.6 * fbm(ux * 9 + w.k * 5, uy * 9, 3);
      const g = Math.exp(-best / (w.w * w.w * ragged * ragged));
      if (g > bw) {
        bw = g; bk = w.k;
        const a = Math.max(0, bj - 1), b = Math.min(w.P - 1, bj + 1);
        const L = Math.hypot(px[b] - px[a], py[b] - py[a]) + 1e-9;
        tx = (px[b] - px[a]) / L; ty = (py[b] - py[a]) / L;
      }
    }
    bandW[i] = bw; bandK[i] = bk; bandTx[i] = tx; bandTy[i] = ty;

    let m = -1;
    for (let q = 0; q < PUFFS.length; q++) {
      const pf = PUFFS[q];
      m = Math.max(m, 1 - Math.hypot(ux - cu[0] - pf[0] * 1.3, (uy - cu[1] - pf[1] * 1.3) * 1.25) / (pf[2] * 1.3));
    }
    cumW[i] = m;
  }
}

// ================================================================ ground (static, pre-rendered)
// kind: 1 = leaves/grass/stems, 2 = petals, 3 = flower centres (lets grass and flowers be tinted separately)
function gset(i, l, col, kind = 1) {
  if (kind === 1 && Math.floor(i / COLS) + 0.5 < HOR[i % COLS]) return;   // no leaves/trees above the hill line
  gL[i] = l; gA[i] = kind; const j = i * 3; gRGB[j] = col[0]; gRGB[j + 1] = col[1]; gRGB[j + 2] = col[2]; }
// paint a rotated ellipse; fn(cell, u, v) with u,v in -1..1 across the ellipse
function ellipse(cx, cy, rx, ry, ang, fn) {
  const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.max(rx, ry);
  const r0 = Math.max(0, Math.floor(cy - R)), r1 = Math.min(ROWS - 1, Math.ceil(cy + R));
  const c0 = Math.max(0, Math.floor((cx - R) / ASPECT)), c1 = Math.min(COLS - 1, Math.ceil((cx + R) / ASPECT));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const dx = Xc[c] - cx, dy = r + 0.5 - cy;
    const u = (dx * ca + dy * sa) / rx, v = (-dx * sa + dy * ca) / ry;
    if (u * u + v * v <= 1) fn(r * COLS + c, u, v, r, c);
  }
}
const sizeAt = (d) => 0.45 + 5.5 * Math.pow(d, 1.7);         // flower radius (rows) by depth
function farTint(col, d) { return mix(col, FAR_HAZE, 0.22 * Math.pow(1 - d, 4)); }

function pickPetal(rng) {
  let x = rng();
  for (const [c, w] of PETALS) { if ((x -= w) <= 0) return c; }
  return PETALS[0][0];
}

function buildGround() {
  gL = new Float32Array(N); gRGB = new Float32Array(N * 3); gA = new Uint8Array(N);
  const rng = mulberry32(2024);

  // leafy undergrowth texture; finer toward the horizon
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (r + 0.5 < HOR[c]) continue;
    const i = r * COLS + c, d = DEPTH[i], f = 1 / sizeAt(d);
    const n = fbm(Xc[c] * f * 0.9, r * f * 1.6, 3);
    gset(i, 0.18 + 0.26 * n + 0.1 * Math.pow(1 - d, 6), farTint(mix(SOIL_D, SOIL_L, n * 1.3 - 0.1), d));
  }

  // distant trees on the skyline
  for (const [nx, w, h] of [[0.555, 2.2, 2.6], [0.845, 2.4, 3.2], [0.872, 3.0, 4.2], [0.9, 2.2, 3.0]]) {
    const c = Math.round(nx * COLS), cx = Xc[Math.min(COLS - 1, c)], base = HOR[Math.min(COLS - 1, c)] + 0.8;
    for (let k = 0; k < 6; k++) {
      const ox = (rng() - 0.5) * w * 1.4, oy = -h * (0.35 + rng() * 0.5);
      ellipse(cx + ox, base + oy, w * (0.4 + rng() * 0.3), h * (0.3 + rng() * 0.2), 0, (i, u, v) =>
        gset(i, 0.32 + 0.18 * (-v * 0.5 + 0.5) * fbm(i * 0.37, 1, 1) + 0.1, mix(TREE, SKY_HOR, 0.25)));
    }
  }

  // scatter leaves and flowers, density chosen so coverage is even at every depth
  const items = [];
  for (let r = 0; r < ROWS + 6; r++) for (let c = 0; c < COLS; c++) {
    if (r + 0.5 < HOR[c] - 0.5) continue;
    const rr = Math.min(r, ROWS - 1), d = DEPTH[rr * COLS + c] || clamp((r - HOR[c]) / (ROWS - HOR[c]), 0, 1.1);
    const s = sizeAt(d);
    const p = Math.min(0.9, 0.5 * ASPECT / (1.73 * s * s));
    if (rng() < p) items.push({ kind: 1, x: Xc[c] + (rng() - 0.5) * ASPECT, y: r + rng(), d, s: s * (0.75 + 0.5 * rng()) });
    if (s > 0.9 && rng() < p * 0.9) items.push({ kind: 0, x: Xc[c] + (rng() - 0.5) * ASPECT, y: r + rng(), d, s: s * (0.7 + 0.6 * rng()) });
  }
  items.sort((a, b) => a.y - b.y);                             // far first, near last
  for (const it of items) (it.kind ? drawFlower : drawLeaf)(it, rng);
}

function drawLeaf(it, rng) {
  const ang = (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.9) + (rng() - 0.5) * 0.4;
  const len = it.s * (1.1 + rng() * 0.8), wid = it.s * (0.28 + rng() * 0.15);
  const lit = rng() < 0.5 ? 1 : -1, d = it.d, vein = rng() < 0.7;
  ellipse(it.x, it.y, len, wid, ang, (i, u, v) => {
    const side = v * lit > 0 ? 1 : 0;                            // leaf folds into a V: one half catches light
    let l = 0.30 + 0.18 * side + 0.14 * (1 - Math.abs(v)) - 0.06 * Math.abs(u);
    let col = mix(LEAF_D, LEAF_M, 0.35 + 0.5 * side + 0.3 * (1 - Math.abs(v)));
    if (vein && Math.abs(v) < 0.14) { l += 0.12; col = mix(col, LEAF_L, 0.6); }
    else if (Math.abs(v) > 0.85) { l += 0.06; col = mix(col, LEAF_L, 0.3); }
    gset(i, clamp(l), farTint(col, d));
  });
}

function drawFlower(it, rng) {
  const petal = pickPetal(rng), d = it.d, s = it.s;
  if (s < 0.9) {                                               // far away: a single coloured speck
    const c = Math.round(it.x / ASPECT - 0.5), r = Math.floor(it.y);
    if (c >= 0 && c < COLS && r >= 0 && r < ROWS) gset(r * COLS + c, 0.58 + 0.25 * rng(), mix(petal, [1, 1, 1], rng() * 0.15), 2);
    return;
  }
  const deep = mul(petal, 0.62), tip = mix(petal, [1, 1, 1], 0.22);
  // stem and a pair of leaves under the head
  if (s > 1.3) {
    const sl = s * (1.8 + rng()), lean = (rng() - 0.5) * 0.35;
    ellipse(it.x + Math.sin(lean) * sl * 0.5, it.y + sl * 0.5, Math.max(0.35, s * 0.09), sl * 0.5, lean, (i, u) =>
      gset(i, 0.36 + 0.14 * (u < 0 ? 1 : 0), farTint(mix(STEM, LEAF_L, u < 0 ? 0.35 : 0), d)));
    for (const sd of [-1, 1]) if (rng() < 0.75) drawLeaf({ x: it.x + sd * s * 0.9, y: it.y + s * (0.9 + rng() * 0.8), d, s: s * 0.8 }, rng);
  }
  const fl = 0.42 + 0.38 * rng(), ang = (rng() - 0.5) * 0.5;
  const np = 13 + Math.floor(rng() * 6), ph = rng() * TAU, ring = 0.58 + rng() * 0.08, seed = (rng() * 1e6) | 0;
  const cScale = 0.26 + rng() * 0.06;
  ellipse(it.x, it.y, s, s * fl, ang, (i, u, v, r, c) => {
    const rr = Math.hypot(u, v), th = Math.atan2(v, u);
    if (rr > 0.9 + 0.1 * Math.cos(th * np + ph)) return;         // scalloped petal edge
    let l, col, kind = 2;
    if (rr < cScale) {
      kind = 3;                                         // centre: florets ring + dark disk
      if (rr > cScale * 0.55) {
        const star = hash3(c, r, seed) % 3 === 0;
        l = star ? 0.86 : 0.62; col = mix(FLORET_O, FLORET, star ? 1 : 0.4);
      } else { l = 0.34 + (hash3(c, r, seed + 1) % 4 === 0 ? 0.2 : 0); col = DISK; }
    } else {                                                   // two rows of ridged petals
      const inner = rr < ring;
      const ridge = 0.5 + 0.5 * Math.cos(th * np + ph + (inner ? Math.PI : 0));
      l = 0.56 + 0.2 * ridge + 0.1 * rr - 0.1 * v;               // lit from above
      if (Math.abs(rr - ring) < 0.05) l *= 0.78;                  // shadow between petal rows
      col = mix(deep, petal, 0.35 + 0.9 * (rr - cScale));
      col = mix(col, tip, (rr - 0.72) * 2.5);
    }
    gset(i, clamp(l), farTint(col, d), kind);
  });
}

// ================================================================ per-frame scene
// hue-rotate + saturate matrix (same maths as CSS filter: saturate() hue-rotate())
const SKYM = new Float32Array(9), GRASSM = new Float32Array(9), FLOWERM = new Float32Array(9);
function tintMatrix(hue, sat, out) {
  const a = hue * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), s = sat;
  const H = [0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
             0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283,
             0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072];
  const S = [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
             0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
             0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    out[r * 3 + c] = H[r * 3] * S[c] + H[r * 3 + 1] * S[3 + c] + H[r * 3 + 2] * S[6 + c];
  return hue !== 0 || sat !== 1;
}
function applyM(M, j) {
  const r0 = rgb[j], g0 = rgb[j + 1], b0 = rgb[j + 2];
  rgb[j] = clamp(M[0] * r0 + M[1] * g0 + M[2] * b0); rgb[j + 1] = clamp(M[3] * r0 + M[4] * g0 + M[5] * b0); rgb[j + 2] = clamp(M[6] * r0 + M[7] * g0 + M[8] * b0);
}

// ================================================================ night (settings.night)
// A slate-indigo sky full of stars, with a soft diagonal haze and a faint glow all along the hill.
// Everything except the twinkle is worked out once, the first time night is shown.
const BRIGHT_STARS = [                                         // [fraction of width, fraction of the way down to the hill, size]
  [0.404, 0.112, 0.9], [0.518, 0.148, 0.6], [0.697, 0.169, 1.0], [0.756, 0.127, 0.8], [0.783, 0.126, 0.5], [0.614, 0.103, 0.5],
  [0.209, 0.229, 0.5], [0.259, 0.287, 1.0], [0.278, 0.334, 0.8], [0.396, 0.290, 0.8], [0.369, 0.402, 0.6], [0.953, 0.357, 0.7],
  [0.900, 0.413, 0.7], [0.570, 0.447, 1.0], [0.206, 0.508, 1.5], [0.154, 0.581, 0.9], [0.591, 0.590, 1.0], [0.487, 0.624, 1.5],
  [0.388, 0.628, 0.8], [0.241, 0.635, 0.6], [0.627, 0.754, 0.8], [0.562, 0.817, 1.0], [0.071, 0.853, 0.9], [0.381, 0.853, 0.6],
  [0.075, 0.914, 0.7], [0.892, 0.040, 0.6], [0.294, 0.030, 0.6], [0.040, 0.180, 0.6], [0.120, 0.360, 0.5],
  [0.831, 0.800, 1.4], [0.694, 0.770, 0.6], [0.699, 0.800, 0.7], [0.703, 0.830, 0.6], [0.745, 0.835, 0.4], [0.754, 0.850, 0.6],   // Orion, on its side
];
const STAR_TINTS = [[0.80, 0.84, 1], [0.90, 0.92, 1], [1, 1, 1], [1, 0.95, 0.88], [0.72, 0.78, 1]];
let nightRGB = null, starA = null, starT = null, wasNight = false;
function buildNight() {
  nightRGB = new Float32Array(N * 3); starA = new Float32Array(N); starT = new Uint8Array(N);
  const sx = WU / ROWS;
  const TOP = hex("#1b1e28"), MID = hex("#1d2131"), LOW = hex("#242950"), GLOW = hex("#8d95c6"), HAZE_N = hex("#6a72b4");
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (r > HOR[c] + 6) continue;
    const i = r * COLS + c, j = i * 3, nx = c / COLS, ux = Xc[c] / ROWS, uy = (r + 0.5) / ROWS, t = clamp((r + 0.5) / HOR[c]);
    // ---- sky: slate at the top, indigo lower down, and a faint glow that follows the hill all the way across
    let col = t < 0.5 ? mix(TOP, MID, t * 2) : mix(MID, LOW, (t - 0.5) * 2);
    col = mix(col, GLOW, 0.5 * Math.exp(-(1 - t) / 0.11));
    // ---- haze: broad and faint, from the top left down to the middle, broken up by darker patches
    const mid = 0.06 + 0.52 * Math.pow(t, 0.85), n = fbm(ux * 5, uy * 5, 4), patch = smoothstep(0.32, 0.68, n);
    const haze = Math.exp(-Math.pow((nx - mid) / 0.17, 2)) * patch;
    col = mix(col, HAZE_N, 0.22 * haze * (1 - 0.45 * t));
    const dark = smoothstep(0.5, 0.68, fbm(ux * 4 + 40, uy * 4 + 12, 3)) * (1 - t);
    const grain = (0.9 + 0.2 * (hash3(r, c, 81) % 1000) / 1000) * (1 - 0.1 * dark);   // hides the steps between character densities
    for (let k = 0; k < 3; k++) nightRGB[j + k] = clamp(col[k] * grain);
    // ---- fine stars, one character each: crowded in the haze, thinner near the hill
    if (hash3(r, c, 77) % 10000 < (420 + 800 * haze) * (0.35 + 1.3 * smoothstep(0.3, 0.7, fbm(ux * 11 + 5, uy * 11, 3))) * (1 - 0.75 * t * t * t * t)) {
      const m = (hash3(r, c, 78) % 1000) / 1000;
      starA[i] = 0.3 + 0.9 * m * m;                              // brightness: about 1 is as bright as one character gets starT[i] = hash3(r, c, 79) % STAR_TINTS.length;
    }
  }
  // ---- bigger stars: one to three characters wide, with a trace of blue-violet halo. The picture's brightest ones, plus a scatter of middling ones
  const stars = BRIGHT_STARS.slice(), rng = mulberry32(88);
  for (let k = 0; k < 150; k++) stars.push([rng(), 0.95 * rng(), 0.14 + 0.34 * rng() * rng()]);
  for (const [x, y, size] of stars) {
    // centred on a character, so even the smallest ones land on one
    const cx = Xc[Math.min(COLS - 1, Math.floor(x * COLS))] / ROWS, cy = (Math.floor(y * horizonAt(x) * ROWS) + 0.5) / ROWS, R = 0.025 * size + 0.01;
    for (let r = Math.max(0, Math.floor((cy - R) * ROWS)); r <= Math.min(ROWS - 1, (cy + R) * ROWS); r++)
      for (let c = Math.max(0, Math.floor((cx - R) * ROWS / ASPECT)); c <= Math.min(COLS - 1, (cx + R) * ROWS / ASPECT); c++) {
        const d = Math.hypot(Xc[c] / ROWS - cx, (r + 0.5) / ROWS - cy);
        if (d > R) continue;
        const hot = Math.min(1, 0.7 + size) * Math.exp(-Math.pow(d / (0.0018 + 0.0022 * size), 2)), halo = 0.22 * size * Math.exp(-d / (0.007 * size)), j = (r * COLS + c) * 3;
        nightRGB[j] = Math.min(0.97, nightRGB[j] + hot + 0.70 * halo); nightRGB[j + 1] = Math.min(0.98, nightRGB[j + 1] + hot + 0.74 * halo); nightRGB[j + 2] = clamp(nightRGB[j + 2] + hot + halo);
      }
  }
}
// moonlight: colours lose some saturation and lean blue; petals keep more of their own colour than leaves
function moonlit(j, kind) {
  const r0 = rgb[j], g0 = rgb[j + 1], b0 = rgb[j + 2], y = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
  const keep = kind === 1 ? 0.5 : 0.72, k = 1.25;   // k = brightness of the field at night
  rgb[j] = clamp((y + (r0 - y) * keep) * 0.72 * k); rgb[j + 1] = clamp((y + (g0 - y) * keep) * 0.82 * k); rgb[j + 2] = clamp((y + (b0 - y) * keep) * 1.2 * k + 0.02);
}

let sceneCount = 0;
const S1 = new Float64Array(720), C1 = new Float64Array(720), S2 = new Float64Array(720), C2 = new Float64Array(720);
function scene(t, alternate = true) {
  // the sky drifts slowly, so each frame only recomputes every fourth row of it.
  // Its own counter, not the frame number: frames get skipped when the browser is busy, which could starve some rows.
  const night = !!settings.night;
  if (night && !nightRGB) buildNight();
  const turn = alternate && night === wasNight ? [0, 2, 1, 3][sceneCount++ & 3] : -1;   // just switched: redo every row
  if (night !== wasNight) src.fill(-1);
  wasNight = night;
  const skyTint = tintMatrix(settings.skyHue, settings.skySat, SKYM);
  const grassTint = tintMatrix(settings.grassHue, settings.grassSat, GRASSM);
  const flowerTint = tintMatrix(settings.flowerHue, settings.flowerSat, FLOWERM);
  const tc = t * settings.clouds;
  const gust = settings.wind * (0.7 + 0.3 * Math.sin(TAU * t / 11));
  if (windOn) stepWind();
  const windy = windOn;
  // the field's sway is two waves, sin(column part + row part); split up so there's no sine per letter
  const a1 = TAU * t / 5, a2 = TAU * t / 3.1;
  for (let c = 0; c < COLS; c++) {
    const u = a1 - Xc[c] * 0.035, v = a2 + Xc[c] * 0.07;
    S1[c] = 0.6 * Math.sin(u); C1[c] = 0.6 * Math.cos(u); S2[c] = 0.4 * Math.sin(v); C2[c] = 0.4 * Math.cos(v);
  }
  for (let r = 0; r < ROWS; r++) {
   const sr1 = Math.sin(r * 0.06), cr1 = Math.cos(r * 0.06), sr2 = Math.sin(r * 0.02), cr2 = Math.cos(r * 0.02), skip = turn >= 0 && (r & 3) !== turn;
   for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, j = i * 3;
    let mx = 0, my = 0;                                        // how far the mouse's wind has pushed this spot
    if (windy && wOn[(r / WY | 0) * GC + (c / WX | 0)]) {
      const a = c / WX | 0, b = r / WY | 0, g = b * GC + a, fx = c / WX - a, fy = r / WY - b;
      const p = (1 - fx) * (1 - fy), q = fx * (1 - fy), u = (1 - fx) * fy, v = fx * fy;
      mx = wdx[g] * p + wdx[g + 1] * q + wdx[g + GC] * u + wdx[g + GC + 1] * v;
      my = wdy[g] * p + wdy[g + 1] * q + wdy[g + GC] * u + wdy[g + GC + 1] * v;
    }
    // ---- ground: sample the pre-rendered field with a travelling wind offset
    const d = DEPTH[i];
    if (r + 0.5 >= HOR[c] - 8) {
      const dx = gust * sway[i] * (S1[c] * cr1 + C1[c] * sr1 + S2[c] * cr2 - C2[c] * sr2);
      const near = 0.35 + 0.65 * d;                            // the far edge of the field moves less
      const sc = Math.min(COLS - 1, Math.max(0, Math.round(c - (dx + mx * near) / ASPECT)));
      const k = (windy ? Math.min(ROWS - 1, Math.max(0, Math.round(r - my * near * 0.5))) : r) * COLS + sc;
      if (gA[k]) {
        if (src[i] === k) continue;                            // same bit of field as last frame
        src[i] = k; dirty[i] = 1;
        lum[i] = gL[k]; const m = k * 3;
        rgb[j] = gRGB[m]; rgb[j + 1] = gRGB[m + 1]; rgb[j + 2] = gRGB[m + 2];
        isSky[i] = 0;
        if (gA[k] === 1) { if (grassTint) applyM(GRASSM, j); }
        else if (gA[k] === 2 && flowerTint) applyM(FLOWERM, j);
        if (night) moonlit(j, gA[k]);
        continue;
      }
    }
    // ---- sky: gradient + drifting cirrus + cumulus + horizon haze
    const blown = windy && !night && Math.abs(mx) + Math.abs(my) > 0.05;   // moving clouds need every row; stars stay put
    if (skip && isSky[i] && !blown) continue;   // still holds last frame's sky colour
    src[i] = -1; dirty[i] = 1;
    let ux = Xc[c] / ROWS, uy = (r + 0.5) / ROWS, ci = i;      // ci: the cell this spot's cloud came from
    if (blown) {
      ux -= mx / ROWS; uy -= my / ROWS;
      const cc = Math.min(COLS - 1, Math.max(0, Math.round(c - mx / ASPECT)));
      ci = Math.min(Math.max(0, Math.round(r - my)), Math.min(ROWS - 1, Math.floor(HOR[cc] + 5))) * COLS + cc;
    }
    if (night) {
      const f = 0.92 + 0.16 * vn(ux * 3 - tc * 0.06, uy * 3 + tc * 0.02);   // the glow breathes slowly
      let nr = nightRGB[j] * f, ng = nightRGB[j + 1] * f, nb = nightRGB[j + 2] * f;
      const a = starA[i];
      if (a > 0) {
        const h = hash3(r, c, 80), tw = a * (0.72 + 0.28 * Math.sin(t * (0.8 + (h % 100) / 45) + h % 628 / 100)), s = STAR_TINTS[starT[i]];
        nr += s[0] * tw; ng += s[1] * tw; nb += s[2] * tw;
      }
      isSky[i] = 1; lum[i] = 0.55;                             // 0.55 = no extra shading
      rgb[j] = nr > 1 ? 1 : nr; rgb[j + 1] = ng > 1 ? 1 : ng; rgb[j + 2] = nb > 1 ? 1 : nb;
      continue;
    }
    let cl = 0, cr = skyBase[j], cg = skyBase[j + 1], cb = skyBase[j + 2], L = skyLum[i];
    const bw = bandW[ci];
    if (bw > 0.06) {                                           // streaks stretched along each strand
      const tx = bandTx[ci], ty = bandTy[ci];
      const along = ux * tx + uy * ty, across = -ux * ty + uy * tx;
      const n = fbm(along * 5 - tc * 0.012, across * 70 + tc * 0.01, 4);
      cl = bw * bw * bandK[ci] * (0.4 + 0.7 * smoothstep(0.4, 0.72, n));   // soft veil + streaks
    }
    {                                                          // scattered high wisps everywhere
      const a = ux * 0.94 - uy * 0.34, b = ux * 0.34 + uy * 0.94;
      const n = fbm(a * 6 - tc * 0.01, b * 40, 3);
      cl = Math.max(cl, 0.35 * smoothstep(0.66, 0.86, n));
    }
    const cm = cumW[ci];
    if (cm > -0.4) {                                           // puffy cloud with churning edges
      const m = cm + 0.45 * (fbm(ux * 22 + tc * 0.01, uy * 22 - tc * 0.006, 4) - 0.5);
      const cu = smoothstep(0, 0.22, m);
      if (cu > 0) {
        const shade = clamp(0.35 + m * 1.4 - (uy - 0.48) * 9);
        const cc = mix(CLOUD_UNDER, CLOUD, shade);
        cr += (cc[0] - cr) * cu; cg += (cc[1] - cg) * cu; cb += (cc[2] - cb) * cu;
        L += (0.68 + 0.27 * shade - L) * cu;
      }
    }
    if (cl > 0) { cr += (CLOUD[0] - cr) * cl; cg += (CLOUD[1] - cg) * cl; cb += (CLOUD[2] - cb) * cl; L += (0.75 - L) * cl; }
    const hz = 0.15 * smoothstep(0.75, 1.0, (r + 0.5) / HOR[c]);
    cr += (HAZE[0] - cr) * hz; cg += (HAZE[1] - cg) * hz; cb += (HAZE[2] - cb) * hz; L += (0.62 - L) * hz;
    if (skyTint) {
      const M = SKYM, r0 = cr, g0 = cg, b0 = cb;
      cr = clamp(M[0] * r0 + M[1] * g0 + M[2] * b0); cg = clamp(M[3] * r0 + M[4] * g0 + M[5] * b0); cb = clamp(M[6] * r0 + M[7] * g0 + M[8] * b0);
    }
    isSky[i] = 1;
    lum[i] = L; rgb[j] = cr; rgb[j + 1] = cg; rgb[j + 2] = cb;
   }
  }
}

// ================================================================ glyphs -> pixels
// Each cell has a target colour (what the photo would show there). A glyph only inks part of its
// cell, so the eye sees  bg + (glyph - bg) * coverage.  Pick the sparsest glyph bucket that can
// reach the target, then solve for the glyph colour that makes the blend land on it.
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
// which cells get cleared (page coords -> canvas cells; the canvas is object-fit: cover)
let lightMask = null;

// boxes from the page, in document coordinates: [left, top, right, bottom, ...]
let inkBoxes = [], elBoxes = [], inkVersion = 0;   // every letter's ink ("letters") / each lightSelector element ("box")

let lightKey = "", lightAny = false;
function buildLightMask() {
  if (!(settings.lightAmount > 0)) return false;
  // "letters" mask only depends on layout, scroll and these settings, so reuse it until one of them changes
  if (settings.lightShape === "letters") {
    const key = [env.sx, env.sy, env.vw, env.vh, N, inkVersion, settings.letterPad, settings.edgeNoise, settings.edgeWave, settings.edgeRag].join("|");
    if (key === lightKey && lightMask && lightMask.length === N) return lightAny;
    lightKey = key;
    return (lightAny = buildLightMaskNow());
  }
  lightKey = "";
  return buildLightMaskNow();
}
function buildLightMaskNow() {
  const letters = settings.lightShape === "letters";
  if (!letters && !elBoxes.length) return false;
  if (!lightMask || lightMask.length !== N) lightMask = new Uint8Array(N); else lightMask.fill(0);
  const vw = env.vw, vh = env.vh, s = Math.max(vw / W, vh / H);
  const ox = (vw - W * s) / 2, oy = (vh - H * s) / 2, cw = CW * s, chh = CH * s;
  let any = false;
  const mark = (left, top, right, bottom, val = 2) => {
    if (bottom < 0 || top > vh || right < 0 || left > vw) return;
    const c0 = Math.max(0, Math.floor((left - ox) / cw)), c1 = Math.min(COLS - 1, Math.floor((right - ox) / cw));
    const r0 = Math.max(0, Math.floor((top - oy) / chh)), r1 = Math.min(ROWS - 1, Math.floor((bottom - oy) / chh));
    for (let r = r0; r <= r1; r++) {
      const a = r * COLS + c0, b = r * COLS + c1;
      if (val === 2) lightMask.fill(2, a, b + 1);
      else for (let k = a; k <= b; k++) if (!lightMask[k]) lightMask[k] = 1;
    }
    any = any || (r1 >= r0 && c1 >= c0);
  };
  if (letters) {
    const p = settings.letterPad || 0, E = Math.max(0, settings.edgeNoise || 0), sx = env.sx, sy = env.sy;
    const wave = settings.edgeWave || 0, rag = Math.max(0, settings.edgeRag || 0);
    if (wave > 0) {
      // wavy edge: each cell's distance to the letter's box is compared with a smooth noise field (pinned to the
      // page, so the outline scrolls with the text). Inside the wavy line = pale; a thin band past it flickers.
      const reach = E + rag;
      for (let k = 0; k < inkBoxes.length; k += 4) {
        const left = inkBoxes[k] - sx - p, top = inkBoxes[k + 1] - sy - p, right = inkBoxes[k + 2] - sx + p, bottom = inkBoxes[k + 3] - sy + p;
        if (bottom + reach < 0 || top - reach > vh || right + reach < 0 || left - reach > vw) continue;
        const c0 = Math.max(0, Math.floor((left - reach - ox) / cw)), c1 = Math.min(COLS - 1, Math.floor((right + reach - ox) / cw));
        const r0 = Math.max(0, Math.floor((top - reach - oy) / chh)), r1 = Math.min(ROWS - 1, Math.floor((bottom + reach - oy) / chh));
        for (let r = r0; r <= r1; r++) {
          const cy = oy + (r + 0.5) * chh, dy = Math.max(0, Math.max(top - cy, cy - bottom) - chh / 2);
          for (let c = c0; c <= c1; c++) {
            const q = r * COLS + c;
            if (lightMask[q] === 2) continue;
            const cx = ox + (c + 0.5) * cw, dx = Math.max(0, Math.max(left - cx, cx - right) - cw / 2);
            const d = Math.hypot(dx, dy);                     // 0 = cell touches the box; corners come out rounded
            let edge = 0;
            if (d > 0) {
              if (d >= reach) continue;
              edge = E * smoothstep(0.3, 0.7, fbm((cx + sx) / wave, (cy + sy) / wave, 3));
            }
            if (d <= edge) lightMask[q] = 2;
            else if (d < edge + rag) lightMask[q] = 1;
            else continue;
            any = true;
          }
        }
      }
    } else {
      const e = p + E;
      for (let k = 0; k < inkBoxes.length; k += 4)
        mark(inkBoxes[k] - sx - p, inkBoxes[k + 1] - sy - p, inkBoxes[k + 2] - sx + p, inkBoxes[k + 3] - sy + p, 2);
      if (e > p) for (let k = 0; k < inkBoxes.length; k += 4)
        mark(inkBoxes[k] - sx - e, inkBoxes[k + 1] - sy - e, inkBoxes[k + 2] - sx + e, inkBoxes[k + 3] - sy + e, 1);
    }
  } else {
    const pad = settings.lightPad || 0, sx = env.sx, sy = env.sy;
    for (let k = 0; k < elBoxes.length; k += 4)
      mark(elBoxes[k] - sx - pad, elBoxes[k + 1] - sy - pad, elBoxes[k + 2] - sx + pad, elBoxes[k + 3] - sy + pad, 2);
  }
  return any;
}

// draw(frame) brings the picture up to date, redrawing only the letters that changed. With touchedOnly it looks no further
// than the letters the mouse is acting on, which is quick enough to do on every screen refresh.
// (Selected text is drawn by the page itself, on its own overlay canvas.)
let lastFrame = 0, blendBg = "", bgBits = 0;
const mixRB = new Int32Array(257), mixG = new Int32Array(257);   // the background's share of a pixel, by how solid the ink is
// The innermost loops are small functions of their own, and draw() goes a row at a time through row(): Safari never properly
// speeds up one long loop inside a big function, and drew several times slower while the mouse was moving.
function ink(px, o, off, a, rb, g8) {                          // ink over background, mixed here so the canvas stays opaque
  for (let k = 0; k < off.length; k++) {
    const v = a[k];
    px[o + off[k]] = 0xff000000 | ((Math.imul(rb, v) + mixRB[v] | 0) >>> 8 & 0xff00ff) | ((Math.imul(g8, v) + mixG[v]) & 0xff00);
  }
}
function wipe(px, o, off, bits) { for (let k = 0; k < off.length; k++) px[o + off[k]] = bits; }
function draw(frame, touchedOnly = false) {
  lastFrame = frame;
  const bg = hex(settings.bg), bg0 = bg[0], bg1 = bg[1], bg2 = bg[2];
  if (blendBg !== settings.bg) {
    const [R, G, B] = bg.map((v) => Math.round(v * 255));
    blendBg = settings.bg; bgBits = (0xff000000 | (B << 16) | (G << 8) | R) >>> 0; redrawAll = true;
    for (let a = 0; a <= 256; a++) { mixRB[a] = ((B << 16) | R) * (256 - a) + 0x800080; mixG[a] = G * (256 - a) + 0x80; }
  }
  if (redrawAll) { px32.fill(bgBits); shown.fill(-1); touchedOnly = false; }
  const useLight = buildLightMask(), LA = clamp(settings.lightAmount);
  const every = redrawAll || useLight || FADE < 1;             // look at every letter, not only the ones marked as changed
  redrawAll = false;
  const edgeSeed = 7001 + Math.floor(frame / Math.max(1, settings.edgeFlicker | 0)), edgeCut = clamp(settings.edgeChance) * 1000;
  const lightLvl = Math.max(1, Math.min(BCOV.length - 1, settings.lightLevel | 0));
  const fidx = Math.floor(frame / Math.max(1, settings.flicker)), B0 = settings.bright;
  const maxCov = BCOV[BCOV.length - 1], minCov = BCOV[1] * 0.45, topLvl = BCOV.length - 1;
  const lgo = !!settings.lightGroundOnly, edgeKeep = 1 - LA * clamp(settings.edgeAmount), coreKeep = 1 - LA;
  const pY = luma(bg0, bg1, bg2), light = pY > 0.5, roomDown = Math.max(pY, 1e-3), roomUp = Math.max(1 - pY, 1e-3);
  // sky twinkle: each cell's offset into the flicker cycle (only changes with skyFlicker / skyGroups)
  const sf = Math.max(0, settings.skyFlicker | 0), ng = Math.max(0, settings.skyGroups | 0);
  if (skyPhaseKey !== sf + "|" + ng + "|" + N) {
    skyPhaseKey = sf + "|" + ng + "|" + N; skyPhase = new Uint16Array(N);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
      // each cell joins a random group; groups' change moments are spread evenly across the cycle
      skyPhase[r * COLS + c] = ng ? Math.floor((hash3(r, c, 9) % ng) * sf / ng) : hash3(r, c, 5) % (sf || 1);
  }
  // thrown letters land on their neighbours, so the whole patch they can reach (now and last time) is wiped and redrawn
  const patch = join(thrown, wasThrown), { lo, hi } = wasReach;
  if (patch) for (let r = patch[0]; r <= patch[1]; r++) {
    if (thrown) { lo[r] = Math.min(lo[r], reach.lo[r]); hi[r] = Math.max(hi[r], reach.hi[r]); }
    if (hi[r] >= 0) for (let y = r * CH; y < (r + 1) * CH; y++) px32.fill(bgBits, y * W + lo[r] * CW, y * W + (hi[r] + 1) * CW);
  }
  const box = touchedOnly ? join(patch, drawBox) : [0, ROWS - 1, 0, COLS - 1];
  drawBox = hotBox;                                            // letters whose colour is fading still need a look next time
  if (!box) return;
  const [r0, r1, c0, c1] = box;
  const row = (r) => { for (let c = c0, i = r * COLS + c0; c <= c1; c++, i++) {
    const inPatch = c >= lo[r] && c <= hi[r], ht = heat[i], sv = shove[i];
    // which shuffle of the glyphs this letter is on. Sky: slow, staggered twinkle instead of whole-sky jumps; touched: quick
    const gidx = ht > 0 || sv > 0.04 || sv < -0.04 ? 100000 + (frame >> 1) : isSky[i] ? (sf ? Math.floor((frame + skyPhase[i]) / sf) : 0) : fidx;
    if (inPatch) shown[i] = -1;
    else if (!every && !dirty[i] && shownG[i] === gidx) continue;
    dirty[i] = 0; shownG[i] = gidx;
    const j = i * 3, sh = (1 + 0.5 * (lum[i] - 0.55)) * B0;    // lum is now just local shading
    const tr = bg0 + (rgb[j] * sh - bg0) * FADE, tg = bg1 + (rgb[j + 1] * sh - bg1) * FADE, tb = bg2 + (rgb[j + 2] * sh - bg2) * FADE;
    // behind marked text: thinner glyphs, paler colour. Core cells are always pale; edge cells flicker in and out.
    const lm = useLight && !(lgo && isSky[i]) ? lightMask[i] : 0;
    const lit = lm === 2 || (lm === 1 && hash3(r, c, edgeSeed) % 1000 < edgeCut);
    const keep = lit ? (lm === 2 ? coreKeep : edgeKeep) : 1;
    const y = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
    const need = y < pY ? (pY - y) / roomDown : (y - pY) / roomUp;   // coverage needed
    const home = (r * CH) * W + c * CW, was = shown[i];
    if (need < minCov || (lit && keep <= 0)) {                 // blank
      if (was >= 0) { wipe(px32, home, INK[was].off, bgBits); shown[i] = -1; }
      continue;
    }
    let level = 1;
    while (level < topLvl && BCOV[level] < need) level++;
    if (lit && level > lightLvl) level = lightLvl;
    const cov = Math.max(BCOV[level], Math.min(need, maxCov));
    if (ht > 0.3) level = isSky[i] ? Math.max(level, 4) : Math.min(level, 3);   // petals are heavier letters, sky is thin ones
    const ch = START[level] + hash3(r, c, gidx) % COUNT[level];
    // scale all channels together (clamping each one alone would skew the hue, e.g. sky blue -> navy)
    const dr = tr - bg0, dg = tg - bg1, db = tb - bg2;
    let sc = 1 / cov;
    if (dr < -1e-6) sc = Math.min(sc, -bg0 / dr); else if (dr > 1e-6) sc = Math.min(sc, (1 - bg0) / dr);
    if (dg < -1e-6) sc = Math.min(sc, -bg1 / dg); else if (dg > 1e-6) sc = Math.min(sc, (1 - bg1) / dg);
    if (db < -1e-6) sc = Math.min(sc, -bg2 / db); else if (db > 1e-6) sc = Math.min(sc, (1 - bg2) / db);
    let gr = bg0 + dr * sc, gg = bg1 + dg * sc, gb = bg2 + db * sc;
    if (!lit && light && need > cov && y < 0.4) {                     // dark foliage/flowers on light paper: lean on saturation
      // light gaps wash colours out, so push the glyph toward a fully saturated version of the hue
      const mx = Math.max(tr, tg, tb, 1e-3), mn = Math.min(tr, tg, tb), sp = 0.65 / (mx - mn + 1e-3);
      const v = 0.3 + 0.5 * (1 - need), k = clamp((need - cov) / 0.25);
      gr += (((tr / mx) * 0.35 + (tr - mn) * sp) * v - gr) * k;
      gg += (((tg / mx) * 0.35 + (tg - mn) * sp) * v - gg) * k;
      gb += (((tb / mx) * 0.35 + (tb - mn) * sp) * v - gb) * k;
    }
    if (lit) {                                                // behind marked text: same glyph colour, pulled toward the background
      gr = bg0 + (gr - bg0) * keep; gg = bg1 + (gg - bg1) * keep; gb = bg2 + (gb - bg2) * keep;
    }
    if (ht > 0) {
      const set = isSky[i] ? TOUCH_SKY : TOUCH_FIELD, to = set[hash3(r >> 1, c >> 2, 62) % set.length], k = Math.min(1, ht * 1.6);
      gr += (to[0] - gr) * k; gg += (to[1] - gg) * k; gb += (to[2] - gb) * k;
    }
    const rb = ((gb * 255 | 0) << 16) | (gr * 255 | 0), g8 = gg * 255 | 0, bits = rb | (g8 << 8);
    let o0 = home;
    if (sv) {                                                  // thrown straight away from the mouse (or, springing back, a little past home)
      const snap = clicked[i], far = sv * (snap ? settings.clickPunch : settings.dragScatter) * (10 + hash3(r, c, 64) % 26);
      const mx = snap ? Math.round(shoveX[i] * far / CW) * CW : shoveX[i] * far, my = snap ? Math.round(shoveY[i] * far / CH) * CH : shoveY[i] * far;
      const x = Math.min(W - CW, Math.max(0, Math.round(c * CW + mx))), yy = Math.min(H - CH, Math.max(0, Math.round(r * CH + my)));
      o0 = yy * W + x;
    } else {
      if (was === ch && shownBits[i] === bits) continue;       // already on screen
      if (was >= 0 && was !== ch) { wipe(px32, home, INK[was].off, bgBits); }
      shown[i] = ch; shownBits[i] = bits;
    }
    ink(px32, o0, INK[ch].off, INK[ch].a, rb, g8);
  } };
  for (let r = r0; r <= r1; r++) row(r);
  if (patch) {                                                 // remember this patch, to wipe it next time
    wasThrown = thrown;
    if (thrown) { lo.set(reach.lo); hi.set(reach.hi); } else { lo.fill(COLS); hi.fill(-1); }
  }
  ctx.putImageData(img, 0, 0, c0 * CW, r0 * CH, (c1 - c0 + 1) * CW, (r1 - r0 + 1) * CH);
}

// ================================================================ run
if (env.ink) { inkBoxes = env.ink.boxes; elBoxes = env.ink.elBoxes; }   // so the very first frame already clears around text
// A saved frame: every cell's colour (shading already applied) + whether it's sky, 4 bytes per cell.
// The worker sends one now and then; the page keeps the latest for the next page's stand-in.
const FRAME_SCALE = 200;                                       // colour byte = value * 200 (shaded colours can go a bit past 1)
function saveFrame() {
  const out = new Uint8Array(N * 4);
  for (let i = 0, j = 0, q = 0; i < N; i++, j += 3, q += 4) {
    const sh = 1 + 0.5 * (lum[i] - 0.55);
    out[q] = Math.min(255, rgb[j] * sh * FRAME_SCALE + 0.5); out[q + 1] = Math.min(255, rgb[j + 1] * sh * FRAME_SCALE + 0.5);
    out[q + 2] = Math.min(255, rgb[j + 2] * sh * FRAME_SCALE + 0.5); out[q + 3] = isSky[i];
  }
  return out;
}
function loadFrame(d) {
  for (let i = 0, j = 0, q = 0; i < N; i++, j += 3, q += 4) {
    rgb[j] = d[q] / FRAME_SCALE; rgb[j + 1] = d[q + 1] / FRAME_SCALE; rgb[j + 2] = d[q + 2] / FRAME_SCALE;
    lum[i] = 0.55; isSky[i] = d[q + 3];                       // lum 0.55 = no extra shading (it's baked into the colour)
  }
}

FADE = env.playIntro ? 0 : 1;
if (env.once) {                                                // a single still frame (the page's stand-in while the worker starts)
  const t = (Date.now() - env.visitStart) / 1000, saved = env.saved;
  // drawing the previous page's last frame skips building the sky and field, the slow part. The pale areas around
  // this page's text are still worked out fresh, since draw() does that from the saved colours.
  if (saved && saved.cols === colsFor(env.vw, env.vh) && saved.night === !!settings.night && saved.data.length === saved.cols * ROWS * 4) { setup(true); loadFrame(saved.data); }
  else { setup(); scene(t, false); }
  draw(Math.floor(t * FPS));
  return { handle() {} };
}
setup();
const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (cb) => setTimeout(() => cb(performance.now()), 1000 / 60);
let lastDraw = -1e9, cost = 20, ready = false, introStart = 0, framesDrawn = 0;
function tick(now) {
  // the whole scene moves at FPS (a bit faster in the mouse's wind, if this device keeps up); touched letters on every refresh
  if (now - lastDraw >= 1000 / (windOn && cost < 14 ? 30 : FPS) - 2) {
    const began = performance.now();
    lastDraw = now;
    const t = (Date.now() - env.visitStart) / 1000;
    // the fade-in's clock starts at the first frame actually drawn (building the field can take a good part of a
    // second, and a clock started at page load would have the fade mostly over before anything appeared)
    if (env.playIntro) { if (!introStart) introStart = Date.now(); FADE = smoothstep(0, 1.2, (Date.now() - introStart) / 1000); }
    coolLetters(); scene(t); draw(Math.floor(t * FPS));
    cost += (performance.now() - began - cost) * 0.1;
    if (!ready) { ready = true; notify({ type: "ready" }); }
    if (env.saveFrames && FADE >= 1 && ++framesDrawn % 12 === 1) { const data = saveFrame(); notify({ type: "frame", cols: COLS, night: !!settings.night, data }, [data.buffer]); }
  }
  else if (hot || shoved || mouse) { coolLetters(); draw(Math.floor((Date.now() - env.visitStart) / 1000 * FPS), true); }
  if (!REDUCED) raf(tick);
}
const still = () => draw(lastFrame);                           // reduced motion: redraw only when something changed
if (REDUCED) { FADE = 1; scene(5, false); draw(0); ready = true; notify({ type: "ready" }); } else tick(performance.now());

let resizeTimer = 0;
// messages from the page
function handle(m) {
  if (m.type === "view") {                                     // scrolled or resized (sizes in CSS px)
    const resized = m.vw !== env.vw || m.vh !== env.vh;
    env.vw = m.vw; env.vh = m.vh; env.sx = m.sx; env.sy = m.sy;
    if (resized) {                                             // rebuild when the window shape changes a lot
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (Math.abs(colsFor(env.vw, env.vh) - COLS) > 4) { setup(); if (REDUCED) { scene(5, false); draw(0); } }
      }, 400);
    }
    if (REDUCED) still();
  } else if (m.type === "ink") {                               // text moved: new letter / element boxes
    inkBoxes = m.boxes; elBoxes = m.elBoxes; inkVersion++;
    if (REDUCED) still();
  } else if (m.type === "wind") {                             // the mouse moved over the picture
    blow(m.x0, m.y0, m.x1, m.y1, m.ms);
    mouse = { x: m.x1 * WU, y: m.y1 * ROWS, down: m.down };
    if (heat && !(m.down && justClick())) touch(m.x0 * WU, m.y0 * ROWS, mouse.x, mouse.y, m.down);
  } else if (m.type === "up") {
    if (mouse) mouse.down = false;
  } else if (m.type === "press") {
    blot = Math.random() * 500;
    mouse = { x: m.x * WU, y: m.y * ROWS, down: true };
    if (heat) touch(mouse.x, mouse.y, mouse.x, mouse.y, true, 1);
    pressed = { x: mouse.x, y: mouse.y, time: performance.now() };
  } else if (m.type === "leave") {
    mouse = null;
  } else if (m.type === "settings") {
    Object.assign(settings, m.settings);
    redrawAll = true; src.fill(-1);
    if (REDUCED && "night" in m.settings) scene(5, false);
    if (REDUCED) still();
  }
}
return { handle };
}

// ================================================================ worker side
if (IN_WORKER) {
  let r = null;
  self.onmessage = (e) => {
    const m = e.data;
    if (m.type === "init") { Object.assign(settings, m.settings); r = createRenderer(m.canvas, m.env, (msg, transfer) => self.postMessage(msg, transfer || [])); }
    else if (r) r.handle(m);
  };
  return;
}

// ================================================================ page side
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Framed look: if the page has an #ascii-frame element, the scene is drawn inside it as a picture instead of
// behind the whole page: 2.39:1 (cinema scope) on wide windows, 16:9 on phones, where CSS crops a square out of it.
// Keep the ratio and the 800px in step with framed.css. No text sits on it, so the
// text clearing and the custom selection highlight are off.
const frameEl = document.getElementById("ascii-frame");
if (frameEl) Object.assign(settings, { lightAmount: 0, letterSelector: "", lightSelector: "", selectColor: "" });
if (frameEl) {                                                 // the photo's own background (--photo-bg in framed.css)
  const photoBg = getComputedStyle(document.documentElement).getPropertyValue("--photo-bg").trim();
  if (/^#[0-9a-f]{6}$/i.test(photoBg)) settings.bg = photoBg;
  settings.night = document.documentElement.hasAttribute("data-night") ? 1 : 0;
}
const phone = matchMedia("(max-width: 800px)");
const viewW = () => (frameEl ? (phone.matches ? 1600 : 900 * 2.39) : innerWidth), viewH = () => (frameEl ? 900 : innerHeight);
let view = document.getElementById("ascii-bg");
if (!view) {
  view = document.createElement("canvas"); view.id = "ascii-bg";
  (frameEl || document.body).prepend(view);
}
const styleCanvas = (cv) => {
  cv.setAttribute("aria-hidden", "true");
  Object.assign(cv.style, {
    position: "fixed", inset: "0", width: "100vw", height: "100vh", display: "block",
    objectFit: "cover", zIndex: "-1", pointerEvents: "none", background: settings.bg,
  });
  cv.style.height = "100dvh";
  if (frameEl) Object.assign(cv.style, { position: "absolute", width: "100%", height: "100%", zIndex: "auto" });
};
styleCanvas(view);
// a z-index:-1 canvas sits under <body>'s own background, so keep body transparent and paint <html> instead
document.body.style.background = "transparent";
if (!frameEl) document.documentElement.style.background = settings.bg;
// hide the browser's own highlight only while this script is running (see ::selection in style.css)
document.documentElement.classList.toggle("ascii-select", !!settings.selectColor);

// One clock per visit (stored for this tab), so moving between pages continues the scene instead of restarting it,
// and the fade-in only plays when the visit starts on the home page.
const CLOCK_KEY = "asciiFieldStart";
let visitStart = 0;
try { visitStart = +sessionStorage.getItem(CLOCK_KEY) || 0; } catch (e) {}
const nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
const reloaded = !!nav && nav.type === "reload";               // the visitor hit refresh (clicking a link is "navigate")
const playIntro = (!visitStart || reloaded) && (settings.introPaths || []).includes(location.pathname);
if (!visitStart) visitStart = Date.now();
const keepClock = () => { try { sessionStorage.setItem(CLOCK_KEY, String(visitStart)); } catch (e) {} };
keepClock();
// anything stored while the browser prepares a page before it's clicked is thrown away, so store it again on arrival
if (document.prerendering) document.addEventListener("prerenderingchange", keepClock, { once: true });
const viewMsg = () => ({ type: "view", vw: viewW(), vh: viewH(), sx: scrollX, sy: scrollY });
const env = { reduced: REDUCED, visitStart, playIntro, vw: viewW(), vh: viewH(), sx: scrollX, sy: scrollY };

// ---- live settings from the console: window.asciiField.wind = 2, ...
let send = () => {};
window.asciiField = new Proxy(settings, {
  set(t, k, v) {
    t[k] = v;
    if (k === "bg") { view.style.background = v; if (!frameEl) document.documentElement.style.background = v; }
    if (k === "selectColor") document.documentElement.classList.toggle("ascii-select", !!v);
    if (/^select|^bg$|^sky(Flicker|Groups)$/.test(k)) paintSel(true);
    send({ type: "settings", settings: { [k]: v } });
    if (k === "letterSelector" || k === "lightSelector" || k === "lightShape") markInk();
    return true;
  },
});

// ---- wind: tell the scene where the mouse (or a dragged finger) went, as fractions of the whole picture
if (frameEl && !REDUCED) {
  frameEl.style.touchAction = "pan-y pinch-zoom";              // sideways drags blow the field; up and down still scrolls
  let last = null, spot = null;                                // spot: where the picture is on screen, measured again only after it may have moved
  const at = (e) => {
    if (!spot) {
      const b = view.getBoundingClientRect(), ratio = viewW() / viewH();
      const w = Math.max(b.width, b.height * ratio), h = w / ratio;   // object-fit: cover, so part may be cropped away
      spot = { x: b.left + (b.width - w) * parseFloat(getComputedStyle(view).objectPosition) / 100, y: b.top + (b.height - h) / 2, w, h };
    }
    return { x: (e.clientX - spot.x) / spot.w, y: (e.clientY - spot.y) / spot.h, time: e.timeStamp };
  };
  const moved = () => { spot = null; };
  addEventListener("resize", moved); addEventListener("scroll", moved, { passive: true });
  if (window.ResizeObserver) { const ro = new ResizeObserver(moved); ro.observe(frameEl); ro.observe(document.body); }
  addEventListener("pointermove", (e) => {
    const p = at(e), out = p.x < -0.1 || p.x > 1.1 || p.y < -0.2 || p.y > 1.2;
    if (last && !out && p.time - last.time < 200) send({ type: "wind", x0: last.x, y0: last.y, x1: p.x, y1: p.y, ms: p.time - last.time, down: !!(e.buttons & 1) });
    if (out && last) send({ type: "leave" });
    last = out ? null : p;
  }, { passive: true });
  addEventListener("pointerdown", (e) => { last = at(e); }, { passive: true });
  const press = (e) => { const p = at(e); send({ type: "press", x: p.x, y: p.y }); };
  frameEl.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button === 0) press(e); });
  frameEl.addEventListener("click", (e) => { if (e.pointerType !== "mouse") { press(e); leave(); } });   // a finger: only a real tap, not the start of a scroll
  const leave = () => { last = null; send({ type: "leave" }); };
  for (const type of ["pointercancel", "blur"]) addEventListener(type, leave);
  addEventListener("pointerup", (e) => { if (e.pointerType === "mouse") send({ type: "up" }); else leave(); });
  frameEl.style.userSelect = frameEl.style.webkitUserSelect = "none";   // dragging here plays with the photo, it doesn't select text
  document.documentElement.addEventListener("pointerleave", leave);
}

// ---- letters: the ink box of every visible character, in document coordinates (rebuilt when layout changes)
const inkCtx = document.createElement("canvas").getContext("2d"), inkCache = new Map();
function inkOf(font, ch) {                                    // glyph ink bounds relative to its pen position and line top
  const key = font + "\u0000" + ch;
  let m = inkCache.get(key);
  if (!m) {
    inkCtx.font = font;
    const t = inkCtx.measureText(ch);
    // [left, right, ascent, descent] of the ink around the baseline, plus the font's own ascent/descent
    m = [t.actualBoundingBoxLeft, t.actualBoundingBoxRight, t.actualBoundingBoxAscent, t.actualBoundingBoxDescent, t.fontBoundingBoxAscent, t.fontBoundingBoxDescent];
    inkCache.set(key, m);
  }
  return m;
}
function collectInk() {
  const boxes = [], elBoxes = [];
  const sx = scrollX, sy = scrollY, range = document.createRange();
  if (settings.lightShape === "letters") {
    const roots = settings.letterSelector ? document.querySelectorAll(settings.letterSelector) : [];
    for (const root of roots) {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const txt = n.nodeValue, el = n.parentElement;
        if (!txt.trim() || !el || el.closest("script, style, audio, video")) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none") continue;
        const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        for (let k = 0; k < txt.length; k++) {
          const ch = txt[k];
          if (ch === " " || ch === "\n" || ch === "\t" || ch === "\u00a0") continue;
          range.setStart(n, k); range.setEnd(n, k + 1);
          const r = range.getBoundingClientRect();
          if (!r.width && !r.height) continue;
          const [il, ir, ia, id, fa, fd] = inkOf(font, ch);
          const base = r.top + (r.height - fa - fd) / 2 + fa;   // baseline: the font's ascent+descent sits centred in the char's box
          boxes.push(r.left - il + sx, base - ia + sy, r.left + ir + sx, base + id + sy);
        }
      }
      for (const ic of root.querySelectorAll("i[class*='fa'], svg")) {   // icon fonts / svg icons count as letters too
        const r = ic.getBoundingClientRect();
        if (r.width) boxes.push(r.left + sx, r.top + sy, r.right + sx, r.bottom + sy);
      }
    }
  } else if (settings.lightSelector) {
    for (const el of document.querySelectorAll(settings.lightSelector)) {
      const b = el.getBoundingClientRect();
      if (b.width) elBoxes.push(b.left + sx, b.top + sy, b.right + sx, b.bottom + sy);
    }
  }
  return { type: "ink", boxes, elBoxes };
}

// ---- selection: the selected lines as rectangles in document coordinates
function collectSel() {
  const rects = [], sel = document.getSelection();
  if (settings.selectColor && sel && !sel.isCollapsed && sel.rangeCount) {
    const sx = scrollX, sy = scrollY, sub = document.createRange();
    for (let k = 0; k < sel.rangeCount; k++) {
      const rg = sel.getRangeAt(k), root = rg.commonAncestorContainer;
      // only the text itself (whole-element boxes would paint margins, or the entire page after select-all)
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = root.nodeType === 3 ? root : walk.nextNode(); n; n = root.nodeType === 3 ? null : walk.nextNode()) {
        if (!n.nodeValue.trim() || !rg.intersectsNode(n)) continue;
        const el = n.parentElement;
        if (!el || el.closest("script, style, audio, video")) continue;
        sub.selectNodeContents(n);
        if (n === rg.startContainer) sub.setStart(n, rg.startOffset);
        if (n === rg.endContainer) sub.setEnd(n, rg.endOffset);
        for (const b of sub.getClientRects()) if (b.width) rects.push(b.left + sx, b.top + sy, b.right + sx, b.bottom + sy);
      }
    }
  }
  return { rects };
}

// ---- selected text: drawn right here on the page, on a transparent canvas lined up exactly over the field, so the
// highlight changes in the same frame as the browser's own selection instead of waiting on the renderer
const selCv = document.createElement("canvas");
styleCanvas(selCv); selCv.style.background = "transparent";
view.after(selCv);
const sctx = selCv.getContext("2d");
// each glyph's inked pixels as (x, y, coverage)
const SEL_GLYPHS = MASKS.map((m) => {
  const xs = [], ys = [], as = [];
  for (let k = 0; k < m.length; k++) if (m[k]) { xs.push(k % CW); ys.push((k / CW) | 0); as.push(m[k] / 255); }
  return { x: Uint8Array.from(xs), y: Uint8Array.from(ys), a: Float32Array.from(as) };
});
// Per cell: is it selected (selMask), and which glyph is drawn there (selGi, -1 = none). The pixels live in one
// canvas-sized buffer that is kept between paints, so each paint only rewrites the cells that actually changed.
let selCols = 0, selMask = new Uint8Array(0), selNext = new Uint8Array(0), selGi = new Int32Array(0);
let selImg = null, selPx = null, selRects = [], selTimer = 0;
function selGeometry(cols) {                                   // the renderer's grid (it only rebuilds after a big resize)
  if (cols === selCols) return;
  selCols = cols; selCv.width = cols * CW; selCv.height = ROWS * CH;   // (resizing also clears it)
  selMask = new Uint8Array(cols * ROWS); selNext = new Uint8Array(cols * ROWS); selGi = new Int32Array(cols * ROWS).fill(-1);
  selImg = selPx = null;                                       // allocated the first time something is selected
  paintSel(true);
}
// all = redraw every selected cell (after a colour/settings change); otherwise only cells that were added, removed,
// or whose twinkle glyph changed since the last paint
function paintSel(all = false) {
  const COLS = selCols, N = COLS * ROWS, W = COLS * CW, H = ROWS * CH, next = selNext;
  next.fill(0);
  if (settings.selectColor && selRects.length) {
    const vw = innerWidth, vh = innerHeight, s = Math.max(vw / W, vh / H), sx = scrollX, sy = scrollY;
    const ox = (vw - W * s) / 2, oy = (vh - H * s) / 2, cw = CW * s, chh = CH * s, pad = settings.selectPad || 0;
    for (let k = 0; k < selRects.length; k += 4) {
      const left = selRects[k] - sx, top = selRects[k + 1] - sy, right = selRects[k + 2] - sx, bottom = selRects[k + 3] - sy;
      if (bottom < 0 || top > vh || right < 0 || left > vw) continue;
      const c0 = Math.max(0, Math.floor((left - pad - ox) / cw)), c1 = Math.min(COLS - 1, Math.floor((right + pad - ox) / cw));
      const r0 = Math.max(0, Math.floor((top - pad - oy) / chh)), r1 = Math.min(ROWS - 1, Math.floor((bottom + pad - oy) / chh));
      for (let r = r0; r <= r1; r++) next.fill(1, r * COLS + c0, r * COLS + c1 + 1);
    }
  }
  const sf = Math.max(1, settings.skyFlicker | 0), ng = Math.max(0, settings.skyGroups | 0);
  const SC = hex(settings.selectColor || "#000000"), bg = hex(settings.bg);
  const bgBits = (0xff000000 | (Math.round(bg[2] * 255) << 16) | (Math.round(bg[1] * 255) << 8) | Math.round(bg[0] * 255)) >>> 0;
  const lvl = Math.max(1, Math.min(BCOV.length - 1, settings.selectLevel | 0)), noise = Math.max(0, settings.selectNoise || 0);
  const frame = REDUCED ? 0 : Math.floor((Date.now() - visitStart) / 1000 * FPS);
  let r0 = ROWS, r1 = -1, c0 = COLS, c1 = -1, any = false;     // the rectangle that changed
  for (let i = 0, r = 0, c = 0; i < N; i++, c++) {
    if (c === COLS) { c = 0; r++; }
    const a = next[i], b = selMask[i];
    if (!a && !b) continue;
    const o0 = r * CH * W + c * CW;
    if (!a) {                                                  // no longer selected: back to transparent, the field shows through
      if (selPx) for (let yy = 0; yy < CH; yy++) selPx.fill(0, o0 + yy * W, o0 + yy * W + CW);
      selGi[i] = -1;
    } else {
      any = true;
      // same slow, staggered twinkle as the sky
      const phase = ng ? Math.floor((hash3(r, c, 9) % ng) * sf / ng) : hash3(r, c, 5) % sf;
      const gi = Math.floor((frame + phase) / sf);
      if (!all && b && gi === selGi[i]) continue;              // already showing this glyph
      selGi[i] = gi;
      if (!selPx) { selImg = sctx.createImageData(W, H); selPx = new Uint32Array(selImg.data.buffer); }
      const g = SEL_GLYPHS[START[lvl] + hash3(r, c, gi) % COUNT[lvl]];
      const jit = noise * ((hash3(r, c, gi + 31337) % 1001) / 500 - 1);   // -noise..+noise, mean 0
      const cr = clamp(SC[0] + jit), cg = clamp(SC[1] + jit), cb = clamp(SC[2] + jit);
      for (let yy = 0; yy < CH; yy++) selPx.fill(bgBits, o0 + yy * W, o0 + yy * W + CW);   // opaque cell, so colours come out exact
      for (let k = 0; k < g.a.length; k++) {
        const ak = g.a[k];
        selPx[o0 + g.y[k] * W + g.x[k]] = (0xff000000 | (((bg[2] + (cb - bg[2]) * ak) * 255 + 0.5) << 16) |
          (((bg[1] + (cg - bg[1]) * ak) * 255 + 0.5) << 8) | ((bg[0] + (cr - bg[0]) * ak) * 255 + 0.5)) >>> 0;
      }
    }
    if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c;
  }
  selNext = selMask; selMask = next;                           // swap buffers (no new allocation per paint)
  clearTimeout(selTimer);
  // the twinkle: each tick only the cells whose glyph is due to change get redrawn
  if (any && !REDUCED) selTimer = setTimeout(() => paintSel(), Math.max(1, ng ? sf / ng : 1) * 1000 / FPS);
  if (r1 >= 0 && selImg) sctx.putImageData(selImg, 0, 0, c0 * CW, r0 * CH, (c1 - c0 + 1) * CW, (r1 - r0 + 1) * CH);
}
selGeometry(colsFor(viewW(), viewH()));               // what the renderer will start with

// ---- the previous page's last frame (for this page's stand-in), and saving this page's for the next one
const FRAME_KEY = "asciiFieldFrame";
let latestFrame = null;
function readSaved() {
  try {
    const v = sessionStorage.getItem(FRAME_KEY);
    if (!v) return null;
    const cut = v.indexOf(":"), bin = atob(v.slice(cut + 1)), data = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) data[k] = bin.charCodeAt(k);
    const [cols, night] = v.slice(0, cut).split(",");
    return { cols: +cols, night: night === "1", data };
  } catch (e) { return null; }
}
function storeFrame() {
  if (!latestFrame) return;
  try {
    const d = latestFrame.data, parts = [];
    for (let k = 0; k < d.length; k += 0x8000) parts.push(String.fromCharCode.apply(null, d.subarray(k, k + 0x8000)));
    sessionStorage.setItem(FRAME_KEY, latestFrame.cols + "," + (latestFrame.night ? 1 : 0) + ":" + btoa(parts.join("")));
  } catch (e) {}
}
addEventListener("pagehide", storeFrame);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") storeFrame(); });
const fromRenderer = (m) => {
  if (!m) return;
  if (m.type === "geometry") selGeometry(m.cols);
  else if (m.type === "frame") latestFrame = m;
};

// ---- start the renderer: in a worker if the browser allows it, else right here on the page
env.ink = collectInk();
let worker = null;
const runHere = () => {
  worker = null;
  const r = createRenderer(view, { ...env, vw: viewW(), vh: viewH(), sx: scrollX, sy: scrollY, ink: collectInk() }, fromRenderer);
  send = (m) => r.handle(m);
};
const canOffscreen = () => {
  try { return !!SCRIPT_URL && typeof Worker !== "undefined" && "transferControlToOffscreen" in view && !!new OffscreenCanvas(1, 1).getContext("2d"); }
  catch (e) { return false; }
};
const start = () => {
if (canOffscreen()) {
  try {
    // start the worker first, so it builds the field while the page draws its stand-in
    worker = new Worker(SCRIPT_URL);
    const off = view.transferControlToOffscreen();
    let ok = false, snap = null;
    const dropSnap = () => { if (snap) setTimeout(() => snap.remove(), 100); };   // a beat for the worker's frame to reach the screen
    worker.onmessage = (e) => {
      const m = e.data;
      if (m && m.type === "ready" && !ok) { ok = true; dropSnap(); }
      fromRenderer(m);
    };
    worker.onerror = () => {                                   // worker failed before its first frame: carry on here instead
      if (ok) return;
      worker.terminate();
      const fresh = document.createElement("canvas"); fresh.id = "ascii-bg"; styleCanvas(fresh);
      view.replaceWith(fresh); view = fresh;
      runHere(); if (snap) snap.remove();
    };
    worker.postMessage({ type: "init", canvas: off, env: { ...env, saveFrames: true }, settings }, [off]);
    send = (m) => worker.postMessage(m);
    // the worker needs a moment, so draw one still frame here meanwhile (on a stand-in canvas laid over the real
    // one): the page never shows without its background. Not when the fade-in plays: that starts from blank anyway.
    if (!playIntro) {
      snap = document.createElement("canvas"); styleCanvas(snap); view.after(snap);
      createRenderer(snap, { ...env, once: true, saved: readSaved() }, () => {});
    }
  } catch (e) { worker = null; }
}
if (!worker) runHere();
};
// If the browser is getting this page ready before it's been clicked, the picture can be drawn ahead of time too,
// unless it's going to fade in: that should start when the visitor arrives.
if (document.prerendering && playIntro) document.addEventListener("prerenderingchange", start, { once: true });
else start();

// ---- keep everything up to date
const once = (fn) => { let queued = false; return () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; fn(); }); }; };
// selectionchange can fire several times per frame while dragging; work it out once, just before the next paint
// (still the same frame as the browser's own selection update)
const markSel = once(() => { selRects = collectSel().rects; paintSel(); });
const repaintSel = once(() => paintSel());
const markInk = once(() => { inkCache.clear(); send(collectInk()); markSel(); });
if (document.fonts) { document.fonts.ready.then(markInk); document.fonts.addEventListener("loadingdone", markInk); }
addEventListener("load", markInk);
addEventListener("resize", () => { send(viewMsg()); paintSel(true); markInk(); });
addEventListener("scroll", () => { send(viewMsg()); if (selRects.length) repaintSel(); }, { passive: true });
document.addEventListener("selectionchange", markSel);
if (window.ResizeObserver) {                                  // text moved or reflowed (images loading, fonts swapping, ...)
  const ro = new ResizeObserver(markInk);
  ro.observe(document.body);
  if (settings.letterSelector) document.querySelectorAll(settings.letterSelector).forEach((el) => ro.observe(el));
}
})();
