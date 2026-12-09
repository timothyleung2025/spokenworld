// These curated associations describe the poem's atmosphere.
const neutral = { colors: ['#6556c4', '#20879b', '#adbdff', '#79ddeb'], flow: 0.82, texture: 0.24, drift: 0.58, sparks: 0.55 };

const moods = [
  { name: 'Joy / Hope', words: 'love joy bloom laughter sunlight free hope hopeful excited smile bright', phrases: ['golden hour', 'new day'], colors: ['#ca4d8b', '#ab542d', '#ffd386', '#ff91be'], flow: 1.32, texture: 0.28, drift: 1.24, sparks: 1.22 },
  { name: 'Sadness / Longing', words: 'alone lost tears goodbye empty miss sad sorrow longing grief ache', phrases: ['far away', 'let go'], colors: ['#3652a5', '#664aaa', '#b6c8ff', '#ab8df7'], flow: 0.55, texture: 0.16, drift: 0.38, sparks: 0.55 },
  { name: 'Wonder / Curiosity', words: 'wonder imagine perhaps stars discover why sky mystery curious', phrases: ['what if', 'night sky'], colors: ['#7750db', '#137e97', '#cbb3ff', '#67f5e6'], flow: 1.15, texture: 0.48, drift: 1.3, sparks: 1.05 },
  { name: 'Anger / Intensity', words: 'rage burn break scream fight fire fury flame angry restless', phrases: ['set alight', 'burn it down'], colors: ['#bc335c', '#ab5429', '#ffb389', '#ff7492'], flow: 1.54, texture: 0.72, drift: 0.88, sparks: 1.45 },
  { name: 'Peace / Serenity', words: 'breathe calm quiet still gentle rest peace peaceful soft', phrases: ['deep breath', 'at ease'], colors: ['#267d66', '#1f8292', '#aff7d0', '#73eee1'], flow: 0.62, texture: 0.12, drift: 0.51, sparks: 0.64 },
  { name: 'Nostalgia / Memory', words: 'remember childhood yesterday home once old memory familiar nostalgic', phrases: ['back then', 'used to'], colors: ['#a35d83', '#986241', '#ffccaa', '#e5a4c0'], flow: 0.74, texture: 0.32, drift: 0.74, sparks: 0.79 }
].map(mood => ({ ...mood, keywords: new Set(mood.words.split(' ')) }));

export const colorChannels = color => color.slice(1).match(/../g).map(channel => parseInt(channel, 16));

function blend(weighted) {
  const total = weighted.reduce((sum, [, weight]) => sum + weight, 0);
  const average = value => weighted.reduce((sum, [mood, weight]) => sum + value(mood) * weight, 0) / total;
  return {
    colors: neutral.colors.map((_, index) => {
      const rgb = [0, 1, 2].map(channel => Math.round(average(mood => colorChannels(mood.colors[index])[channel])));
      return '#' + rgb.map(value => value.toString(16).padStart(2, '0')).join('');
    }),
    flow: average(mood => mood.flow),
    texture: average(mood => mood.texture),
    drift: average(mood => mood.drift),
    sparks: average(mood => mood.sparks)
  };
}

export function lineAtmosphere(text, previous = neutral) {
  const tokens = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .match(/[\p{L}\p{N}]+/gu) || [];
  const words = new Set(tokens);
  const line = ` ${tokens.join(' ')} `;
  const matches = moods.map(mood => {
    const singles = [...words].filter(word => mood.keywords.has(word)).length;
    const phrases = mood.phrases.filter(phrase => line.includes(` ${phrase} `)).length;
    return [mood, singles + phrases * 2];
  }).filter(([, weight]) => weight > 0);
  if (!matches.length) return { palette: blend([[neutral, 0.72], [previous, 0.28]]), previous };
  const palette = blend(matches);
  return { palette, previous: palette };
}

export function sceneAtmosphere(palette, scene) {
  if (!scene) return palette;
  const colors = [scene[0], scene[2], scene[1], scene[2]];
  return blend([[palette, 0.76], [{ ...palette, colors }, 0.24]]);
}
