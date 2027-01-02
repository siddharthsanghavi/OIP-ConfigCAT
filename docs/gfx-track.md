# GFX tracks

HepcoMotion makes guides that carry the movers of Beckhoff's XTS on V wheels, for heavier loads than the plain rail.
Three of them are modelled, in the full edition only ([editions.md](editions.md)). Neither company made or checked them.

| Guide | Part | Shape |
|---|---|---|
| GFX 1-Trak Lite | [XTS Track](xts-track.md), with `Guide` set to one of its movers | the XTS oval, 267 mm over |
| GFX PRT2 | [GFX PRT2 Track](../examples/parts/gfx-track/part.js) | an oval with 637 mm round ends, or a full ring when the straight length is 0 |
| GFX TMS | [GFX TMS Track](../examples/parts/gfx-tms/part.js) | two 1-Trak Lite ovals, one above the other, and a slide that moves movers between them |

TMS is Hepco's Track Management System.

The movers run and queue as they do on the XTS Track, with the same control modes, stations and tags
([xts-track.md](xts-track.md)). The shared code is [_shared/moverTrack.js](../examples/parts/_shared/moverTrack.js) for the
motion and [_shared/gfxGuide.js](../examples/parts/_shared/gfxGuide.js) for the guide and the mover sizes.

## The transfer slide

The slide carries one 250 mm module of the back straight, with its piece of guide, between the two ovals. A mover may
enter that stretch only while the slide stands at the mover's own level. Otherwise it waits in front of it.

| Transfer slide | What happens |
|---|---|
| Swaps movers on its own | the next mover that arrives is taken to the other level, and the slide then brings one back |
| Goes where the program says | the slide goes to the level in its level tag, 1 for the lower and 2 for the upper |

Under program control the `Take a mover along` tag says whether the slide waits for a mover or goes empty. The slide waits
while the other oval is full. The part reports the level the slide stands at (0 while it moves), the number of the mover on
it, and how many movers are on the upper oval. The slide does not start while a mover is half on it.

A station has a level as well as a position. The GFX TMS Track has no `Show real movers` mode, since one axis position does
not say which oval a mover is on. The other two do ([real-axes.md](real-axes.md)).

[examples/projects/gfx-tms-loop](../examples/projects/gfx-tms-loop) is a worked example: boxes are loaded on the upper oval,
come down on the slide and are unloaded below (`npm run test-project -- examples/projects/gfx-tms-loop`).

## Where the numbers come from

Read on 2027-01-02:

- Mover lengths, wheel sizes, the 637 mm ring and the 4 m/s limit:
  [GFX catalogue](https://download.beckhoff.com/download/Document/Catalog/Beckhoff_GFX_Hepco_Guidance_Systems_for_XTS_e.pdf).
- The transfer slide:
  [GFX TMS](https://www.hepcomotion.com/product/driven-track-systems/gfx-tms-guidance-system-for-beckhoff-xts/). The page gives
  a ballscrew slide, stacked circuits, and a cycle as fast as 0.4 s. It gives no stroke, load or size for that cycle.
  `Transfer time` starts at 1 s and goes no lower than 0.4 s, whatever the height between the ovals.

The slide's place in the loop, its size and the shapes are our own. Ask Hepco for a drawing before you plan a machine by it.

## Not modelled

- Loads. The catalogue's typical payloads are shown with the mover choice and nothing checks them.
- Force, as on the XTS Track.
- The 1274 mm ring, GFX-r, GFX Agile, the hygienic guide, side by side circuits, and more than two levels.
- DTS and other tracks where a belt pulls the carriages.
