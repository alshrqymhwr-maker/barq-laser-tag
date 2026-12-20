// Hit detection: the opponent wears / holds something with a clear colour (team red or blue,
// or any colour you calibrate). A shot hits when enough pixels under the crosshair match it.

export function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx ? d / mx : 0, mx];
}

export const PRESETS = {
  red: { h: 352, s: 0.7, v: 0.65, name: 'red' },
  blue: { h: 215, s: 0.7, v: 0.6, name: 'blue' },
};

export class Detector {
  constructor() {
    this.target = { ...PRESETS.red };
    this.tol = { h: 20, s: 0.3, v: 0.45 };
    this.minRatio = 0.2;
    this.lastRatio = 0;
  }
  setPreset(name) { this.target = { ...PRESETS[name] }; }
  match(h, s, v) {
    const t = this.target;
    let dh = Math.abs(h - t.h);
    dh = Math.min(dh, 360 - dh);
    return dh <= this.tol.h && s >= Math.max(0.28, t.s - this.tol.s) && v >= 0.14 && Math.abs(v - t.v) <= this.tol.v;
  }
  /** fraction of matching pixels in an RGBA buffer */
  analyze(data) {
    if (!data) return 0;
    let m = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [h, s, v] = rgb2hsv(data[i], data[i + 1], data[i + 2]);
      n++;
      if (this.match(h, s, v)) m++;
    }
    this.lastRatio = n ? m / n : 0;
    return this.lastRatio;
  }
  isOnTarget(data) { return this.analyze(data) >= this.minRatio; }
  /** learn the colour under the crosshair; returns false if the area has no strong colour */
  calibrate(data) {
    if (!data) return false;
    let sx = 0, sy = 0, ss = 0, sv = 0, w = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [h, s, v] = rgb2hsv(data[i], data[i + 1], data[i + 2]);
      n++;
      if (s < 0.3 || v < 0.15) continue;
      const a = (h * Math.PI) / 180;
      sx += Math.cos(a) * s; sy += Math.sin(a) * s; ss += s; sv += v; w++;
    }
    if (w < n * 0.25) return false;
    let h = (Math.atan2(sy, sx) * 180) / Math.PI;
    if (h < 0) h += 360;
    this.target = { h, s: ss / w, v: sv / w, name: 'custom' };
    return true;
  }
  /** average colour for the on-screen swatch */
  static average(data) {
    if (!data) return '#333';
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    return `rgb(${(r / n) | 0},${(g / n) | 0},${(b / n) | 0})`;
  }
}

/** Reads the square under the crosshair from the <video> (which is drawn with object-fit: cover). */
export class VideoSampler {
  constructor(video, size = 40) {
    this.video = video;
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
  }
  sample(frac = 0.14) {
    const v = this.video;
    if (!v || !v.videoWidth || v.readyState < 2) return null;
    const r = v.getBoundingClientRect();
    const scale = Math.max(r.width / v.videoWidth, r.height / v.videoHeight);
    const side = (frac * Math.min(r.width, r.height)) / scale;
    const sx = v.videoWidth / 2 - side / 2, sy = v.videoHeight / 2 - side / 2;
    this.ctx.drawImage(v, sx, sy, side, side, 0, 0, this.size, this.size);
    return this.ctx.getImageData(0, 0, this.size, this.size).data;
  }
}
