import type { RenderWinterScene } from './winterScene';

export interface FilmGeometry {
  w: number;
  h: number;
  fw: number;
  fh: number;
  cx: number;
  cy: number;
  range: number;
  stride: number;
}

export interface PrintAtlas {
  sample: (i: number, t: number, x: number, y: number, progress: number, frozen: boolean) => HTMLCanvasElement;
  last: number[];
}

export type FilmPainter = (
  g: FilmGeometry,
  p: number,
  v: number,
  t: number,
  x: number,
  y: number,
  still: boolean,
  travel?: number,
) => void;

export function makePrints(scene: RenderWinterScene): PrintAtlas {
  const W = 1120;
  const H = 684;
  const tau = 2 * Math.PI;
  const plates = Array.from({ length: 5 }, () => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    return canvas;
  });
  const contexts = plates.map((canvas) => {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Unable to create an art print canvas context.');
    return context;
  });

  let seed = 91537;
  function random(): number {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }

  const stars = Array.from({ length: 1000 }, () => [random() * W, random() * H, random(), random()]);

  function specks(context: CanvasRenderingContext2D, n: number, t: number, strength: number): void {
    context.fillStyle = '#f7faff';
    for (let i = 0; i < n; i += 1) {
      const [x, y, z, d] = stars[i];
      context.globalAlpha = (0.12 + 0.65 * d) * strength;
      context.beginPath();
      context.arc(x, (y + t * 13 * z) % H, 0.2 + 1.5 * z * z, 0, tau);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function gradient(context: CanvasRenderingContext2D, colors: string[]): void {
    const fill = context.createLinearGradient(0, 0, 0, H);
    colors.forEach((color, index) => fill.addColorStop(index / (colors.length - 1), color));
    context.fillStyle = fill;
    context.fillRect(0, 0, W, H);
  }

  function shade(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    from: string,
    to: string,
  ): void {
    const fill = context.createRadialGradient(x, y, 0, x, y, radius);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    context.fillStyle = fill;
    context.fillRect(0, 0, W, H);
  }

  function wind(context: CanvasRenderingContext2D, t: number, hand: number): void {
    gradient(context, ['#0b1e2d', '#152e42', '#11273a', '#0b1f32']);
    shade(context, 820, 254, 530, '#30526b88', '#14304700');
    specks(context, 475, t, 0.35);
    context.globalCompositeOperation = 'lighter';
    context.lineWidth = 1.15;

    for (let j = 0; j < 149; j += 1) {
      const f = j / 148;
      const theta = f * tau;
      const offset = t * 0.5 + hand * 1.8;
      context.beginPath();

      for (let i = 0; i <= 228; i += 1) {
        const u = i / 228;
        const m = u * tau;
        const env = Math.sin(u * Math.PI);
        const x = -185 + u * 1490 + Math.sin(m * 1.6 + theta + t * 0.21) * 49;
        const y =
          350 +
          Math.cos(m * 1.35 + offset * 0.72) * 110 +
          Math.sin(theta * 0.53 + m * 1.3 + t * 0.61) * env * 141 +
          Math.cos(theta + m * 1.66 + offset) * env * 88 +
          (f - 0.5) * 100 * Math.sin(m * 2.5 + t * 0.34);
        if (!i) context.moveTo(x, y);
        else context.lineTo(x, y);
      }

      context.strokeStyle =
        f < 0.23
          ? `rgba(241,182,118,${0.12 + 0.16 * Math.sin((f / 0.23) * Math.PI)})`
          : `rgba(156,219,245,${0.115 + 0.105 * Math.cos(f * 12 + t * 0.2)})`;
      context.stroke();
    }

    context.globalCompositeOperation = 'source-over';
  }

  function code(context: CanvasRenderingContext2D, t: number): void {
    gradient(context, ['#112d36', '#102c39', '#0e2433']);
    shade(context, 878, 155, 620, '#68bbb338', '#0c223900');
    specks(context, 350, t, 0.29);

    for (let j = 0; j < 7; j += 1) {
      context.beginPath();
      context.moveTo(65, 106 + j * 56);
      context.lineTo(1055, 106 + j * 56);
      context.strokeStyle = '#87adbc2e';
      context.lineWidth = 1;
      context.stroke();
    }

    for (let j = 0; j <= 15; j += 1) {
      const x = 65 + j * 66;
      context.beginPath();
      context.moveTo(x, 106);
      context.lineTo(x, 444);
      context.stroke();
    }

    const mark = 0.5 - 0.47 * Math.cos(t * 0.91);
    for (let k = 0; k <= 12; k += 1) {
      const curveY = (x: number): number => 442 - 296 * (1 - Math.exp(-(x ** 1.45) * (1.2 + k * 0.67)));
      context.beginPath();

      for (let i = 0; i <= 230; i += 1) {
        context.lineTo(427 + (i / 230) * 628, curveY(i / 230));
      }

      context.strokeStyle = k === 8 ? '#b5eeea' : `rgba(161,209,212,${0.065 + k * 0.017})`;
      context.lineWidth = k === 8 ? 3.5 : 1.9;
      context.stroke();

      if (k !== 8) continue;

      const x = 427 + 628 * mark;
      const top = curveY(mark);
      context.save();
      context.setLineDash([6, 10]);
      context.beginPath();
      context.moveTo(x, top);
      context.lineTo(x, 444);
      context.strokeStyle = '#fff2d189';
      context.lineWidth = 2;
      context.stroke();
      context.restore();
      shade(context, x, top, 84, '#fac48358', '#fac48300');
      context.beginPath();
      context.arc(x, top, 11, 0, tau);
      context.fillStyle = '#ffd7ac';
      context.fill();
    }
  }

  function night(context: CanvasRenderingContext2D): void {
    gradient(context, ['#182e47', '#375a75', '#748da1', '#e2c8ab']);
    specks(context, 920, 0, 0.82);
    shade(context, 772, 166, 131, '#ffddae52', '#f9e6be00');
    context.fillStyle = '#fff1c8';
    context.beginPath();
    context.arc(772, 166, 28, 0, tau);
    context.fill();

    const ridgeColors = ['#627f90', '#4c6b81', '#385671', '#29465f', '#21394d', '#132b40'];
    for (let j = 0; j < 6; j += 1) {
      const base = 403 + j * 50;
      context.fillStyle = ridgeColors[j];
      context.beginPath();
      context.moveTo(0, H);

      for (let x = 0; x <= W; x += 2) {
        const y =
          base +
          Math.sin(x * 0.006 + 2 * j) * 53 +
          Math.sin(x * 0.014 + j * 4) * 16 +
          Math.sin(x * 0.032 + j) * 6 +
          random() * 5;
        context.lineTo(x, y);
      }

      context.lineTo(W, H);
      context.fill();
    }

    const points: Array<[number, number]> = [
      [164, 185],
      [244, 149],
      [304, 196],
      [389, 130],
      [460, 143],
    ];
    context.beginPath();
    for (const point of points) context.lineTo(...point);
    context.strokeStyle = '#d6eaff73';
    context.lineWidth = 1.1;
    context.stroke();

    for (const [x, y] of points) {
      shade(context, x, y, 30, '#fff9db59', '#fff5bb00');
      context.beginPath();
      context.moveTo(x - 6, y);
      context.lineTo(x + 6, y);
      context.moveTo(x, y - 6);
      context.lineTo(x, y + 6);
      context.strokeStyle = '#fff5de';
      context.lineWidth = 1.9;
      context.stroke();
    }
  }

  function shot(context: CanvasRenderingContext2D, ms: number, focus: number, x: number, y: number): void {
    context.save();
    const k = (H / W) / (9 / 16);
    context.translate((1 - k) * W * 0.5, 0);
    context.scale(k, 1);
    scene(context, ms, 0, focus, x, y);
    context.restore();
  }

  shot(contexts[0], 1450, 0, 0, 0);
  night(contexts[4]);
  const last = Array<number>(5).fill(-1);

  function sample(i: number, t: number, x: number, y: number, progress: number, frozen: boolean): HTMLCanvasElement {
    const index = ((i % 5) + 5) % 5;
    const canvas = plates[index];
    const context = contexts[index];
    const k = frozen ? 0 : Math.floor(t * (index === 2 ? 28 : 22));
    if (last[index] === k || index === 4) return canvas;

    const seconds = frozen ? 1.64 : t;
    if (index === 0) code(context, seconds);
    if (index === 1) shot(context, ((seconds + 30 + progress * 1.5) % 6) * 1000, 1, x, y);
    if (index === 2) wind(context, seconds + progress * 2, x);
    if (index === 3) {
      shot(context, (seconds * 1000) % 6000, 2, x, y);
      const fill = context.createLinearGradient(0, 0, 0, H);
      fill.addColorStop(0, '#133257c4');
      fill.addColorStop(0.54, '#1d436a57');
      fill.addColorStop(1, '#264058af');
      context.fillStyle = fill;
      context.fillRect(0, 0, W, H);
      shade(context, 534, 356, 132, '#ffd69a82', '#ffd09200');
      shade(context, 534, 356, 29, '#fff5b8', '#fff6c000');
      specks(context, 85, seconds, 0.72);
    }

    last[index] = k;
    return canvas;
  }

  return { sample, last };
}

export function createFilm(canvas: HTMLCanvasElement, prints: PrintAtlas): FilmPainter {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
    depth: false,
  });

  if (!gl) return fallbackFilm(canvas, prints);
  const webgl = gl;

  function shader(type: number, source: string): WebGLShader {
    const result = webgl.createShader(type);
    if (!result) throw new Error('Unable to create the film shader.');
    webgl.shaderSource(result, source);
    webgl.compileShader(result);
    if (!webgl.getShaderParameter(result, webgl.COMPILE_STATUS)) {
      const message = webgl.getShaderInfoLog(result) ?? 'Unknown WebGL shader compilation error.';
      webgl.deleteShader(result);
      throw new Error(message);
    }
    return result;
  }

  const program = webgl.createProgram();
  if (!program) throw new Error('Unable to create the film WebGL program.');

  webgl.attachShader(
    program,
    shader(
      webgl.VERTEX_SHADER,
      `
   attribute vec2 point;varying vec2 p;uniform vec2 viewport,center,extent;
   void main(){vec2 px=(point*vec2(.5,-.5)+.5)*viewport;p=(px-center)/extent;
     gl_Position=vec4(point,0.,1.);}`,
    ),
  );
  webgl.attachShader(
    program,
    shader(
      webgl.FRAGMENT_SHADER,
      `
   precision highp float;varying vec2 p;uniform sampler2D plate;
   uniform float slot,speed,still;
   void main(){
     float v=speed, y=p.y, x=p.x;
     float lens=(1.-still);
     float radial=dot(vec2(x,y*.68),vec2(x,y*.68));
     float yy=y*(1.+lens*(.113*y*y+.092*x*x-.04));
     float xx=x*(1.+lens*(.117*y*y+.055*x*x-.022));
     yy+=v*(.42*x*x-.042+.064*cos(3.*y));
     xx+=v*.068*sin(2.55*y);
     vec2 uv=vec2(xx,yy-slot*1.165)+.5;
     if(uv.x<.0||uv.y<.0||uv.x>1.||uv.y>1.)discard;
     float side=clamp(.8*y*y,0.,1.)*lens;
     float split=.009*abs(v)*(.22+radial)+.001*side;
     vec3 color=texture2D(plate,uv).rgb;
     if(split>.0004){
       color.r=texture2D(plate,uv+vec2(split,0.)).r;
       color.b=texture2D(plate,uv-vec2(split,0.)).b;
     }
     if(side>.18||abs(v)>.1){
       float pass=.0025*side+.008*abs(v)*radial;
       vec2 d=vec2(.4,1.)*pass;
       color=color*.42+.145*(texture2D(plate,uv+d).rgb+texture2D(plate,uv-d).rgb+
          texture2D(plate,uv+d.yx).rgb+texture2D(plate,uv-d.yx).rgb);
     }
     color*=1.-.17*side;
     float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
     gl_FragColor=vec4(color,smoothstep(0.,.0019,edge)*(1.-.20*side));
   }`,
    ),
  );
  webgl.linkProgram(program);

  if (!webgl.getProgramParameter(program, webgl.LINK_STATUS)) {
    throw new Error(webgl.getProgramInfoLog(program) ?? 'Unable to link the film WebGL program.');
  }

  webgl.useProgram(program);
  const buffer = webgl.createBuffer();
  if (!buffer) throw new Error('Unable to create the film vertex buffer.');
  webgl.bindBuffer(webgl.ARRAY_BUFFER, buffer);
  webgl.bufferData(webgl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), webgl.STATIC_DRAW);

  const attribute = webgl.getAttribLocation(program, 'point');
  webgl.vertexAttribPointer(attribute, 2, webgl.FLOAT, false, 0, 0);
  webgl.enableVertexAttribArray(attribute);

  const uniforms = {
    viewport: webgl.getUniformLocation(program, 'viewport'),
    extent: webgl.getUniformLocation(program, 'extent'),
    center: webgl.getUniformLocation(program, 'center'),
    slot: webgl.getUniformLocation(program, 'slot'),
    speed: webgl.getUniformLocation(program, 'speed'),
    still: webgl.getUniformLocation(program, 'still'),
  };

  const frames = Array.from({ length: 5 }, () => {
    const texture = webgl.createTexture();
    if (!texture) throw new Error('Unable to create a film texture.');
    webgl.bindTexture(webgl.TEXTURE_2D, texture);
    webgl.texParameteri(webgl.TEXTURE_2D, webgl.TEXTURE_MIN_FILTER, webgl.LINEAR);
    webgl.texParameteri(webgl.TEXTURE_2D, webgl.TEXTURE_MAG_FILTER, webgl.LINEAR);
    webgl.texParameteri(webgl.TEXTURE_2D, webgl.TEXTURE_WRAP_S, webgl.CLAMP_TO_EDGE);
    webgl.texParameteri(webgl.TEXTURE_2D, webgl.TEXTURE_WRAP_T, webgl.CLAMP_TO_EDGE);
    return { tex: texture, stamp: null as number | null };
  });

  webgl.clearColor(0, 0, 0, 0);

  return (g, p, v, t, x, y, still, travel = 0): void => {
    webgl.viewport(0, 0, canvas.width, canvas.height);
    webgl.clear(webgl.COLOR_BUFFER_BIT);
    webgl.uniform2f(uniforms.viewport, g.w, g.h);
    webgl.uniform2f(uniforms.center, g.cx, g.cy);
    webgl.uniform2f(uniforms.extent, g.fw, g.fh);
    webgl.uniform1f(uniforms.speed, v);
    webgl.uniform1f(uniforms.still, still ? 1 : 0);

    const base = Math.round(p);
    for (let n = base - 2; n <= base + 2; n += 1) {
      if (Math.abs(n - p) > g.range) continue;
      const index = ((n % 5) + 5) % 5;
      const frame = frames[index];
      const source = prints.sample(index, t, x, y, travel, still);
      webgl.bindTexture(webgl.TEXTURE_2D, frame.tex);

      if (frame.stamp !== prints.last[index]) {
        webgl.texImage2D(webgl.TEXTURE_2D, 0, webgl.RGBA, webgl.RGBA, webgl.UNSIGNED_BYTE, source);
        frame.stamp = prints.last[index];
      }

      webgl.uniform1f(uniforms.slot, n - p);
      webgl.drawArrays(webgl.TRIANGLE_STRIP, 0, 4);
    }
  };
}

export function fallbackFilm(canvas: HTMLCanvasElement, prints: PrintAtlas): FilmPainter {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the fallback film canvas context.');
  const brush = context;

  return (g, p, v, t, x, y, still, travel = 0): void => {
    brush.setTransform(canvas.width / g.w, 0, 0, canvas.height / g.h, 0, 0);
    brush.clearRect(0, 0, g.w, g.h);
    const base = Math.round(p);

    for (let n = base - 2; n <= base + 2; n += 1) {
      if (Math.abs(n - p) > g.range) continue;
      const source = prints.sample(((n % 5) + 5) % 5, t, x, y, travel, still);

      for (let j = 0; j < 171; j += 1) {
        const z = (n - p) * 1.165 + j / 171 - 0.5;
        const warp = still ? 0 : Math.min(0.3, 0.074 * z * z);
        const width = g.fw * (1 - warp);
        brush.drawImage(
          source,
          0,
          4 * j,
          source.width,
          4,
          g.cx - width * 0.5 + Math.sin(z * 2.55) * width * 0.05 * v,
          g.cy + g.fh * z * (1 - warp * 0.5),
          width,
          g.fh / 171 + 1,
        );
      }
    }
  };
}
