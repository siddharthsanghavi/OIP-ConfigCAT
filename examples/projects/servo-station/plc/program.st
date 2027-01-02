(* One box through three servo devices. The linear axis carries it, following an MC_MoveAbsolute in this program. The
   electric cylinder pushes it onto the rotary table, which then turns it half way round. *)
VAR_INPUT
  AxisOnTarget : BOOL;
  AxisFault : BOOL;
  AxisActual : REAL;
  PusherOut : BOOL;
  PusherIn : BOOL;
  PusherFault : BOOL;
  TableDone : BOOL;
  TableFault : BOOL;
  TableStation : INT;
END_VAR
VAR_OUTPUT
  AxisEnable : BOOL;
  AxisFollow : BOOL;
  AxisTarget : REAL;
  AxisClamp : BOOL;
  PusherExtend : BOOL;
  TableIndex : BOOL;
  Finished : BOOL;
END_VAR
VAR
  Axis : AXIS_REF;
  Power : MC_Power;
  Move : MC_MoveAbsolute;
  Step : INT;
  Goal : LREAL;
  Go : BOOL;
  Turning : TON;
END_VAR

Power(Axis := Axis, Enable := TRUE);

CASE Step OF
  0: (* carry the box to the pusher, held by the axis's clamp *)
    AxisClamp := TRUE;
    Goal := 1.0;
    Go := Power.Status;
    IF Move.Done THEN Go := FALSE; AxisClamp := FALSE; Step := 1; END_IF
  1: (* push it onto the table, then clear the table before it turns *)
    PusherExtend := TRUE;
    IF PusherOut THEN PusherExtend := FALSE; Step := 2; END_IF
  2:
    IF PusherIn THEN TableIndex := TRUE; Step := 3; END_IF
  3: (* the table turns while the axis goes back for the next one *)
    Goal := 0.0;
    Go := TRUE;
    IF Move.Done AND Turning.Q AND TableDone THEN
      Go := FALSE;
      TableIndex := FALSE;
      Finished := TRUE;
      Step := 4;
    END_IF
END_CASE

(* Done still reads true in the scan that raises Execute *)
Turning(IN := Step = 3, PT := T#200ms);
Move(Axis := Axis, Execute := Go, Position := Goal, Velocity := 0.8, Acceleration := 2.0, Deceleration := 2.0);

AxisEnable := TRUE;
AxisFollow := TRUE;
AxisTarget := LREAL_TO_REAL(Axis.SetPosition);
