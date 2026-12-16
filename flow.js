// 每格以向量長度代表力道。另兩個通道存手勢時間與相對於手勢中心的橫向距離。
// 光點隨後自行沿氣流捲遠，游標停下時不必每幀重算或上傳整張貼圖。
export class Flow {
  resize(w, h) {
    this.dx = Math.max(6, w / 230, h / 180);
    this.w = Math.ceil(w / this.dx) + 2;
    this.h = Math.ceil(h / this.dx) + 2;
    this.current = new Float32Array(this.w * this.h * 4);
    this.active = 0;
    this.region = new Float32Array(4);
    this.last = null;
    this.tip = [];
    this.distance = this.speed = 0;
  }
  stroke(x, y, now) {
    const prev = this.last;
    this.last = { x, y, now };
    if (!prev) return;
    const vx = x - prev.x,
      vy = y - prev.y,
      d = Math.hypot(vx, vy),
      dt = now - prev.now;
    if (dt > 0.12 || d > 300) {
      this.tip.length = 0;
      this.distance = this.speed = 0;
      if (d > 55) return;
    }
    if (d < 0.05) return;
    // 以短時間平均速度控制下筆寬度，同一影格內收到多個事件也會累計路程。
    const elapsed = Math.min(dt, 0.05);
    const keep = Math.exp(-elapsed / 0.032);
    this.speed = keep * this.speed + d * (elapsed ? (1 - keep) / elapsed : 1 / 0.032);
    const pressure = Math.min(1, this.speed / 850);
    const maxRadius = 57;
    const radius = 19 + (maxRadius - 19) * pressure;
    // 快揮時以較長的距離收尖，慢移時縮短，讓短筆觸的中段也能展開。
    const taper = 29 + 94 * pressure;
    const { dx, region, tip } = this;
    const pad = maxRadius + dx,
      left = Math.min(prev.x, x) - pad,
      right = Math.max(prev.x, x) + pad,
      top = Math.min(prev.y, y) - pad,
      bottom = Math.max(prev.y, y) + pad;
    if (this.active <= 0) region.set([left, top, right, bottom]);
    else {
      region[0] = Math.min(region[0], left);
      region[1] = Math.min(region[1], top);
      region[2] = Math.max(region[2], right);
      region[3] = Math.max(region[3], bottom);
    }
    // 路徑按弧長細分。只保留還在收尖的那一小段，繼續走才逐漸展寬已掃過的筆鋒。
    const steps = Math.ceil(d / (dx * 0.62));
    for (let n = 0; n < steps; n++) {
      const f = (n + 0.5) / steps;
      tip.push({
        x: prev.x + vx * f,
        y: prev.y + vy * f,
        ux: vx / d,
        uy: vy / d,
        arc: this.distance + d * f,
        now,
        radius,
        taper,
      });
    }
    this.distance += d;
    let pending = 0;
    for (const point of tip) {
      const behind = this.distance - point.arc;
      const end = Math.min(behind, point.arc);
      const width = Math.sin(Math.min(1, end / point.taper) * Math.PI * 0.5);
      this.brush(point, width);
      if (behind < point.taper && behind < point.arc && now - point.now < 0.26) tip[pending++] = point;
    }
    tip.length = pending;
    this.dirty = true;
    this.active = 1.72;
  }
  brush({ x, y, ux, uy, now, radius }, width) {
    const { w, h, dx, current: field } = this;
    // 橢圓的長軸垂直於手勢，筆鋒往兩側收攏。沿途只取較強的作用力，避免重疊變粗。
    const across = Math.max(dx * 1.34, radius * width);
    const along = Math.min(dx * 2.55, across * 1.1);
    const peak = Math.min(35, 11 + 30 * Math.sqrt(width));
    const reach = Math.max(along, across);
    const x0 = Math.max(1, 1 + Math.ceil((x - reach) / dx)),
      x1 = Math.min(w - 2, 1 + Math.floor((x + reach) / dx));
    const y0 = Math.max(1, 1 + Math.ceil((y - reach) / dx)),
      y1 = Math.min(h - 2, 1 + Math.floor((y + reach) / dx));
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const sx = (i - 1) * dx - x,
          sy = (j - 1) * dx - y;
        const side = (sy * ux - sx * uy) / across;
        const ahead = (sx * ux + sy * uy) / along;
        const q = 1 - side * side - ahead * ahead;
        if (q <= 0) continue;
        const k = (j * w + i) * 4;
        const force = peak * q * q * q;
        const age = Math.max(0, now - field[k + 2]);
        const retain = Math.max(0, 1 - age * age);
        if (force * force <= (field[k] ** 2 + field[k + 1] ** 2) * retain * retain) continue;
        field[k] = ux * force;
        field[k + 1] = uy * force;
        field[k + 2] = now;
        field[k + 3] = side * force;
      }
  }
  step(seconds) {
    this.active -= seconds;
    if (this.active <= 0) this.current.fill(0);
  }
}
