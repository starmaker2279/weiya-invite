// 位置以視窗比例表示。星塵另存沿帶的位置、分支與離開中心線的距離。
function seeds(w, h, mobile) {
  let seed = 157128;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  const density = Math.min(1, (w * h) / 1250000) * 0.79 + 0.28;
  const points = [];
  for (let i = 0; i < density * 1250; i++) {
    const x = rand(),
      y = rand(),
      v = rand() ** 4;
    points.push(x, y, 0, 0.7 + 1.58 * v, 0, rand(), 0.12 + rand() * 0.37 + 0.24 * v, rand());
  }
  const stars = [
    [0.088, 0.36],
    [0.171, 0.81],
    [0.293, 0.16],
    [0.819, 0.208],
    [0.88, 0.703],
    [0.75, 0.86],
    [0.612, 0.104],
    [0.381, 0.835],
    [0.197, 0.525],
    [0.734, 0.424],
  ];
  for (const [x, y] of stars) {
    points.push(x, y, 0, -(mobile ? 9 : 14) * (0.8 + rand()), 0, 1, 0.56 + rand() * 0.38, rand());
  }
  // 同方向的光點排在一起，讓同一批頂點共用分支。
  const count = Math.ceil(density * 10900);
  for (let i = 0; i < count; i++) {
    const side = i < count * 0.44 ? -1 : 1;
    const u = rand(),
      z = rand();
    const lane = rand() < 0.73 ? Math.floor(rand() * 7) / 7 : z;
    const distance = (0.0025 + 0.084 * rand() ** 4) * (rand() + rand() + rand() - 1.5);
    const v = rand() ** 5;
    const size = (0.78 + v * 1.08) * (mobile ? 0.85 : 1);
    const light = (0.32 + v * 0.65) * (0.5 + z * 0.5);
    points.push(u, lane, side, size, distance, rand() * 0.86, light, rand());
  }
  return new Float32Array(points);
}

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 point;
layout(location=1) in vec4 detail;
uniform vec2 screen;
uniform vec4 curve;
uniform float time, scroll, ratio;
out vec4 ink;
out float diameter;

// 左下與右側有各自的弧度、流速和起伏。兩端分別在畫面外與透明處銜接。
vec2 ribbon(inout float light) {
  bool left=point.z<0.;
  float depth=detail.w;
  float rate=left ? .012 : .0086;
  float u=fract(point.x-time*rate*(.68+.85*depth)-.01*scroll)*(left ? .76 : .94);
  if(u<.063 || (left && u>.72)) return vec2(-1.);
  float lane=point.y+(.5-point.y)*.28*sin(8.*u+time*.153+point.z);
  float y;
  if(left){
    y=.742+.49*u-curve.x*sin(5.*u+lane*1.34+curve.y)+.032*lane;
    y+=.046*sin(7.3*u-.209*time+.54*lane)+.016*sin(13.*u+.167*time+1.7*lane-1.);
  }else{
    y=.242+.48*u+curve.z*sin(5.49*u-lane*.96+curve.w)-.019*lane;
    y+=.043*sin(7.*u+.206*time-1.3+.54*lane)+.016*sin(13.*u+.146*time-1.3*lane+2.6);
  }
  float swell=sin(11.*u+time*(left ? .326 : .281)+lane*1.8);
  y+=detail.x*(1.+.32*swell)+.003*sin(depth*31.+time*.49+u*8.);
  y-=scroll*(.009+.005*depth);
  light*=(1.-smoothstep(.13,left ? .75 : .93,u))*(.77+.19*swell+.16*sin(depth*227.+time*(.36+.43*depth)));
  float x=.71*u-.047;
  return vec2(left?x:1.-x,y);
}

// 各顆星的移動週期不同。完全淡出後才換起點和方向，近處位移較大。
vec2 star(inout float light) {
  float seed=detail.w;
  float depth=fract(seed*37.1);
  float span=18.+22.*seed;
  float life=time/span+fract(seed*23.7);
  float age=fract(life), cycle=floor(life);
  float angle=seed*87.7+cycle*2.4;
  vec2 home=fract(point.xy+cycle*vec2(.37+.19*depth,.61+.17*seed));
  vec2 dir=vec2(cos(angle),.83*sin(angle)-.34);
  vec2 drift=(age-.50)*span*(2.3+3.8*depth)*dir;
  drift+=vec2(8.*sin(5.7*age+angle),7.*cos(5.4*age+angle));
  drift.y-=scroll*(5.+13.*depth);
  light*=smoothstep(0.,.15,age)*(1.-smoothstep(.82,1.,age));
  light*=.72+.23*sin(time*(.5+.47*depth)+angle)+.12*sin(.37*time+angle*3.);
  vec2 margin=vec2(16.)/screen;
  return fract((home+drift/screen+margin)/(1.+2.*margin))*(1.+2.*margin)-margin;
}
void main(){
  float light=detail.z;
  vec2 p=point.z==0.?star(light):ribbon(light);
  float heat=detail.y;
  bool flare=point.w<0.;
  vec3 hue=flare?vec3(1.,.887,.702):vec3(1.,.49+.36*heat,.105+.54*heat);
  float strength=point.z==0. ? 1. : .88;
  ink=vec4(hue,light*strength);
  diameter=point.w*ratio;
  gl_PointSize=ceil(abs(diameter)+1.);
  gl_Position=vec4((p*2.-1.)*vec2(1.,-1.),0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec4 ink;
in float diameter;
uniform float ratio;
out vec4 color;
void main(){
  vec2 p=abs(gl_PointCoord-.5)*ceil(abs(diameter)+1.);
  float a;
  if(diameter<0.){
    float reach=max(0.,1.-2.*max(p.x,p.y)/abs(diameter));
    a=reach*reach*clamp(.56+.46*ratio-min(p.x,p.y),0.,1.);
    a+=max(0.,1.-length(p));
  }else{
    a=clamp(.44*diameter+.48-length(p),0.,min(1.,.78*diameter));
  }
  float alpha=min(1.,a)*ink.a;
  color=vec4(ink.rgb*alpha,alpha);
}`;

// 只在視窗尺寸改變時重建頂點緩衝區。每次繪製只更新時間、捲動位置和兩條曲線的參數。
function moving(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(
      gl
        .getAttachedShaders(program)
        .map((s) => gl.getShaderInfoLog(s))
        .join(' ') + gl.getProgramInfoLog(program),
    );
  }
  gl.useProgram(program);
  const screen = gl.getUniformLocation(program, 'screen');
  const ratio = gl.getUniformLocation(program, 'ratio');
  const curve = gl.getUniformLocation(program, 'curve');
  const time = gl.getUniformLocation(program, 'time');
  const scroll = gl.getUniformLocation(program, 'scroll');
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, 16 * i);
  }
  let count;
  return {
    resize(w, h, data) {
      const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1024000 / (w * h)));
      gl.canvas.width = Math.round(w * scale);
      gl.canvas.height = Math.round(h * scale);
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.uniform2f(screen, w, h);
      gl.uniform1f(ratio, Math.max(0.55, scale));
      count = data.length / 8;
    },
    draw(t, y) {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(
        curve,
        0.176 + 0.015 * Math.sin(0.117 * t),
        0.29 * Math.sin(0.143 * t - 0.3),
        0.147 + 0.014 * Math.sin(0.161 * t + 0.6),
        0.26 * Math.sin(0.127 * t + 0.4),
      );
      gl.uniform1f(time, t);
      gl.uniform1f(scroll, y);
      gl.drawArrays(gl.POINTS, 0, count);
    },
  };
}

// 未啟用 WebGL 時，沿用同一組星點，只在尺寸改變時畫一次。
function still(canvas) {
  const ctx = canvas.getContext('2d');
  return {
    resize(w, h, data) {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      ctx.scale(ratio, ratio);
      const colors = ['#ff8622', '#ff9b42', '#ffb05c', '#ffca86', '#ffdcaf'];
      for (let i = 0; i < data.length; i += 8) {
        const [u, lane, side, d, offset, heat, alpha] = data.subarray(i, i + 7);
        let x = u,
          y = lane;
        if (side) {
          x = u * 0.71 - 0.047;
          if (side < 0) y = 0.742 + 0.49 * u - 0.176 * Math.sin(5 * u + 1.34 * lane) + 0.032 * lane + offset;
          else {
            x = 1 - x;
            y = 0.242 + 0.48 * u + 0.147 * Math.sin(5.49 * u - 0.96 * lane) - 0.019 * lane + offset;
          }
        }
        x *= w;
        y *= h;
        ctx.globalAlpha = alpha * (side ? 0.56 * Math.max(0, 1 - u) : 0.65);
        ctx.fillStyle = colors[Math.floor(heat * 4.99)];
        if (d > 0) ctx.fillRect(x, y, 0.8 * d, 0.8 * d);
        else {
          for (let j = 0; j < -d * 0.5; j++) {
            ctx.globalAlpha = alpha * (1 + (2 * j) / d) ** 2;
            ctx.fillRect(x - j, y, 1, 1);
            ctx.fillRect(x + j, y, 1, 1);
            ctx.fillRect(x, y + j, 1, 1);
            ctx.fillRect(x, y - j, 1, 1);
          }
        }
      }
    },
    draw() {},
  };
}

export function skyLayer(art, staticOnly) {
  let canvas = document.createElement('canvas');
  let renderer, width, height, mobile;
  let time = 0,
    scroll = 0,
    lastDraw = 0,
    busyUntil = 0,
    dirty = true;
  let gl =
    !staticOnly &&
    canvas.getContext('webgl2', { alpha: true, depth: false, stencil: false, antialias: false });
  if (gl) {
    try {
      renderer = moving(gl);
      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
      canvas.addEventListener('webglcontextrestored', () => {
        renderer = moving(gl);
        resize(width, height, mobile);
        renderer.draw(time, scroll);
      });
    } catch (error) {
      console.warn('改用靜態星空', error);
      gl = null;
      canvas = document.createElement('canvas');
    }
  }
  if (!renderer) renderer = still(canvas);
  canvas.className = 'sky';
  art.before(canvas);
  function resize(w, h, small) {
    width = w;
    height = h;
    mobile = small;
    renderer.resize(w, h, seeds(w, h, small));
    dirty = true;
  }
  return {
    resize,
    draw(dt, position, quiet) {
      if ((quiet && !dirty) || (gl && gl.isContextLost())) return;
      if (!quiet) {
        time += dt;
        scroll += (position - scroll) * (1 - Math.exp(-2.45 * dt));
      }
      // 共用主圖的時鐘。忙碌時先降低遠景更新頻率，仍沿用實際經過的時間。
      if (dt > 0.024) busyUntil = time + 1.5;
      const interval = time < busyUntil ? 1 / 15 : 1 / 30;
      if (!dirty && time - lastDraw < interval - 0.00025) return;
      lastDraw = time;
      dirty = false;
      renderer.draw(time, scroll);
    },
  };
}
