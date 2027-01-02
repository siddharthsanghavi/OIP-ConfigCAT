# Servo drives

Three parts move on one servo each:

| Part | Moves | By default the program drives it with |
|---|---|---|
| [Linear Servo Axis](../examples/parts/linear-axis/part.js) | a table along a rail, by a linear motor or a servo motor and belt | a row of taught positions and Execute |
| [Electric Cylinder](../examples/parts/electric-cylinder/part.js) | a plate on a rod | one BOOL, out or in |
| [Servo Rotary Table](../examples/parts/rotary-table/part.js) | a round table, through a gearhead | Execute, one station a time |

Each can also move to a target tag on Execute, or follow a setpoint the program streams every scan
([motion-control.md](motion-control.md), "Driving a part from a PLC axis"). The signals and the handshake are the
gantry's, kept in [_shared/servoDevice.js](../examples/parts/_shared/servoDevice.js).

Loads ride on the axis and the table by friction, so a hard start leaves a loose load behind. `Clamp` holds it. A load on
an axis that follows setpoints needs the clamp even at a gentle acceleration: the program writes a new setpoint each scan,
and when scans and simulation steps do not line up the axis moves in uneven steps that shake a loose load off.

[examples/projects/servo-station](../examples/projects/servo-station) runs all three: the axis carries a box, the cylinder
pushes it onto the table, and the table turns it half way round.

## Motor and drive

In the full version, selecting one of these parts shows **Motor and Drive** in the Inspector
([servoSetup.tsx](../src/editor/components/inspector/servoSetup.tsx)). Picking a motor suggests the smallest gearhead and
drive that can move the axis as it is set up. Picking a cylinder also sets the part's stroke and body size, and lowers its
speed and acceleration to what the cylinder allows. The choice is kept on the part as catalogue ids, in the hidden
`servoSetup` param. The unbranded version leaves the section out and keeps the ids.

It is a plan, not a link: nothing here talks to a real drive, and the simulated axis does not become weaker with a smaller
motor.

[servoDrives.ts](../src/core/hardware/servoDrives.ts) does the sums and names no vendor:

- The force to speed up is the moving mass times the acceleration, plus its weight on an axis tilted up. The force to hold
  is the weight alone. A rotary motor's rotor is counted too.
- A table's moving mass is counted at its rim. That is the worst case, so a load near the middle needs less.
- The drive's current limits the motor. The force between a motor's rated and peak current is taken on a straight line.
- A 48 V motor needs a 48 V drive, and a mains motor a mains one. Mains figures are the makers' at 400 V.

Guide friction, gear losses and how often the axis moves are not counted. The gearheads' product pages give no top input
speed, so that is not checked either. An empty result means the published figures fit. It is not the maker's approval.

[packs/servoDrives.ts](../src/core/hardware/packs/servoDrives.ts) lists the products, with the page each figure came from.
It names a vendor, so nothing in the unbranded build may import it ([editions.md](editions.md)). It holds a first set of
Beckhoff products: AM8000 and AM8100 motors, AL8000 linear motors, AA3000 and AA3100 cylinders, AG2250 and AG3210
gearheads, and EL72xx, ELM72xx, AX1000 and AX8000 drives. Motors with the drive built in, steppers and the AX5000 are not
in it.
