import { Flow } from './flow.js';
import { skyLayer } from './sky.js';
import { vertex, fragment } from './shaders.js';

const clamp = (n) => Math.max(0, Math.min(1, n));
const ease = (n) => n * n * (3 - 2 * n);
const range = (a, b, x) => ease(clamp((x - a) / (b - a)));
const mix = (a, b, t) => a + (b - a) * t;

// 模型下載佔進度的前 80%；之後粒子取樣在背景執行、沒有確切進度，以時間緩慢逼近 99%。
const MODEL_BYTES = 998472;
async function download(response, report) {
  if (!response.body) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    report(Math.min(1, received / MODEL_BYTES) * 0.8);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes.buffer;
}

async function prepare(report = () => {}) {
  const response = await fetch(new URL('./assets/capy.bin', import.meta.url));
  if (!response.ok) throw new Error('無法載入水豚模型');
  const buffer = await download(response, report);
  const began = performance.now();
  const creep = setInterval(
    () => report(0.8 + 0.19 * (1 - Math.exp(-(performance.now() - began) / 1200))),
    100,
  );
  try {
    return await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./prepare.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => resolve(e.data);
      worker.onerror = (e) => {
        worker.terminate();
        reject(e);
      };
      worker.postMessage(buffer);
    });
  } catch {
    return (await import('./shapes.js')).makeShapes(buffer);
  } finally {
    clearInterval(creep);
  }
}

function program(gl, vs) {
  const p = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  gl.transformFeedbackVaryings(p, ['savedPoint', 'savedColor'], gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(
      gl
        .getAttachedShaders(p)
        .map((s) => gl.getShaderInfoLog(s))
        .join(' ') + gl.getProgramInfoLog(p),
    );
  }
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

function gpu(canvas, shapes, wind) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    depth: false,
    antialias: false,
    stencil: false,
    premultipliedAlpha: true,
  });
  if (!gl) throw new Error('此裝置未啟用 WebGL 2');
  const front = program(gl, vertex);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const flow = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, flow);
  for (const p of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER])
    gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  const buffers = shapes.map((shape) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
    return buf;
  });
  // 起訖兩個頂點陣列同時交給 GPU。一般換頁不必搬移資料。
  const count = shapes[0].byteLength / 12;
  const cache = new Map();
  const memory = [0, 1].map(() => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, count * 32, gl.DYNAMIC_COPY);
    return buf;
  });
  let lastSource = 0,
    ready = false;
  function bindPair(a, b) {
    const key = a * 10 + b;
    if (cache.has(key)) {
      gl.bindVertexArray(cache.get(key));
      return;
    }
    const vao = gl.createVertexArray();
    cache.set(key, vao);
    gl.bindVertexArray(vao);
    for (const [index, id] of [
      [0, a],
      [2, b],
    ]) {
      const saved = id >= shapes.length;
      gl.bindBuffer(gl.ARRAY_BUFFER, saved ? memory[id - shapes.length] : buffers[id]);
      gl.enableVertexAttribArray(index);
      gl.enableVertexAttribArray(index + 1);
      gl.vertexAttribPointer(index, 4, saved ? gl.FLOAT : gl.SHORT, false, saved ? 32 : 12, 0);
      gl.vertexAttribPointer(
        index + 1,
        4,
        saved ? gl.FLOAT : gl.UNSIGNED_BYTE,
        !saved,
        saved ? 32 : 12,
        saved ? 16 : 8,
      );
    }
  }
  // 畫布隨主體平移，轉場仍在同一個 WebGL context，不重建頂點緩衝區。
  let width, height, ratio, left, top;
  function resolution(scale) {
    ratio = scale;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  return {
    // 只有在途中改選目的地才需要截取軌跡。兩塊緩衝區輪替，全程不讀回 CPU。
    capture() {
      if (!ready || gl.isContextLost()) return null;
      const id = lastSource === shapes.length ? 1 : 0;
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, memory[id]);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.endTransformFeedback();
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.disable(gl.RASTERIZER_DISCARD);
      return shapes.length + id;
    },
    resize(w, h, dpr, layouts) {
      const [, capy, toast, reply, logo] = layouts;
      width = Math.min(
        w,
        Math.ceil(
          Math.max(
            layouts[0][2] * 504 + 278,
            layouts[0][2] * 515 + (layouts[0][0] - capy[0]) * 1.26,
            capy[2] * 518,
            toast[2] * 728,
            reply[2] * 500 + 214,
            logo[2] * 640,
          ),
        ),
      );
      height = Math.min(
        h,
        Math.ceil(
          Math.max(layouts[0][2] * 678, capy[2] * 634, toast[2] * 643, reply[2] * 380, logo[2] * 480),
        ),
      );
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      left = top = null;
      resolution(Math.min(dpr, Math.sqrt(2950000 / (width * height))));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wind.w, wind.h, 0, gl.RGBA, gl.FLOAT, null);
    },
    // 只有持續錯過重繪時才降低取樣倍率，頂點數和位置維持不變。
    easeLoad() {
      if (ratio > 1.08) resolution(Math.max(1, ratio * 0.82));
    },
    draw(state, layout, layouts) {
      const { source, target, progress, flap, bow, clink, knob, time, still } = state;
      // 中段兩邊的輪廓同時可見，取景範圍必須包住兩端。只移畫布邊界，不改光點的軌跡。
      const view = 0.5 * (range(0.04, 0.36, progress) + range(0.64, 0.96, progress));
      const x = Math.round(mix(state.departure[0], layouts[target][0], view) - width * 0.5);
      const y = Math.round(mix(state.departure[1], layouts[target][1], view) - height * 0.5);
      const area = wind.region;
      const flowing =
        wind.active > 0 &&
        !still &&
        area[0] < x + width &&
        area[1] < y + height &&
        area[2] > x &&
        area[3] > y;
      if (left !== x || top !== y) {
        canvas.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
        left = x;
        top = y;
      }
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (flowing && wind.dirty) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, wind.w, wind.h, gl.RGBA, gl.FLOAT, wind.current);
        wind.dirty = false;
      }
      const { p, u } = front;
      gl.useProgram(p);
      gl.uniform2f(u.screen, width, height);
      gl.uniform2f(u.origin, left, top);
      gl.uniform1f(u.dpr, ratio);
      gl.uniform1f(u.still, still ? 1 : 0);
      gl.uniform1f(u.time, time);
      gl.uniform4fv(u.guard, state.guard);
      gl.uniform1f(u.stepSize, flowing ? wind.dx : 0);
      if (flowing) gl.uniform4fv(u.flowBox, wind.region);
      bindPair(source, target);
      gl.uniform4fv(u.figureA, layouts[source] || layout);
      gl.uniform4fv(u.figureB, layouts[target]);
      gl.uniform1i(u.sceneA, source);
      gl.uniform1i(u.sceneB, target);
      gl.uniform1i(u.sampled, source >= shapes.length);
      gl.uniform1f(u.progress, progress);
      gl.uniform1f(u.flap, flap);
      gl.uniform1f(u.bow, bow);
      gl.uniform1f(u.clink, clink);
      gl.uniform1f(u.knob, knob);
      gl.drawArrays(gl.POINTS, 0, count);
      lastSource = source;
      ready = true;
    },
  };
}

// 無 WebGL 時同一份立體模型仍可畫出五幅靜止圖。只在尺寸或章節改變時重繪。
function fallback(canvas, shapes) {
  const ctx = canvas.getContext('2d');
  let dpr = 1,
    last = -1;
  return {
    resize(w, h, d) {
      last = -1;
      dpr = d;
      canvas.width = w * d;
      canvas.height = h * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    },
    draw({ target: index, guard }, layout) {
      if (last === index) return;
      last = index;
      const [x, y, scale, opacity] = layout;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const data = new Int16Array(shapes[index]),
        c = new Uint8Array(shapes[index]);
      ctx.save();
      if (index === 3) {
        ctx.beginPath();
        ctx.rect(0, 0, guard[0] ? guard[2] : canvas.width, guard[1] ? guard[2] : canvas.height);
        ctx.clip();
      }
      ctx.globalAlpha = opacity;
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < data.length; i += 6) {
        if (data[i + 3] > 90) continue;
        const j = i * 2 + 8;
        const d = Math.max(0.7 / dpr, (c[j + 3] * scale) / 80);
        ctx.fillStyle = 'rgb(' + c[j] + ',' + c[j + 1] + ',' + c[j + 2] + ')';
        ctx.fillRect(
          x + (data[i] * scale) / 32,
          y + ((data[i + 1] + (index === 2 ? 0.14 * data[i + 2] : 0)) * scale) / 32,
          d,
          d,
        );
      }
      ctx.restore();
    },
  };
}

export async function startArt(canvas, pages, reduced, report) {
  const shapes = await prepare(report);
  const wind = new Flow(),
    halo = document.querySelector('.halo');
  let renderer,
    staticOnly = false;
  function configure() {
    try {
      renderer = gpu(canvas, shapes, wind);
    } catch (error) {
      console.warn('使用靜態粒子預覽', error);
      const next = canvas.cloneNode(false);
      canvas.replaceWith(next);
      canvas = next;
      staticOnly = true;
      renderer = fallback(canvas, shapes);
    }
  }
  configure();
  const sky = skyLayer(canvas, staticOnly);
  const guard = new Float32Array(4);
  const reply = pages[3].querySelector('.copy');
  const stage = canvas.parentElement;
  function protectFields() {
    const stacked = mobile || (height <= 550 && width > height);
    const edge = (stacked ? reply.offsetTop : reply.offsetLeft) - 6;
    guard[0] = stacked ? 0 : 1;
    guard[1] = stacked ? 1 : 0;
    guard[2] = edge;
    stage.style.setProperty('--safe-edge', edge + 'px');
    stage.style.setProperty('--fade-direction', stacked ? 'to bottom' : 'to right');
  }
  new ResizeObserver(protectFields).observe(reply);
  let layouts,
    mobile,
    frame = 0,
    lastTime = 0,
    seconds = 0,
    target = 0,
    source = 0,
    progress = 1,
    duration = 1.62,
    opening = 0;
  const layout = new Float32Array(4),
    departure = new Float32Array(4);
  let first = true,
    lift = 0,
    flap = 0,
    entered = 0,
    scene = 0,
    prevPaint = -1,
    visible = 0,
    prevVisible = -1;
  let pixelRatio,
    width,
    height,
    slowFrames = 0,
    samples = 0;
  const still = () => reduced.matches || staticOnly;
  const request = () => {
    if (!frame && !document.hidden) frame = requestAnimationFrame(render);
  };
  function resize(small, force = false) {
    const w = innerWidth,
      h = innerHeight;
    if (!force && w === width && h === height && small === mobile) return;
    width = w;
    height = h;
    mobile = small;
    pixelRatio = Math.min(devicePixelRatio || 1, 2.5);
    const size = Math.min;
    const left = w * (w <= 1090 ? 0.26 : 0.291);
    const narrow = w <= 360;
    const short = h <= 550 && w > h;
    const cover = small
      ? size(0.77 * w, 0.49 * h, 495)
      : short
        ? size(0.45 * w, 0.5 * h)
        : size(0.48 * w, 0.62 * h, 640);
    protectFields();
    const heading = document.querySelector('#reply-title');
    layouts = [
      [w * 0.5, h * (small ? 0.39 : short ? 0.38 : 0.42), cover / 500, 1],
      small
        ? [w * 0.5, h * (narrow ? 0.3 : 0.31), size((0.84 * w) / 266, (0.407 * h) / 410, 1.18), 1]
        : [left, h * 0.5, size((0.295 * w) / 266, (0.622 * h) / 410, 1.62), 1],
      small
        ? [w * 0.5, h * (narrow ? 0.253 : 0.263), size((0.704 * w) / 420, (0.316 * h) / 410, 0.95), 1]
        : [left, h * 0.5, size((0.37 * w) / 420, (0.56 * h) / 410, 1.46), 1],
      [heading.offsetLeft, heading.offsetTop, heading.offsetWidth / 490, 1],
      small
        ? [w * 0.5, h * 0.43, size((0.6 * w) / 400, (0.39 * h) / 200, 0.965), 1]
        : [w * 0.5, h * 0.44, size((0.32 * w) / 400, (0.24 * h) / 200, 1.2), 1],
    ];
    if (source >= shapes.length) {
      source = target;
      progress = 1;
    }
    layout.set(layouts[source]);
    departure.set(layout);
    wind.resize(w, h);
    sky.resize(w, h, small);
    renderer.resize(w, h, pixelRatio, layouts);
    slowFrames = samples = 0;
    prevPaint = -1;
    request();
  }
  function move(y) {
    visible = y;
    const dest = Math.round(y);
    if (first || target !== dest) {
      const instant = first || still();
      const active = progress > 0 && progress < 1;
      if (instant) source = dest;
      else if (active) source = renderer.capture() ?? target;
      else if (progress === 1) source = target;
      departure.set(layout);
      target = dest;
      progress = instant || source === target ? 1 : 0;
      duration = active ? 1.32 : 1.62;
      opening = source === 0 && target !== 0 ? 0.42 * (1 - flap) : 0;
      first = false;
      prevPaint = -1;
    }
    request();
  }
  function advance(dt, quiet) {
    if (quiet) {
      progress = 1;
      opening = 0;
    } else if (opening > 0) opening = Math.max(0, opening - dt);
    else progress = Math.min(1, progress + dt / duration);
    if (progress === 1) source = target;
    const slide = ease(progress);
    for (let k = 0; k < 4; k++) layout[k] = mix(departure[k], layouts[target][k], slide);
  }
  const copies = pages.map((page) => page.querySelector('.copy') || page);
  const arrows = pages.map((page) => page.querySelector('.next'));
  function content() {
    copies.forEach((node, i) => {
      const travel = mobile || i === 0 || i === 4;
      const inView = 1 - range(0.012, travel ? 0.138 : 0.37, Math.abs(visible - i));
      const late = travel || i === 1 || source === 0;
      const arrival = i === target ? range(late ? 0.676 : 0.47, 0.898, progress) : 0;
      const value = Math.min(inView, arrival).toFixed(3);
      if (node.style.opacity !== value) node.style.opacity = value;
      if (arrows[i] && arrows[i].style.opacity !== value) arrows[i].style.opacity = value;
    });
    // 光點在表單文字出現前讓出空間，避免轉場中途先切掉半個圖案。
    guard[3] = target === 3 ? range(guard[1] ? 0.55 : 0.32, guard[1] ? 0.676 : 0.47, progress) : 0;
  }
  function render(now) {
    frame = 0;
    const dt = lastTime ? Math.min(0.05, (now - lastTime) * 0.001) : 0;
    lastTime = now;
    const quiet = still();
    if (!quiet && dt > 0) {
      if (dt > 0.024) slowFrames++;
      if (++samples === 48) {
        if (slowFrames >= 4) renderer.easeLoad();
        samples = slowFrames = 0;
      }
    }
    seconds += dt;
    advance(dt, quiet);
    if (source === 0 || target === 0) {
      const desired = Math.max(
        lift,
        0.29 * range(0, 0.72, visible),
        target === 0 ? 1 - range(0.72, 0.98, progress) : 1 - opening / 0.42,
      );
      flap = quiet ? desired : mix(flap, desired, 1 - Math.exp(-dt * 20));
    } else flap = 1;
    if (scene !== target && progress > 0.81) {
      scene = target;
      entered = seconds;
    }
    const age = seconds - entered;
    const bow = quiet || scene !== 1 ? 0 : range(0.1, 0.77, age) * (1 - range(0.88, 1.66, age));
    const clink = quiet
      ? 1
      : scene === 2
        ? 1 - range(0.24, 0.6, age) * 0.44 + range(0.6, 1.15, age) * 0.44
        : range(0.67, 0.83, progress);
    const knob = quiet ? 1 : scene === 4 ? range(0.24, 1.16, age) : 0;
    if (quiet || prevPaint !== progress || prevVisible !== visible) {
      halo.style.transform =
        'translate3d(' +
        Math.round(layout[0] - width * 0.5) +
        'px,' +
        Math.round(layout[1] - height * 0.5) +
        'px,0)';
      prevPaint = progress;
      prevVisible = visible;
      content();
    }
    if (wind.active > 0) wind.step(dt);
    renderer.draw(
      {
        source,
        target,
        progress,
        flap,
        bow,
        clink,
        knob,
        guard,
        departure,
        still: quiet,
        time: quiet ? 0 : seconds,
      },
      layout,
      layouts,
    );
    sky.draw(dt, visible, quiet);
    if (!quiet) request();
  }
  addEventListener(
    'pointermove',
    (e) => {
      if (still() || e.pointerType === 'touch') return;
      wind.stroke(e.clientX, e.clientY, seconds);
    },
    { passive: true },
  );
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else {
      lastTime = 0;
      request();
    }
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    cancelAnimationFrame(frame);
    frame = 0;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    configure();
    resize(mobile, true);
  });
  reduced.addEventListener('change', request);
  return {
    resize,
    move,
    lift(v) {
      lift = v;
      request();
    },
  };
}
