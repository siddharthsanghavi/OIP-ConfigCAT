# I/O racks

`src/core/hardware/` describes control hardware by what it does. It has no scene and no drawing: it is
the model that a panel layout ([control-panels.md](control-panels.md)), a wiring map and an I/O list can all read.

- [modules.ts](../src/core/hardware/modules.ts): the generic catalogue. A module has a kind (head, I/O, power feed, supply,
  end cover), its width, height and depth, its terminals and what each carries, and the current it draws. The figures are ordinary values to
  plan with, not a data sheet's.
- [rack.ts](../src/core/hardware/rack.ts): `rackAddresses` gives each channel an IEC address from the order on the rail,
  and `checkRack` says what would stop the rack working.
- [wiring.ts](../src/core/hardware/wiring.ts): `checkWire` says whether two terminals may be joined.

A vendor's catalogue is a pack: a list of modules of the same shape, added with `catalogueOf(GENERIC_MODULES, pack)`. The
generic list names no vendor.

## Addresses

- Racks are numbered one after another, and modules from left to right.
- A digital module starts on a new byte. Two four-channel modules are `%IX0.0` to `%IX0.3` and `%IX1.0` to `%IX1.3`.
- An analog channel is one word: `%IW0`, `%IW1`.
- Bits and words are numbered apart, so `%IX0.0` and `%IW0` are two points. The simulator and a Modbus link keep them so.
  A controller that maps both onto the same bytes needs a word base past the bytes the bits use.
- A safety module's channels belong to the safety controller and get no address.

## Checks

- The rack starts with one head, and nothing follows the end cover.
- The current the head supplies on the internal bus covers every module up to each point on the rail.
- The modules on one field power group draw no more than 10 A. A power feed starts a new group.
- The rack's 24 V supplies deliver what its modules can draw.
