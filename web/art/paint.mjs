#!/usr/bin/env node
// Paints the pictures of the site: shapes written down here, washes by the browser's own filters. Writes art/*.webp.
//
//   node web/art/paint.mjs [name …]
import fs from "node:fs";
import { chromium } from "playwright-core";

const folder = new URL(".", import.meta.url).pathname;
let state = 7;
const random = () => ((state = (state * 48271) % 2147483647) / 2147483647);
const between = (a, b) => a + random() * (b - a), pick = (list) => list[Math.floor(random() * list.length)], f = (n) => n.toFixed(1);

const PAPER = "#fdf8ee", BROWNS = ["#7a4e2d", "#94643a", "#5f3b23", "#a97b48", "#6d4a2f", "#b98d58"], LEAVES = ["#7d9a55", "#94ad62", "#5f8152", "#a9b86a"];
const EGG = "#74bcc0", GOLD = "#f2b632", INK = "#4a3529";

/** Filters like a brush: `size` is how far the edge wanders. The rim is darker, because pigment dries there. */
const washes = [4, 9, 18].flatMap((scale, s) => Array.from({ length: 6 }, (_, i) => `
  <filter id="w${s}${i}" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="${[0.045, 0.024, 0.013][s]}" numOctaves="4" seed="${i * 7 + s + 1}" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="shape"/>
    <feTurbulence type="fractalNoise" baseFrequency="${[0.03, 0.014, 0.007][s]}" numOctaves="4" seed="${i * 5 + 40}" result="c"/>
    <feColorMatrix in="c" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  3.4 0 0 0 -1.15" result="cloud"/>
    <feComposite in="shape" in2="cloud" operator="arithmetic" k1=".5" k2=".56" result="pool"/>
    <feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="${i + 3}" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 2.2 0 0 -.45" result="grain"/>
    <feComposite in="pool" in2="grain" operator="arithmetic" k1=".3" k2=".8" result="body"/>
    <feMorphology in="shape" operator="erode" radius="${[0.6, 1.2, 1.6][s]}" result="e"/>
    <feGaussianBlur in="e" stdDeviation="${[1.1, 2.2, 3.4][s]}" result="b"/>
    <feComposite in="shape" in2="b" operator="out" result="r"/>
    <feColorMatrix in="r" type="matrix" values=".72 0 0 0 0  0 .72 0 0 0  0 0 .72 0 0  0 0 0 .75 0" result="rim"/>
    <feMerge><feMergeNode in="body"/><feMergeNode in="rim"/></feMerge>
  </filter>`)).join("");
const defs = `<defs>${washes}
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>
  <filter id="mist" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="26"/></filter>
  <filter id="pen" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="5"/><feDisplacementMap in="SourceGraphic" scale="3.4"/></filter>
</defs>`;

let used = 0;
const brush = (size) => `filter="url(#w${size}${used++ % 6})"`;
/** A wash of colour over a path. */
const wash = (d, colour, { size = 1, opacity = 1, times = 1 } = {}) => Array.from({ length: times }, () => `<path d="${d}" fill="${colour}" opacity="${opacity}" ${brush(size)} style="mix-blend-mode:multiply"/>`).join("");
/** Something under the paint, so that what is behind does not shine through. */
const under = (d, colour = PAPER, size = 1) => `<path d="${d}" fill="${colour}" filter="url(#w${size}${used % 6})"/><path d="${d}" fill="${colour}"/>`;
const pen = (d, width = 2, colour = INK, opacity = 0.75) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}" filter="url(#pen)"/>`;
const at = (x, y, scale, what, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})">${what}</g>`;
const ellipse = (x, y, a, b) => `M${x - a} ${y}a${a} ${b} 0 1 0 ${2 * a} 0a${a} ${b} 0 1 0 ${-2 * a} 0z`;

// ── things ──

/** Twigs along an arc. Drawn around the middle of the nest. */
function twigs(count, { from, to, a, b, dy, spread, width: [thin, thick], colours = BROWNS, opacity = 0.9 }) {
  let all = "";
  for (let i = 0; i < count; i++) {
    const start = between(from, to), length = between(0.35, 0.95) * (random() < 0.5 ? 1 : -1), k = between(-spread, spread), lift = between(-0.10, 0.10);
    const points = [0, 0.33, 0.66, 1].map((t) => {
      const angle = Math.min(to + 0.12, Math.max(from - 0.12, start + length * t));
      return [Math.cos(angle) * (a + k * 0.6), Math.sin(angle) * (b + k * 0.35) + dy + k * 0.8 + lift * 60 * (t - 0.5)];
    });
    all += `<path d="M${points.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L")}" fill="none" stroke="${pick(colours)}" stroke-width="${f(between(thin, thick))}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/>`;
  }
  return `<g ${brush(0)}>${all}</g>`;
}
const stray = (count, a, b, dy) => pen(Array.from({ length: count }, () => {
  const angle = between(0.05, Math.PI - 0.05), x = Math.cos(angle) * a, y = Math.sin(angle) * b + dy, out = between(14, 46), tilt = between(-0.6, 0.6);
  return `M${f(x * 0.92)} ${f(y - 8)} Q${f(x + Math.cos(angle + tilt) * out * 0.5)} ${f(y + 2)} ${f(x + Math.cos(angle + tilt) * out)} ${f(y + Math.sin(angle + tilt) * out * 0.4 - 6)}`;
}).join(" "), 2.6, "#6d4a2f", 0.85);

const things = {
  nestBack: () => under(ellipse(0, -8, 196, 58), "#c49a68", 1) + wash(ellipse(0, -4, 188, 52), "#6b4527", { times: 2 }) + wash(ellipse(0, 6, 150, 36), "#3d2616", { opacity: 0.8 })
    + twigs(70, { from: Math.PI, to: 2 * Math.PI, a: 196, b: 56, dy: -8, spread: 13, width: [3, 7] }),
  nestFront: () => {
    const bowl = "M-206 -10 C-206 40 -170 132 0 138 C170 132 206 40 206 -10 C170 42 80 56 0 56 C-80 56 -170 42 -206 -10z";
    return under(bowl, "#b58a58", 1) + wash(bowl, "#8b5e36", { times: 2 }) + twigs(120, { from: 0.02, to: Math.PI - 0.02, a: 190, b: 92, dy: 6, spread: 32, width: [3, 8] })
      + twigs(60, { from: 0.02, to: Math.PI - 0.02, a: 202, b: 62, dy: -8, spread: 9, width: [4, 8], colours: ["#a97b48", "#c09661", "#94643a", "#d2ab74"] }) + stray(26, 196, 96, 16);
  },
  egg: (colour = EGG) => {
    const shape = "M0 -132 C62 -132 98 -34 98 24 C98 86 56 124 0 124 C-56 124 -98 86 -98 24 C-98 -34 -62 -132 0 -132z";
    const spots = Array.from({ length: 58 }, () => { const y = between(-112, 108), w = 88 * Math.sqrt(Math.max(0, 1 - ((y - 14) / (y < 14 ? 146 : 112)) ** 2)), x = between(-w, w), r = random() ** 3 * 7 + 1.4; return ellipse(f(x) * 1, f(y) * 1, r, r * between(0.7, 1.1)); }).join("");
    return under(shape, "#eef7f3", 1) + wash(shape, colour, { times: 2 }) + `<clipPath id="shell"><path d="${shape}"/></clipPath><g clip-path="url(#shell)"><ellipse cx="34" cy="60" rx="92" ry="92" fill="#2f7f8d" opacity=".32" filter="url(#soft)" style="mix-blend-mode:multiply"/><ellipse cx="-38" cy="-52" rx="30" ry="44" fill="#ffffff" opacity=".62" filter="url(#soft)"/></g>`
      + `<path d="${spots}" fill="#6b4a35" opacity=".72" ${brush(0)}/>`;
  },
  half: (top) => {
    const teeth = "98 24 L70 2 L52 30 L24 -6 L2 26 L-24 -4 L-50 28 L-72 0 L-98 24";
    const shape = top ? `M0 -132 C62 -132 98 -34 ${teeth} C-98 -34 -62 -132 0 -132z` : `M${teeth} C-98 86 -56 124 0 124 C56 124 98 86 98 24z`;
    const spots = Array.from({ length: 26 }, () => { const r = random() ** 3 * 6 + 1.4, y = top ? between(-104, -14) : between(44, 104), w = 80 * Math.sqrt(Math.max(0, 1 - ((y - 14) / (y < 14 ? 146 : 112)) ** 2)); return ellipse(between(-w, w), y, r, r * 0.9); }).join("");
    return under(shape, "#eef7f3", 0) + wash(shape, EGG, { times: 2, size: 0 }) + `<path d="${spots}" fill="#6b4a35" opacity=".72" ${brush(0)}/>`;
  },
  bird: (colour = GOLD) => {
    const body = "M-96 18 C-70 -26 -14 -40 34 -24 C52 -48 88 -46 98 -18 L126 -8 L98 4 C88 44 30 62 -20 48 C-58 40 -84 34 -96 18z", tail = "M-84 16 C-120 0 -150 6 -178 -10 C-160 14 -168 30 -186 40 C-150 46 -112 44 -80 32z";
    const far = "M8 -18 C10 -74 34 -124 84 -152 C84 -104 70 -52 44 -14z", near = "M24 2 C-6 -52 -56 -96 -122 -112 C-104 -56 -70 -8 -22 22 C-4 30 18 22 24 2z";
    return under(far) + wash(far, "#e09a2c", { times: 1 }) + under(tail) + wash(tail, "#e09a2c", { times: 2 }) + under(body) + wash(body, colour, { times: 2 }) + wash("M-30 30 C10 44 60 38 92 4 C88 44 30 62 -20 48z", "#f8dc8a", { opacity: 0.6 })
      + under(near) + wash(near, "#eda528", { times: 2 }) + pen("M-108 -100 C-84 -52 -50 -14 -8 10 M-84 -88 C-62 -46 -32 -14 2 6 M-56 -74 C-40 -42 -18 -14 12 2", 2, "#9a5f16", 0.6)
      + wash("M98 -18 L130 -8 L98 4z", "#d9772b", { size: 0, times: 2 }) + `<circle cx="76" cy="-16" r="5.4" fill="${INK}"/><circle cx="78" cy="-18" r="1.7" fill="#fff"/>`;
  },
  coin: () => under(ellipse(0, 0, 58, 58), "#eef5ea", 0) + wash(ellipse(0, 0, 58, 58), "#5aa583", { times: 2, size: 0 }) + `<circle r="44" fill="none" stroke="#f3fbf3" stroke-width="4" opacity=".85" filter="url(#pen)"/>`
    + `<path d="M-19 -20 H19 M0 -20 V25 M-25 -5 C-14 -11 14 -11 25 -5 C14 2 -14 2 -25 -5z" fill="none" stroke="#fbfff9" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" filter="url(#pen)"/>`,
  house: () => {
    const wall = "M-84 -6 L84 -6 L80 92 L-80 92z", roof = "M-112 0 L-58 -84 L62 -84 L112 0z", door = "M-16 92 L-16 40 C-16 18 20 18 20 40 L20 92z", pane = "M40 26 h26 v26 h-26z M-66 26 h26 v26 h-26z";
    return under("M32 -70 h24 v-44 h-24z") + wash("M32 -70 h24 v-44 h-24z", "#a8694a", { size: 0, times: 2 }) + under(wall) + wash(wall, "#f0dcb4", { times: 2, size: 0 }) + under(roof) + wash(roof, "#c9583c", { times: 2, size: 0 })
      + pen("M-88 -22 H88 M-74 -44 H76 M-60 -64 H64", 1.8, "#7c2f1f", 0.45) + wash(door, "#6f8f58", { size: 0, times: 2 }) + wash(pane, "#f2c14e", { size: 0, times: 2 }) + pen("M53 26 v26 M40 39 h26 M-53 26 v26 M-66 39 h26", 1.8)
      + `<path d="M44 -120 C34 -140 62 -150 50 -172 C42 -190 66 -196 62 -214" fill="none" stroke="#b9b4ae" stroke-width="11" stroke-linecap="round" opacity=".55" ${brush(1)}/>`;
  },
  tree: (colour, height = 220) => Array.from({ length: 5 }, (_, i) => { const y = -height + i * height * 0.19, w = 22 + i * 17; return wash(`M0 ${f(y)} C${f(w * 0.3)} ${f(y + height * 0.14)} ${f(w * 0.7)} ${f(y + height * 0.24)} ${w} ${f(y + height * 0.3)} C${f(w * 0.3)} ${f(y + height * 0.27)} ${f(-w * 0.3)} ${f(y + height * 0.27)} ${-w} ${f(y + height * 0.3)} C${f(-w * 0.7)} ${f(y + height * 0.24)} ${f(-w * 0.3)} ${f(y + height * 0.14)} 0 ${f(y)}z`, colour, { size: 1, opacity: 0.85 }); }).join("") + wash(`M-5 -10 h10 v26 h-10z`, "#6d5a4c", { size: 0, opacity: 0.7 }),
  leaf: (colour) => wash("M0 0 C14 -22 44 -26 66 -4 C46 14 16 16 0 0z", colour, { size: 0, times: 1 }) + pen("M2 0 C20 -6 40 -8 60 -4", 1.2, "#44592f", 0.5),
  fox: () => {
    const tail = "M96 96 C176 104 236 60 226 -8 C222 -46 190 -72 160 -66 C186 -34 168 10 130 26 C108 36 92 60 96 96z", tip = "M226 -8 C222 -46 190 -72 160 -66 C172 -50 174 -34 170 -18 C186 -28 208 -26 226 -8z";
    const body = "M-52 126 C-66 60 -34 6 26 4 C88 4 122 62 116 126z", head = "M-128 -44 L-142 -124 L-88 -92 C-62 -102 -30 -102 -6 -92 L48 -126 L34 -44 C30 -2 -16 34 -46 52 C-78 34 -124 -2 -128 -44z";
    const cheeks = "M-128 -40 C-104 -34 -70 -14 -46 24 C-24 -14 10 -34 34 -40 C30 -2 -16 34 -46 52 C-78 34 -124 -2 -128 -40z", ear = "M-132 -110 L-124 -72 L-100 -90z M38 -112 L30 -72 L6 -90z";
    return under(tail) + wash(tail, "#d9692b", { times: 2 }) + under(tip) + wash(tip, "#efe6d6") + under(body) + wash(body, "#dd7030", { times: 2 }) + under("M-30 126 C-36 84 -14 48 14 50 C40 54 50 90 46 126z") + wash("M-30 126 C-36 84 -14 48 14 50 C40 54 50 90 46 126z", "#f0e4cf")
      + under(head) + wash(head, "#e0702c", { times: 2 }) + under(cheeks) + wash(cheeks, "#f3e9d8") + wash(ear, "#4b2d22", { size: 0, times: 2 })
      + pen("M-100 -40 C-92 -52 -76 -52 -68 -40 M-24 -40 C-16 -52 0 -52 8 -40", 5, "#3a251c", 0.95) + `<path d="${ellipse(-46, 44, 12, 9)}" fill="#33221b" filter="url(#pen)"/>` + pen("M-74 24 C-62 34 -54 34 -46 28 C-38 34 -30 34 -18 24", 2.4, "#3a251c", 0.8);
  },
  bush: () => { const d = "M-190 60 C-210 10 -160 -26 -120 -8 C-104 -58 -36 -64 -14 -24 C16 -66 84 -54 94 -8 C140 -30 198 6 182 60z"; return under(d) + wash(d, "#7f9f58", { times: 2, size: 2 }) + wash("M-150 60 C-140 16 -90 14 -70 40 C-40 0 30 6 44 40 C76 14 130 20 140 60z", "#5f8152", { opacity: 0.75 }) + Array.from({ length: 16 }, () => at(between(-160, 140), between(-20, 44), 0.42, things.leaf(pick(LEAVES)), between(-160, 40))).join(""); },
};
const three = () => at(-74, 6, 0.62, things.egg(), -16) + at(78, 8, 0.6, things.egg("#7fc3bd"), 15) + at(2, -8, 0.68, things.egg("#6db6be"), 2);

function branch() {
  const wood = "M-40 452 C160 424 330 470 520 468 C700 468 800 430 930 452 C800 446 700 490 520 496 C330 500 160 462 -40 500z";
  const twig = "M640 474 C700 440 730 400 770 372 C734 410 712 450 660 482z M300 470 C282 436 262 420 232 408 C262 428 276 448 286 476z";
  const leaves = [[236, 410, -150], [252, 420, 160], [268, 430, -70], [60, 470, 160], [770, 372, -60], [752, 388, 10], [724, 410, -110], [880, 446, -30], [920, 452, 18], [846, 452, -80], [20, 456, -140]];
  return under(wood, "#a37a51", 1) + wash(wood, "#9c7049", { times: 2 }) + wash(twig, "#8a6140", { times: 2, size: 0 }) + pen("M20 474 C160 446 330 486 520 482 C680 480 780 452 880 458", 2, "#4a2f1d", 0.5)
    + leaves.map(([x, y, turn]) => at(x, y, between(0.8, 1.15), things.leaf(pick(LEAVES)), turn)).join("");
}

const forest = (width, ground, colours) => colours.map(([colour, count, size, y]) => Array.from({ length: count }, (_, i) => at(((i + between(0.1, 0.9)) * width) / count, ground + y + between(-10, 10), size * between(0.75, 1.15), things.tree(colour))).join("")).join("");
const cloud = (x, y, w, opacity = 0.9) => `<g filter="url(#mist)" fill="#ffffff" opacity="${opacity}"><ellipse cx="${x}" cy="${y}" rx="${w}" ry="${w * 0.24}"/><ellipse cx="${x - w * 0.4}" cy="${y + w * 0.1}" rx="${w * 0.7}" ry="${w * 0.2}"/><ellipse cx="${x + w * 0.5}" cy="${y + w * 0.06}" rx="${w * 0.6}" ry="${w * 0.2}"/></g>`;

const pictures = {
  // name: [width, height, view box, what]
  scene: [1400, 802, "0 0 1000 573", () => {
    const sky = "M-30 40 C160 -20 380 24 560 6 C760 -16 900 20 1040 4 L1050 330 C860 372 640 350 460 366 C260 380 120 350 -40 372z";
    const hills = "M-20 352 C120 282 270 300 390 340 C520 300 640 296 760 334 C860 300 960 304 1030 330 L1030 470 L-20 470z", near = "M-20 420 C180 360 330 402 500 414 C700 392 860 384 1030 420 L1030 600 L-20 600z";
    return wash(sky, "#bcdfe2", { size: 2, opacity: 0.95 }) + `<g filter="url(#mist)" fill="#f9d3b4" opacity=".6"><ellipse cx="300" cy="300" rx="330" ry="46"/><ellipse cx="760" cy="280" rx="300" ry="36"/></g><circle cx="330" cy="120" r="96" fill="#fdf0c2" opacity=".8" filter="url(#mist)"/>`
      + under(ellipse(330, 120, 44, 44), "#fdf0c2") + wash(ellipse(330, 120, 44, 44), "#f6c445", { times: 2 }) + wash(hills, "#a9c4a0", { size: 2 }) + forest(360, 0, []) + `<g transform="translate(640 0)">${forest(380, 372, [["#9db9bd", 9, 0.72, -26], ["#7da2a6", 7, 0.86, 0], ["#5f8a8a", 5, 0.98, 28]])}</g>`
      + cloud(840, 330, 200, 0.95) + cloud(760, 392, 240, 0.8) + wash(near, "#c3cf8e", { size: 2 }) + wash("M-20 470 C200 430 420 470 620 462 C800 440 920 450 1030 470 L1030 600 L-20 600z", "#a5b872", { size: 2, opacity: 0.7 }) + at(130, 344, 0.62, things.house());
  }],
  branch: [1500, 420, "0 330 1000 280", () => at(0, 40, 1, branch())],
  "nest-back": [900, 330, "-225 -80 450 165", () => things.nestBack()],
  "nest-front": [900, 400, "-240 -40 480 213", () => things.nestFront()],
  egg: [440, 560, "-110 -140 220 280", () => things.egg()],
  "shell-top": [440, 360, "-110 -140 220 180", () => things.half(true)],
  "shell-bottom": [440, 300, "-110 -10 220 150", () => things.half(false)],
  bird: [680, 480, "-196 -162 340 240", () => things.bird()],
  coin: [260, 260, "-65 -65 130 130", () => things.coin()],
  house: [520, 640, "-130 -222 260 320", () => things.house()],
  fox: [800, 540, "-160 -140 400 270", () => things.fox()],
  bush: [800, 280, "-205 -70 400 140", () => things.bush()],
  forest: [900, 420, "0 0 600 280", () => forest(600, 236, [["#a9c3c6", 12, 0.66, -34], ["#86a9ac", 9, 0.84, -10], ["#628c8c", 7, 1, 20]]) + cloud(150, 214, 190, 0.85) + cloud(450, 236, 220, 0.85)],
  card: [1200, 630, "0 0 1000 525", () => pictures.scene[3]() + at(0, 0, 1, branch()) + at(500, 404, 1, things.nestBack() + three() + things.nestFront()) + at(700, 210, 0.5, things.bird(), -8)],
};

const OPAQUE = ["scene", "card"]; // much smaller files
const wanted = process.argv.slice(2), browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
for (const [name, [width, height, box, draw]] of Object.entries(pictures)) {
  if (wanted.length && !wanted.includes(name)) continue;
  [state, used] = [7 + name.length * 101, 0];
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>*{margin:0}${OPAQUE.includes(name) ? `body{background:${PAPER}}` : ""}</style><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box}" style="display:block;isolation:isolate;overflow:hidden">${defs}${draw()}</svg>`);
  const png = (await page.screenshot({ omitBackground: !OPAQUE.includes(name) })).toString("base64");
  const data = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas.toDataURL("image/webp", 0.82);
  }, png);
  const bytes = Buffer.from(data.split(",")[1], "base64");
  fs.writeFileSync(`${folder}${name}.webp`, bytes);
  console.log(name, `${width}×${height}`, `${(bytes.length / 1024).toFixed(0)} KB`);
  await page.close();
}
await browser.close();
