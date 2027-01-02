(* A pneumatic pick-and-place and an air cylinder, run from one valve manifold.

   The infeed belt brings a part to the pick eye and stops. The gripper goes down, closes, lifts, crosses to the
   outfeed, lowers, opens and comes back. Every step waits for the switch that proves the last motion ended, and a
   gripper that closes on nothing opens and tries again. On the outfeed, the cylinder pushes every second part off.

   Coils is the word a fieldbus valve terminal takes: station 1 extend, 2 lower, 3 grip, 4 the cylinder.
   tests/station.test.json runs three parts through it. *)
VAR_INPUT
  PickEye : BOOL;
  ArmOut : BOOL;
  ArmBack : BOOL;
  ArmDown : BOOL;
  ArmUp : BOOL;
  JawsOpen : BOOL;
  PartHeld : BOOL;
  PushEye : BOOL;
  PushOut : BOOL;
  PushBack : BOOL;
END_VAR
VAR_OUTPUT
  InfeedRun : BOOL;
  OutfeedRun : BOOL;
  Extend : BOOL;
  Lower : BOOL;
  Grip : BOOL;
  Push : BOOL;
  Coils : DINT;
  Placed : INT;
END_VAR
VAR
  Step : INT;
  Settle : TON;
  Closing : TON;
  Seen : R_TRIG;
  Arrived : INT;
END_VAR

(* the part has stopped at the eye *)
Settle(IN := PickEye AND Step = 0, PT := T#300ms);
(* the jaws have had time to close, on the part or on nothing *)
Closing(IN := Step = 20, PT := T#300ms);
InfeedRun := NOT PickEye;
OutfeedRun := TRUE;

CASE Step OF
  0: IF Settle.Q AND ArmBack AND ArmUp AND JawsOpen THEN Lower := TRUE; Step := 10; END_IF;
  10: IF ArmDown THEN Grip := TRUE; Step := 20; END_IF;
  20:
    IF Closing.Q THEN
      Lower := FALSE;
      IF PartHeld THEN Step := 30; ELSE Grip := FALSE; Step := 70; END_IF;
    END_IF;
  30: IF ArmUp THEN Extend := TRUE; Step := 40; END_IF;
  40: IF ArmOut THEN Lower := TRUE; Step := 50; END_IF;
  50: IF ArmDown THEN Grip := FALSE; Step := 60; END_IF;
  60: IF JawsOpen THEN Lower := FALSE; Placed := Placed + 1; Step := 70; END_IF;
  70: IF ArmUp THEN Extend := FALSE; Step := 80; END_IF;
  80: IF ArmBack THEN Step := 0; END_IF;
END_CASE;

Seen(CLK := PushEye);
IF Seen.Q THEN
  Arrived := Arrived + 1;
  IF Arrived MOD 2 = 0 THEN Push := TRUE; END_IF;
END_IF;
IF PushOut THEN Push := FALSE; END_IF;

Coils := BOOL_TO_DINT(Extend) + 4 * BOOL_TO_DINT(Lower) + 16 * BOOL_TO_DINT(Grip) + 64 * BOOL_TO_DINT(Push);
