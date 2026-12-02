# Feature checklist

This is the parity list for the current Star Calculator. Each item from the original page (the commit before the Android and thickness work) and from the version after that work is marked present, and the place it lives now is named.

Rotation is the one control taken off the screen on purpose. The stored value is still there, and the default is still 0 degrees, which is what the templates and DXF assume.

## Original design screen

| Item | Status | Where |
| --- | --- | --- |
| Point count, slider and exact number | Present | Shape |
| Outer radius, slider and exact number | Present | Shape, and the Outer R chip |
| Inner radius, slider and exact number | Present | Shape |
| Lock inner/outer ratio | Present | Shape, the lock button on the inner radius |
| Total height, tip to tip, sets the outer radius | Present | Shape, the Tip to tip field, and the Tip to tip chip |
| Rotation | Removed from the UI | Still stored on a saved design. Default remains 0°, and the math still uses that value. |
| Units: inches, centimeters, millimeters | Present | Settings |
| Apex height, slider and exact number | Present | Shape, and the Apex chip |
| Fill and stroke colors | Present | Settings |
| Project name | Present | Export |
| Outer strut length | Present | Shape, and Measure → Struts |
| Inner strut length | Present | Shape, and Measure → Struts |
| Apex readout | Present | Apex chip, Shape note, and Measure |
| 2D view | Present | 3D / 2D buttons on the preview |
| 3D view, orbit and zoom | Present | Same buttons. Drag orbits, pinch or the wheel zooms. Top and the reset button set the camera. |
| Full screen | Present | The frame button on the preview |
| Click a point for a distance or an angle | Present | Click a letter on the star. The panel is the same point inspector. |
| 2D strut lengths and rise angles | Present | Drawn on the 2D view when the line is long enough to read. Always listed under Measure → Struts. |
| 2D edge lengths | Present | Drawn on the 2D view when the edge is long enough. Always listed under Measure → Edges. |
| 2D footprint width and height | Present | Dimension lines on the 2D view, and Measure → Size |
| 3D strut and edge labels on the model | Relocated | Those labels covered the star. The same lengths are in Measure, and on the 2D view when they fit. |
| Saved designs: save, load, delete | Present | Presets. Rename was added later and is there too. |
| Worksheet PDF | Present | Export → Print worksheet |
| SVG of the star | Present | Export → Export SVG |
| PNG of the star | Present | Export → Export PNG |
| Letter 1:1 templates | Present | Export → Print 1:1 templates |
| Fit readout and resize suggestion | Present | Export, above the template button |

## After thickness, lift, and Android

| Item | Status | Where |
| --- | --- | --- |
| Paper sizes Letter, A4, Tabloid, A3 | Present | Export. Letter stays free. The others are marked Pro on Android. |
| DXF, true units | Present | Export → Export DXF |
| Pro purchase, restore, pending and failed states | Present | The Pro dialog, from Unlock Pro on Android |
| Thickness, slider and exact number | Present | Material |
| Material library | Present | Material. Paper and cardboard are free. Metal gauges, K-factor, and switching to a miter are Pro on Android. |
| Bendability warning and Switch to miter | Present | Material, under the thickness preset |
| Sheet-metal gauge preset | Present | Material |
| Bend or miter | Present | Material |
| Inside bend radius, and “radius matches thickness” | Present | Material, shown for a bend |
| K-factor | Present | Material, with a short explanation of what it changes |
| Valley lift, slider and exact number | Present | Lift. The Gap chip appears when lift is above zero. |
| Ridge bend or bevel readout | Present | Ridge chip when a thickness is set, and Measure → Angles |
| Bend deduction | Present | Material result card, and Measure → Angles when a bend is in use |
| Material note on the worksheet and templates | Present | Printed when thickness or lift is in use |
| About, licenses, privacy policy | Present | The i button on the preview |
| 3D star lying on a measured grid | Present | Design. Squares are 1 in, 1 cm, or 10 mm. |
| Theme, accent color | Present | Settings |
| Named presets, including older saves | Present | Presets |

## Added with this pass

| Item | Status | Where |
| --- | --- | --- |
| Tip to tip as a chip over the model | Present | Preview |
| Overall height including sheet thickness | Present | “With sheet” chip, the Shape note, and Measure → Size. This is the distance from the back of the material to the outside apex. It appears only when thickness is above zero. |
| Valley lift called out next to total height | Present | Shape note, Gap chip, and Measure → Size |
| One measurements list | Present | Measure tab |

The geometry, the rounding, and the 1:1 template scale are unchanged. A default design still produces the same DXF and the same letter and worksheet PDFs as before.

## Cardboard and craft

These controls sit on Export, under the shop template. They stay off until checked, and the shop template button is unchanged.

| Item | Status | Where |
| --- | --- | --- |
| Score lines, dashed mountain and dash-dot valley, with a legend | Present | Export, “Score lines”. Free. |
| Score shifted inside the panel on thick board | Present | Same checkbox, when thickness is at least 0.02 in. The note is on the edge-key page. |
| Glue tabs, one per seam, width and taper | Present | Export, “Glue tabs”. Free. |
| Edge letters so A meets A, panel numbers, outer-tip arrow | Present | Trace template and its edge-key page. Free. |
| 1.00 in square on every trace page | Present | Trace template. Print at 100%. |
| Ruler and protractor sheet, compass for copying a length | Present | Export, “No-printer measurement sheet”. Free. |
| Flute arrow and the cross-flute warning | Present | On the trace template when scoring is on, and Export → Flute direction. Pro on Android. |
| Assembly guide with a diagram for each seam | Present | Export → Assembly guide. Pro on Android. |

`PRO_FEATURES` in `app-extras.js` is where those gates are flipped. `craftBasics` false keeps the free tools free. `craftFlute` and `craftAssembly` true makes those two Pro.

## Tab and slot

Off until the Export checkbox is on, so the shop template and DXF stay unchanged.

| Item | Status | Where |
| --- | --- | --- |
| Straight tabs and slots, one set per seam | Present | Export, “Tab and slot instead of glue”. Free for cardboard. |
| Press, snug, and loose clearance | Present | Fit menu. Cardboard defaults to press. Wood, acrylic, and metal default to snug. |
| Kerf, dogbone and T-bone, bend-over, twist, barbed snap | Present | Same panel. Pro on Android. |
| Angle-aware slot width from the valley dihedral | Present | Same panel. Pro on Android. |
| Closing seam | Present | A straight or twist tab on the last seam becomes a bend-over when the sheet can fold. A rigid sheet flags that seam in the assembly guide. |
| Matching letters | Present | Trace template and the edge key. A tab and its slot share a letter. |

## Shop files

The original DXF and SVG buttons are unchanged. The shop block under them is the layered export.

| Item | Status | Where |
| --- | --- | --- |
| R12 DXF and SVG with CUT, CUT_INNER, SCORE_MOUNTAIN, SCORE_VALLEY, ENGRAVE, REFERENCE | Present | Export → Layered DXF / Layered SVG. Pro on Android. |
| Kerf offset on the cut, outward on parts and inward on holes | Present | “Offset cuts by the kerf”. Uses the kerf field. Pro. |
| Bend reliefs from the sheet thickness | Present | “Bend reliefs”. Sheet metal only. Pro. |
| Nesting on 4×8 ft, 24×12 in, a 600×400 mm bed, or a custom sheet | Present | Sheet menu. Reports sheets and how much of the stock is used. Pro. |
| One-page 1:1 PDF, and Letter/A4 tiles with overlap, crop marks, and a tile map | Present | Wide-format PDF and Tiled PDF. Pro. |
| Title block | Present | Every shop sheet: name, points, size, material, thickness, 1:1, units, date, page. |
