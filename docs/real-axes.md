# Showing real axes

A part can show where an axis of a PLC outside the app stands, instead of moving on its own. The PLC plans and runs the
motion, on a real drive or a simulated axis, and the part goes along. The part only reads: it never commands the axis.

| Part | Setting | Tags it reads |
|---|---|---|
| Linear Servo Axis, Electric Cylinder, Servo Rotary Table | Mode: Show a real axis | `Axis position tag` |
| [XTS Track](xts-track.md) | Control: Show real movers | `Mover n axis position tag` |
| [GFX PRT2 Track](gfx-track.md) | Control: Show real movers | `Mover n axis position tag` |
| [XPlanar Table](xplanar-table.md) | Control: Show real movers | `Mover n real X tag`, `real Y tag`, `real C tag` |

It works on the links that carry tags by name: ADS, OPC UA and EtherNet/IP
([DEVICE-IO.md](../src/plc/DEVICE-IO.md)). Like every link, it needs the desktop app.

## With TwinCAT

1. In Controller Properties, connect the controller over ADS. An empty AMS Net ID is the TwinCAT on this PC. Switch on
   **Watch only** if the PLC runs a real machine: the app then writes nothing to it at all.
2. Set the part to show a real axis.
3. Name the position. For an axis declared as `Axis1 : AXIS_REF;` in MAIN it is `MAIN.Axis1.NcToPlc.ActPos`, and for an
   array `MAIN.Axes[1].NcToPlc.ActPos`. Read the PLC's tags from the field and each axis in the program is in the list.
4. Set `Axis units per metre` (1000 for an axis set up in millimetres) or `Axis units per turn` (360 for degrees), and
   `Axis position at zero` when the axis does not read 0 where the part does. A negative number of units turns the
   direction round.

An XTS mover is an axis like any other, so the same name works for each one. Its position may wrap at the loop's length
or count on.

An XPlanar mover is not an `AXIS_REF`. The program copies its position to plain variables each cycle, here for two
movers, and the tags are `GVL.MoverX[1]` and so on. X and Y are in millimetres and C in degrees:

```
FOR i := 1 TO 2 DO
  GVL.MoverX[i] := Movers[i].MCTOPLC.ACT.ActPos.x;
  GVL.MoverY[i] := Movers[i].MCTOPLC.ACT.ActPos.y;
  GVL.MoverC[i] := Movers[i].MCTOPLC.ACT.ActPos.c;
END_FOR
```

The names are from Beckhoff's documentation, read on 2027-01-02:
[NCTOPLC_AXIS_REF](https://infosys.beckhoff.com/content/1033/tcplclib_tc2_mc2/70133899.html) and the
[planar mover](https://infosys.beckhoff.com/content/1033/tf5430_tc3_xplanar/9200186763.html).

## Trying it with a simulated axis

This needs TwinCAT 3 (engineering and runtime) on the same Windows PC as the desktop app, and no hardware.

1. In a new TwinCAT project, right-click **Motion**, add an **NC/PTP NCI Configuration**, then right-click its **Axes** and
   add a **Continuous Axis**. With no I/O linked to it, it is a simulated axis
   ([Beckhoff's steps](https://infosys.beckhoff.com/content/1033/tf50x0_tc3_nc_ptp/10541544203.html)).
2. Add a PLC project, add the library **Tc2_MC2** to its references, and make this its `MAIN`. It sends the axis to and fro
   between 100 and 900 mm:

   ```
   PROGRAM MAIN
   VAR
     Axis1 : AXIS_REF;
     Power : MC_Power;
     Move : MC_MoveAbsolute;
     Target : LREAL := 900;
   END_VAR
   Power(Axis := Axis1, Enable := TRUE, Enable_Positive := TRUE, Enable_Negative := TRUE, Override := 100);
   Move(Axis := Axis1, Execute := Power.Status AND NOT Move.Done AND NOT Move.Error, Position := Target, Velocity := 300);
   IF Move.Done THEN
     Target := 1000 - Target;
   END_IF
   ```
3. Build the PLC project, and link the NC axis to `MAIN.Axis1` in the axis's settings. Activate the configuration, restart
   TwinCAT in Run mode, log in and start the program
   ([Beckhoff's steps](https://infosys.beckhoff.com/content/1033/tf50x0_tc3_nc_ptp/10541540363.html)).
4. In the desktop app, place a Linear Servo Axis. Set its Mode to **Show a real axis** and its `Axis position tag` to
   `MAIN.Axis1.NcToPlc.ActPos`. The other settings already fit.
5. In Simulation > Controller Properties, set Runs on to **An external PLC**, connected by **ADS, tags by name**. Leave the
   AMS Net ID empty and the port at 851, and press Play.

The table should go to and fro with the axis. If it stands still, Controller Properties says what the PLC answered. A
TwinCAT Usermode Runtime may have an AMS Net ID of its own, shown in its console window. Enter that one if the empty one
finds nothing.

## What to expect

- **It is a view, not a measurement.** The link reads every 20 ms and the part shows the mean of the last 0.1 s, so it is
  about 0.06 s behind: 60 mm at 1 m/s. It never shows a position past one the axis had, and a standing axis is shown
  exactly. Without the mean, the uneven arrival of the readings shakes loads off.
- **Before the PLC answers** an axis waits at its start and a mover is not shown. **When the PLC goes away** each stays
  where it was last seen. Commands on the same link still go off ([the watchdog](../src/plc/DEVICE-IO.md)).
- An axis past the end of the part's travel waits at the end, and the `Fault tag` is true.
- A track or table that holds its product lets go 0.25 s after the mover stands still, wherever that is.
- Nothing keeps mirrored movers apart. The real system does.

The position tags declare `holdOnLoss`, and a part asks `ctx.tagKnown(tag)` before it uses one. The smoothing is
[_shared/axisMirror.js](../examples/parts/_shared/axisMirror.js).

`axisMirror.test.ts` runs the real ADS session and the real parts against a stand-in for TwinCAT. It has not been run
against TwinCAT itself.
