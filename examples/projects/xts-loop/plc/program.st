(* Three stations round an XTS Track. Every mover stops at each of them, and leaves when its release tag is true: loaded
   with a product at the first, worked on at the second, and unloaded on the far side of the loop. *)
VAR_INPUT
  LoadPresent : BOOL;    (* a mover stands at the station *)
  WorkPresent : BOOL;
  UnloadPresent : BOOL;
  WorkMover : INT;       (* which one, from 1 *)
  Loaded : DINT;         (* products put on so far *)
  Unloaded : INT;        (* and taken off *)
END_VAR
VAR_OUTPUT
  LoadCmd : BOOL;
  LoadRelease : BOOL;
  WorkRelease : BOOL;
  UnloadBlock : BOOL;
  UnloadRelease : BOOL;
END_VAR
VAR
  LoadTime : TON;
  WorkTime : TON;
  UnloadTime : TON;
  LastWorked : INT;      (* the mover last worked on *)
END_VAR

(* one product for every mover that arrives, and time for it to settle on the carrier *)
LoadCmd := LoadPresent;
LoadTime(IN := LoadPresent, PT := T#800ms);
LoadRelease := LoadTime.Q;

WorkTime(IN := WorkPresent, PT := T#1200ms);
WorkRelease := WorkTime.Q;
IF WorkTime.Q THEN
  LastWorked := WorkMover;
END_IF

(* the product is taken off only while its mover stands there *)
UnloadBlock := NOT UnloadPresent;
UnloadTime(IN := UnloadPresent, PT := T#500ms);
UnloadRelease := UnloadTime.Q;
