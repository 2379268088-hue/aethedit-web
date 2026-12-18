export type RenderWinterScene = (
  ctx: CanvasRenderingContext2D,
  ms: number,
  version?: number,
  crop?: number,
  mx?: number,
  my?: number,
) => void;

const WINTER_SOURCES = [
  '/assets/03-lake.webp',
  '/assets/02-figure-bank.webp',
  '/assets/01-reeds-frost.webp',
];

let winterScenePromise: Promise<RenderWinterScene> | null = null;

export function createWinterScene(sources: string[]): Promise<RenderWinterScene> {
  const W = 1920;
  const H = 1080;
  const tau = 2 * Math.PI;

  return Promise.all(
    sources.map(async (src): Promise<HTMLImageElement> => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img;
    }),
  ).then((layers): RenderWinterScene => {
    const sat = (x: number): number => Math.min(1, Math.max(0, x));
    const ease = (x: number): number => {
      const value = sat(x);
      return value * value * (3 - 2 * value);
    };
    const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

    let seed = 3102;
    const random = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    const flakes = Array.from({ length: 82 }, (_, i) => ({
      x: random() * W,
      y: random() * H,
      age: random(),
      angle: random() * tau,
      depth: i % 10 === 0 ? 1.6 + random() : 0.45 + random() * 0.7,
      light: 0.48 + random() * 0.5,
    }));

    const noiseMap = Float32Array.from({ length: 65536 }, () => random() - 0.5);

    function noise(x: number, y: number): number {
      const a = Math.floor(x);
      const b = Math.floor(y);
      const left = a & 255;
      const right = (a + 1) & 255;
      const top = (b & 255) * 256;
      const bot = ((b + 1) & 255) * 256;
      const u = ease(x - a);
      const v = ease(y - b);

      return lerp(
        lerp(noiseMap[top + left], noiseMap[top + right], u),
        lerp(noiseMap[bot + left], noiseMap[bot + right], u),
        v,
      );
    }

    const vapor = document.createElement('canvas');
    vapor.width = 148;
    vapor.height = 106;
    const brush = vapor.getContext('2d');

    if (!brush) {
      throw new Error('Unable to create the winter vapor canvas context.');
    }
    const vaporBrush = brush;

    const mist = vaporBrush.createImageData(vapor.width, vapor.height);

    function breath(ctx: CanvasRenderingContext2D, seconds: number): void {
      const t = seconds - 0.26;
      if (t <= 0 || t >= 4.04) return;

      const knots: number[][] = [];
      for (let j = 0; j < 13; j += 1) {
        const f = j / 12;
        const age = t - f * 1.15;
        if (age <= 0 || age >= 2.88) continue;

        const rise = age * 5.8 + age * age * 4;
        const spread = 1 - Math.exp(-age * 1.75);
        const x = 112 - 64 * spread + age * age * 3.6 + Math.sin(6.4 * f + age * 3) * 5 * spread;
        const y = 70 - rise - spread * 4 * Math.cos(f * 9 + age * 2.2);
        const weight =
          Math.sin((Math.PI * (f + 0.08)) / 1.16) ** 0.7 *
          ease(age / 0.16) *
          ease((2.88 - age) / 1.9);
        knots.push([x, y, 1 / (4 + 10 * age) ** 2, 1 / (3 + 7.2 * age) ** 2, weight]);
      }

      if (knots.length === 0) return;

      const pixels = mist.data;
      for (let y = 0, k = 0; y < vapor.height; y += 1) {
        for (let x = 0; x < vapor.width; x += 1, k += 4) {
          const u = x + t * 8;
          const v = y + t * 12;
          const broad = noise(u * 0.065, v * 0.068);
          const fine = noise(u * 0.14 + 31, v * 0.14);
          const grain = noise(u * 0.34, v * 0.34 + 58);
          const curl = noise(0.055 * u + 41, 0.078 * v - t * 0.4);
          const dx = x + 7 * broad + 2 * fine;
          const dy = y + 7.8 * curl + 3.5 * fine + 1.2 * grain;
          let rho = 0;

          for (let j = 0; j < knots.length; j += 1) {
            const knot = knots[j];
            const r2 = (dx - knot[0]) ** 2 * knot[2] + (dy - knot[1]) ** 2 * knot[3];
            if (r2 < 5.5) rho += Math.exp(-r2) * knot[4];
          }

          const density = rho * (0.75 + 0.72 * broad + 0.62 * fine + 0.32 * grain);
          pixels[k] = 249;
          pixels[k + 1] = 251;
          pixels[k + 2] = 248;
          pixels[k + 3] = 235 * (1 - Math.exp(-density * 0.265)) * ease(x / 18) * ease(y / 16);
        }
      }

      vaporBrush.putImageData(mist, 0, 0);
      ctx.drawImage(vapor, 1256, 552);
    }

    function snow(ctx: CanvasRenderingContext2D, f: number, mx: number, my: number): void {
      for (const flake of flakes) {
        const u = (flake.age + f) % 1;
        const alpha = ease(Math.min(u, 1 - u) * 4.6);
        const depth = flake.depth;
        const x =
          flake.x +
          depth * (48 * (u - 0.5) + 7 * Math.sin(tau * u + flake.angle) + 6 * mx);
        const y =
          flake.y +
          depth * (84 * (u - 0.5) + 2 * Math.cos(tau * u + flake.angle) + 3 * my);
        const near = depth > 1.4;
        const radius = near ? depth * 4 : 1.2 + depth;
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, '#fffef6');
        gradient.addColorStop(near ? 0.32 : 0.48, near ? '#eefcffaa' : '#eefcfff0');
        gradient.addColorStop(1, '#f0feff00');
        ctx.globalAlpha = alpha * flake.light * (near ? 0.54 : 1) * (flake.x < 910 ? 0.56 : 1);
        ctx.fillStyle = gradient;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
      ctx.globalAlpha = 1;
    }

    const crops: ReadonlyArray<readonly [number, number, number, number]> = [
      [0, 0, 1920, 1080],
      [1088, 389, 640, 360],
      [594, 465, 576, 324],
    ];

    return (ctx, ms, version = 0, crop = 0, mx = 0, my = 0): void => {
      const f = (ms % 6000) / 6000;
      const [x, y, w, h] = crops[crop] ?? crops[0];

      ctx.save();
      ctx.scale(ctx.canvas.width / w, ctx.canvas.height / h);
      ctx.translate(-x, -y);
      ctx.translate(-12, -6.75);
      ctx.scale(1.0125, 1.0125);
      ctx.drawImage(layers[3 * version], -4 * mx, -2 * my);
      if (version === 0) breath(ctx, f * 6);
      ctx.drawImage(layers[3 * version + 1], 0, 0);
      ctx.drawImage(layers[3 * version + 2], 9 * mx, 4.5 * my);
      snow(ctx, f, mx, my);
      ctx.restore();
    };
  });
}

export function getWinterScene(): Promise<RenderWinterScene> {
  winterScenePromise ??= createWinterScene(WINTER_SOURCES);
  return winterScenePromise;
}
