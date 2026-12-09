export const visualPlans = {
  flowers: {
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
        voiceSensitivity: 0.48,
        motifs: [{ type: 'water', intensity: 0.68 }, { type: 'sky', intensity: 0.34 }]
      },
      {
        anchor: 'garden', label: 'This is your garden',
        palette: ['#607a43', '#bac373', '#b6a269'], motion: 0.39, transition: 1550,
        voiceSensitivity: 0.25,
        motifs: [{ type: 'nature', intensity: 0.78 }]
      },
      {
        anchor: 'sun', label: 'Toward the sun',
        palette: ['#b9854b', '#e1bd62', '#76894a'], motion: 0.36, transition: 1800,
        voiceSensitivity: 0.33,
        motifs: [{ type: 'light', intensity: 0.76 }, { type: 'nature', intensity: 0.45 }]
      }
    ]
  }
};

// Anchors survive edits to printed poems. Generated plans can use zero-based line indices.
export function resolveVisualCues(plan, lines) {
  const anchors = new Map();
  for (const [index, line] of lines.entries()) {
    const anchor = line.closest('[data-visual-anchor]')?.dataset.visualAnchor;
    if (anchor && !anchors.has(anchor)) anchors.set(anchor, index);
  }
  return plan.cues.flatMap((scene, index) => {
    const line = scene.anchor ? anchors.get(scene.anchor) : scene.startLine;
    return Number.isInteger(line) && line >= 0 && line < lines.length ? [{ line, index }] : [];
  }).sort((a, b) => a.line - b.line);
}

export function visualCueAt(cues, line) {
  return cues.findLast(cue => cue.line <= line)?.index ?? -1;
}
