// Each motif draws in normalized coordinates. Keep the center soft for the type.
const wave = (phase, offset = 0) => Math.sin(phase + offset);
const seed = (index, salt) => {
  const value = Math.sin(index * 97.13 + salt * 71.27) * 43758.5453;
  return value - Math.floor(value);
};

function wash(ctx, x, y, radiusX, radiusY, color, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radiusX, radiusY);
  ctx.globalAlpha *= alpha;
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  ctx.fillStyle = gradient;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

export const visualMotifs = {
  haze(ctx, [shade, light, tint], time) {
    wash(ctx, 0.62, 0.5, 0.53, 0.32, shade, 0.56);
    for (let i = 0; i < 5; i++) {
      const x = 0.34 + i * 0.145 + wave(time * 0.5, i * 1.8) * 0.066;
      const y = 0.28 + i * 0.101 + wave(time * 0.34, i) * 0.046;
      wash(ctx, x, y, 0.33, 0.08 + i * 0.013, i % 2 ? light : tint, 0.27);
    }
  },

  rain(ctx, palette, time) {
    visualMotifs.water(ctx, palette, time * 0.73);
    const [, light, mist] = palette;
    wash(ctx, 0.67, 0.33, 0.54, 0.53, mist, 0.16);
    ctx.strokeStyle = light;
    for (let i = 0; i < 20; i++) {
      const x = 0.3 + seed(i, 12) * 0.69;
      const y = (seed(i, 13) + time * (0.09 + seed(i, 14) * 0.12)) % 1;
      const length = 0.035 + seed(i, 15) * 0.115;
      ctx.save();
      ctx.globalAlpha *= Math.sin(Math.PI * y) * (0.38 + seed(i, 14) * 0.6);
      ctx.lineWidth = 0.0021;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - length * 0.12, y + length);
      ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < 4; i++) {
      const phase = (time * 0.34 + i * 0.27) % 1;
      ctx.save();
      ctx.globalAlpha *= (1 - phase) * 0.7;
      ctx.beginPath();
      ctx.ellipse(0.48 + i * 0.13, 0.64 + (i % 2) * 0.13,
        0.025 + phase * 0.105, 0.009 + phase * 0.031, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  },

  metal(ctx, [steel, light, glint], time, age) {
    const impact = 0.64;
    const fall = Math.min(1, age / impact);
    const after = Math.max(0, (age - impact) / (1 - impact));
    const x = 0.48 + fall * 0.23;
    const y = 0.075 + fall ** 1.45 * 0.62;
    wash(ctx, x, y, 0.32, 0.24, glint, 0.35 * (1 - after));
    ctx.save();
    ctx.globalAlpha *= (1 - after) ** 2;
    const trail = ctx.createLinearGradient(x - 0.22, y - 0.42, x, y);
    trail.addColorStop(0, 'transparent');
    trail.addColorStop(1, glint);
    ctx.strokeStyle = trail;
    ctx.lineWidth = 0.009;
    ctx.beginPath();
    ctx.moveTo(x - 0.24, y - 0.39);
    ctx.quadraticCurveTo(x - 0.065, y - 0.31, x, y);
    ctx.stroke();
    ctx.translate(x, y);
    ctx.rotate(-0.46 + wave(time * 1.9) * 0.17);
    const metal = ctx.createLinearGradient(-0.033, 0, 0.032, 0);
    metal.addColorStop(0, steel);
    metal.addColorStop(0.56, light);
    metal.addColorStop(0.66, glint);
    metal.addColorStop(1, steel);
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.moveTo(-0.026, -0.15);
    ctx.lineTo(0.04, -0.056);
    ctx.lineTo(0.016, 0.112);
    ctx.lineTo(-0.042, 0.036);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = light;
    ctx.lineWidth = 0.0024;
    ctx.beginPath();
    ctx.moveTo(-0.015, -0.115);
    ctx.lineTo(0.008, -0.018);
    ctx.lineTo(0.011, 0.078);
    ctx.stroke();
    ctx.restore();
    if (!after) return;
    ctx.save();
    ctx.globalAlpha *= 1 - after;
    ctx.strokeStyle = glint;
    ctx.lineWidth = 0.0025;
    for (let i = 1; i <= 3; i++) {
      const radius = 0.015 + after * i * 0.07;
      ctx.beginPath();
      ctx.ellipse(x, y, radius, radius * 0.33, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 23; i++) {
      ctx.fillStyle = i % 3 ? glint : light;
      const spread = (seed(i, 17) - 0.5) * after * 0.62;
      const height = seed(i, 18) * Math.sin(after * 1.6) * 0.23;
      const size = 0.0015 + seed(i, 19) * 0.004;
      ctx.fillRect(x + spread, y - height, size, size * 1.4);
    }
    ctx.restore();
  },

  bloom(ctx, [stem, petal, light], time, age) {
    const grow = Math.min(1, age * 2.55);
    const open = Math.max(0, Math.min(1, (age - 0.17) * 2.6));
    const aspect = ctx.getTransform().d / ctx.getTransform().a;
    wash(ctx, 0.68, 0.54, 0.38, 0.39, petal, 0.42 * open);
    for (let i = 0; i < 3; i++) {
      const root = 0.48 + i * 0.147;
      const x = root + (i - 1) * 0.05 + wave(time, i * 1.7) * 0.019;
      const height = (0.42 + (i === 1 ? 0.17 : 0)) * grow;
      const y = 0.91 - height;
      ctx.strokeStyle = stem;
      ctx.lineWidth = 0.004;
      ctx.beginPath();
      ctx.moveTo(root, 0.91);
      ctx.quadraticCurveTo(root + 0.04, 0.91 - height * 0.65, x, y);
      ctx.stroke();
      const radius = (i === 1 ? 0.104 : 0.078) * open;
      for (let j = 0; j < 7 && radius > 0; j++) {
        const angle = j * Math.PI * 2 / 7 + time * 0.13;
        ctx.save();
        ctx.translate(x + Math.cos(angle) * radius * aspect * 0.68, y + Math.sin(angle) * radius * 0.68);
        ctx.scale(aspect, 1);
        ctx.rotate(angle);
        ctx.fillStyle = j % 3 ? petal : light;
        ctx.globalAlpha *= j % 3 ? 0.72 : 0.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 0.62, radius * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      wash(ctx, x, y, 0.037 * aspect, 0.037, light, open);
    }
  },

  stars(ctx, palette, time, age) {
    visualMotifs.sky(ctx, palette, time);
    const points = [[0.32, 0.51], [0.43, 0.36], [0.58, 0.43], [0.66, 0.26],
      [0.81, 0.31], [0.91, 0.21], [0.85, 0.53]];
    ctx.strokeStyle = palette[2];
    ctx.lineWidth = 0.00125;
    ctx.save();
    ctx.globalAlpha *= 0.5;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(0.62 + (x - 0.62) * (0.55 + age * 0.45), y);
    ctx.stroke();
    ctx.restore();
    for (const [x, y] of points) {
      const position = 0.62 + (x - 0.62) * (0.55 + age * 0.45);
      const shimmer = 0.65 + 0.25 * wave(time * 0.8, y * 15);
      wash(ctx, position, y, 0.034, 0.04, palette[2], shimmer);
      wash(ctx, position, y, 0.006, 0.008, '#ffffff', 0.94);
    }
  },

  water(ctx, [ink, glint], time) {
    wash(ctx, 0.82, 0.67, 0.56, 0.38, ink, 0.46);
    for (let i = 0; i < 9; i++) {
      const y = 0.43 + i * 0.051;
      ctx.beginPath();
      for (let j = 0; j <= 28; j++) {
        const x = 0.31 + j * 0.026;
        const tilt = 0.015 * wave(time * 1.7 + j * 0.39, i * 0.57);
        ctx.lineTo(x, y + tilt * (j / 28));
      }
      ctx.strokeStyle = i % 3 ? ink : glint;
      ctx.lineWidth = 0.0016;
      ctx.stroke();
    }
  },

  light(ctx, [ember, gold], time) {
    const flicker = 0.83 + 0.11 * wave(time * 3.5) + 0.06 * wave(time * 7.2);
    wash(ctx, 0.79, 0.18, 0.51, 0.48, ember, 0.48 * flicker);
    wash(ctx, 0.82, 0.16, 0.29, 0.29, gold, 0.82 * flicker);
    wash(ctx, 0.44, 0.55, 0.59, 0.36, gold, 0.23);
  },

  sky(ctx, [horizon, cloud, star], time) {
    wash(ctx, 0.77, 0.18, 0.7, 0.44, horizon, 0.58);
    for (let i = 0; i < 4; i++) {
      wash(ctx, 0.23 + i * 0.25 + 0.075 * wave(time * 0.55, i),
        0.23 + i * 0.115, 0.32, 0.095, cloud, 0.43);
    }
    ctx.fillStyle = star;
    for (let i = 0; i < 19; i++) {
      ctx.beginPath();
      ctx.ellipse(0.52 + seed(i, 1) * 0.46, 0.05 + seed(i, 2) * 0.35,
        0.0013 + seed(i, 3) * 0.0014, 0.002, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  memory(ctx, [ink, echo], time) {
    wash(ctx, 0.23, 0.63, 0.44, 0.49, echo, 0.48);
    for (let i = 0; i < 6; i++) {
      const x = 0.17 + i * 0.044 + 0.035 * wave(time * 0.7, i * 0.58);
      wash(ctx, x, 0.32 + i * 0.055, 0.11, 0.24, i % 2 ? ink : echo, 0.31 - i * 0.036);
    }
  },

  nature(ctx, [leaf, pollen, stem], time, age) {
    const growth = 0.32 + 0.68 * (1 - (1 - age) ** 3);
    wash(ctx, 0.87, 0.72, 0.52, 0.45, pollen, 0.39);
    for (let i = 0; i < 7; i++) {
      const root = 0.63 + i * 0.057;
      const tip = root + 0.055 * wave(time * 0.85, i) - 0.10;
      const height = (0.24 + seed(i, 4) * 0.47) * growth;
      ctx.beginPath();
      ctx.moveTo(root, 0.99);
      ctx.quadraticCurveTo(root + 0.045, 0.99 - height * 0.48, tip, 0.99 - height);
      ctx.strokeStyle = stem;
      ctx.lineWidth = 0.002;
      ctx.stroke();
      ctx.fillStyle = leaf;
      for (let j = 1; j < 5; j++) {
        const position = j / 5;
        const x = (1 - position) ** 2 * root +
          2 * position * (1 - position) * (root + 0.045) + position ** 2 * tip;
        const y = 0.99 - 2 * position * (1 - position) * height * 0.48 - position ** 2 * height;
        const side = j % 2 ? 1 : -1;
        ctx.beginPath();
        ctx.ellipse(x + side * 0.012, y, 0.027 * growth, 0.009 * growth,
          side * -0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = pollen;
    for (let i = 0; i < 16; i++) {
      const x = 0.43 + seed(i, 5) * 0.57 + 0.026 * wave(time + i);
      const y = 0.18 + seed(i, 6) * 0.67 + 0.031 * wave(time * 0.8 + i);
      ctx.fillRect(x, y, 0.004, 0.005);
    }
  },

  petals(ctx, [shadow, glow, grain], time, age) {
    const lift = 0.12 + age * 0.37;
    wash(ctx, 0.8, 0.65, 0.38, 0.3, shadow, 0.28);
    for (let i = 0; i < 12; i++) {
      const sway = wave(time * 0.72, i * 1.43);
      const x = 0.62 + seed(i, 9) * 0.32 + sway * 0.043;
      const y = 0.98 - seed(i, 10) * lift + wave(time * 0.62, i) * 0.032;
      const size = (0.006 + seed(i, 11) * 0.012) * (0.55 + age * 0.45);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(sway * 0.95 - 0.44);
      ctx.fillStyle = i % 3 ? glow : grain;
      ctx.beginPath();
      ctx.moveTo(-size, 0);
      ctx.quadraticCurveTo(0, -size * 1.15, size, 0);
      ctx.quadraticCurveTo(0, size * 0.64, -size, 0);
      ctx.fill();
      ctx.restore();
    }
  },

  emotion(ctx, [plum, rose, gold], time) {
    wash(ctx, 0.77, 0.47, 0.45 + 0.09 * wave(time), 0.46, rose, 0.5);
    for (let i = 0; i < 13; i++) {
      const x = 0.56 + seed(i, 7) * 0.44 + 0.036 * wave(time, i);
      const y = 0.14 + seed(i, 8) * 0.73;
      ctx.fillStyle = [plum, rose, gold][i % 3];
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.055, y - 0.015 * wave(time, i));
      ctx.lineTo(x + 0.021, y + 0.028);
      ctx.closePath();
      ctx.fill();
    }
  }
};
