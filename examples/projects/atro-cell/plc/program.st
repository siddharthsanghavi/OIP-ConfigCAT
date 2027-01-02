(* Two robots built from modules. The first, with six joints, lifts boxes from the infeed belt to the transfer belt. The
   second, with five, stacks them on a pallet: eight boxes in two layers, a job for each place. *)
VAR_INPUT
  BoxAtPick : BOOL;
  BoxAtStack : BOOL;
  Fed : DINT;
  MoverReady : BOOL;
  MoverDone : BOOL;
  MoverFault : BOOL;
  StackerReady : BOOL;
  StackerDone : BOOL;
  StackerFault : BOOL;
END_VAR
VAR_OUTPUT
  FeedRun : BOOL;
  InfeedRun : BOOL;
  TransferRun : BOOL;
  MoverStart : BOOL;
  StackerStart : BOOL;
  StackJob : INT;
  Moved : INT;
  Stacked : INT;
  Finished : BOOL;
END_VAR
VAR
  MoverEnd : R_TRIG;
  StackerEnd : R_TRIG;
END_VAR

MoverEnd(CLK := MoverDone);
IF MoverEnd.Q THEN Moved := Moved + 1; END_IF
StackerEnd(CLK := StackerDone);
IF StackerEnd.Q THEN Stacked := Stacked + 1; END_IF

(* each belt brings a box to its photo-eye and waits there until the robot has lifted it *)
FeedRun := Fed < 8;
InfeedRun := NOT BoxAtPick;
TransferRun := NOT BoxAtStack;

(* at most two boxes on the transfer belt, so there is always room to set one down *)
MoverStart := BoxAtPick AND MoverReady AND Moved - Stacked < 2;

StackJob := Stacked + 1;
StackerStart := BoxAtStack AND StackerReady AND Stacked < 8;
Finished := Stacked = 8;
