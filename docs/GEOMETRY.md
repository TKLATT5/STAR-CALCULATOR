# Geometry

Star Calculator’s designed surface is the **outside** of the star (the side away from the wall). Distances inside the app are inches. Display units only multiply those inches by 1, 2.54, or 25.4. Templates and DXF are true size: 1 inch in the file is 1 inch on the material. They are not scaled to fit a page. Template PDFs set the viewer preference `PrintScaling /None` and draw a 1-inch ruler so a print at 100% / Actual Size can be checked.

Thickness 0 and inner-point lift 0 leave the original kite net, strut lengths, and template outlines alone.

## The panel

A point of the star is one kite. In the code’s letters, **C** is the outer tip on the wall, **B** and **D** are the valleys on either side, and **Z** is the raised center.

The kite is not one flat facet. It is two triangles, **Z–B–C** and **Z–D–C**, joined along the ridge **Z–C**. Three points are always planar, so each half is a true facet. The quad **B–Z–D–C** is warped: the valley chord **B–D** does not lie in one plane with the ridge. The flat pattern is the unfolding of those two triangles about **Z–C**, so the cut edges **ZB, ZC, ZD, BC, CD** match the 3D model.

The original paper-thin net (lift 0, thickness 0) is still built the way it always was, from the 3D chord **B–D** plus the four boundary edges. That drawing is what existing templates use. It is not the same as the triangle unfold: the drawn fold is longer than the straight 3D ridge. New features do not replace that net. As soon as thickness or valley lift is non-zero, templates, the worksheet diagram, and DXF switch to the triangle unfold so the outside surface matches the model on screen.

## Lifted valleys

Outer tips stay on the wall, `Y = 0`. Inner tips move to `Y = innerLift`, toward the apex (`Y = height`). The apex stays at `height`.

`innerLift = 0` is the flat base. The gap at each valley is exactly `innerLift` (the vertical distance from that vertex to the wall). The opening is the perimeter edge from a lifted valley to an outer tip, which now leaves the wall. The 3D view draws that drop, a wall ring, and a backlight behind the wall so the gap reads as a place for light to spill out.

Strut length to an inner tip is `hypot(inner radius, height − innerLift)`. At lift 0 that is the original `hypot(inner radius, height)`.

## Dihedral, miter, and bend

Outward normals point to the room (`+Y`). For two faces the **fold angle** θ is the angle between those normals:

- θ = 0° means the faces are flat to each other
- θ = 90° is a square corner (a cube’s adjacent faces)

The **internal dihedral** through the material is `180° − θ`.

The **bevel** you set on a saw, measured from a square cut, is `θ / 2`. A square corner is a 45° bevel on each piece. The cut passes through the outside corner. The outside face is the marked face; the waste is on the wall side. The inside edge lands inset from the outside edge. Along the angle bisector the inside corner is `T / sin((180° − θ) / 2)` back from the outside corner. Brace height in the 1:1 template is shortened by that inset when thickness is greater than 0, so the brace meets the inside of the ridge instead of the outside skin. At thickness 0 the brace is unchanged.

**Miter** keeps the outside outline exactly the developed outside surface and prints the bevel on each edge. **Bend** is for folding one sheet (the usual sheet-metal build). The flat pattern holds the outside mold lines and removes the bend deduction across the ridge.

Bend allowance, outside setback, and bend deduction (`θ` in radians, `R` inside radius, `T` thickness, `K` K-factor):

```
BA   = θ (R + K T)
OSSB = tan(θ / 2) (R + T)
BD   = 2 OSSB − BA
```

Each wing of the kite moves toward the ridge by `BD / 2`. The ridge length does not change. `T = 0` and `R = 0` gives `BA = BD = 0`. The app only applies this when thickness is greater than 0; a paper pattern is not rewritten.

K-factor defaults to **0.44**, in the usual air-bend range for mild steel (about 0.33 for a tight bend, 0.50 for a neutral axis on the mid-plane). Inside radius defaults to one times thickness, which is a common minimum for mild steel sheet, and can be set on its own. Gauge presets are Manufacturers’ Standard Gage nominal steel thicknesses (26 ga 0.0179 in through 11 ga 0.1196 in). Other materials, including aluminum and wood, use the numeric thickness; aluminum gauges are not the same numbers.

Perimeter edges are free edges, not a joint between two facets. The template labels the angle between the facet and the wall. At 0° the facet is parallel to the wall; at 90° it stands straight off the wall.

## What is gated

`PRO_FEATURES` in `app-extras.js` lists `extraPaper`, `dxf`, and `material`. `material` covers thickness, miter, bend allowance, and inner-point lift. Set a flag to `false` to move that feature into the free tier. On the web build every feature stays available and nothing is charged. On Android the free tier is thickness 0 and lift 0: design, 3D, worksheet, SVG, PNG, and Letter templates.

## Checks

`node tests/geometry.test.mjs` checks the cube and flat-sheet angles, the bend formulas, a lifted valley’s gap and edge lengths, and that a thickness slab is offset by exactly `T` along the inward normal.
