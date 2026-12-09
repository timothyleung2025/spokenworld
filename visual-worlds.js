import { visualMotifs } from './visual-motifs.js';
import { resolveVisualCues, visualCueAt } from './visual-scenes.js';

const clamp = value => Math.max(0, Math.min(1, value));
const ease = (value, transition) => transition === 'linear' ? value : value * value * (3 - 2 * value);

class VisualRenderer {
  constructor(poem, scenes) {
    this.scenes = scenes;
    this.layer = document.createElement('div');
    this.layer.className = 'visual-world';
    this.layer.setAttribute('aria-hidden', 'true');
    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d');
    if (!this.context) return;
    this.layer.append(this.canvas);
    poem.prepend(this.layer);
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    this.motion.addEventListener('change', () => this.refresh(), options);
    document.addEventListener('visibilitychange', () => this.refresh(), options);
    this.resize = new ResizeObserver(() => this.requestDraw());
    this.resize.observe(this.canvas);
    this.target = -1;
    this.level = 0;
    this.layers = new Map();
  }

  show(index) {
    if (index === this.target) return;
    const now = performance.now();
    // Start from the visible blend when a new cue interrupts a transition.
    this.updateMix(now);
    for (const layer of this.layers.values()) layer.from = layer.weight;
    if (index >= 0 && !this.layers.has(index)) {
      this.layers.set(index, { from: 0, weight: 0, entered: now });
    }
    this.transitionStart = now;
    this.transitionScene = this.scenes[index] ?? this.scenes[this.target];
    this.target = index;
    this.requestDraw();
  }

  updateMix(now) {
    const duration = this.transitionScene?.transition ?? 800;
    const progress = this.motion.matches || duration <= 0 ? 1 :
      clamp((now - this.transitionStart) / duration);
    const mix = ease(progress, this.transitionScene?.easing);
    for (const [index, layer] of this.layers) {
      layer.weight = layer.from + (Number(index === this.target) - layer.from) * mix;
      if (progress === 1 && index !== this.target) this.layers.delete(index);
    }
  }

  refresh() {
    cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.requestDraw();
  }

  requestDraw() {
    if (!this.frame && !document.hidden && this.layers.size) {
      this.frame = requestAnimationFrame(now => this.draw(now));
    }
  }

  draw(now) {
    this.frame = undefined;
    const reduced = this.motion.matches;
    if (!reduced && now - this.lastPaint < 31) {
      this.requestDraw();
      return;
    }
    this.lastPaint = now;
    this.updateMix(now);
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    const width = Math.round(this.canvas.clientWidth * scale);
    const height = Math.round(this.canvas.clientHeight * scale);
    if (!width || !height) return;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    const ctx = this.context;
    ctx.setTransform(width, 0, 0, height, 0, 0);
    ctx.clearRect(0, 0, 1, 1);

    for (const [index, layer] of this.layers) {
      if (layer.weight < 0.002) continue;
      const scene = this.scenes[index];
      const elapsed = now - layer.entered;
      const voice = reduced ? 0 : this.level * (scene.voiceSensitivity ?? 0);
      const time = reduced ? 0 : elapsed / 1000 * (scene.motion ?? 0.35);
      for (const motif of scene.motifs) {
        if (!Object.hasOwn(visualMotifs, motif.type)) continue;
        // An explicit motif duration controls its entrance within the scene.
        const duration = motif.duration ?? 1800;
        const age = reduced || duration <= 0 ? 1 : ease(clamp(elapsed / duration), motif.transition);
        ctx.save();
        ctx.globalAlpha = layer.weight * (motif.duration == null ? 1 : age) * clamp((motif.intensity ?? 0.5) * (1 + voice));
        visualMotifs[motif.type](ctx, motif.palette ?? scene.palette, time, age);
        ctx.restore();
      }
    }
    if (!reduced) this.requestDraw();
  }

  dispose() {
    this.events.abort();
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    this.layer.remove();
  }
}

export function mountVisualWorld(poem, controls, plan, signal) {
  if (!plan?.cues?.length) return;
  const renderer = new VisualRenderer(poem, plan.cues);
  if (!renderer.context) return;

  const label = document.createElement('label');
  label.className = 'visual-world-control';
  label.textContent = 'Visual scene ';
  const select = document.createElement('select');
  select.append(new Option('Follow reading', 'auto'));
  for (const [index, scene] of plan.cues.entries()) {
    select.append(new Option(scene.label, index));
  }
  label.append(select);
  controls.append(label);

  let cues = [];
  let currentLine = -1;
  const show = () => renderer.show(select.value === 'auto' ?
    visualCueAt(cues, currentLine) : Number(select.value));
  select.addEventListener('change', show, { signal });
  signal.addEventListener('abort', () => renderer.dispose(), { once: true });

  return {
    setLines(lines) { cues = resolveVisualCues(plan, lines); },
    setLine(index) {
      currentLine = index;
      if (select.value === 'auto') show();
    },
    setVoice(value) { renderer.level = value; }
  };
}
