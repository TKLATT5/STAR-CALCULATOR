// Shop materials. Nothing here runs until a person picks one, so a default
// star stays paper-thin and the saved exports stay the same.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StarMaterials = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function g(id, label, inches) { return { id: id, label: label, inches: inches }; }

  // family 'craft' is free. 'metal' thickness, K, and miter stay on the material Pro flag.
  const LIST = [
    { id: 'paper', name: 'Paper', family: 'craft', bendable: true, scored: true, kFactor: null, minRadiusFactor: 0, maxFold: 180, springback: 'low', note: 'Scores and folds. Do not cut the score through.', presets: [g('20lb', '20 lb bond', 0.0038), g('24lb', '24 lb bond', 0.0048), g('cover', 'Cover weight', 0.007)] },
    { id: 'cardstock', name: 'Cardstock', family: 'craft', bendable: true, scored: true, kFactor: null, minRadiusFactor: 0.5, maxFold: 150, springback: 'low', note: 'Score the inside. A tight crease cracks the face.', presets: [g('65', '65 lb cover', 0.010), g('80', '80 lb cover', 0.012), g('110', '110 lb cover', 0.014)] },
    { id: 'chipboard', name: 'Chipboard', family: 'craft', bendable: true, scored: true, kFactor: null, minRadiusFactor: 1, maxFold: 110, springback: 'low', note: 'Score in two light passes. It cracks if the fold is sharp.', presets: [g('20', '0.020 in', 0.020), g('24', '0.024 in', 0.024), g('30', '0.030 in', 0.030)] },
    { id: 'matboard', name: 'Matboard', family: 'craft', bendable: true, scored: true, kFactor: null, minRadiusFactor: 1, maxFold: 90, springback: 'low', note: '4-ply. Score the inside only. The face cracks on a hard fold.', presets: [g('4ply', '4-ply', 0.055), g('8ply', '8-ply', 0.110)] },
    { id: 'corrugated-sw', name: 'Single-wall corrugated', family: 'craft', bendable: true, scored: true, kFactor: null, minRadiusFactor: 1, maxFold: 90, springback: 'moderate', note: 'Score across the flutes. It springs back a little.', presets: [g('b', 'B flute 1/8 in', 0.125), g('c', 'C flute 5/32 in', 0.156)] },
    { id: 'corrugated-dw', name: 'Double-wall corrugated', family: 'craft', bendable: true, scored: true, kFactor: null, minRadiusFactor: 2, maxFold: 70, springback: 'moderate', note: 'Score both liners. A sharp fold crushes the flutes.', presets: [g('dw', 'Double wall', 0.250)] },
    { id: 'foamboard', name: 'Foam board', family: 'craft', bendable: false, scored: false, kFactor: null, minRadiusFactor: 0, maxFold: 0, springback: '', note: 'The foam core does not fold. Cut a miter or a V-groove.', presets: [g('3-16', '3/16 in', 0.188), g('1-8', '1/8 in', 0.125)] },
    { id: 'coroplast', name: 'Coroplast', family: 'craft', bendable: true, scored: true, kFactor: null, minRadiusFactor: 1, maxFold: 90, springback: 'moderate', note: 'Score along a flute. It springs back.', presets: [g('4mm', '4 mm', 0.157), g('6mm', '6 mm', 0.236)] },
    { id: 'styrene', name: 'Styrene', family: 'metal', bendable: false, heatBend: true, scored: true, kFactor: null, minRadiusFactor: 2, maxFold: 90, springback: 'low', note: 'Cold styrene cracks. Heat-bend at 2x thickness, or miter.', presets: [g('20', '0.020 in', 0.020), g('30', '0.030 in', 0.030), g('40', '0.040 in', 0.040), g('60', '0.060 in', 0.060)] },
    { id: 'petg', name: 'PETG', family: 'metal', bendable: true, scored: false, kFactor: 0.50, minRadiusFactor: 1.5, maxFold: 90, springback: 'moderate', note: 'More forgiving than acrylic. Still springs back.', presets: [g('20', '0.020 in', 0.020), g('40', '0.040 in', 0.040), g('60', '0.060 in', 0.060)] },
    { id: 'acrylic', name: 'Acrylic', family: 'metal', bendable: false, heatBend: true, scored: false, kFactor: null, minRadiusFactor: 3, maxFold: 90, springback: 'low', note: 'Cold acrylic shatters. Heat-bend at 3x thickness, or miter.', presets: [g('1-16', '1/16 in', 0.060), g('1-8', '1/8 in', 0.118), g('3-16', '3/16 in', 0.188), g('1-4', '1/4 in', 0.220)] },
    { id: 'plywood', name: 'Plywood', family: 'metal', bendable: false, scored: false, kFactor: null, minRadiusFactor: 0, maxFold: 0, springback: '', note: 'Does not fold. Miter the edges.', presets: [g('1-8', '1/8 in', 0.125), g('1-4', '1/4 in', 0.250), g('1-2', '1/2 in', 0.500)] },
    { id: 'mdf', name: 'MDF', family: 'metal', bendable: false, scored: false, kFactor: null, minRadiusFactor: 0, maxFold: 0, springback: '', note: 'Does not fold. Miter the edges.', presets: [g('1-8', '1/8 in', 0.125), g('1-4', '1/4 in', 0.250), g('1-2', '1/2 in', 0.500)] },
    { id: 'alum-1100', name: 'Aluminum 1100-O', family: 'metal', bendable: true, scored: false, kFactor: 0.42, minRadiusFactor: 0.5, maxFold: 150, springback: 'low', note: 'Soft temper. Small springback. Inside radius about 0.5x thickness.', presets: [g('20', '0.020 in', 0.020), g('32', '0.032 in', 0.032), g('40', '0.040 in', 0.040), g('63', '0.063 in', 0.063), g('90', '0.090 in', 0.090)] },
    { id: 'alum-5052', name: 'Aluminum 5052-H32', family: 'metal', bendable: true, scored: false, kFactor: 0.44, minRadiusFactor: 1, maxFold: 135, springback: 'moderate', note: 'Common sheet. Inside radius about 1x thickness.', presets: [g('20', '0.020 in', 0.020), g('32', '0.032 in', 0.032), g('40', '0.040 in', 0.040), g('63', '0.063 in', 0.063), g('125', '0.125 in', 0.125)] },
    { id: 'alum-6061', name: 'Aluminum 6061-T6', family: 'metal', bendable: true, scored: false, kFactor: 0.45, minRadiusFactor: 2, maxFold: 90, springback: 'high', note: 'Cracks if the inside radius is under 2x thickness. High springback.', presets: [g('40', '0.040 in', 0.040), g('63', '0.063 in', 0.063), g('90', '0.090 in', 0.090), g('125', '0.125 in', 0.125)] },
    { id: 'mild-steel', name: 'Mild steel', family: 'metal', bendable: true, scored: false, kFactor: 0.44, minRadiusFactor: 1, maxFold: 135, springback: 'moderate', note: 'Air bend. K about 0.44. Inside radius about 1x thickness.', presets: [g('26', '26 ga', 0.0179), g('24', '24 ga', 0.0239), g('22', '22 ga', 0.0299), g('20', '20 ga', 0.0359), g('18', '18 ga', 0.0478), g('16', '16 ga', 0.0598), g('14', '14 ga', 0.0747), g('12', '12 ga', 0.1046)] },
    { id: 'stainless', name: 'Stainless 304', family: 'metal', bendable: true, scored: false, kFactor: 0.38, minRadiusFactor: 1.5, maxFold: 120, springback: 'high', note: 'Work-hardens. K about 0.38. Inside radius about 1.5x thickness. High springback.', presets: [g('24', '24 ga', 0.025), g('22', '22 ga', 0.031), g('20', '20 ga', 0.037), g('18', '18 ga', 0.050), g('16', '16 ga', 0.062)] },
    { id: 'copper', name: 'Copper', family: 'metal', bendable: true, scored: false, kFactor: 0.42, minRadiusFactor: 0.5, maxFold: 150, springback: 'low', note: 'Soft sheet. Small springback.', presets: [g('16oz', '16 oz', 0.022), g('24oz', '24 oz', 0.032), g('32oz', '32 oz', 0.043), g('48oz', '48 oz', 0.064)] },
    { id: 'brass', name: 'Brass', family: 'metal', bendable: true, scored: false, kFactor: 0.40, minRadiusFactor: 1, maxFold: 120, springback: 'moderate', note: 'Harder than copper. Inside radius about 1x thickness.', presets: [g('20', '0.020 in', 0.020), g('32', '0.032 in', 0.032), g('40', '0.040 in', 0.040), g('64', '0.064 in', 0.064)] }
  ];

  function get(id) {
    if (!id) return null;
    return LIST.find((m) => m.id === id) || null;
  }

  function warnings(mat, state) {
    const out = [];
    if (!mat) return out;
    const T = Math.max(0, state.thickness || 0);
    const R = Math.max(0, state.radius || 0);
    const joint = state.joint || 'bend';
    const fold = state.foldDeg || 0;
    const minR = T * (mat.minRadiusFactor || 0);
    const tooTight = mat.bendable && !mat.scored && T > 1e-9 && R + 1e-9 < minR;
    const tooSharp = mat.bendable && mat.maxFold && fold > mat.maxFold + 0.5;
    if (!mat.bendable && joint !== 'miter') {
      out.push({
        id: 'no-fold',
        action: 'miter',
        text: mat.name + ' will not fold. Switch to a miter. The bevel is half the angle between the faces.'
      });
    } else if (joint !== 'miter' && (tooTight || tooSharp)) {
      const why = tooTight
        ? 'The inside radius ' + R.toFixed(3) + ' in is under the ' + mat.minRadiusFactor + 'x thickness this sheet needs (' + minR.toFixed(3) + ' in). It can crack or the corner will not match.'
        : 'The fold is ' + fold.toFixed(1) + ' deg, past the ' + mat.maxFold + ' deg ' + mat.name + ' holds without cracking' + (mat.springback === 'high' ? ' or springing open' : '') + '.';
      out.push({ id: 'sharp', action: 'miter', text: why + ' A miter keeps the outside corner.' });
    } else if (joint === 'miter' && mat.bendable && !tooTight && !tooSharp && fold > 1 && fold <= (mat.maxFold || 180)) {
      out.push({
        id: 'can-bend',
        level: 'info',
        action: 'bend',
        text: mat.name + ' can fold this ' + fold.toFixed(1) + ' deg corner' + (mat.scored ? ' with a score' : '') + '. A bend keeps one piece. A miter is two cut edges.'
      });
    }
    if (mat.springback === 'high' && joint !== 'miter' && mat.bendable && !tooTight && !tooSharp) {
      out.push({ id: 'spring', level: 'info', text: mat.name + ' springs back. Overbend a few degrees, or raise the K-factor if the flat pattern comes out long.' });
    }
    return out;
  }

  return { LIST: LIST, get: get, warnings: warnings };
});
