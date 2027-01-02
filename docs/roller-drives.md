# Roller drives

A motor-driven roller conveyor is a row of zones. Each zone has one motor roller, which turns the zone's other rollers
through bands, and a photo-eye. A drive card runs two or four motor rollers, reads their eyes, and talks to the PLC.

## The conveyor

The [Zoned Roller Conveyor](../examples/parts/zoned-roller-conveyor/part.js) is a bed of four zones. `Zone control` says
who decides which zones run:

- **Drive card (zero pressure).** A zone holding a load stops while the zone ahead is full, so loads queue without
  touching. The program can stop the bed (run tag) and hold the last load (release tag). A `Train` release starts every
  load together. A `Singulated` one starts each when the load ahead has reached and left the next eye.
- **PLC runs each zone.** The program reads the four eye tags and drives the four run tags.

A zone has to be longer than the longest load. Loads put down closer together than a zone can share one, and wait in it
together. To chain two beds, release the upstream one while the downstream one's full tag is false.

`Fastest speed`, `Slowest speed` and `Acceleration` are the motor roller's. A command outside the range runs at the
nearest end of it.

## Rollers and cards

[rollerDrives.ts](../src/core/hardware/rollerDrives.ts) describes motor rollers and cards and names no vendor.
`checkDrivePairing` says what stops a card running a roller, and `rollerSpeedRange` gives the speeds for a gear ratio, to
set on the conveyor.

In the full version, selecting the conveyor shows **Rollers and Cards** in the Inspector
([driveSetup.tsx](../src/editor/components/inspector/driveSetup.tsx)). Picking a motor roller suggests the slowest
gearing that reaches the conveyor's speed, and a card that fits. The choice sets the conveyor's slowest and fastest speed
and the number of cards drawn on it. The section says what is wrong with a pair, or which card and channel runs each zone,
the card setting that matches `Zone control` and `Release`, and what the card calls its signals. The choice is kept on the
part as catalogue ids, in the hidden `driveSetup` param. The unbranded version leaves the section out and keeps the ids.

It is a plan, not a link: nothing here talks to a real card yet.

The check that matters most is where the motor's electronics are. A card that drives the motor's three phases needs a
roller with no controller inside. A roller with its own controller needs a card that sends it a speed, by an analog
voltage or over CANopen.

[packs/rollerDrives.ts](../src/core/hardware/packs/rollerDrives.ts) lists real products with the makers' published
figures and where each came from. It names vendors, so nothing in the unbranded build may import it
([editions.md](editions.md)).

- Interroll's EC5000 has its controller inside, so a Beckhoff EP7402 cannot run it. Interroll's MultiControl can: it
  runs four, speaks EtherCAT, and comes in an AI version for the analog rollers and a BI version for the CANopen ones.
- Pulseroller's Senergy-Ai has none inside, which is what the EP7402 needs. Beckhoff names the maker as compatible but
  publishes no list of models, so confirm the exact roller and its cable with them.

An empty result means the published figures agree. It is not either maker's approval of the pair.
