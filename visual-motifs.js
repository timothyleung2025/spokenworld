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
