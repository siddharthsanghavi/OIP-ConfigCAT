# ATRO robots

Beckhoff's ATRO is a robot system in modules: motor modules with the drive inside, links, bases and flanges, bolted
together into the arm a machine needs. Here a list of those modules makes a robot part. Each motor module is a joint, and
the robot runs like any other in the app: waypoints, jobs and the PLC handshake
([part-authoring-guide.md](part-authoring-guide.md), "Robots: let the host run the controller").

- The catalog has two made up: the **ATRO 6-Axis Robot** and the **ATRO Palletizing Robot**, with five joints.
- **Import part > A robot from modules…** opens a window to choose the modules. It starts from a robot of four, five, six or
  seven joints, shows the arm and about how far it reaches, and adds the robot to the project and the scene.
- The Inspector lists the modules of a selected robot. **Change modules…** puts another robot in its place. Its tags and
  settings stay. Its waypoints and jobs stay only when the number of joints does, and need teaching again all the same,
  since they are joint angles.

[examples/projects/atro-cell](../examples/projects/atro-cell) runs both: one robot moves boxes between belts, the other
stacks them on a pallet.

## How modules join

The list runs from the base to the flange. An angled module (a motor or a link of type L) turns the arm a quarter turn.
The angle beside it says how the module is turned on the face below it, which decides where the next one points. A motor's
joint is at the face away from the base, or at the lower one with **Reversed** ticked.

The list must start with a base, end with a flange, hold one to eight motor modules, and never go up a size on the way.

## What is not Beckhoff's

The order codes, kinds, size steps and gear ratios come from Beckhoff's product overview. Its public pages give no
dimensions, torques or joint speeds, so:

- **Sizes are estimates**, chosen so that the robots reach what was announced for the system, 0.6 to 1.3 m. Check a
  layout against Beckhoff's drawings.
- **The joint speed is a setting**, 90 °/s to start with, and not a rating.
- **Payload is not checked**, and neither is whether two modules bolt together directly (some links are male at both ends).
- A joint turns one full turn either way. The real one turns without end.
- The shapes are drawn here, and are not taken from Beckhoff's models. T and X links, for arms that branch, are left out.

## Where it lives

- [modularArm.ts](../src/core/robot/modularArm.ts) turns a module list into a part, and names no vendor.
- [packs/atro.ts](../src/core/hardware/packs/atro.ts) holds the modules and the robots to start from. Put measured sizes
  there, then rewrite the two catalog parts with `npx vitest run src/sim/atroRobot.test.ts --update` and
  `npm run parts:record`. The example's waypoints need teaching again after that.
- [AtroRobot.tsx](../src/editor/components/AtroRobot.tsx) is the window and the Inspector list.

The unbranded version has none of this but `modularArm.ts` ([editions.md](editions.md)). Gated by
`e2e/verify-module-robot.mjs`.
