# XTS Track

A loop of linear motor modules with movers that each travel on their own. The part is
[examples/parts/xts-track](../examples/parts/xts-track/part.js), in the full edition only ([editions.md](editions.md)).
It models Beckhoff's XTS for layout and sequence work. Beckhoff did not make or check it.

## The loop

Two straights of 250 mm modules and two 180 degree curves of 500 mm, lying flat. The loop is twice the straight length
plus 1 m. The curve's curvature ramps up and down, so it is not an arc. One number sets the ramps, chosen so that
the curve comes out 267 mm over. Its depth then comes out at 194.9 mm, where the published figure is 194.5.

A position is metres along the loop from the start of the front straight, in the direction of travel. It does not wrap:
after one lap a mover stands at its old position plus the loop length, which the `Loop length tag` gives.

`Guide` picks Beckhoff's rail or Hepco's GFX 1-Trak Lite with one of its movers, which sets the mover's length
([gfx-track.md](gfx-track.md)). The motion is in [_shared/moverTrack.js](../examples/parts/_shared/moverTrack.js), which the GFX
tracks use too.

## Who drives the movers

| Control | The program | The part |
|---|---|---|
| Stations | may hold a mover with the station's release tag | stops every mover at each station, for its dwell time |
| Keep moving | nothing | sends the movers round without stopping |
| Target position | writes each mover's target | runs the move at the set speed and acceleration |
| Follow PLC setpoints | plans the motion, and writes each mover's set position every scan | goes there at once, up to the set speed |
| Show real movers | nothing | goes where a real or simulated track's PLC says each mover stands ([real-axes.md](real-axes.md)) |

Follow is the way to use PLCopen blocks: an `MC_MoveAbsolute` per mover on its own `AXIS_REF`, with `SetPosition` written
to the mover's target tag ([motion-control.md](motion-control.md)).

A mover keeps clear of its neighbours in every mode but the last. It brakes in time to stop short of where the one ahead
could stop. The least distance between centres is the mover or its carrier, whichever is longer, plus 2 mm.

`Hold the product` grips what stands on a carrier while its mover travels or queues, and opens when the mover stands at
a station or on its target. It stands in for the fixture a real mover carries.

## Where the numbers come from

Beckhoff's product pages, read on 2027-01-02:
[AT2000](https://www.beckhoff.com/en-en/products/motion/xts-linear-product-transport/at2xxx-ath2xxx-xts-motor-modules/at2000.html)
(250 x 39.1 x 96 mm, 4 m/s, 10 g),
[AT2050](https://www.beckhoff.com/en-en/products/motion/xts-linear-product-transport/at2xxx-ath2xxx-xts-motor-modules/at2050.html)
(500 mm, 180 degrees, 306.7 x 194.5 mm overall, 267 mm across) and
[AT9011](https://beckhoff.com/en-en/products/motion/xts-linear-product-transport/at8x00-at9xxx-ath9xxx-xts-guide-rails-and-movers/at9011.html)
(70 mm long, 2 mm between movers). The shapes are our own.

## Not modelled

- Force. Speed and acceleration are limits you set, and no check says whether a mover can reach them with its load. The
  published continuous force is 30 N for the 5-pin magnet plates.
- A loop standing upright, curves other than 180 degrees, and open tracks. Two ovals that
  exchange movers are the [GFX TMS Track](gfx-track.md).
- Commands to a real XTS. The track can only show where its movers stand.

[examples/projects/xts-loop](../examples/projects/xts-loop) is a worked example: three stations that load, work on and
unload a product (`npm run test-project -- examples/projects/xts-loop`).
