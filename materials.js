// Material library. Properties are shop guidance. They do not alter the
// paper-thin star unless the user picks a material that sets a thickness.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StarMaterials = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // family 'craft' stays usable without Pro. 'metal' bend math stays Pro.
  const LIST = [
    { id: 'paper', name: 'Paper', family: 'craft', thickness: 0.004, bendable: true, scored: true, foldFactor: 0.5, minRadiusFactor: 0, maxFold: 180, kFactor: null, recommended: 'score', flute: false, minTabFactor: 2, edgeFactor: 2, scoreDepth: 0.5, scoreSide: 'inside' },
    { id: 'cardstock', name: 'Cardstock', family: 'craft', thickness: 0.012, bendable: true, scored: true, foldFactor: 0.5, minRadiusFactor: 0.5, maxFold: 160, kFactor: null, recommended: 'score', flute: false, minTabFactor: 2, edgeFactor: 2, scoreDepth: 0.5, scoreSide: 'inside' },
    { id: 'chipboard', name: 'Chipboard', family: 'craft', thickness: 0.024, bendable: true, scored: true, foldFactor: 0.6, minRadiusFactor: 1, maxFold: 120, kFactor: null, recommended: 'score', flute: false, minTabFactor: 2.5, edgeFactor: 2, scoreDepth: 0.45, scoreSide: 'inside' },
    { id: 'corrugated-sw', name: 'Single-wall corrugated', family: 'craft', thickness: 0.125, bendable: true, scored: true, foldFactor: 1, minRadiusFactor: 1, maxFold: 120, kFactor: null, recommended: 'score', flute: true, minTabFactor: 3, edgeFactor: 2, scoreDepth: 0.4, scoreSide: 'inside' },
    { id: 'corrugated-dw', name: 'Double-wall corrugated', family: 'craft', thickness: 0.250, bendable: true, scored: true, foldFactor: 1.5, minRadiusFactor: 2, maxFold: 90, kFactor: null, recommended: 'score', flute: true, minTabFactor: 3, edgeFactor: 2.5, scoreDepth: 0.35, scoreSide: 'inside' },
    { id: 'foamboard', name: 'Foam board', family: 'craft', thickness: 0.188, bendable: false, scored: false, foldFactor: 0, minRadiusFactor: 0, maxFold: 0, kFactor: null, recommended: 'miter', flute: false, minTabFactor: 3, edgeFactor: 2, scoreDepth: 0, scoreSide: '' },
    { id: 'plywood', name: 'Craft plywood', family: 'wood', thickness: 0.250, bendable: false, scored: false, foldFactor: 0, minRadiusFactor: 0, maxFold: 0, kFactor: null, recommended: 'miter', flute: false, minTabFactor: 3, edgeFactor: 2, scoreDepth: 0, scoreSide: '' },
    { id: 'mdf', name: 'MDF', family: 'wood', thickness: 0.250, bendable: false, scored: false, foldFactor: 0, minRadiusFactor: 0, maxFold: 0, kFactor: null, recommended: 'miter', flute: false, minTabFactor: 3, edgeFactor: 2, scoreDepth: 0, scoreSide: '' },
    { id: 'hardwood', name: 'Hardwood', family: 'wood', thickness: 0.500, bendable: false, scored: false, foldFactor: 0, minRadiusFactor: 0, maxFold: 0, kFactor: null, recommended: 'miter', flute: false, minTabFactor: 3, edgeFactor: 2, scoreDepth: 0, scoreSide: '' },
    { id: 'acrylic', name: 'Acrylic', family: 'metal', thickness: 0.118, bendable: false, heatBend: true, scored: false, foldFactor: 0, minRadiusFactor: 2, maxFold: 90, kFactor: null, recommended: 'miter', flute: false, minTabFactor: 3, edgeFactor: 2, scoreDepth: 0, scoreSide: '' },
    { id: 'aluminum', name: 'Aluminum sheet', family: 'metal', thickness: 0.040, bendable: true, scored: false, foldFactor: 0, minRadiusFactor: 1, maxFold: 135, kFactor: 0.44, recommended: 'bend', flute: false, minTabFactor: 2, edgeFactor: 1.5, scoreDepth: 0, scoreSide: '' },
    { id: 'mild-steel', name: 'Mild steel', family: 'metal', thickness: 0.0299, bendable: true, scored: false, foldFactor: 0, minRadiusFactor: 1, maxFold: 135, kFactor: 0.44, recommended: 'bend', flute: false, gauges: true, minTabFactor: 2, edgeFactor: 1.5, scoreDepth: 0, scoreSide: '' },
    { id: 'copper', name: 'Copper sheet', family: 'metal', thickness: 0.032, bendable: true, scored: false, foldFactor: 0, minRadiusFactor: 0.5, maxFold: 150, kFactor: 0.42, recommended: 'bend', flute: false, minTabFactor: 2, edgeFactor: 1.5, scoreDepth: 0, scoreSide: '' },
    { id: 'stainless', name: 'Stainless sheet', family: 'metal', thickness: 0.030, bendable: true, scored: false, foldFactor: 0, minRadiusFactor: 1.5, maxFold: 120, kFactor: 0.38, recommended: 'bend', flute: false, minTabFactor: 2.5, edgeFactor: 2, scoreDepth: 0, scoreSide: '' },
    { id: 'custom', name: 'Custom', family: 'custom', thickness: 0, bendable: true, scored: false, foldFactor: 0.5, minRadiusFactor: 1, maxFold: 135, kFactor: 0.44, recommended: 'bend', flute: false, minTabFactor: 2, edgeFactor: 2, scoreDepth: 0.5, scoreSide: 'inside' }
  ];

  function get(id) {
    return LIST.find((m) => m.id === id) || null;
  }

  // Shop warnings. Angles are degrees. Radius and thickness are inches.
  function warnings(mat, state) {
    const out = [];
    if (!mat || mat.id === 'custom' && !(state.thickness > 0)) return out;
    const T = state.thickness || 0;
    const R = state.radius || 0;
    const joint = state.joint || 'bend';
    const fold = state.foldDeg || 0;
    if (!mat.bendable && joint !== 'miter' && !mat.scored) {
      out.push({
        id: 'no-fold',
        text: mat.name + ' does not fold. Cut a miter instead. Bevel is half the fold angle between the faces.'
      });
    }
    if (mat.heatBend && joint !== 'miter') {
      out.push({
        id: 'heat',
        text: 'Acrylic does not cold-fold. Heat-bend only if the inside radius is at least ' + mat.minRadiusFactor + '× the thickness, or switch to a miter.'
      });
    }
    if (mat.bendable && !mat.scored && T > 0 && R + 1e-9 < T * mat.minRadiusFactor) {
      out.push({
        id: 'radius',
        text: 'Inside radius ' + R.toFixed(3) + ' in is tighter than ' + mat.name + ' allows (' + mat.minRadiusFactor + '× thickness). Open the radius or switch to a miter.'
      });
    }
    if (mat.bendable && mat.maxFold && fold > mat.maxFold + 0.5 && joint !== 'miter') {
      out.push({
        id: 'sharp',
        text: 'This fold is ' + fold.toFixed(1) + '°, past the ' + mat.maxFold + '° ' + mat.name + ' stays happy with. A miter keeps the outside corner.'
      });
    }
    if (mat.scored && T > 0) {
      const depth = Math.round((mat.scoreDepth || 0.5) * 100);
      out.push({
        id: 'score',
        level: 'info',
        text: 'Score the ' + (mat.scoreSide || 'inside') + ' face about ' + depth + '% of the thickness. Do not cut through. Flute direction, if any, runs along the score.'
      });
    }
    return out;
  }

  return { LIST: LIST, get: get, warnings: warnings };
});
