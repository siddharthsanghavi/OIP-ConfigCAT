# Pneumatics

Three parts move or switch with air. Both editions have them, and they name no maker.

- The [Air Cylinder](../examples/parts/air-cylinder/part.js) pushes a plate. Its `Valve` says what the coils do: one coil
  with a spring return, two coils that hold the last position, or two coils with a closed centre that stops the rod when
  both are off. Two switches report the ends of the stroke. It mounts on a conveyor's side, or stands on a post.
- The [Pneumatic Pick-and-Place](../examples/parts/air-pick-and-place/part.js) is two slides and a parallel gripper on a
  column. Each motion has one coil and a switch at each end, and the gripper reports whether it holds a part. Use runs one
  cycle when no program drives it. `Part width` sets what the fingers are made for: a part wider than that is not
  gripped properly in a real machine, and the simulator does not check it.
- The [Valve Manifold](../examples/parts/valve-manifold/part.js) is a row of valves with a fieldbus head. The program sends
  its coils as one number, two bits a station, and its lamps show them. It does not feed the cylinders: set each
  cylinder's own coil tags from the same logic.

Motions run at the speed set on the part. The air itself is not simulated: a load does not slow a cylinder, and nothing
is stalled by too little force. The figures below are there to check that.

## Products

[pneumatics.ts](../src/core/hardware/pneumatics.ts) works out force, air use and what a gripper holds, and names no maker.

- Force is pressure times piston area, less the rod's area on the way back, with no friction.
- Air use is the swept volume out and back at normal conditions, without the tubes.
- A gripper's load is what friction alone holds, with a pad friction of 0.2 and a safety factor of 4. Fingers shaped to
  the part hold more.

In the full version, selecting one of the three parts shows **Air Hardware** in the Inspector
([airSetup.tsx](../src/editor/components/inspector/airSetup.tsx)). Choosing a cylinder sets the bore and rod, and choosing
a gripper sets the jaw stroke. The section says what the choice pushes, holds and uses, and warns when the part is set to
a stroke, speed or pressure the maker does not list. The choice is kept on the part as catalogue ids, in the hidden
`airSetup` param. The unbranded version leaves the section out and keeps the ids.

[packs/pneumatics.ts](../src/core/hardware/packs/pneumatics.ts) lists the Festo and SMC products, with the document each
figure is from. It names vendors, so nothing in the unbranded build may import it ([editions.md](editions.md)).
`pneumatics.test.ts` compares the force of every cylinder and slide size with the one its maker prints.

It is a plan, not a link: nothing here talks to a real valve terminal. Mounting dimensions are not in the pack, and the
parts are drawn from the bore and stroke, not from a maker's drawing.

## Example

[examples/projects/pneumatic-station](../examples/projects/pneumatic-station) is a PLC-run station: the pick-and-place
carries parts from one belt to another, and a cylinder pushes every second one off. Run its test with
`npm run test-project -- examples/projects/pneumatic-station`.
