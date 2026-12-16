import { lettering } from './assets/rsvp.js';

// 各造型共用一個緊湊頂點格式。座標每單位 32 格，最後 4 bytes 為 sRGB 與粒徑。
const { sin, cos, sqrt, PI, abs, floor, min, max, pow, exp, hypot, round } = Math;
const TAU = PI * 2;
let seed = 20270127;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const jitter = () => rand() + rand() + rand() - 1.5;
const mix = (a, b, t) => a + (b - a) * t;
const tint = (color, f) => color.map((x) => x * f);
const shade = (a, b, t) => a.map((v, k) => mix(v, b[k], min(1, max(0, t))));
const gold = [255, 174, 83],
  cream = [255, 237, 193],
  light = [255, 253, 233],
  amber = [245, 103, 18];
const sq = (x) => x * x;
const lineDist = (x, y, x1, y1, x2, y2) => {
  const t = max(0, min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / (sq(x2 - x1) + sq(y2 - y1))));
  return hypot(x - mix(x1, x2, t), y - mix(y1, y2, t));
};
// 開關圓鈕內的三條電路，和頁首 SVG 共用比例。
function circuit(x, y, width) {
  const r = hypot(x, y);
  return (
    (abs(r - 76) < width && (y < -11 || y > 24)) ||
    lineDist(x, y, 74, -12, 26, -12) < width ||
    lineDist(x, y, 26, -12, 4, -34) < width ||
    lineDist(x, y, -72, 26, -22, 26) < width ||
    lineDist(x, y, -22, 26, 0, 48) < width ||
    lineDist(x, y, -88, 4, -16, 4) < width ||
    lineDist(x, y, -16, 4, 2, 22) < width ||
    lineDist(x, y, 2, 22, 88, 22) < width ||
    min(
      hypot(x - 4, y + 34),
      hypot(x, y - 48),
      hypot(x + 88, y - 4),
      hypot(x - 88, y - 22),
      hypot(x - 2, y - 22),
    ) <
      width * 1.7
  );
}
function cloud(count, fn) {
  const buffer = new ArrayBuffer(count * 12),
    pos = new Int16Array(buffer),
    color = new Uint8ClampedArray(buffer);
  let n = 0;
  function point(x, y, z, part, rgb, d) {
    if (n >= count) return;
    const j = n * 6,
      k = n * 12;
    pos[j] = round(x * 32);
    pos[j + 1] = round(y * 32);
    pos[j + 2] = round(z * 32);
    pos[j + 3] = part;
    color[k + 8] = rgb[0];
    color[k + 9] = rgb[1];
    color[k + 10] = rgb[2];
    color[k + 11] = d * 64;
    n++;
  }
  function fill(to, sample) {
    const stop = round(count * to);
    while (n < stop) sample(n, stop);
  }
  fn(point, fill);
  return buffer;
}
function envelope(add, fill) {
  // 半徑 10 的圓角信封，各折面獨立受光。上蓋和封蠟繞同一條折線翻開。
  fill(0.68, () => {
    const x = rand() * 500 - 250,
      y = rand() * 300 - 150,
      u = abs(x),
      w = (x + 250) / 500;
    if (hypot(max(0, u - 240), max(0, abs(y) - 140)) > 10) return;
    const flap = 29 - 179 * pow(u / 250, 1.13) - max(0, 6 - u * 0.22);
    const bottom = -21 + 171 * pow(u / 250, 1.11);
    const top = y <= flap,
      lower = y >= bottom,
      dy = abs(y - flap);
    let c;
    if (top) {
      const f =
        0.36 +
        0.45 * (1 - w) +
        0.22 * sin(0.011 * x - y * 0.008) +
        0.37 * exp(-(y + 150) / 22) +
        0.35 * exp(-dy / 12);
      c = shade([128, 47, 9], [255, 168, 66], (f - 0.18) * 0.96);
    } else if (lower) {
      c = shade(
        [82, 31, 12],
        [251, 153, 63],
        0.08 + 0.66 * w + 0.3 * exp(-abs(y - bottom) / 10) + 0.32 * exp(-(150 - y) / 16),
      );
    } else {
      c = shade([101, 43, 13], [255, 153, 57], 0.28 + u / 750 + 0.36 * exp(-(250 - u) / 20) - 0.14 * w);
    }
    const sealDist = hypot(x, y - 16);
    const occlusion = top ? 1 : (1 - 0.76 * exp(-dy / 13)) * (1 - 0.82 * exp(-max(0, sealDist - 42) / 10));
    const f = rand(),
      g = f > 0.953 ? 1.35 + rand() * 0.53 : 0.36 + 0.65 * rand();
    const d = f > 0.986 ? 1.83 + rand() * 0.73 : 0.78 + rand() * 0.89;
    add(
      x,
      y,
      (top ? 6 : lower ? 0 : -3) + jitter() * 0.7 + 3 * cos(0.006 * x),
      top ? 1 : 0,
      tint(f > 0.994 ? cream : c, g * occlusion),
      d,
    );
  });
  function thread(x, y, part, edge, t, weak = false) {
    const spark = rand(),
      glint = spark > 0.966;
    const v = rand() < 0.84 ? 1.08 : 5.2 * rand() + 1;
    const c = shade(gold, light, (0.56 + 0.48 * cos(t * 12 + edge * 2)) * rand() + (glint ? 0.7 : 0));
    const f = (weak ? 0.78 : 1) * (0.74 + rand() * 0.56) * (v > 2 ? 0.72 : 1);
    add(
      x + v * jitter(),
      y + v * jitter(),
      part ? 9 : 3,
      part,
      tint(c, f),
      glint ? 2.25 + rand() * 0.95 : 1 + rand() * 0.95,
    );
  }
  // 周緣、壓線、折角。限制散點尺寸，亮點以密度及色溫呈現。
  fill(0.769, () => {
    const t = rand(),
      s = rand() > 0.5 ? 1 : -1;
    if (rand() < 0.633) thread(t * 483 - 241.5, 149.2 * s, 0, s, t, s === 1);
    else thread(249.2 * s, t * 284 - 142, 0, s + 1, t, s === 1);
  });
  fill(0.778, () => {
    const t = rand(),
      s = rand() > 0.5 ? 1 : -1,
      q = rand() > 0.5 ? 1 : -1;
    thread(s * (240 + 9.2 * sin((t * PI) / 2)), q * (140 + 9.2 * cos((t * PI) / 2)), 0, 1, t);
  });
  fill(0.835, () => {
    const t = rand(),
      s = rand() > 0.5 ? 1 : -1;
    const x = 244 * t;
    thread(x * s, 29 - 179 * pow(x / 250, 1.13), 1, s, t);
  });
  fill(0.862, () => {
    const t = 0.16 + rand() * 0.82,
      s = rand() > 0.5 ? 1 : -1,
      x = t * 250;
    thread(x * s, -21 + 171 * pow(t, 1.11), 0, s, t, true);
  });
  fill(0.89, () => {
    const t = rand(),
      s = rand() > 0.5 ? 1 : -1,
      x = t * 237;
    if (rand() < 0.53)
      add(
        x * s,
        18 - 179 * pow(x / 250, 1.13) + 0.25 * jitter(),
        7,
        1,
        tint(gold, 0.99 * rand() + 0.34),
        1.15,
      );
    else if (rand() < 0.6) add(x * s, -140, 7, 1, tint(cream, 0.37 + rand() * 0.52), 1);
    else add(241 * s, rand() * 274 - 137, 1, 0, tint(gold, 0.5 + rand() * 0.44), 1.13);
  });
  fill(0.909, () => {
    // 少量沿折線逸出的金粉
    const x = rand() * 494 - 247,
      s = rand() > 0.5 ? 1 : -1,
      v = rand() ** 3;
    const d = 2 + v * 32;
    let X = x,
      Y = s * (149 + d);
    if (rand() < 0.37) {
      X = s * (249 + d);
      Y = rand() * 288 - 144;
    }
    add(
      X,
      Y,
      jitter() * 6,
      0,
      tint(rand() < 0.32 ? cream : gold, (1 - v * 0.75) * (0.31 + 0.66 * rand())),
      0.64 + rand() * 1.12,
    );
  });
  fill(0.99, () => {
    // 封蠟外圈有不等寬的蠟邊，內圈以金粉壓印開關
    const a = TAU * rand(),
      r = rand() < 0.28 ? 35 + rand() * 7 : 42 * sqrt(rand());
    const rho = r + max(0, r - 34) * (0.071 * sin(7 * a) + 0.093 * sin(4 * a) + 0.045 * cos(11 * a));
    const x = cos(a) * rho,
      y = sin(a) * rho,
      l = -cos(a + 0.92);
    const toggle = hypot(max(abs(x) - 12.8, 0), y) < 12.8;
    const dial = hypot(x - 12.8, y) < 10.3;

    let c = shade([144, 37, 4], [255, 125, 26], 0.55 + sin(a + 0.7) * r * 0.011),
      z = 15;
    if (r > 33) {
      const bright = exp(-sq((r - 37) / 2));
      c = shade([137, 42, 3], gold, 0.28 + bright * 0.67 + l * (r > 37 ? 0.41 : -0.53));
      if (abs(r - 37.5) < 0.72 || abs(r - 41.6) < 0.55) c = shade(amber, light, 0.74 + 0.4 * l);
      z += 5 * bright;
    } else if (abs(r - 31.7) < 0.66) c = shade(gold, cream, 0.5 - 0.6 * l);
    if (toggle) {
      c = dial ? [199, 74, 9] : light;
      z += 3;
    }
    add(x, y + 16, z, 2, tint(c, 0.81 + rand() * 0.34), 1.7 + rand() * 0.59);
  });
  // 封蠟上的小開關只用外框與圓鈕，細電路留給末屏的大圖案。
  fill(1, () => {
    const a = rand() * TAU;
    const dial = rand() < 0.39,
      r = dial ? 10.7 : 12.6;
    const x = dial ? 12.8 + cos(a) * r : cos(a) * r + 12.8 * Math.sign(cos(a));
    const y = sin(a) * r;
    add(x + jitter() * 0.68, 16 + y + jitter() * 0.68, 18, 2, light, 1.45);
  });
}
// 兩只香檳杯以旋轉曲面取樣。局部座標的杯口中心為原點，酒面維持水平。
function toast(add, fill) {
  const angle = 0.335;
  const bowlRadius = (t) => 47 + 6.5 * sin(t * PI * 0.91) - 47 * pow(t, 5);
  function glass(s, x, h, z, type, c, d) {
    const u = x * cos(angle) + h * sin(angle),
      v = h * cos(angle) - x * sin(angle);
    add(s * (45 + u), v - 148 + (s < 0 ? 0 : 5), z, s * type, c, d);
  }
  fill(0.36, () => {
    const s = rand() < 0.5 ? 1 : -1,
      t = rand(),
      a = rand() * TAU;
    const ca = cos(a),
      r = bowlRadius(t),
      h = t * 202;
    const edge = pow(abs(ca), 27),
      reflection = exp(-sq((ca + 0.76 * s) / 0.064)) + 0.62 * exp(-sq((ca - 0.88 * s) / 0.048));
    const water = h > 75 + sin(angle) * ca * r;
    const f = 0.08 + 0.3 * rand() + edge * 0.6 + reflection * 0.63 + 0.23 * pow(t, 5);
    const c = water
      ? shade([255, 117, 24], light, edge + 0.65 * reflection + 0.1)
      : shade([230, 155, 84], light, 0.43 + 0.5 * edge + 0.5 * reflection);
    glass(
      s,
      r * ca + jitter() * 0.53,
      h,
      r * sin(a),
      1,
      tint(c, f * (water ? 1.38 : 0.98)),
      0.84 + rand() * (water ? 1.12 : 0.93),
    );
  });
  fill(0.58, () => {
    const s = rand() < 0.5 ? 1 : -1,
      t = 0.27 + 0.711 * rand(),
      a = rand() * TAU;
    const r = (bowlRadius(t) - 2.7) * sqrt(rand()),
      x = r * cos(a),
      z = r * sin(a),
      h = t * 202,
      k = h - 75 - Math.tan(angle) * x;
    if (k < 0) return;
    const c = shade([231, 81, 4], [255, 199, 79], 0.32 + z * 0.01 + 0.5 * cos(x * 0.1) + 0.59 * exp(-k / 13));
    glass(s, x, h, z, 1, tint(c, 0.39 + rand() * 0.9), 1 + rand() * 1.16);
  });
  fill(0.69, () => {
    const s = rand() < 0.5 ? 1 : -1,
      a = rand() * TAU,
      rim = rand() < 0.56,
      r = rim ? 47 : 49.8;
    const x = cos(a) * r,
      h = rim ? 0 : 75 + Math.tan(angle) * x;
    const c = shade(gold, light, 0.6 + 0.35 * cos(a * 3));
    glass(
      s,
      x + jitter() * 0.9,
      h + 1.55 * jitter(),
      sin(a) * r,
      1,
      tint(c, 0.66 + rand() * 0.66),
      0.84 + rand() * 1.41,
    );
  });
  fill(0.77, () => {
    const s = rand() < 0.5 ? 1 : -1,
      t = rand(),
      w = rand() < 0.5 ? 1 : -1;
    glass(
      s,
      bowlRadius(t) * w + jitter() * 1.47,
      t * 202,
      0,
      1,
      tint(cream, 0.44 + rand() * 0.78),
      0.92 + rand() * 1.16,
    );
  });
  fill(0.92, () => {
    const s = rand() < 0.5 ? 1 : -1,
      t = rand(),
      a = rand() * TAU;
    let r, h, f;
    if (rand() < 0.47) {
      r = 3.3 + 8 * exp(-t * 17) + 5 * exp((t - 1) * 21);
      h = 200 + 137 * t;
      f = 0.43 + rand() * 0.46 + 0.38 * cos(a * 3);
    } else {
      r = rand() < 0.42 ? 53 + jitter() : 53 * sqrt(rand());
      h = 345 - 10 * exp(-r * 0.089) + jitter() * 1.9;
      f = 0.22 + rand() * 0.42 + 0.4 * pow(r / 53, 11) + 0.14 * cos(a * 3);
    }
    glass(s, cos(a) * r + jitter() * 0.8, h, sin(a) * r, 1, tint(cream, f), 1.16 + rand() * 1.17);
  });
  const bubbles = Array.from({ length: 140 }, () => [
    rand() < 0.5 ? 1 : -1,
    rand() * 70 - 35,
    rand() * 115 + 64,
    rand() ** 2 * 2.6 + 0.85,
    rand() * 46,
  ]);
  fill(0.967, () => {
    const [s, x, h, r, z] = bubbles[floor(rand() * bubbles.length)],
      a = rand() * TAU;
    glass(s, x + r * cos(a), h + r * sin(a), z, 2, tint(cream, 0.68 + rand() * 0.54), rand() + 0.95);
  });
  const drops = Array.from({ length: 58 }, () => {
    const v = rand(),
      s = rand() > 0.5 ? 1 : -1;
    return [s * (4 + rand() * 100) * v, -136 - v * (34 + rand() * 55), 0.6 + rand() ** 3 * 2.3, s];
  });
  fill(0.983, () => {
    const [x, y, d, s] = drops[floor(rand() * drops.length)];
    add(
      x + jitter() * d,
      y + jitter() * d * 1.43,
      4,
      s * 3,
      tint(gold, 0.65 + rand() * 0.57),
      1.15 + rand() * 0.96,
    );
  });
  fill(1, () => {
    const y = rand() * 319 - 150,
      s = rand() > 0.5 ? 1 : -1;
    add(
      s * (50 + rand() * 115 + (y + 150) * 0.28),
      y,
      jitter() * 28,
      0,
      tint(gold, 0.15 + rand() * 0.59),
      0.8 + rand(),
    );
  });
}
// 每個字獨立取樣，讓連筆交疊的地方仍能保留兩個筆畫與各自的落筆時間。
function rsvp(add, fill) {
  const edges = [],
    body = [];
  let total = 0;
  for (const { strokes, contours } of lettering) {
    const lines = [];
    for (const stroke of strokes) {
      for (let i = 1; i < stroke.length; i++) {
        const [x, y] = stroke[i - 1];
        const dx = stroke[i][0] - x,
          dy = stroke[i][1] - y;
        const size = hypot(dx, dy);
        lines.push({ x, y, ux: dx / size, uy: dy / size, size, start: total });
        total += size;
      }
    }
    // 將輪廓分成短線段，用掃描線填入兩側之間的光點。字腔以奇偶規則留空。
    const rows = new Map();
    for (const contour of contours) {
      let [x, y] = contour[0];
      for (const segment of contour.slice(1)) {
        const [u, v, X, Y] = segment;
        const x0 = x,
          y0 = y,
          straight = segment.length === 2;
        const steps = straight ? 1 : Math.ceil((hypot(x - u, y - v) + hypot(X - u, Y - v)) * 0.8);
        for (let n = 1; n <= steps; n++) {
          const b = n / steps,
            a = 1 - b;
          const px = straight ? u : a * a * x0 + 2 * a * b * u + b * b * X;
          const py = straight ? v : a * a * y0 + 2 * a * b * v + b * b * Y;
          const m = Math.ceil(hypot(px - x, py - y) * 2);
          for (let i = 0; i < m; i++) edges.push([mix(x, px, i / m), mix(y, py, i / m), lines]);
          for (let j = Math.ceil(min(y, py) * 2); j < max(y, py) * 2; j++) {
            if (!rows.has(j)) rows.set(j, []);
            rows.get(j).push(mix(x, px, (j / 2 - y) / (py - y)));
          }
          x = px;
          y = py;
        }
      }
    }
    for (const [j, xs] of rows) {
      xs.sort((a, b) => a - b);
      for (let i = 0; i < xs.length; i += 2)
        for (let x = xs[i] + 0.25; x < xs[i + 1]; x += 0.5) body.push([x, j / 2, lines]);
    }
  }
  // 字形是平面的，借用深度欄位存筆尖走過的比例。只在初始化時找最近的筆畫。
  function penPosition(x, y, lines) {
    let nearest = Infinity,
      arc = 0;
    for (const line of lines) {
      const dx = x - line.x,
        dy = y - line.y;
      const t = min(line.size, max(0, dx * line.ux + dy * line.uy));
      const d = sq(dx - t * line.ux) + sq(dy - t * line.uy);
      if (d < nearest) {
        nearest = d;
        arc = line.start + t;
      }
    }
    return arc / total;
  }
  // 沿輪廓等距保留亮點，讓迴圈和細小的連筆保持連續。其餘依面積撒點。
  fill(1, (i, count) => {
    const edgeCount = round(count * 0.143);
    const edge = i < edgeCount;
    const u = rand(),
      fine = rand() < 0.45,
      loose = rand() < 0.18,
      grain = rand();
    const [x, y, lines] = edge
      ? edges[floor(((i + u) * edges.length) / edgeCount)]
      : body[floor(u * body.length)];
    const dust = loose ? 5 + rand() ** 2 * 42 : 0;
    const spread = edge ? 0.58 : dust || (fine ? 2.1 : 1.1);
    const lx = x + jitter() * spread,
      ly = y + jitter() * spread;
    const heat = 0.19 - 0.0041 * y + 0.12 * sin(x * 0.031) + 0.43 * rand();
    const c = shade(amber, edge ? light : cream, heat + (edge ? 0.19 : 0));
    const strength = edge ? 0.88 : dust ? 0.27 : fine ? 0.2 : 0.73;
    const d = edge ? 1.1 : dust ? 0.74 : fine ? 0.48 : 0.88;
    add(
      lx,
      ly,
      penPosition(x, y, lines) * 1000,
      0,
      tint(c, strength * (0.8 + 0.61 * rand())),
      d + rand() * (0.51 + 0.32 * grain),
    );
  });
}
function logo(add, fill) {
  fill(0.663, () => {
    let x = rand() * 400 - 200,
      y = rand() * 200 - 100;
    if (rand() < 0.12) {
      const a = rand() * TAU,
        s = cos(a) > 0 ? 1 : -1;
      if (rand() < 0.62) {
        x = cos(a) * 99 + s * 100;
        y = sin(a) * 99;
      } else {
        x = rand() * 200 - 100;
        y = 99 * s;
      }
      x += jitter() * 1.82;
      y += jitter() * 1.82;
    }
    const v = hypot(max(abs(x) - 100, 0), y) / 100;
    if (v > 1.02) return;
    const c = shade([238, 75, 6], [255, 166, 48], 0.25 - 0.004 * y + 0.26 * pow(v, 10));
    add(x, y, 8 * sqrt(max(0, 1 - v * v)), 0, tint(c, 0.71 + 0.5 * rand()), 1.28 + rand() * 0.95);
  });
  fill(1, () => {
    const a = rand() * TAU,
      r = 80 * sqrt(rand()),
      x = r * cos(a),
      y = r * sin(a);
    const trace = circuit(x * 1.3, y * 1.3, 5.6);
    const c = trace ? [151, 50, 6] : shade(light, [253, 175, 83], pow(r / 80, 8) * 0.77);
    add(100 + x, y, 9 + 7 * sqrt(1 - sq(r / 80)), 1, tint(c, 0.83 + rand() * 0.26), 1.77 + rand() * 0.65);
  });
}
// 原始模型只提供輪廓、五官分區與鞠躬時的深度，不直接沿用表面光照。
// 第一欄是相對取樣權重。眼睛和口鼻靠暗部留白、少量高光來辨認。
const face = [
  null,
  [1, 255, 167, 76],
  [1.48, 222, 129, 71],
  [0.2, 58, 25, 10],
  [1.27, 193, 97, 46],
  [0.18, 33, 10, 5],
  [0.12, 33, 13, 7],
  [2.1, 255, 252, 222],
  [0.95, 213, 104, 49],
  [1.02, 252, 149, 52],
  [1.25, 203, 110, 50],
  [1.25, 255, 78, 4],
  [1.6, 188, 205, 74],
  [1.55, 255, 224, 154],
  [0.5, 69, 35, 16],
];
function sampleCapy(model, count) {
  const src = new Int16Array(model),
    colors = new Uint8Array(model);
  const stride = 344,
    mask = new Uint8Array(stride * 480);
  const cell = (k) => (src[k] >> 5) + 172 + ((src[k + 1] >> 5) + 240) * stride;
  for (let k = 0; k < src.length; k += 6) mask[cell(k)] = src[k + 3];
  const candidates = [];
  let total = 0;
  const taps = [
    3,
    -3,
    stride * 3,
    -stride * 3,
    2 * stride + 2,
    2 * stride - 2,
    2 - 2 * stride,
    -2 * stride - 2,
  ];
  for (let k = 0; k < src.length; k += 6) {
    const m = src[k + 3],
      index = cell(k);
    let edge = 0,
      border = 0,
      ink = 0;
    for (const delta of taps) {
      const n = mask[index + delta];
      if (!n) edge++;
      else if (n !== m) border++;
      if (n === 3 || n === 5 || n === 6) ink++;
    }
    const rim = min(1, edge * 0.33),
      accent = min(1, border * 0.32);
    const lum = colors[k * 2 + 8] / 255;
    const body = m === 1 || m === 9,
      black = m === 3 || m === 5 || m === 6;
    const amount = face[m][0] * (body ? 0.45 + 0.68 * lum : 0.73 + 0.37 * lum);
    const weight = min(2.35, amount + rim * 0.74 + accent * (black ? 0 : 0.34) + 0.5 * ink);
    total += weight;
    candidates.push({ k, m, lum, rim, accent, ink, weight });
  }
  // 打散網格索引再按權重等距抽取，避免取樣週期變成規則紋路。
  shuffle(candidates);
  return cloud(count, (add) => {
    const interval = total / count;
    let next = rand() * interval;
    for (const { k, m, lum, rim, accent, ink, weight } of candidates) {
      next -= weight;
      if (next >= 0) continue;
      next += interval;
      const [, R, G, B] = face[m];
      const body = m === 1 || m === 9,
        lightPoint = m === 7 || m === 13;
      let x = src[k] / 32,
        y = src[k + 1] / 32;
      let rgb = [R, G, B],
        size = 1.4;
      if (body) {
        rgb = shade(rgb, cream, 0.05 * lum + 0.63 * rim + 0.24 * accent);
        if (rim && rand() < 0.43) {
          const spread = 2 + rand() ** 2 * 28;
          x += jitter() * spread;
          y += jitter() * spread;
          size *= 0.85;
        }
      } else if (lightPoint) {
        size = 1.97;
      } else if (m === 11 || m === 12) {
        rgb = shade(rgb, m === 11 ? [255, 128, 12] : [217, 220, 117], lum * 0.6);
        size = 1.46;
      } else if (m !== 3 && m !== 5 && m !== 6) {
        rgb = shade(rgb, [255, 166, 88], 0.44 * accent + 0.4 * rim);
        size = m === 2 ? 1.53 : m === 4 ? 1.5 : 1.47;
      }
      const v = lightPoint ? 1 : body ? 0.66 + 0.35 * lum : m === 11 ? 1 : 0.69 + 0.48 * lum;
      // 近鼻孔和微笑的幾道金點保留亮度，讓較深的鼻吻仍有表情。
      const detail = m === 2 || m === 4 || m === 10;
      const contrast = detail ? (ink ? 1.07 : 0.73 + 0.13 * accent) : 1;
      add(x, y, src[k + 2] / 32, m, tint(rgb, v * contrast), size);
    }
  });
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = floor(rand() * (i + 1));
    const temp = list[i];
    list[i] = list[j];
    list[j] = temp;
  }
}
// 每個造型各自重排，切換時同一片區域的粒子分別進入不同煙縷。
// 亮度和粒徑直接存入頂點，讓靜態備援也有相同的疏密與顆粒感。
function sprinkle(buffer, scene) {
  const n = buffer.byteLength / 12,
    src = new Int16Array(buffer),
    data = new Uint8Array(buffer);
  const order = Uint32Array.from({ length: n }, (_, i) => i);
  shuffle(order);
  return cloud(n, (add) => {
    for (const index of order) {
      const j = index * 12 + 8,
        k = index * 6,
        part = src[k + 3];
      let x = src[k] / 32,
        y = src[k + 1] / 32,
        z = src[k + 2] / 32;
      let rgb = [data[j], data[j + 1], data[j + 2]],
        size = data[j + 3] / 64;
      const special = scene === 1 && (part === 7 || part === 13);
      const strength = rand(),
        flare = rand() ** 9;
      let spread = 0.45;
      if (scene === 0) {
        size *= part === 2 ? 0.79 : 1.02;
        spread = part === 2 ? 0.32 : 1.24;
        if (part !== 2 && hypot(x, y - 16) < 42) {
          rgb = tint(gold, 0.53);
          size = 0.92;
        }
        if (part === 2 && hypot(x, y - 16) < 30 && rgb[1] > 172) size = 1.94;
      }
      if (scene === 2) {
        size *= 0.81;
        spread = 1.6;
      }
      if (scene === 3) {
        size *= 0.79;
        spread = 0.58;
      }
      if (scene === 4) {
        size *= part === 0 ? 0.74 : 0.66;
        spread = part === 0 ? 1.8 : 0.59;
      }
      if (special) {
        add(x, y, z, part, rgb, size);
        continue;
      }
      if (scene !== 1 && rand() < 0.055 && !(scene === 0 && part === 2)) {
        spread += 6 + rand() * 25;
      }
      x += jitter() * spread;
      y += jitter() * spread;
      const f = 0.51 + 0.6 * strength + 0.22 * flare;
      const sparkle = scene === 1 && part === 11 ? 0.06 : 0.61;
      if (rgb[0] > 140) rgb = shade(rgb, light, flare * sparkle);
      add(x, y, z, part, tint(rgb, f), min(2.54, size * (0.64 + 0.53 * rand() + 0.43 * flare)));
    }
  });
}
// 少量十字反光釘在實際的折線、杯緣和橘子上。反光會隨著物件旋轉。
const glints = [
  [
    [-222, -149, 1, 24],
    [232, -135, 1, 17],
    [-127, -55, 1, 13],
    [-27, -10, 2, 23],
    [106, 148, 0, 12],
    [249, 75, 0, 15],
  ],
  [
    [-89, -108, 1, 10],
    [62, -180, 1, 8],
    [-10, 46, 1, 9],
    [-116, 119, 1, 9],
    [92, 61, 1, 6],
    [26, 155, 1, 7],
  ],
  [
    [0, -131, 0, 27],
    [90, -158, 1, 14],
    [-106, -34, -1, 10],
    [164, 182, 1, 14],
    [-99, 94, -1, 10],
    [41, -180, 3, 12],
  ],
  [
    [-216, -29, 0, 15],
    [-185, 21, 0, 10],
    [-77, 57, 0, 12],
    [70, -50, 0, 10],
    [129, -46, 0, 12],
    [206, -8, 0, 14],
  ],
  [
    [-115, -99, 0, 14],
    [-189, 39, 0, 10],
    [142, -68, 1, 16],
    [51, 63, 1, 12],
    [41, 99, 0, 10],
    [193, 34, 0, 11],
  ],
];
function highlights(shape, index) {
  const n = shape.byteLength / 12;
  const buffer = new ArrayBuffer((n + glints[index].length) * 12);
  new Uint8Array(buffer).set(new Uint8Array(shape));
  const pos = new Int16Array(buffer),
    c = new Uint8Array(buffer);
  glints[index].forEach(([x, y, part, d], i) => {
    pos.set([x * 32, y * 32, 0, 100 + part], (n + i) * 6);
    c.set([255, 244, 193, d * 8], (n + i) * 12 + 8);
  });
  return buffer;
}
// 只在準備階段配對。同一編號盡量落在相近的區域，避免全圖交叉往中心擠。
// 分區時加一點隨機偏移，區內保留亂序。真正繪製的座標和顏色都不變。
function ranks(buffer, scene, count) {
  const raw = new Int16Array(buffer);
  const x = new Float32Array(count),
    y = new Float32Array(count);
  const ids = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const j = i * 6;
    ids[i] = i;
    x[i] = raw[j] / 32 + jitter() * 43;
    let v = raw[j + 1] / 32;
    if (scene === 0 && raw[j + 3] > 0) v = -300 - v; // 掀開後的信封
    if (scene === 2) v += (raw[j + 2] * 0.138) / 32;
    y[i] = v + jitter() * (scene === 3 ? 25 : 40);
  }
  // 交替沿水平與垂直方向以中位數分割，無需對每一區完整排序。
  function partition(lo, hi, horizontal) {
    if (hi - lo < 230) return;
    const keys = horizontal ? x : y,
      mid = (lo + hi) >>> 1;
    let start = lo,
      end = hi - 1;
    while (start < end) {
      const pivot = keys[ids[(start + end) >>> 1]];
      let a = start,
        b = end;
      while (a <= b) {
        while (keys[ids[a]] < pivot) a++;
        while (keys[ids[b]] > pivot) b--;
        if (a <= b) {
          const old = ids[a];
          ids[a++] = ids[b];
          ids[b--] = old;
        }
      }
      if (mid <= b) end = b;
      else if (mid >= a) start = a;
      else break;
    }
    partition(lo, mid, !horizontal);
    partition(mid, hi, !horizontal);
  }
  partition(0, count, true);
  return ids;
}
function pair(clouds, count) {
  const reference = ranks(clouds[1], 1, count);
  return clouds.map((points, id) => {
    if (id === 1) return points;
    const order = ranks(points, id, count);
    const input = new Uint32Array(points);
    const out = input.slice();
    for (let i = 0; i < count; i++) {
      const a = order[i] * 3,
        b = reference[i] * 3;
      out[b] = input[a];
      out[b + 1] = input[a + 1];
      out[b + 2] = input[a + 2];
    }
    return out.buffer;
  });
}
export function makeShapes(capy) {
  const count = 30400;
  seed = 20270127;
  const shapes = [envelope, null, toast, rsvp, logo].map((fn, i) => {
    const model = fn ? cloud(count, fn) : sampleCapy(capy, count);
    return highlights(sprinkle(model, i), i);
  });
  return pair(shapes, count);
}
