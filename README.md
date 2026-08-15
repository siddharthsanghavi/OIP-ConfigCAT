# PLCSIM — an IEC 61131-3 practice environment

A browser-based PLC/IPC simulator for practising IEC 61131-3 programming. Four languages -
**Ladder Diagram**, **Function Block Diagram**, **Sequential Function Chart** and
**Structured Text** - over a tag database, a simulated I/O rack, and a scan-cycle engine with
online monitoring. Eighteen controller profiles across twelve engineering tools, plus an
**IDE emulation mode** that re-skins the shell with each vendor's vocabulary and mnemonics.

No build step and no dependencies — it is plain ES modules.

```bash
python -m http.server 8811
```

Then open <http://localhost:8811/index.html>. (Opening `index.html` directly from the
filesystem will not work: ES modules require `http://`.)

## Simulated controllers

Each profile changes addressing dialect, scan performance, memory budget and the I/O rack,
so the same logic behaves differently across ecosystems.

| Controller | Engineering tool | Addressing | Notes |
|---|---|---|---|
| ControlLogix 5580 (1756-L83E) | Studio 5000 | `Local:1:I.Data.0` | fast, large memory, 1756 modules |
| CompactLogix 5380 (5069-L306ER) | Studio 5000 | `Local:1:I.Data.0` | slower per element, 600 KB |
| S7-1200 (CPU 1214C) | TIA Portal | `%I0.0` / `%IW64` | smallest budget, easiest to overrun |
| S7-1500 (CPU 1516-3 PN/DP) | TIA Portal | `%I0.0` / `%QW64` | high-speed, 32-point cards |
| ET 200SP Open Controller (1515SP PC2) | TIA Portal | `%I0.0` | IPC, 5 ms default task |
| CX5140 Embedded PC | TwinCAT XAE | `%IX1.0` / `%QW3.0` | EtherCAT terminals, 2 ms task |
| C6930 Control Cabinet IPC | TwinCAT XAE | `%IX1.0` | isolated core, 1 ms task |
| AC500 PM5670-2ETH | Automation Builder (ABB) | `%IX0.0` | CODESYS-style process image |
| AC500-eCo PM5032 | Automation Builder (ABB) | `%IX0.0` | 128 KB, onboard I/O |
| X20 CP1586 | Automation Studio (B&R) | `%IX0.0` | X20 modules |
| Automation PC 910 | Automation Studio (B&R) | `%IX0.0` | IPC, 1 ms task |
| Productivity2000 P2-550 | Productivity Suite | `DI-1.01` | symbolic-only addressing |
| BRX DM1E-10ED13 | Do-more Designer | `X0` / `Y0` / `WX0` | STR/OUT mnemonics |
| CLICK PLUS C0-12DRE | CLICK Programming | `X001` / `Y001` | slowest profile, 16 KB |
| NX102-9000 | Sysmac Studio (Omron) | `%IX0.0` | 4 ms task |
| MELSEC iQ-R R08CPU | GX Works3 (Mitsubishi) | `X0`..`XF` hex, `D100` | LD/LDI/OUT mnemonics |
| Modicon M580 BMEP582040 | Control Expert (Schneider) | `%I0.1.0` | topological addressing |
| PFC200 750-8212 | e!COCKPIT (WAGO) | `%IX0.0` | IPC, 750-series terminals |
| CODESYS Control Win V3 | CODESYS V3 | `%IX0.0` | vendor-neutral SoftPLC, 4 ms task |
| CODESYS Control for Raspberry Pi SL | CODESYS V3 | `%IX0.0` | modest CPU, 10-bit analog |

Switching the device offers either a fresh demo project for that controller or keeping your
current logic against the new rack.

## IDE emulation modes

The **IDE mode** selector follows the chosen controller by default, or can be pinned to any
tool. It repaints the entire application - this is a skin of the engineering tool, not just a
relabelling. The execution engine never changes; only the presentation does, which is exactly
the part that trips people up when moving between ecosystems.

What a mode changes:

* **colour scheme** - the light grey Windows sheet of Studio 5000, the white-and-teal of TIA
  Portal, the Visual Studio dark of TwinCAT XAE, the dark orange shell of Automation Studio,
  the red-accented MELSEC sheet of GX Works3
* **window chrome** - `win` (gradient toolbar, square controls, classic engineering tool),
  `flat` (pill buttons, accent rule under the toolbar), `vs` (transparent toolbar, top-lit
  document tabs)
* **panel layout** - TwinCAT mirrors the workspace, docking the Solution Explorer on the
  right the way Visual Studio does
* **rung presentation** - Rockwell's numbered `000` rungs, Siemens/CODESYS `Network 1:` title
  bands, Mitsubishi's flush `Ladder Block 0` with an accent gutter
* **vocabulary** - *Download* / *Load to device* / *Activate Configuration* / *Write to PLC* /
  *Transfer Project to CPU*; *Controller Organizer* vs *Project tree* vs *Solution Explorer*
  vs *Navigation*; *Routine* vs *Block* vs *POU* vs *Program Block*
* **mode names** - PROGRAM vs STOP vs CONFIG vs SERVICE
* **ladder mnemonics** - Rockwell `XIC / XIO / OTE`, IEC `NO / NC / COIL`,
  Mitsubishi `LD / LDI / OUT`, Do-more `STR / STRN / OUT`

Thirteen tool profiles ship - including **CODESYS Development System V3** itself, the
reference implementation that ABB, WAGO, B&R, Omron, Schneider and many others OEM into their
own toolchains - plus **PLCSIM (neutral dark)** for a vendor-agnostic dark theme.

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

## Function Block Diagram

A free-form canvas of blocks and wires.

* **Drag** a block from the palette onto the canvas; **drag its header** to move it on a
  10-px grid.
* **Click an output pin, then an input pin** to wire them. **Click a wire** to cut it.
* Any input left unwired takes a literal or tag typed in the properties panel, and can be
  **negated** with a checkbox (the little circle on the pin).
* `AND`, `OR`, `ADD` and `MUL` grow extra inputs with **+ input**.
* `VAR_IN` / `VAR_OUT` blocks read and write tags; timers and counters get an auto-created
  instance tag.
* Execution order is a topological sort of the wiring. A deliberate feedback loop is allowed
  and reads the previous scan's value, as in real FBD tools.

Blocks: `AND OR XOR NOT` - `GT GE LT LE EQ NE` - `ADD SUB MUL DIV MOD ABS SQRT LIMIT SEL MOVE
SCALE` - `TON TOF TP CTU CTD R_TRIG F_TRIG RS SR` - `VAR_IN VAR_OUT`.

Online, live pin values are printed next to each output and energised wires turn green.

## Sequential Function Chart

Steps run down a column with their action block alongside; transitions carry an ST condition.

* **+ Step** and **+ Transition** build the chart; click any step or transition to edit it.
* A step's **actions** each carry a qualifier: `N` (true while active), `S` (latch on entry),
  `R` (reset on entry), `P` (one scan on entry), `C` (call a routine while active).
* Several transitions out of one step form an **alternative divergence**, evaluated top to
  bottom, first true wins. Any transition whose target is not the next step becomes a
  labelled jump - that is how a loop back to the start is drawn.
* Exactly one step is active at a time; the active step is highlighted green online, and
  enabled transition conditions turn green with it.

Simultaneous (parallel) divergence is not implemented - see Known limits.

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

**Download** compiles and verifies every routine - unknown tags, type mismatches, empty
operands, missing outputs, dangling FBD wires, inputs that are neither wired nor given a
value, charts with no (or more than one) initial step, unparseable transition conditions, and
the memory budget. Errors appear in the message bar under the editor. **Run** starts the cyclic task,
**Scan Once** executes exactly one scan for step-by-step study, **Stop** returns to PROGRAM
and de-energises the outputs — and also resets a fault.

Scan pacing note: the cyclic task is driven by a browser timer, which clamps to roughly 4 ms
and is throttled hard while the tab is in the background. Timers and counters are credited
with the *actual* elapsed time each scan, so a `T#2s` TON still takes two real seconds
whatever the browser does to the tick rate - but the scan counter will climb more slowly than
the configured period suggests unless the tab is in the foreground.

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
| `src/fbd.js` | FBD block catalogue, network model, evaluator, verification |
| `src/fbd-render.js` | FBD canvas: blocks, pins, wires, drag and wiring interactions |
| `src/sfc.js` | SFC model, action qualifiers, token engine, verification |
| `src/sfc-render.js` | SFC chart layout: steps, action blocks, transitions, jumps |
| `src/ides.js` | IDE emulation profiles - themes, chrome, vocabulary, mnemonics |
| `src/st.js` | Structured Text tokenizer, parser, interpreter and expression compiler |
| `src/runtime.js` | scan cycle, modes, I/O image, execution-time model, faults |
| `src/app.js` | UI shell and the demo project |

## Known limits

Single cyclic task (no multi-task priorities or event tasks); no IL editor; SFC supports
alternative branches but not simultaneous (parallel) divergence, and holds a single token; no
user-defined function blocks or UDTs; no arrays or `STRUCT` members beyond function-block
instances. IDE emulation covers theming, chrome, layout, vocabulary and mnemonics - it is a
faithful-feeling skin, not a reimplementation of any vendor's project file format, editor
keybindings, or menu structure. The execution-time model is a plausible approximation, not a cycle-accurate
emulation of any vendor's firmware.
