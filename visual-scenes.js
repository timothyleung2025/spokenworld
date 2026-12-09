import { readingWords } from './reading-match.js?v=2';

export const visualPlans = {
  flowers: {
    events: [{
      anchor: 'garden', palette: ['#9fbf83', '#edadd2', '#fff1bd'],
      motion: 0.42, voiceSensitivity: 0.25, duration: 6400, transition: 970, still: 0.68,
      motif: { type: 'bloom', intensity: 0.88 }
    }],
    cues: [
      {
        anchor: 'opening', label: 'A quiet opening',
        palette: ['#8c9c80', '#d5c890', '#a6ad93'], motion: 0.22, transition: 1100,
        motifs: [{ type: 'sky', intensity: 0.48 }]
      },
      {
        anchor: 'return', label: 'Taken back',
        palette: ['#7e7e9b', '#a68990', '#b7ae9f'], motion: 0.38, transition: 950,
        voiceSensitivity: 0.18,
        motifs: [{ type: 'memory', intensity: 0.62 }, { type: 'emotion', intensity: 0.28 }]
      },
      {
        anchor: 'storm', label: 'Outgrow every storm',
        palette: ['#597e86', '#819997', '#9dab7b'], motion: 0.62, transition: 1300,
        voiceSensitivity: 0.48, emphasis: 0.57,
        motifs: [{ type: 'rain', intensity: 0.68 }, { type: 'sky', intensity: 0.34 }]
      },
      {
        anchor: 'garden', label: 'This is your garden',
        palette: ['#607a43', '#bac373', '#b6a269'], motion: 0.39, transition: 1550,
        voiceSensitivity: 0.25,
        motifs: [{ type: 'nature', intensity: 0.78 }, { type: 'petals', intensity: 0.6, duration: 1750 }]
      },
      {
        anchor: 'sun', label: 'Toward the sun',
        palette: ['#b9854b', '#e1bd62', '#76894a'], motion: 0.36, transition: 1800,
        voiceSensitivity: 0.33, emphasis: 0.78,
        motifs: [{ type: 'light', intensity: 0.76 }, { type: 'nature', intensity: 0.45 }]
      }
    ]
  },
  gift: {
    events: [{
      phrase: 'iron sliver', palette: ['#637484', '#f1d6b5', '#a5c8d6'],
      motion: 0.5, voiceSensitivity: 0.3, duration: 5400, transition: 700,
      motif: { type: 'metal', intensity: 0.98 }
    }],
    cues: [
      {
        anchor: 'splinter', label: 'A low voice',
        palette: ['#705957', '#d6a779', '#9e896c'], motion: 0.2, transition: 1300,
        voiceSensitivity: 0.22,
        motifs: [{ type: 'light', intensity: 0.57 }]
      },
      {
        anchor: 'well', label: 'A well of dark water',
        palette: ['#546674', '#a4939d', '#697785'], motion: 0.33, transition: 1550,
        voiceSensitivity: 0.32,
        motifs: [{ type: 'water', intensity: 0.55 }, { type: 'memory', intensity: 0.54 }]
      },
      {
        anchor: 'planting', label: 'A tiny flame',
        palette: ['#a26444', '#e7b87d', '#998875'], motion: 0.27, transition: 1500,
        voiceSensitivity: 0.26, emphasis: 0.53,
        motifs: [{ type: 'light', intensity: 0.6 }, { type: 'petals', intensity: 0.57, duration: 2100 }]
      },
      {
        anchor: 'care', label: 'A gesture carried forward',
        palette: ['#815963', '#d4ada0', '#9f8b7f'], motion: 0.19, transition: 1800,
        voiceSensitivity: 0.18,
        motifs: [{ type: 'memory', intensity: 0.61 }, { type: 'light', intensity: 0.39 }]
      }
    ]
  }
};

const associations = [
  { terms: ['iron sliver', 'metal shard', 'silver splinter', 'blade', 'splinter'],
    type: 'metal', palette: ['#596b82', '#d9e8ee', '#b5a29b'], duration: 4800, weight: 4 },
  { terms: ['flowers', 'flower', 'bloom', 'garden', 'petals', 'blossom'],
    type: 'nature', palette: ['#668e6e', '#e5adba', '#b4cb8f'], weight: 2 },
  { terms: ['rain', 'rainfall', 'storm', 'droplets', 'ripple', 'dark water'],
    type: 'rain', palette: ['#526c9c', '#94ced7', '#bdcadb'], weight: 2 },
  { terms: ['stars', 'constellation', 'starlight', 'moonlight', 'night sky'],
    type: 'stars', palette: ['#6967af', '#a382ba', '#d4d9fc'], weight: 2 },
  { terms: ['mist', 'fog', 'clouds', 'cloud', 'haze', 'smoke'],
    type: 'haze', palette: ['#706491', '#9d9bbd', '#d5b8c4'], weight: 2 },
  { terms: ['memory', 'memories', 'remember', 'yesterday', 'used to'],
    type: 'memory', palette: ['#9f758f', '#9981ac', '#cbb0ae'], weight: 2 }
];

// The score is data. A future asset-backed motif can use the same cue and transition fields.
export function buildVisualScore(lines, plan) {
  const text = lines.map(line => ` ${readingWords(line.textContent).join(' ')} `);
  const locate = cue => {
    if (cue.anchor) return lines.findIndex(line => line.closest('[data-visual-anchor]')?.dataset.visualAnchor === cue.anchor);
    if (cue.phrase) {
      const phrase = ` ${readingWords(cue.phrase).join(' ')} `;
      return text.findIndex(line => line.includes(phrase));
    }
    return cue.startLine;
  };
  const resolve = entries => (entries ?? []).map(cue => ({ ...cue, line: locate(cue) }))
    .filter(cue => Number.isInteger(cue.line) && cue.line >= 0 && cue.line < lines.length)
    .sort((a, b) => a.line - b.line);
  const scenes = resolve(plan?.cues);
  const events = resolve(plan?.events);
  if (scenes.length) return { scenes, events };

  const candidates = text.flatMap((line, index) => associations.flatMap(association => {
    const hits = association.terms.filter(term => line.includes(` ${term} `));
    if (!hits.length) return [];
    const phraseWeight = Math.max(...hits.map(term => term.split(' ').length));
    return [{ line: index, association, strength: association.weight + phraseWeight + Math.min(2, hits.length) }];
  })).sort((a, b) => b.strength - a.strength || a.line - b.line);
  const used = new Set(events.map(event => event.motif.type));
  const chosen = [];
  const spacing = Math.min(5, Math.max(2, Math.floor(lines.length / 8)));
  for (const { line, association } of candidates) {
    if (chosen.length >= 5) break;
    if (used.has(association.type) || chosen.some(cue => Math.abs(cue.line - line) < spacing)) continue;
    used.add(association.type);
    chosen.push({ line, ...association });
  }
  for (const cue of chosen.sort((a, b) => a.line - b.line)) {
    const { line, type, palette, duration } = cue;
    if (duration) {
      events.push({ line, palette, duration, transition: 650, voiceSensitivity: 0.25,
        motif: { type, intensity: 0.73 } });
    } else {
      const motifs = [{ type, intensity: 0.7, duration: 2000 }];
      if (type === 'nature') {
        motifs.push({ type: 'petals', intensity: 0.56, duration: 2000 });
        events.push({ line, palette: ['#78a880', palette[1], '#fff1ca'], duration: 5600,
          transition: 850, still: 0.68, voiceSensitivity: 0.2, motif: { type: 'bloom', intensity: 0.75 } });
      }
      scenes.push({ line, palette, motion: 0.34, transition: 1600, voiceSensitivity: 0.32, motifs });
    }
  }
  return { scenes, events: events.sort((a, b) => a.line - b.line) };
}

export function visualEventAt(events, line, previous, played) {
  return events.findLast(event => !played.has(event) &&
    (event.line === line || line > previous && event.line > previous && line - event.line <= 2 && event.line < line));
}
