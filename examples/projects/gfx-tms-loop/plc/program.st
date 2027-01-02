(* Two loops of a GFX TMS Track. Every mover is loaded at the front of the upper loop, comes down on the transfer slide,
   is unloaded at the front of the lower one and goes up again. The slide swaps movers on its own. *)
VAR_INPUT
  LoadPresent : BOOL;    (* a mover stands at the station *)
  UnloadPresent : BOOL;
  Loaded : DINT;         (* products put on so far *)
  Unloaded : INT;        (* and taken off *)
  SlideLevel : INT;      (* 1 lower, 2 upper, 0 on its way *)
  SlideMover : INT;      (* the mover on the slide, from 1 *)
  UpperMovers : INT;     (* how many movers are on the upper loop *)
END_VAR
VAR_OUTPUT
  LoadCmd : BOOL;
  LoadRelease : BOOL;
  UnloadBlock : BOOL;
  UnloadRelease : BOOL;
END_VAR
VAR
  LoadTime : TON;
  UnloadTime : TON;
END_VAR

(* one product for every mover that arrives, and time for it to settle on the carrier *)
LoadCmd := LoadPresent;
LoadTime(IN := LoadPresent, PT := T#800ms);
LoadRelease := LoadTime.Q;

(* the product is taken off only while its mover stands there *)
UnloadBlock := NOT UnloadPresent;
UnloadTime(IN := UnloadPresent, PT := T#500ms);
UnloadRelease := UnloadTime.Q;
