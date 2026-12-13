// Operation: Countertop
// One image for "The Fridge at 3 A.M." — drawn procedurally, pixel by pixel,
// with nothing but the Node standard library. No dependencies, no network,
// no embedded image data: every shape below is code.
//
// The scene is rendered at 2048x2048 and box-downsampled to 1024x1024 so
// outlines stay clean. All drawing coordinates are in 1024-space; the
// primitives scale them up. Output is deterministic: same bytes every run.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = 1024; // final image size
const SS = 2; // supersample factor
const W = OUT * SS;
const H = OUT * SS;

// RGBA pixel buffer, starts fully transparent black.
const buf = new Uint8ClampedArray(W * H * 4);

// --- colour helpers -------------------------------------------------------

// Parse "#rrggbb" into [r, g, b].
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Mix two colours: t=0 gives a, t=1 gives b.
function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

// Palette. Cold fridge blues against one warm crack of kitchen light.
const INK = rgb("#1c2733"); // outline colour, near-black blue
const NIGHT_TOP = rgb("#101c38");
const NIGHT_BOT = rgb("#070d1f");
const FLOOR = rgb("#16233f");
const FRIDGE_OUT = rgb("#cfdce8");
const FRIDGE_EDGE = rgb("#93a9bd");
const ICE_TOP = rgb("#dff3fb");
const ICE_BOT = rgb("#9fd0e8");
const SHELF = rgb("#eaf7fd");
const SHELF_EDGE = rgb("#6fa8c4");
const WARM = rgb("#ffd98a");
const WARM_DEEP = rgb("#ffb84d");
const PAPER = rgb("#fdf6dd");
const RED = rgb("#e2483d");
const CHEESE = rgb("#ffc93c");
const CHEESE_DARK = rgb("#f0a51f");
const CARROT = rgb("#f97b2f");
const LEAF = rgb("#3fae5a");
const JAM = rgb("#c62f4d");
const MILK_BLUE = rgb("#4a90d9");
const WHITE = rgb("#ffffff");
const CREAM = rgb("#fff6e8");

// --- core pixel writing ---------------------------------------------------

// Alpha-blend one supersampled pixel. Colour is [r,g,b], alpha 0..1.
function blendPx(x, y, col, alpha) {
  if (x < 0 || y < 0 || x >= W || y >= H || alpha <= 0) return;
  const i = (y * W + x) * 4;
  const a = Math.min(1, alpha);
  buf[i] = col[0] * a + buf[i] * (1 - a);
  buf[i + 1] = col[1] * a + buf[i + 1] * (1 - a);
  buf[i + 2] = col[2] * a + buf[i + 2] * (1 - a);
  buf[i + 3] = 255;
}

// Fill every supersampled pixel whose centre (in 1024-space) passes test,
// inside the given 1024-space bounding box. This is the one rasteriser
// every shape below is built on, which keeps edges consistent.
function fillShape(x0, y0, x1, y1, test, col, alpha = 1) {
  const sx0 = Math.max(0, Math.floor(x0 * SS));
  const sy0 = Math.max(0, Math.floor(y0 * SS));
  const sx1 = Math.min(W - 1, Math.ceil(x1 * SS));
  const sy1 = Math.min(H - 1, Math.ceil(y1 * SS));
  for (let y = sy0; y <= sy1; y++) {
    const cy = (y + 0.5) / SS;
    for (let x = sx0; x <= sx1; x++) {
      const cx = (x + 0.5) / SS;
      if (test(cx, cy)) blendPx(x, y, col, alpha);
    }
  }
}

// --- shapes (all coordinates in 1024-space) -------------------------------

function fillRect(x, y, w, h, col, alpha = 1) {
  fillShape(x, y, x + w, y + h, (cx, cy) => cx >= x && cx < x + w && cy >= y && cy < y + h, col, alpha);
}

// Vertical gradient rectangle, top colour to bottom colour.
function gradRect(x, y, w, h, top, bot, alpha = 1) {
  const sx0 = Math.max(0, Math.floor(x * SS));
  const sy0 = Math.max(0, Math.floor(y * SS));
  const sx1 = Math.min(W - 1, Math.ceil((x + w) * SS));
  const sy1 = Math.min(H - 1, Math.ceil((y + h) * SS));
  for (let py = sy0; py <= sy1; py++) {
    const t = (py / SS - y) / h;
    const col = mix(top, bot, Math.max(0, Math.min(1, t)));
    for (let px = sx0; px <= sx1; px++) blendPx(px, py, col, alpha);
  }
}

function roundedRect(x, y, w, h, r, col, alpha = 1) {
  fillShape(x, y, x + w, y + h, (cx, cy) => {
    const qx = Math.max(x + r - cx, 0, cx - (x + w - r));
    const qy = Math.max(y + r - cy, 0, cy - (y + h - r));
    return qx * qx + qy * qy <= r * r;
  }, col, alpha);
}

// Rounded rect with a thick ink outline: draw ink first, then inset fill.
function outlinedRoundedRect(x, y, w, h, r, fill, line = 7) {
  roundedRect(x, y, w, h, r, INK);
  roundedRect(x + line, y + line, w - line * 2, h - line * 2, Math.max(2, r - line), fill);
}

function circle(cx, cy, r, col, alpha = 1) {
  fillShape(cx - r, cy - r, cx + r, cy + r,
    (x, y) => (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r, col, alpha);
}

function outlinedCircle(cx, cy, r, fill, line = 6) {
  circle(cx, cy, r, INK);
  circle(cx, cy, r - line, fill);
}

function ellipse(cx, cy, rx, ry, col, alpha = 1) {
  fillShape(cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    return dx * dx + dy * dy <= 1;
  }, col, alpha);
}

function outlinedEllipse(cx, cy, rx, ry, fill, line = 6) {
  ellipse(cx, cy, rx, ry, INK);
  ellipse(cx, cy, rx - line, ry - line, fill);
}

// Point-in-polygon (even-odd) for one test point.
function inPolygon(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i][0], yi = points[i][1];
    const xj = points[j][0], yj = points[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function polygon(points, col, alpha = 1) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [px, py] of points) {
    x0 = Math.min(x0, px); y0 = Math.min(y0, py);
    x1 = Math.max(x1, px); y1 = Math.max(y1, py);
  }
  fillShape(x0, y0, x1, y1, (x, y) => inPolygon(points, x, y), col, alpha);
}

// Distance from point to segment, for thick lines with round caps.
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx, qy = ay + t * dy;
  return Math.hypot(px - qx, py - qy);
}

function thickLine(ax, ay, bx, by, width, col, alpha = 1) {
  const r = width / 2;
  fillShape(Math.min(ax, bx) - r, Math.min(ay, by) - r,
    Math.max(ax, bx) + r, Math.max(ay, by) + r,
    (x, y) => segDist(x, y, ax, ay, bx, by) <= r, col, alpha);
}

// Polyline through a list of points.
function polyline(points, width, col, alpha = 1) {
  for (let i = 0; i + 1 < points.length; i++) {
    thickLine(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], width, col, alpha);
  }
}

// Polygon fill plus ink outline stroked along its edges.
function outlinedPolygon(points, fill, line = 7) {
  polygon(points, fill);
  const closed = [...points, points[0]];
  polyline(closed, line, INK);
}

// Arc stroke: centre, radius, start/end angle in radians.
function arc(cx, cy, r, a0, a1, width, col, alpha = 1) {
  const steps = Math.max(8, Math.floor(Math.abs(a1 - a0) * r / 4));
  let prev = null;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const p = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    if (prev) thickLine(prev[0], prev[1], p[0], p[1], width, col, alpha);
    prev = p;
  }
}

// Soft radial glow, strongest at the centre, fading to nothing at r.
function radialGlow(cx, cy, r, col, maxAlpha) {
  const sx0 = Math.max(0, Math.floor((cx - r) * SS));
  const sy0 = Math.max(0, Math.floor((cy - r) * SS));
  const sx1 = Math.min(W - 1, Math.ceil((cx + r) * SS));
  const sy1 = Math.min(H - 1, Math.ceil((cy + r) * SS));
  for (let py = sy0; py <= sy1; py++) {
    for (let px = sx0; px <= sx1; px++) {
      const d = Math.hypot(px / SS - cx, py / SS - cy) / r;
      if (d < 1) blendPx(px, py, col, maxAlpha * (1 - d) * (1 - d));
    }
  }
}

// Deterministic pseudo-random numbers for sparkles and stars, so the
// picture is identical on every run (no Math.random anywhere).
let seed = 20261213;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

// --- tiny 5x7 pixel font --------------------------------------------------
// Only the glyphs the picture actually uses. Words never carry the joke;
// they are seasoning ("ESCAPE PLAN" on the blueprint, "3:00" on the clock).
const FONT = {
  "3": ["01110", "10001", "00001", "00110", "00001", "10001", "01110"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
};

// Draw text with its top-left corner at (x, y); scale = size of one pixel.
function drawText(text, x, y, scale, col) {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const glyph = FONT[ch] || FONT[" "];
    for (let row = 0; row < 7; row++) {
      for (let colI = 0; colI < 5; colI++) {
        if (glyph[row][colI] === "1") {
          fillRect(cx + colI * scale, y + row * scale, scale, scale, col);
        }
      }
    }
    cx += 6 * scale;
  }
  return cx - x - scale; // total width drawn
}

// Width drawText would produce, for centring.
function textWidth(text, scale) {
  return text.length * 6 * scale - scale;
}

// --- character face and limb helpers --------------------------------------

// One cartoon eye: white, ink outline, pupil looking toward (lookX, lookY)
// which are -1..1, plus a white highlight so it reads at thumbnail size.
function eye(cx, cy, r, lookX, lookY) {
  outlinedCircle(cx, cy, r, WHITE, Math.max(3, r * 0.22));
  const px = cx + lookX * r * 0.38;
  const py = cy + lookY * r * 0.38;
  circle(px, py, r * 0.46, INK);
  circle(px - r * 0.16, py - r * 0.16, r * 0.15, WHITE);
}

// A pair of eyes centred at (cx, cy), gap apart.
function eyes(cx, cy, r, gap, lookX, lookY) {
  eye(cx - gap, cy, r, lookX, lookY);
  eye(cx + gap, cy, r, lookX, lookY);
}

// Determined angled eyebrows above a pair of eyes. dir flips the slant.
function brows(cx, cy, gap, tilt) {
  thickLine(cx - gap - 16, cy - tilt, cx - gap + 16, cy + tilt, 8, INK);
  thickLine(cx + gap - 16, cy + tilt, cx + gap + 16, cy - tilt, 8, INK);
}

// Grin: open smiling mouth with a white tooth strip.
function grin(cx, cy, w, h) {
  // Mouth cavity: lower half of an ellipse.
  fillShape(cx - w, cy - h, cx + w, cy + h, (x, y) => {
    const dx = (x - cx) / w;
    const dy = (y - cy) / h;
    return dx * dx + dy * dy <= 1 && y >= cy - h * 0.25;
  }, INK);
  // Teeth along the top of the cavity.
  fillShape(cx - w, cy - h, cx + w, cy + h, (x, y) => {
    const dx = (x - cx) / (w * 0.92);
    const dy = (y - cy) / (h * 0.92);
    return dx * dx + dy * dy <= 1 && y >= cy - h * 0.25 && y <= cy + h * 0.18;
  }, WHITE);
  thickLine(cx, cy - h * 0.2, cx, cy + h * 0.18, 4, INK);
}

// Small round "ooh" mouth.
function oMouth(cx, cy, r) {
  outlinedCircle(cx, cy, r, rgb("#7a2e35"), 4);
}

// Flat, serious mouth line with a tiny downturn at one end.
function flatMouth(cx, cy, w) {
  thickLine(cx - w, cy, cx + w, cy, 7, INK);
  thickLine(cx + w, cy, cx + w + 7, cy + 7, 7, INK);
}

// Sleepy half-closed eyelid over an eye: cover the top with skin colour
// and redraw the lid line.
function sleepyLid(cx, cy, r, skin) {
  fillShape(cx - r, cy - r, cx + r, cy + r, (x, y) => {
    const dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy <= r * r && y < cy - r * 0.1;
  }, skin);
  thickLine(cx - r * 0.95, cy - r * 0.1, cx + r * 0.95, cy - r * 0.1, 6, INK);
}

// Rosy cheek.
function cheek(cx, cy, r) {
  ellipse(cx, cy, r, r * 0.62, rgb("#ff9d9d"), 0.55);
}

// An arm: ink line with a round hand. Optional glove colour for the hand.
function arm(ax, ay, bx, by, handCol = INK) {
  thickLine(ax, ay, bx, by, 11, INK);
  outlinedCircle(bx, by, 13, handCol, 5);
}

// A leg with a shoe: short ink line and a fat ellipse foot.
function leg(ax, ay, bx, by, shoeCol) {
  thickLine(ax, ay, bx, by, 12, INK);
  ellipse(bx + 8, by + 4, 24, 11, INK);
  ellipse(bx + 8, by + 2, 19, 8, shoeCol);
}

// Soft contact shadow under a character standing on a shelf.
function shadow(cx, cy, rx) {
  ellipse(cx, cy, rx, rx * 0.16, rgb("#2c5a78"), 0.35);
}

// Four-point sparkle, for frost glints and bulb twinkles.
function sparkle(cx, cy, r, col, alpha = 0.9) {
  polygon([
    [cx, cy - r], [cx + r * 0.22, cy - r * 0.22], [cx + r, cy],
    [cx + r * 0.22, cy + r * 0.22], [cx, cy + r], [cx - r * 0.22, cy + r * 0.22],
    [cx - r, cy], [cx - r * 0.22, cy - r * 0.22],
  ], col, alpha);
}

// --- the kitchen at night -------------------------------------------------

function drawKitchen() {
  // Wall: deep night blue, a touch lighter near the top.
  gradRect(0, 0, OUT, OUT, NIGHT_TOP, NIGHT_BOT);
  // Faint stars of dust / distant window light on the wall.
  for (let i = 0; i < 46; i++) {
    const x = rand() * OUT;
    const y = rand() * 760;
    circle(x, y, 1.6 + rand() * 1.8, WHITE, 0.10 + rand() * 0.16);
  }
  // Floor boards.
  fillRect(0, 884, OUT, OUT - 884, FLOOR);
  thickLine(0, 884, OUT, 884, 5, rgb("#0a1428"));
  for (let i = 0; i < 7; i++) {
    const y = 906 + i * 19;
    thickLine(0, y, OUT, y, 3, rgb("#0e1a33"), 0.8);
  }
  // Window with a crescent moon, top left: it is the middle of the night.
  outlinedRoundedRect(34, 52, 138, 188, 14, rgb("#0d1d42"), 8);
  for (let i = 0; i < 14; i++) {
    circle(52 + rand() * 104, 70 + rand() * 150, 2.2, WHITE, 0.75);
  }
  circle(128, 112, 30, rgb("#ffe9a8"));
  circle(112, 100, 27, rgb("#0d1d42"));
  thickLine(103, 56, 103, 236, 7, INK);
  thickLine(38, 146, 168, 146, 7, INK);
  roundedRect(24, 238, 158, 16, 7, rgb("#24365c"));
  // Wall clock showing 3:00 — hour hand on the 3, minute hand straight up.
  const cx = 103, cy = 356, r = 60;
  outlinedCircle(cx, cy, r, CREAM, 8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const big = i % 3 === 0;
    thickLine(
      cx + Math.cos(a) * (r - (big ? 20 : 14)), cy + Math.sin(a) * (r - (big ? 20 : 14)),
      cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9),
      big ? 6 : 4, INK);
  }
  thickLine(cx, cy, cx + 34, cy, 10, INK); // hour hand -> 3
  thickLine(cx, cy, cx, cy - 44, 7, INK); // minute hand -> 12
  circle(cx, cy, 7, RED);
  const label = "3:00";
  drawText(label, cx - textWidth(label, 4) / 2, cy + r + 16, 4, WARM);
  // A sleepy "Z" drifting from the dark corner, bottom left.
  drawText(" ", 0, 0, 1, WHITE); // keeps the font table honest
  polyline([[58, 560], [96, 560], [58, 602], [96, 602]], 9, rgb("#5f7fb8"), 0.75);
  polyline([[112, 508], [140, 508], [112, 540], [140, 540]], 7, rgb("#5f7fb8"), 0.55);
}

// --- fridge shell, shelves and door ---------------------------------------

// Interior geometry shared by the scene and the characters.
const IN_X = 232, IN_W = 516; // interior left edge and width (232..748)
const SHELF_TOP = 402; // top shelf surface
const SHELF_MID = 642; // middle shelf surface, cheese + egg stand here
const SHELF_BOT = 884; // fridge floor, carrot + jam + milk stand here

function drawShelf(y) {
  roundedRect(IN_X - 4, y, IN_W + 8, 18, 8, INK);
  roundedRect(IN_X + 2, y + 3, IN_W - 4, 12, 6, SHELF);
  thickLine(IN_X + 10, y + 15, IN_X + IN_W - 10, y + 15, 4, SHELF_EDGE);
}

function drawFridgeShell() {
  // Warm light spilling out onto the kitchen floor.
  ellipse(520, 962, 360, 46, WARM, 0.16);
  polygon([[300, 930], [760, 930], [900, 1010], [180, 1010]], WARM, 0.10);
  // Shadow the fridge casts on the floor.
  ellipse(520, 948, 380, 34, rgb("#04070f"), 0.55);
  // Body.
  outlinedRoundedRect(190, 66, 604, 878, 30, FRIDGE_OUT, 9);
  roundedRect(202, 78, 580, 854, 24, FRIDGE_EDGE, 0.55);
  // Interior cavity with a cold gradient.
  roundedRect(IN_X - 8, 104, IN_W + 16, 800, 20, INK);
  gradRect(IN_X, 112, IN_W, 784, ICE_TOP, ICE_BOT);
  // Rounded interior corners: repaint the cavity with a clipped look by
  // stroking its edge, then shade the side walls.
  fillRect(IN_X, 112, 26, 784, rgb("#7fb8d8"), 0.45);
  fillRect(IN_X + IN_W - 26, 112, 26, 784, rgb("#7fb8d8"), 0.45);
  fillRect(IN_X, 112, IN_W, 20, rgb("#ffffff"), 0.5);
  // Frost sparkles on the back wall.
  for (let i = 0; i < 26; i++) {
    const x = IN_X + 30 + rand() * (IN_W - 60);
    const y = 140 + rand() * 720;
    sparkle(x, y, 5 + rand() * 6, WHITE, 0.35 + rand() * 0.3);
  }
  // Shelves.
  drawShelf(SHELF_TOP);
  drawShelf(SHELF_MID);
  drawShelf(SHELF_BOT);
  // Freezer drawer front below the cavity, with a handle slot.
  outlinedRoundedRect(232, 906, 516, 28, 10, rgb("#b9cbdb"), 5);
  thickLine(440, 920, 540, 920, 7, FRIDGE_EDGE);
  // The bulb: a warm lamp at the top centre of the cavity.
  roundedRect(462, 112, 56, 16, 6, INK);
  outlinedCircle(490, 146, 24, rgb("#fff3c4"), 5);
  circle(482, 138, 7, WHITE);
  radialGlow(490, 150, 330, WARM, 0.34);
  sparkle(528, 122, 13, WARM, 0.95);
  sparkle(452, 118, 9, WARM, 0.8);
}

function drawDoor() {
  // Open door swung toward the viewer on the right.
  const door = [[798, 92], [952, 176], [952, 872], [798, 942]];
  polygon(door, rgb("#e6eff7"));
  polyline([...door, door[0]], 9, INK);
  // Inner door panel inset.
  const inner = [[822, 150], [928, 214], [928, 826], [822, 884]];
  polygon(inner, rgb("#cfe2ef"));
  polyline([...inner, inner[0]], 5, FRIDGE_EDGE);
  // Door shelves with sleepy bottles and a carton, dimmer than the crew.
  const shelfYs = [330, 540, 750];
  for (const y of shelfYs) {
    thickLine(830, y, 922, y - 18, 10, SHELF_EDGE);
    thickLine(830, y + 8, 922, y - 10, 5, INK);
  }
  // Bottles on the door shelves (simple silhouettes with caps).
  const bottles = [
    [852, 330, 30, 92, rgb("#7fb069")], [894, 322, 26, 78, rgb("#d96c4f")],
    [850, 540, 34, 104, rgb("#e8b64c")], [898, 532, 26, 84, rgb("#7a9cc6")],
    [856, 750, 30, 88, rgb("#b5658f")], [898, 742, 28, 96, rgb("#5f8f7b")],
  ];
  for (const [x, baseY, w, h, col] of bottles) {
    outlinedRoundedRect(x - w / 2, baseY - h, w, h, 9, col, 5);
    fillRect(x - 7, baseY - h - 12, 14, 14, INK);
    fillRect(x - w / 2 + 6, baseY - h + 14, 7, h - 30, WHITE, 0.35);
  }
  // Handle on the outer edge.
  thickLine(940, 380, 940, 620, 13, INK);
  thickLine(940, 380, 940, 620, 6, FRIDGE_EDGE);
  // The warm crack of light between body and door that the egg watches.
  polygon([[790, 120], [806, 140], [806, 900], [790, 920]], WARM, 0.85);
  radialGlow(800, 520, 190, WARM_DEEP, 0.30);
}

// Quiet background groceries on the top shelf, behind the blueprint.
function drawBackShelfItems() {
  // Left: a pickle jar with three pickles.
  outlinedRoundedRect(258, SHELF_TOP - 104, 72, 104, 14, rgb("#bfe0c8"), 6);
  fillRect(254, SHELF_TOP - 122, 80, 20, rgb("#3f7d4e"));
  roundedRect(254, SHELF_TOP - 122, 80, 20, 8, INK, 0.0);
  for (const dx of [-20, 0, 20]) {
    ellipse(294 + dx, SHELF_TOP - 52, 11, 38, rgb("#4c9a5f"));
    ellipse(294 + dx - 3, SHELF_TOP - 62, 4, 22, rgb("#79c48c"));
  }
  // Right: a ketchup bottle standing at attention.
  outlinedRoundedRect(676, SHELF_TOP - 96, 58, 96, 16, RED, 6);
  polygon([[684, SHELF_TOP - 96], [726, SHELF_TOP - 96], [714, SHELF_TOP - 126], [696, SHELF_TOP - 126]], RED);
  polyline([[684, SHELF_TOP - 96], [696, SHELF_TOP - 126], [714, SHELF_TOP - 126], [726, SHELF_TOP - 96]], 6, INK);
  fillRect(698, SHELF_TOP - 140, 14, 16, INK);
  outlinedRoundedRect(686, SHELF_TOP - 74, 38, 40, 8, CREAM, 4);
  circle(705, SHELF_TOP - 54, 9, RED);
  // A small butter dish tucked beside the jar.
  outlinedRoundedRect(612, SHELF_TOP - 34, 58, 34, 10, rgb("#ffe9a8"), 5);
  fillRect(624, SHELF_TOP - 48, 34, 16, rgb("#ffd23c"));
}

// The escape blueprint pinned to the back wall. The route, the red X and
// the little fridge sketch tell the story; the label is just seasoning.
function drawBlueprint() {
  // Slight drop shadow, then the paper.
  roundedRect(356, 176, 292, 214, 10, rgb("#5b93b5"), 0.55);
  outlinedRoundedRect(348, 166, 292, 214, 10, PAPER, 6);
  // Pins.
  for (const [px, py] of [[366, 184], [622, 184], [366, 362], [622, 362]]) {
    outlinedCircle(px, py, 9, RED, 4);
    circle(px - 3, py - 3, 3, WHITE);
  }
  const title = "ESCAPE PLAN";
  drawText(title, 494 - textWidth(title, 3) / 2, 188, 3, INK);
  thickLine(392, 220, 596, 220, 4, rgb("#c9b98a"));
  // Sketch of the fridge on the left of the plan.
  outlinedRoundedRect(384, 242, 74, 108, 8, rgb("#cfe9f7"), 5);
  thickLine(384, 278, 458, 278, 4, SHELF_EDGE);
  thickLine(384, 314, 458, 314, 4, SHELF_EDGE);
  thickLine(446, 252, 446, 268, 6, INK);
  // Dashed escape route: out of the fridge, across, and down to the X.
  const route = [[458, 296], [512, 296], [512, 252], [566, 252], [566, 322], [596, 322]];
  for (let i = 0; i + 1 < route.length; i++) {
    const [ax, ay] = route[i];
    const [bx, by] = route[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    const dashes = Math.floor(len / 16);
    for (let d = 0; d < dashes; d += 2) {
      const t0 = d / dashes, t1 = Math.min(1, (d + 1) / dashes);
      thickLine(ax + (bx - ax) * t0, ay + (by - ay) * t0,
        ax + (bx - ax) * t1, ay + (by - ay) * t1, 6, RED);
    }
  }
  // Start dot and the big red X at the countertop.
  outlinedCircle(458, 296, 9, RED, 4);
  thickLine(584, 306, 616, 338, 10, RED);
  thickLine(616, 306, 584, 338, 10, RED);
  // Tiny footprints along the bottom of the plan.
  for (let i = 0; i < 5; i++) {
    ellipse(404 + i * 34, 362 - (i % 2) * 8, 7, 10, rgb("#8a7a52"), 0.8);
  }
}

// --- the crew -------------------------------------------------------------
// Five foods, one plan. Cheese leads, egg watches the door, carrot brings
// the spoon, jam holds the flashlight, milk guards the floor shelf.

// A cheese hole: darker disc with a crescent of shade on one side.
function cheeseHole(cx, cy, r) {
  circle(cx, cy, r, CHEESE_DARK);
  arc(cx, cy, r - 3, Math.PI * 0.7, Math.PI * 1.6, 5, rgb("#c97e12"));
  circle(cx - r * 0.35, cy - r * 0.4, r * 0.22, rgb("#ffd968"));
}

function drawCheese() {
  const base = SHELF_MID;
  shadow(448, base + 8, 138);
  // Legs and shoes first, body overlaps their tops.
  leg(420, base - 16, 408, base - 2, RED);
  leg(512, base - 16, 528, base - 2, RED);
  // Wedge body: tip to the left, tall rind on the right.
  const wedge = [[306, 606], [556, 448], [556, 634], [330, 634]];
  outlinedPolygon(wedge, CHEESE, 8);
  // Rind along the right and bottom edges.
  thickLine(556, 452, 556, 630, 20, CHEESE_DARK);
  thickLine(336, 630, 552, 630, 16, CHEESE_DARK);
  polyline([[306, 606], [556, 448], [556, 634], [330, 634], [306, 606]], 8, INK);
  // Holes, kept clear of the face.
  cheeseHole(392, 592, 24);
  cheeseHole(452, 508, 15);
  cheeseHole(352, 618, 13);
  // Red heist headband along the slanted top, knot at the back.
  thickLine(410, 542, 546, 456, 20, RED);
  circle(408, 546, 12, rgb("#b92f26"));
  circle(404, 542, 4, rgb("#e0564a"));
  // Face: determined brows, eyes up at the blueprint, big grin.
  brows(486, 512, 34, 9);
  eyes(486, 540, 21, 34, 0.55, -0.55);
  grin(486, 592, 34, 24);
  cheek(432, 578, 15);
  // Left arm akimbo into the blue space, right arm pointing a stick at
  // the blueprint's X.
  arm(374, 610, 306, 572, CHEESE);
  thickLine(552, 552, 612, 462, 12, INK);
  thickLine(612, 462, 612, 402, 9, rgb("#8a5a33"));
  outlinedCircle(612, 462, 14, CHEESE, 5);
  sparkle(612, 392, 12, RED, 0.95);
}

function drawEgg() {
  const base = SHELF_MID;
  const cx = 678;
  shadow(cx, base + 8, 86);
  leg(cx - 26, base - 14, cx - 34, base - 2, MILK_BLUE);
  leg(cx + 26, base - 14, cx + 38, base - 2, MILK_BLUE);
  // Egg white body.
  outlinedEllipse(cx, 548, 74, 100, CREAM, 7);
  ellipse(cx - 30, 500, 20, 42, WHITE, 0.85);
  // Cracked shell cap sitting askew on top.
  polygon([[cx - 52, 478], [cx - 30, 452], [cx - 8, 474], [cx + 16, 450],
    [cx + 38, 472], [cx + 54, 456], [cx + 40, 490], [cx - 38, 492]], WHITE);
  polyline([[cx - 52, 478], [cx - 30, 452], [cx - 8, 474], [cx + 16, 450],
    [cx + 38, 472], [cx + 54, 456]], 6, INK);
  // Yolk face, eyes wide and locked on the crack of light to the right.
  outlinedCircle(cx + 6, 562, 50, rgb("#ffb62e"), 6);
  eyes(cx + 8, 548, 17, 24, 1, -0.15);
  arc(cx - 16, 522, 15, Math.PI * 1.15, Math.PI * 1.85, 6, INK);
  arc(cx + 32, 522, 15, Math.PI * 1.15, Math.PI * 1.85, 6, INK);
  oMouth(cx + 16, 592, 12);
  cheek(cx - 30, 584, 12);
  // Lookout salute toward the door, other arm braced behind.
  arm(cx + 62, 574, cx + 92, 508, CREAM);
  arm(cx - 64, 590, cx - 96, 630, CREAM);
  // Alert ticks by the head: something moved out there.
  thickLine(cx + 84, 452, cx + 104, 432, 8, RED);
  thickLine(cx + 98, 486, cx + 124, 478, 8, RED);
  thickLine(cx + 62, 428, cx + 72, 402, 8, RED);
}

function drawCarrot() {
  const base = SHELF_BOT;
  const cx = 322;
  shadow(cx, base + 8, 84);
  leg(cx - 18, base - 34, cx - 38, base - 2, LEAF);
  leg(cx + 18, base - 34, cx + 42, base - 2, LEAF);
  // Leafy top: three short stems with pointed leaves, kept below the
  // middle shelf so they do not poke into the cheese.
  for (const [dx, dy] of [[-34, -58], [0, -74], [34, -58]]) {
    thickLine(cx, 708, cx + dx, 708 + dy + 18, 10, rgb("#2e7d46"));
    polygon([[cx + dx, 708 + dy - 26], [cx + dx + 17, 708 + dy + 14],
      [cx + dx, 708 + dy + 26], [cx + dx - 17, 708 + dy + 14]], LEAF);
    polyline([[cx + dx, 708 + dy - 26], [cx + dx + 17, 708 + dy + 14],
      [cx + dx, 708 + dy + 26], [cx + dx - 17, 708 + dy + 14],
      [cx + dx, 708 + dy - 26]], 5, INK);
    thickLine(cx + dx, 708 + dy - 18, cx + dx, 708 + dy + 20, 4, rgb("#63c67e"));
  }
  // Tapered body.
  const body = [[cx - 56, 700], [cx + 56, 700], [cx + 34, 800], [cx, 872], [cx - 34, 800]];
  outlinedPolygon(body, CARROT, 8);
  // Carrot stripes.
  thickLine(cx - 40, 756, cx - 8, 756, 7, rgb("#d95d1e"));
  thickLine(cx + 12, 792, cx + 38, 792, 7, rgb("#d95d1e"));
  thickLine(cx - 24, 824, cx + 4, 824, 7, rgb("#d95d1e"));
  // Blue scarf at the neck.
  thickLine(cx - 52, 706, cx + 52, 706, 24, MILK_BLUE);
  polygon([[cx + 34, 714], [cx + 66, 714], [cx + 52, 762]], MILK_BLUE);
  polyline([[cx + 34, 714], [cx + 66, 714], [cx + 52, 762], [cx + 34, 714]], 6, INK);
  // Eager face, looking up at the boss.
  eyes(cx, 748, 17, 26, 0.5, -0.7);
  grin(cx + 2, 788, 24, 17);
  cheek(cx - 38, 776, 12);
  cheek(cx + 40, 776, 12);
  // Right arm grips the spoon like a shovel, bowl down in the clear gap
  // between carrot and jam; left arm waves the crew on.
  arm(cx + 44, 776, cx + 88, 800, CARROT);
  thickLine(cx + 88, 800, cx + 118, 852, 11, rgb("#9fb4c4"));
  outlinedEllipse(cx + 126, 864, 20, 15, rgb("#d7e5ef"), 6);
  ellipse(cx + 120, 860, 9, 6, WHITE, 0.9);
  arm(cx - 46, 776, cx - 92, 736, CARROT);
}

function drawJam() {
  const base = SHELF_BOT;
  const cx = 542;
  shadow(cx, base + 8, 92);
  leg(cx - 30, base - 12, cx - 40, base - 2, RED);
  leg(cx + 30, base - 12, cx + 44, base - 2, RED);
  // Jar body: jam fill with a glass sheen over it.
  outlinedRoundedRect(cx - 72, 700, 144, 176, 26, JAM, 8);
  roundedRect(cx - 72, 700, 144, 44, 26, rgb("#e05676"));
  fillRect(cx - 56, 716, 20, 140, WHITE, 0.28);
  // Seeds in the jam.
  for (let i = 0; i < 16; i++) {
    ellipse(cx - 52 + rand() * 104, 800 + rand() * 62, 4, 6, rgb("#8e1f38"), 0.8);
  }
  // Chequered lid.
  outlinedRoundedRect(cx - 80, 664, 160, 44, 12, WHITE, 7);
  for (let i = 0; i < 5; i++) {
    if (i % 2 === 0) fillRect(cx - 72 + i * 30, 670, 26, 32, RED);
  }
  thickLine(cx - 78, 708, cx + 78, 708, 7, INK);
  // Face on the jam, brave grin.
  eyes(cx, 758, 18, 28, 0.7, 0.1);
  grin(cx, 798, 27, 19);
  cheek(cx - 44, 788, 13);
  cheek(cx + 44, 788, 13);
  // Label with a strawberry.
  outlinedEllipse(cx, 848, 40, 24, CREAM, 5);
  polygon([[cx - 13, 838], [cx + 13, 838], [cx, 864]], RED);
  ellipse(cx, 838, 14, 8, LEAF);
  // Left arm raised: all clear. Right arm aims the flashlight.
  arm(cx - 68, 780, cx - 112, 724, JAM);
  arm(cx + 68, 792, cx + 108, 820, JAM);
  // Flashlight beam toward the door crack: a wide warm cone with a
  // brighter core, washing over the milk carton guarding that side.
  polygon([[cx + 148, 804], [788, 752], [788, 888], [cx + 148, 846]], WARM, 0.40);
  polygon([[cx + 148, 814], [788, 790], [788, 854], [cx + 148, 838]], rgb("#ffeec2"), 0.38);
  radialGlow(772, 822, 100, WARM, 0.40);
  // Torch body held horizontally, lens facing the door crack.
  const torch = [[cx + 80, 806], [cx + 146, 798], [cx + 146, 850], [cx + 80, 842]];
  outlinedPolygon(torch, rgb("#37485c"), 6);
  thickLine(cx + 104, 804, cx + 104, 844, 8, rgb("#5b7186"));
  thickLine(cx + 146, 798, cx + 146, 850, 13, WARM_DEEP);
  ellipse(cx + 148, 824, 7, 20, rgb("#fff3c4"));
}

function drawMilk() {
  const base = SHELF_BOT;
  const cx = 700;
  shadow(cx, base + 8, 80);
  leg(cx - 28, base - 12, cx - 38, base - 2, MILK_BLUE);
  leg(cx + 28, base - 12, cx + 42, base - 2, MILK_BLUE);
  // Carton body with a blue label band.
  outlinedRoundedRect(cx - 66, 720, 132, 156, 12, WHITE, 8);
  fillRect(cx - 60, 812, 120, 58, MILK_BLUE);
  thickLine(cx - 60, 812, cx + 60, 812, 6, INK);
  // Gabled top and cap.
  const gable = [[cx - 66, 724], [cx, 664], [cx + 66, 724]];
  outlinedPolygon(gable, rgb("#eaf3fb"), 8);
  thickLine(cx, 664, cx, 724, 6, FRIDGE_EDGE);
  outlinedCircle(cx + 30, 700, 13, MILK_BLUE, 5);
  // Sleepy but serious: heavy lids, flat mouth, guard duty face.
  eyes(cx, 764, 17, 27, 0.65, 0.05);
  sleepyLid(cx - 27, 764, 17, WHITE);
  sleepyLid(cx + 27, 764, 17, WHITE);
  brows(cx, 736, 27, 6);
  flatMouth(cx, 800, 20);
  // White drop badge on the blue band.
  polygon([[cx, 826], [cx + 13, 850], [cx - 13, 850]], WHITE);
  circle(cx, 850, 13, WHITE);
  // Arms crossed: nobody gets past the milk.
  thickLine(cx - 58, 838, cx + 40, 862, 13, INK);
  thickLine(cx + 58, 838, cx - 40, 862, 13, INK);
  outlinedCircle(cx + 44, 863, 12, WHITE, 5);
  outlinedCircle(cx - 44, 863, 12, WHITE, 5);
  // Redraw the drop badge over the crossed arms so it stays readable.
  polygon([[cx, 832], [cx + 11, 852], [cx - 11, 852]], WHITE);
  circle(cx, 852, 11, WHITE);
}

// --- finishing touches ----------------------------------------------------

function drawFinishing() {
  // Cold mist curling out of the fridge bottom.
  for (const [x, y, rx] of [[330, 902, 90], [500, 916, 120], [660, 904, 95], [420, 932, 80]]) {
    ellipse(x, y, rx, 20, WHITE, 0.20);
    ellipse(x + 24, y - 12, rx * 0.6, 15, WHITE, 0.16);
  }
  // A second, gentler bulb glow over the whole cavity so the crew sits
  // in warm light against the cold shelves.
  radialGlow(490, 210, 470, WARM, 0.13);
  // Vignette: darken the kitchen corners, keep the fridge the brightest
  // thing in the room.
  for (const [x, y] of [[0, 0], [OUT, 0], [0, OUT], [OUT, OUT]]) {
    radialGlow(x, y, 560, rgb("#02040a"), 0.42);
  }
}

// --- downsample + PNG encoding --------------------------------------------

// Box-downsample the supersampled buffer to the final 1024x1024 RGB rows.
function downsample() {
  const rows = Buffer.alloc(OUT * (1 + OUT * 3));
  for (let y = 0; y < OUT; y++) {
    const rowStart = y * (1 + OUT * 3);
    rows[rowStart] = 0; // PNG filter type: none
    for (let x = 0; x < OUT; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * W + (x * SS + dx)) * 4;
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
        }
      }
      const n = SS * SS;
      const o = rowStart + 1 + x * 3;
      rows[o] = Math.round(r / n);
      rows[o + 1] = Math.round(g / n);
      rows[o + 2] = Math.round(b / n);
    }
  }
  return rows;
}

// CRC32 table for PNG chunks, built once.
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// One PNG chunk: length, type, data, CRC.
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(OUT, 0); // width
  ihdr.writeUInt32BE(OUT, 4); // height
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = deflateSync(downsample(), { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), // PNG signature
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- main -----------------------------------------------------------------

function main() {
  drawKitchen();
  drawFridgeShell();
  drawBlueprint();
  drawBackShelfItems();
  drawCheese();
  drawEgg();
  drawCarrot();
  drawMilk(); // milk first, so jam's torch and beam wash over its edge
  drawJam();
  drawDoor();
  drawFinishing();

  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, "entry.png");
  writeFileSync(outPath, encodePng());
  console.log(`wrote ${outPath} (${OUT}x${OUT})`);
}

main();
