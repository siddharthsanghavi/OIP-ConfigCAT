# XPlanar Table

A table of square motor tiles with movers that float over it and travel anywhere on it. The part is
[examples/parts/xplanar-table](../examples/parts/xplanar-table/part.js), in the full edition only
([editions.md](editions.md)). It models Beckhoff's XPlanar for layout and sequence work. Beckhoff did not make or check
it.

## Sending movers

Stations are rows of the part's table: the station's number, the tile along, the tile across (both from 1) and the angle
to stand at. A mover starts at the station with its own number. Each mover has two tags that matter:

| Tag | Direction | Value |
|---|---|---|
| `Mover n go to station` | program to part | the station to travel to; the mover sets off when it changes |
| `Mover n at station` | part to program | the station it stands at, 0 while it travels |

A mover has arrived when the two are equal. Each also gives its X and Y in millimetres from the corner of tile 1, 1. Movers
that no program drives go round the stations by themselves, unless `Run by itself` is off.

`Hold the load while travelling` grips what stands on a mover from setting off until arrival. It stands in for the nest a
real mover carries.

## Showing real movers

With `Control` on **Show real movers** each mover stands where a real or simulated one stands
([real-axes.md](real-axes.md)). Real coordinates are counted from the front left corner: X along the table, Y away from
the front, and C turning from X toward Y. `X at the corner` and `Y at the corner` shift them. This is not how the X and Y
tags above are counted, where Y runs toward the front.

## Keeping apart

Every mover size fits inside one tile. A mover holds the tile it stands on and claims the next ones before it drives onto
them, as far ahead as it needs to brake, so two never overlap. Routes run along the tiles and a mover stops at each corner.

- The mover sent first goes first. One that is waiting, or was never sent anywhere, steps aside for it.
- A mover at its station is never pushed off it, since a machine may be working on its load. One that stands across the
  only way through blocks it. The `Blocked tag` turns true once a mover has waited two seconds.
- 155 x 235 and 235 x 235 mm movers swing over the neighbouring tiles when they turn, so they wait for those to be clear.
  Standing at an angle that is not a multiple of 90 degrees, they keep those tiles.

Put stations along the edges and leave a lane of free tiles between them.

## Where the numbers come from

Beckhoff's product pages, read on 2027-01-02: the
[APS4322 tile](https://www.beckhoff.com/en-us/products/motion/xplanar-planar-motor-system/apsxxxx-xplanar-tiles/aps4322-0000-0000.html)
(240 x 240 x 67 mm, 2 m/s, 10 m/s2) and the
[mover list](https://www.beckhoff.com/en-en/products/motion/xplanar-planar-motor-system/tabular-product-overview/) (sizes
and loads). The 1 to 5 mm flying height is from the XPlanar catalog. The shapes are our own.

## Not modelled

- Free paths: real movers can cut corners, pass closer than a tile apart, tilt and change height as they travel.
- Force. Speed and acceleration are limits you set, and the load is not checked against the mover's rating.
- Where on the tiles a full turn is allowed. The tile's data sheet gives 5 degrees either way in general.
- Commands to a real XPlanar. The table can only show where its movers stand.

[examples/projects/xplanar-cell](../examples/projects/xplanar-cell) is a worked example: four movers taking products from
loading through two work stations to unloading (`npm run test-project -- examples/projects/xplanar-cell`).
