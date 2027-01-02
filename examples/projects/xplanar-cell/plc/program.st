(* Four movers on an XPlanar Table. Each takes a product from the loading station to one of two work stations, then to
   the unloading station, and comes back. The program only names the next station: the table finds the way there, and
   keeps the movers apart. *)
FUNCTION_BLOCK Shuttle
VAR_INPUT
  At : INT;              (* the station the mover stands at, 0 while it travels *)
  FirstWork : INT;       (* the work station it uses first; it changes over every round *)
END_VAR
VAR_OUTPUT
  Go : INT;              (* the station to go to *)
END_VAR
VAR
  Work : INT;
  Stay : TON;
END_VAR
IF Work = 0 THEN
  Work := FirstWork;
END_IF
IF Go = 0 THEN
  Go := At;
END_IF
Stay(IN := (At <> 0) AND (At = Go), PT := T#1s);
IF Stay.Q THEN
  CASE Go OF
    1: Go := Work;
       Work := 5 - Work;
    2, 3: Go := 4;
    4: Go := 1;
  END_CASE
END_IF
END_FUNCTION_BLOCK

PROGRAM Main
VAR_INPUT
  At1, At2, At3, At4 : INT;
  TableBlocked : BOOL;   (* a mover has waited more than two seconds *)
  Loaded : DINT;
  Unloaded : INT;
END_VAR
VAR_OUTPUT
  Go1, Go2, Go3, Go4 : INT;
  LoadCmd : BOOL;
  UnloadBlock : BOOL;
END_VAR
VAR
  M1, M2, M3, M4 : Shuttle;
END_VAR
M1(At := At1, FirstWork := 2, Go => Go1);
M2(At := At2, FirstWork := 3, Go => Go2);
M3(At := At3, FirstWork := 2, Go => Go3);
M4(At := At4, FirstWork := 3, Go => Go4);

(* one product for every mover that stops at loading *)
LoadCmd := (At1 = 1) OR (At2 = 1) OR (At3 = 1) OR (At4 = 1);
(* and it is taken off only while a mover stands at unloading *)
UnloadBlock := NOT ((At1 = 4) OR (At2 = 4) OR (At3 = 4) OR (At4 = 4));
END_PROGRAM
