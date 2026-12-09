import { colorChannels } from './reading-moods.js?v=4';

const barCount = 25;
const stageBarCount = 73;
const edgeCount = 48;
const particleLimit = 48;
const turn = Math.PI * 2;
const desktopCore = 0.77;
const mobileCore = 0.61;
const tailStrength = 0.19;
const rgb = (color, alpha = 1) => `rgba(${color.map(Math.round).join(',')},${alpha})`;

export class ReadingWaveform {
  constructor(canvas, motion) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.motion = motion;
    this.compact = matchMedia('(max-width: 720px)');
    this.bands = new Float32Array(barCount);
    this.reset();
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(canvas);
  }

  reset() {
    this.stopIdle();
    this.bands.fill(0);
    this.particles = [];
    this.phase = 0;
    this.level = 0;
    this.emphasis = 0;
    this.targetEmphasis = 0;
    this.flow = 0.82;
    this.texture = 0.24;
    this.drift = 0.58;
    this.sparks = 0.55;
    this.burstWait = 0;
    this.emission = 0;
    this.colors = null;
  }

  setPalette(palette) {
    this.palette = palette;
    this.targetColors = palette.colors.map(colorChannels);
    if (!this.colors || this.motion.matches) this.colors = this.targetColors.map(color => [...color]);
  }

  setEmphasis(amount) {
    this.targetEmphasis = amount;
  }

  startIdle() {
    if (this.idleFrame || this.motion.matches || !this.context) return;
    let last = performance.now();
    const frame = time => {
      this.idleFrame = requestAnimationFrame(frame);
      if (time - last < 32) return;
      this.update(null, 0, Math.min(100, time - last));
      last = time;
    };
    this.idleFrame = requestAnimationFrame(frame);
  }

  stopIdle() {
    cancelAnimationFrame(this.idleFrame);
    this.idleFrame = undefined;
  }

  update(spectrum, level, elapsed, binHz) {
    if (this.motion.matches || !this.context || !this.palette) return;
    const rise = level - this.level;
    this.level = level;
    const paletteMix = 1 - Math.exp(-elapsed / 570);
    this.emphasis += (this.targetEmphasis - this.emphasis) * paletteMix;
    for (const key of ['flow', 'texture', 'drift', 'sparks']) {
      this[key] += (this.palette[key] - this[key]) * paletteMix;
    }
    for (let i = 0; i < this.colors.length; i++) {
      for (let j = 0; j < 3; j++) {
        this.colors[i][j] += (this.targetColors[i][j] - this.colors[i][j]) * paletteMix;
      }
    }
    this.phase = (this.phase + elapsed * (0.00048 + level * 0.00175) * this.flow) % turn;
    for (let i = 0; i < barCount; i++) {
      let energy = 0;
      if (spectrum && level > 0.004) {
        const low = Math.max(1, Math.floor(85 * 74 ** (i / barCount) / binHz));
        const high = Math.min(spectrum.length, Math.max(low + 1, Math.floor(85 * 74 ** ((i + 1) / barCount) / binHz)));
        for (let bin = low; bin < high; bin++) energy = Math.max(energy, spectrum[bin] / 255);
      }
      const target = energy ** 1.6 * Math.min(1, level * 1.45);
      const smoothing = 1 - Math.exp(-elapsed / (target > this.bands[i] ? 72 : 245));
      this.bands[i] += (target - this.bands[i]) * smoothing;
    }
    this.updateParticles(elapsed, rise);
    this.draw();
  }

  edge(angle, phase, level, lobe = 0) {
    const bass = level ? this.bands[2] + this.bands[5] : 0;
    const presence = level ? this.bands[10] + this.bands[16] : 0;
    const contour = 1 + (0.1 + bass * 0.12) * Math.cos(angle * 3 + phase + lobe) +
      (0.07 + presence * (0.08 + this.texture * 0.12)) * Math.sin(angle * 2 - phase * 2 + lobe) +
      0.045 * Math.cos(angle * 5 + phase * 3);
    const compact = this.compact.matches;
    const center = compact ? mobileCore : desktopCore;
    const expansion = this.motion.matches ? 0 : this.emphasis;
    return [
      center + lobe * 0.043 + Math.cos(angle) * (compact ? 0.24 + level * 0.052 : 0.152 + level * 0.04) *
        (1 + expansion * 0.15) * contour,
      0.5 - lobe * 0.075 + Math.sin(angle) * (0.27 + level * 0.055) * (1 + expansion * 0.12) * contour
    ];
  }

  updateParticles(elapsed, rise) {
    const seconds = elapsed / 1000;
    this.burstWait = Math.max(0, this.burstWait - elapsed);
    const burst = this.level > 0.25 && rise > 0.049 && this.burstWait === 0;
    if (burst) this.burstWait = 310;
    this.emission += seconds * this.sparks * (0.18 + this.level * (17 + this.emphasis * 6));
    const count = Math.min(particleLimit - this.particles.length, Math.floor(this.emission) + (burst ? 4 : 0));
    this.emission %= 1;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * turn;
      const [x, y] = this.edge(angle, this.phase, this.level, i % 2 ? 0.5 : -0.5);
      const life = 1.7 + Math.random() * 2;
      const speed = 0.035 + this.level * (burst ? 0.17 : 0.105);
      this.particles.push({
        x, y, angle, life, remaining: life,
        dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed,
        size: 0.65 + Math.random() * (1 + this.level),
        hue: i % 2, energy: this.level
      });
    }
    for (const particle of this.particles) {
      particle.remaining -= seconds;
      particle.angle += seconds * (0.55 + this.level * 1.6) * this.drift;
      const drag = Math.exp(-seconds * (0.79 - this.level * 0.31));
      particle.dx *= drag;
      particle.dy *= drag;
      particle.x += seconds * (particle.dx - Math.sin(particle.angle) * 0.027 * this.drift);
      particle.y += seconds * (particle.dy + Math.cos(particle.angle) * 0.034 * this.drift);
    }
    this.particles = this.particles.filter(particle => particle.remaining > 0);
  }

  paintLobe(ctx, width, height, phase, level, lobe, base, accent) {
    const [startX, startY] = this.edge(0, phase, level, lobe);
    const [endX, endY] = this.edge((edgeCount - 1) * turn / edgeCount, phase, level, lobe);
    ctx.beginPath();
    ctx.moveTo((startX + endX) * width / 2, (startY + endY) * height / 2);
    let x = startX;
    let y = startY;
    for (let i = 1; i <= edgeCount; i++) {
      const [nextX, nextY] = this.edge(i * turn / edgeCount, phase, level, lobe);
      ctx.quadraticCurveTo(x * width, y * height, (x + nextX) * width / 2, (y + nextY) * height / 2);
      x = nextX;
      y = nextY;
    }
    ctx.closePath();
    const center = this.compact.matches ? mobileCore : desktopCore;
    const wash = ctx.createLinearGradient(width * (center - 0.2), height * (0.25 + lobe * 0.14),
      width * (center + 0.2), height * (0.73 + lobe * 0.14));
    wash.addColorStop(0, rgb(base, 0.08));
    wash.addColorStop(0.29, rgb(base, 0.8));
    wash.addColorStop(0.58, rgb(accent, 0.68));
    wash.addColorStop(1, rgb(base, 0.18));
    ctx.fillStyle = wash;
    ctx.shadowColor = rgb(base, 0.62 + (this.motion.matches ? this.targetEmphasis : this.emphasis) * 0.19);
    ctx.shadowBlur = Math.min(height * 0.12, 28);
    ctx.fill();
  }

  draw() {
    const { canvas, context: ctx } = this;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!ctx || !width || !height || !this.targetColors) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    const pixelsWide = Math.round(width * scale);
    const pixelsHigh = Math.round(height * scale);
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
    ctx.setTransform(pixelsWide / width, 0, 0, pixelsHigh / height, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const reduced = this.motion.matches;
    const phase = reduced ? 0 : this.phase;
    const level = reduced ? 0 : this.level;
    const emphasis = reduced ? this.targetEmphasis : this.emphasis;
    const [base, secondary, light, accent] = reduced ? this.targetColors : this.colors ?? this.targetColors;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = `blur(${Math.max(5, height * 0.046)}px)`;
    this.paintLobe(ctx, width, height, phase, level, -0.67, base, light);
    this.paintLobe(ctx, width, height, phase, level, 0.65, secondary, accent);
    ctx.restore();

    const compact = this.compact.matches;
    const count = compact ? 41 : stageBarCount;
    const core = compact ? mobileCore : desktopCore;
    const start = width * 0.045;
    const spread = width * 0.925;
    const spacing = spread / (count - 1);
    const peak = reduced ? 0 : Math.max(...this.bands);
    const bars = ctx.createLinearGradient(0, 0, width, 0);
    bars.addColorStop(0, rgb(light, 0));
    bars.addColorStop(0.28, rgb(accent, tailStrength * 0.65));
    bars.addColorStop(core - 0.15, rgb(light, 0.48));
    bars.addColorStop(core, '#fff7f4');
    bars.addColorStop(1, rgb(accent, 0));
    ctx.strokeStyle = bars;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.85, Math.min(2.65, spacing * 0.22));
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const position = i / (count - 1);
      const x = start + spacing * i;
      const distance = (x / width - core) / (compact ? 0.23 : 0.19);
      const envelope = tailStrength + (1 - tailStrength) * Math.exp(-(distance ** 2));
      const band = position * (barCount - 1);
      const index = Math.floor(band);
      const frequency = reduced ? 0 : this.bands[index] +
        ((this.bands[index + 1] ?? this.bands[index]) - this.bands[index]) * (band - index);
      const energy = frequency * 0.68 + peak * 0.32;
      const rest = reduced ? 0.011 : 0.011 + Math.sin(phase * 2 + position * 9) * 0.005;
      const half = height * (0.0027 + envelope * (rest + energy * (0.29 + emphasis * 0.06)));
      const y = height * (0.5 + 0.024 * envelope * Math.sin(position * 6 + phase));
      ctx.moveTo(x, y - half);
      ctx.lineTo(x, y + half);
    }
    ctx.stroke();
    if (!reduced) {
      const hues = [rgb(light), rgb(accent)];
      for (const particle of this.particles) {
        const age = particle.remaining / particle.life;
        ctx.globalAlpha = Math.min(1, (1 - age) * 7, age * 2) * (0.27 + particle.energy * 0.55);
        ctx.fillStyle = hues[particle.hue];
        ctx.beginPath();
        ctx.ellipse(particle.x * width, particle.y * height, particle.size * (1 + particle.energy * 0.35),
          particle.size, particle.angle, 0, turn);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  dispose() {
    this.stopIdle();
    this.resize.disconnect();
  }
}
