# Control panels

A scene can hold control panels: enclosures laid out to scale, each with the rails and wiring ducts on its mounting plate
and the devices on them. The Control Panels window (the toolbar's cabinet button, or PLC > Control Panels) edits them.

- [panelItems.ts](../src/core/hardware/panelItems.ts): what can go in a panel, with real sizes. It is the rack modules
  ([io-racks.md](io-racks.md)) and the devices around them: supplies, breakers, contactors, relays, terminals, drives. The
  list names no vendor, and its sizes are ordinary ones to plan with. A vendor's pack adds items of the same shape.
- [panel.ts](../src/core/hardware/panel.ts): the layout, the racks and addresses read from it, `checkPanel`, and
  `validatePanels`, which reads a saved one.
- [panelEdit.ts](../src/core/hardware/panelEdit.ts): the changes, each from one panel to the next.
- [components/panels/](../src/editor/components/panels): the window and its drawing. One SVG unit is one millimetre.

## Where it is kept

`SceneJSON.panels`, a scene setting like its controllers, so it is saved with the project, undoes, and is shared in a room.
A room holds all the panels as one value: when two people change panels at the same moment, the later change stands.
An item the catalogue does not have keeps its place and is saved again as it was, since it may come from a pack this build
lacks.

Positions are millimetres from the mounting plate's top left corner, to a tenth. A device on a rail has its distance along
the rail and is centred on it. A drive is screwed to the plate and has a position of its own.

## Racks and addresses

Nothing about the racks is saved. A rack is a run of modules that touch, starting at a head, because the internal bus
passes through their sides: a gap or another device ends it. Addresses are numbered through the panels in order, each
panel's rails from top to bottom and each rail from left to right. The window shows beside each address the machine field
of the default controller wired to it. A field wired by a variable's name is not matched to its address.

So that a rack stays one rack, a device dropped between two that touch pushes the ones to its right along, and taking one
out closes the run up. A typed position is kept exactly.

## Checks

- Everything is on the plate, on its rail, and in a place of its own.
- Each device's depth, with its rail, leaves the door room to close.
- A device has 20 mm to a wiring duct above or below it. The figure is a planning value of ours.
- A plate-mounted device is not over a rail.
- Designations are used once.
- Each rack passes the rack checks, and the panel's 24 V supplies cover what its modules can draw.

Nothing here is a check against a standard: heat, short-circuit rating and mains clearances are not looked at.

Gated by `panel.test.ts` and `verify-control-panels.mjs`.
