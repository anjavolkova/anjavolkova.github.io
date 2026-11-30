/* Built-in looks. Each is a partial state merged over GradientLab.DEFAULTS. */
(function (global) {
  global.GradientPresets = [
    { name: 'Indigo bars', mode: 'bars', count: 9, thick: 1, shape: 0.6, variation: 0.7, soft: 0.55, colorMix: 0.15,
      glow: 0.3, grain: 0.08, colors: ['#ffb3c7', '#8a7dff', '#2d40ff', '#0b1280'], seed: 7 },
    { name: 'Ember stripes', mode: 'stripes', count: 11, thick: 0.45, shape: 0.6, soft: 0.08, variation: 0.3, colorMix: 0,
      grain: 0.1, vignette: 0.35, colors: ['#1a0500', '#a8320a', '#ff6a1f', '#ffb26b'], seed: 3 },
    { name: 'Lagoon rings', mode: 'rings', count: 6, thick: 0.82, shape: 0.55, variation: 0.75, soft: 0.65, colorMix: 0.85,
      cx: 0.25, cy: 0.15, colors: ['#0b3a3a', '#3fd0b0', '#9ff0e0', '#5fb8ff'], seed: 12 },
    { name: 'Violet burst', mode: 'burst', count: 18, thick: 0.78, shape: 0.25, variation: 0.85, soft: 0.1, colorMix: 0.75,
      colors: ['#1c1a8a', '#4b5bff', '#9a8cff', '#c15cff'], seed: 4 },
    { name: 'Acid arcs', mode: 'rings', count: 3, thick: 0.55, shape: 0.35, variation: 0.9, soft: 0.3, colorMix: 0.6,
      colors: ['#1f5f1f', '#7be37b', '#d9ff7a'], seed: 21 },
    { name: 'Gold orbit', mode: 'rings', count: 5, thick: 0.9, shape: 0.45, variation: 0.5, soft: 0.9, colorMix: 1,
      colors: ['#3a2a00', '#e5d23a', '#f7ec7a', '#e2b98a'], seed: 9 },
    { name: 'Orchid halo', mode: 'halo', count: 9, shape: 0.6, variation: 0, soft: 0.12, colorMix: 0, glow: 0.4,
      colors: ['#ff4fa8', '#c24dff', '#8a6bff', '#2a1a6b'], seed: 2 },
    { name: 'Spectrum bars', mode: 'bars', count: 14, thick: 0.55, shape: 0.9, variation: 0.8, soft: 0.6, colorMix: 0.8,
      colors: ['#f6e64a', '#6fd36f', '#2bb6a6', '#0b1a1a'], seed: 15 },
    { name: 'Aurora mesh', mode: 'mesh', count: 4, shape: 0.5, variation: 0.5, soft: 0.6, warp: 0.3, colorMix: 0, grain: 0.05,
      colors: ['#050816', '#3b2bff', '#ff5fa2', '#ffd07a'], seed: 5 },
    { name: 'Night silk', mode: 'mesh', count: 4, shape: 0.7, variation: 0.8, soft: 0.25, colorMix: 0, vignette: 0.4,
      colors: ['#000000', '#0d3b66', '#3ac0ff', '#e8f7ff'], seed: 11 },
    { name: 'Coral sweep', mode: 'stripes', count: 5, thick: 0.7, angle: 300, shape: 0.2, soft: 0.5, warp: 0.25, colorMix: 0.6,
      colors: ['#ffcf9e', '#ff6f61', '#a3195b', '#2a0a2e'], seed: 8 },
    { name: 'Glass halo', mode: 'halo', count: 24, shape: 0.35, variation: 0.35, soft: 0.6, colorMix: 1, warp: 0.15,
      cx: -0.4, cy: -0.3, colors: ['#e9f3ff', '#86b6ff', '#3a4fd8', '#060a2a'], seed: 6 },
  ];
})(typeof window !== 'undefined' ? window : globalThis);
