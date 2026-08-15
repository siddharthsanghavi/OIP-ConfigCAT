# PLCSIM — an IEC 61131-3 practice environment

A browser-based PLC/IPC simulator for practising IEC 61131-3 programming: drag-and-drop
Ladder Diagram editing, a Structured Text editor with a real interpreter, a tag database,
a simulated I/O rack, and a scan-cycle engine with online power-flow monitoring.

No build step and no dependencies — it is plain ES modules.

```bash
python -m http.server 8811
```

Then open <http://localhost:8811/index.html>. (Opening `index.html` directly from the
filesystem will not work: ES modules require `http://`.)

## Simulated controllers

Each profile changes addressing dialect, scan performance, memory budget and the I/O rack,
so the same logic behaves differently across ecosystems.

| Controller | Ecosystem | Addressing | Notes |
|---|---|---|---|
| ControlLogix 5580 (1756-L83E) | Studio 5000 | `Local:1:I.Data.0` | fast, large memory, 1756 modules |
| CompactLogix 5380 (5069-L306ER) | Studio 5000 | `Local:1:I.Data.0` | slower per element, 600 KB |
| S7-1200 (CPU 1214C) | TIA Portal | `%I0.0` / `%Q0.0` / `%IW64` | smallest budget, easiest to overrun |
| S7-1500 (CPU 1516-3 PN/DP) | TIA Portal | `%I0.0` / `%QW64` | high-speed, 32-point cards |
| ET 200SP Open Controller (1515SP PC2) | TIA Portal | `%I0.0` | IPC, 5 ms default task |
| CX5140 Embedded PC | TwinCAT XAE | `%IX1.0` / `%QW3.0` | EtherCAT terminals, 2 ms task |
| C6930 Control Cabinet IPC | TwinCAT XAE | `%IX1.0` | isolated core, 1 ms task |

Switching the device offers either a fresh demo project for that controller or keeping your
current logic against the new rack.

## Ladder Diagram editor

* **Drag** an instruction from the palette onto any drop zone in a rung — including inside a
  branch. **Drag an existing element** to move it. **Double-click** a palette item to append
  it to the last rung.
* **BRANCH** (bottom of the palette) inserts a parallel path; the small circle at the
  bottom-left of a branch adds another leg. Paths are OR-ed.
* Select an element to edit its operands in **Element Properties** (the operand fields
  autocomplete from the tag database, including function-block members such as `T1.Q`).
* `Delete` removes the selected element. Rung buttons add, reorder and delete rungs.
* Dropping a TON/TOF/TP/CTU/CTD automatically creates its instance tag, the way the vendor
  tools do.

Instruction set: `XIC XIO ONS ONF` · `OTE OTL OTU` · `TON TOF TP CTU CTD` ·
`EQU NEQ GRT GEQ LES LEQ LIM` · `MOV ADD SUB MUL DIV MOD SCL` · `JMP LBL JSR RET`.

## Structured Text

The ST routine is parsed and interpreted, not pattern-matched. Supported:

* `:=` assignment, `IF/ELSIF/ELSE/END_IF`, `CASE ... OF` with ranges and `ELSE`,
  `FOR/BY/END_FOR`, `WHILE`, `REPEAT/UNTIL`, `EXIT`, `RETURN`
* operators `OR XOR AND NOT = <> < > <= >= + - * / MOD **`
* literals: decimal, real, `16#FF`, `2#1010`, `T#1m30s`, `'strings'`, `TRUE/FALSE`
* functions `ABS SQRT LN LOG EXP SIN COS TAN ASIN ACOS ATAN MIN MAX LIMIT SEL MUX TRUNC
  ROUND SHL SHR` and the `*_TO_*` converters
* function-block calls with named or positional arguments —
  `Start_Delay(IN := Running, PT := T#2s);` then read `Start_Delay.Q`
* comments `(* … *)` and `//`
* loop watchdog: a runaway `WHILE` faults the controller instead of hanging the browser

## Running the controller

**Download** compiles and verifies (unknown tags, type mismatches, empty operands, missing
outputs, memory budget); errors appear under the ST editor. **Run** starts the cyclic task,
**Scan Once** executes exactly one scan for step-by-step study, **Stop** returns to PROGRAM
and de-energises the outputs — and also resets a fault.

The status bar shows mode, simulated scan time, task load and memory. Scan time is modelled
from the device profile (fixed overhead + per-element cost), so the same program that runs at
2 % load on a 1756-L83E can overrun a 10 ms task on an S7-1200. Sustained overrun faults the
controller, as do division by zero, a missing `LBL`, and recursive `JSR`.

Online, energised elements and wires are drawn green; the faulted rung is outlined in red.

## I/O simulator and tags

Digital inputs are clickable bits; analog inputs are sliders in raw counts (0–27648 on
Siemens, 0–32767 elsewhere). Outputs are driven by the program and read-only. Tags may be
linked to an I/O point or live in memory, and the tag table edits names, types and values
live while scanning — BOOL values toggle on click.

Supported types: `BOOL BYTE WORD INT DINT REAL TIME STRING` plus function-block instances
`TON TOF TP CTU CTD R_TRIG F_TRIG RS SR`. Integer types wrap at their range boundaries the
way a controller does.

## Demo project

The default project is a conveyor start/stop: a seal-in branch with an E-stop permissive, a
2-second warning-horn delay before motion, a run lamp, a photo-eye part counter with a
one-shot, and a fault lamp — plus an ST routine that scales a level transmitter with
hysteresis. Good starting point for practising, and a working reference for each construct.

**Save** writes a `.plcsim.json` project file; **Load** restores it.

## Layout

| File | Purpose |
|---|---|
| `src/devices.js` | controller/IPC catalogue, addressing dialects, I/O racks |
| `src/types.js` | IEC data types, `TIME` literals, tag database |
| `src/instructions.js` | ladder instruction set and its evaluation semantics |
| `src/ladder.js` | rung model, editing operations, evaluator, static verification |
| `src/render.js` | SVG ladder renderer, layout and drop-zone geometry |
| `src/st.js` | Structured Text tokenizer, parser and interpreter |
| `src/runtime.js` | scan cycle, modes, I/O image, execution-time model, faults |
| `src/app.js` | UI shell and the demo project |

## Known limits

Single cyclic task (no multi-task priorities or event tasks), no FBD/SFC/IL editors, no
user-defined function blocks or UDTs, and no arrays or `STRUCT` members beyond function-block
instances. The execution-time model is a plausible approximation, not a cycle-accurate
emulation of any vendor's firmware.
