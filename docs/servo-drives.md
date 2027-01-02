# Servo drives

Three parts move on one servo each:

| Part | Moves | By default the program drives it with |
|---|---|---|
| [Linear Servo Axis](../examples/parts/linear-axis/part.js) | a table along a rail, by a linear motor or a servo motor and belt | a row of taught positions and Execute |
| [Electric Cylinder](../examples/parts/electric-cylinder/part.js) | a plate on a rod | one BOOL, out or in |
| [Servo Rotary Table](../examples/parts/rotary-table/part.js) | a round table, through a gearhead | Execute, one station a time |

Each can also move to a target tag on Execute, or follow a setpoint the program streams every scan
([motion-control.md](motion-control.md), "Driving a part from a PLC axis"),
or show where a real axis stands ([real-axes.md](real-axes.md)). The signals and the handshake are the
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

The list also has actuators that come with their own controller. Picking one lowers the part's speed, acceleration and
stroke to what the actuator allows, and the section checks the moving mass against the maker's load. There is no motor or
drive to choose.

A motor is offered only drives and gearheads of its own maker, because a drive has to read the motor's encoder. Other
pairs may work, and are not checked here.

The choice is a plan: it sets up no drive, and the simulated axis does not become weaker with a smaller
motor.

[servoDrives.ts](../src/core/hardware/servoDrives.ts) does the sums and names no vendor:

- The force to speed up is the moving mass times the acceleration, plus its weight on an axis tilted up. The force to hold
  is the weight alone. A rotary motor's rotor is counted too.
- A table's moving mass is counted at its rim. That is the worst case, so a load near the middle needs less.
- The drive's current limits the motor. The force between a motor's rated and peak current is taken on a straight line.
- A 48 V motor needs a 48 V drive, and a mains motor a mains one. Mains figures are the makers' at 400 V.

An axis with a belt can also be given a guide and belt, a catalogue unit. It sets the travel per motor turn, and lowers the
speed and travel to what the unit allows. `checkBeltAxis` then compares the moving mass with the carriage's load and the
force with the belt's. The unit's printed friction is added to the force, and guide friction is left out for the rest.

A motor with its drive built in has no drive to choose, and no current to check: its torque is the maker's for the two
together. A stepper takes a stepper drive, never a servo drive. Only its holding torque is counted, with no peak above it,
and its speed is held to 1000 rpm, since the maker prints no torque at speed. The section says to check the torque curve.

Guide friction (but for a catalogue belt axis that prints it), gear losses and how often the axis moves are not counted. The gearheads' product pages give no top input
speed, so that is not checked either. 
For an actuator with its own controller, `checkActuator` compares the axis with the limits its maker prints. Any slope
counts as straight up, since makers rate only level and upright. A table's inertia is counted with the mass at its rim.

An empty result means the published figures fit. It is not the maker's approval.

[packs/servoDrives.ts](../src/core/hardware/packs/servoDrives.ts) lists the products, with the page each figure came from.
It names a vendor, so nothing in the unbranded build may import it ([editions.md](editions.md)). It holds these Beckhoff
products, a few sizes of each:

- AM8000 and AM8100 motors, and AMI8100 and AMP8000 ones with the drive built in.
- AS2000 steppers, and ASI8100 ones with the drive built in.
- AL8000 linear motors, the AA2500 tubular motor, and AA3000 and AA3100 cylinders.
- AG2250 and AG3210 gearheads, each offered for the motor flanges its page lists.
- EL72xx, ELM72xx, AX1000, AX5000 and AX8000 servo drives, and EL70xx stepper drives.

AS1000 steppers, two-channel drives and the other motor families (AM1000, AM8300, AM8500, AM8700, AM8800) are not in it.

[packs/electricActuators.ts](../src/core/hardware/packs/electricActuators.ts) is the same for Festo and SMC:

- Festo EPCS cylinders and ELGS axes, which have the drive built in and speak IO-Link or digital signals, not EtherCAT.
- Festo EMMT-AS motors for 400 V, EMGA gearheads and CMMT-AS drives with EtherCAT.
- SMC LEY cylinders, LEFS axes and LER rotary tables with the JXCE1 EtherCAT controller. Their loads are the makers'
  highest, at low speed. The speed and load graphs are not in the pack.

Festo's ERMS rotary drive is left out: it turns 0.006 kg m² at most, and the smallest table here needs more with any load
over 0.3 kg. Electric grippers, the 230 V motors and larger sizes are not in it either.

[packs/beltAxes.ts](../src/core/hardware/packs/beltAxes.ts) lists Hepco's belt axes: PDU2, DLS3, DLS4, SBD15-60, SBD20-80,
SBD30-100, HDLS-64 and HDLS-95. Loads are the lower of the two directions the catalogue rates, and do not cover an
off-centre load. Hepco's screw actuators are not in it, because the Linear Servo Axis has no screw drive.
