# PLCSIM — an IEC 61131-3 practice environment

A browser-based PLC/IPC simulator for practising IEC 61131-3 programming. Four languages -
**Ladder Diagram**, **Function Block Diagram**, **Sequential Function Chart** and
**Structured Text** - over a tag database, a simulated I/O rack, and a scan-cycle engine with
online monitoring. 241 controller profiles across 28 engineering tools, plus an
**IDE emulation mode** that re-skins the shell with each vendor's vocabulary and mnemonics.

No build step and no dependencies — it is plain ES modules.

```bash
python -m http.server 8811
```

Then open <http://localhost:8811/index.html>. (Opening `index.html` directly from the
filesystem will not work: ES modules require `http://`.)

If you are editing the source, browsers will happily serve you a stale cached module after a
reload. `tools/serve.py` is the same static server with caching turned off:

```bash
python tools/serve.py 8811
```

Two editions ship, cross-linked in the toolbar:

| Page | What it is |
|---|---|
| `index.html` | the standard simulator — 241 controllers, fixed I/O racks |
| `ethercat.html` | the **EtherCAT edition** — the same engine over a real process image built from a bus configuration |

## Simulated controllers

241 profiles covering the controller families each emulated tool actually supports, at model
granularity where models differ in a way a programmer notices - memory, scan speed, I/O
layout - rather than every catalogue variant of connector or coating. The device menu is
grouped by the tool that programs them.

**Current-generation tools**

| Engineering tool | Models | Coverage |
|---|---|---|
| Studio 5000 (Rockwell) | 22 | ControlLogix 5580 / 5570, GuardLogix, CompactLogix 5380 / 5480 / 5370, SoftLogix, VersaView IPC |
| TIA Portal (Siemens) | 29 | S7-1200 (1211C-1217C, F), S7-1500 (1511-1518, C/F/T), ET 200SP & pro, Open Controller, Software Controller, SIMATIC IPCs, S7-300, S7-400 |
| TwinCAT XAE (Beckhoff) | 16 | CX7000-CX2062 embedded PCs, C6015-C6950 IPCs, CP3921 panel PC |
| Automation Builder (ABB) | 12 | AC500 V3 / V2 / eCo / XC |
| Automation Studio (B&R) | 12 | X20 CP series, X90, Automation PC 910 / 2100 / 3100, Panel PCs |
| Sysmac Studio (Omron) | 9 | NX1P2 / NX102 / NX502 / NX701, NJ101 / NJ301 / NJ501, NY industrial PCs |
| GX Works3 (Mitsubishi) | 11 | MELSEC iQ-R R04-R120, safety, iQ-F FX5U / FX5UC / FX5UJ, MELIPC |
| Control Expert (Schneider) | 12 | Modicon M580 (standard / hot standby / safety), M340, Quantum, Premium, Momentum |
| EcoStruxure Machine Expert (Schneider) | 6 | Modicon M221 / M241 / M251 / M258 / M262, LMC058 |
| PLCnext Engineer (Phoenix Contact) | 4 | AXC F 1152 / 2152 / 3152, EPC 1522 edge PC |
| PAC Machine Edition (Emerson) | 6 | PACSystems RX3i CPE302 / 330 / 400, CPL410, RSTi-EP, RX7i |
| Productivity Suite (AutomationDirect) | 7 | Productivity1000 / 2000 / 3000 |
| Do-more Designer (AutomationDirect) | 8 | BRX DM1 / DM1E, H2-DM1E, T1H-DM1E, simulator |
| CLICK (AutomationDirect) | 7 | C0-00DD1 through CLICK PLUS C2-01CPU |
| XG5000 (LS Electric) | 5 | XGB, XGK, XGI, XGR |
| KV STUDIO (Keyence) | 5 | KV-8000 / 7500 / 5500 / 3000, KV Nano |
| ISPSoft (Delta) | 5 | AS series, AH500, DVP-ES2 / SX2 |
| WindLDR (IDEC) | 4 | FC6A MicroSmart Plus / Plus, FC5A, FC4A |
| FPWIN GR7 (Panasonic) | 4 | FP7, FP0R, FP-X, FP-Sigma |
| UniLogic (Unitronics) | 4 | UniStream 5.7" / 7" / modular / 15.6" panel PC |
| LOGO! Soft Comfort (Siemens) | 2 | LOGO! 8.3 |
| e!COCKPIT (WAGO) | 8 | PFC100, PFC200 / G2, Edge Controller, TP600, CC100 |
| CODESYS V3 | 8 | Control Win / RTE / Linux / ARM64, Raspberry Pi, BeagleBone, PLCnext, IOT2000 |

**Legacy tools still in daily use**

| Engineering tool | Models | Coverage |
|---|---|---|
| RSLogix 500 (Rockwell) | 10 | SLC 500 5/01-5/05, MicroLogix 1000 / 1100 / 1200 / 1400 / 1500 |
| RSLogix 5 (Rockwell) | 5 | PLC-5/11, /20, /40, /60, /80E |
| Connected Components Workbench | 5 | Micro810 / 820 / 830 / 850 / 870 |
| GX Works2 (Mitsubishi) | 8 | MELSEC-Q, MELSEC-L, FX3U / FX3G / FX3S |
| CX-Programmer (Omron) | 7 | CJ2M / CJ2H / CJ1M, CS1H, CP1H / CP1L / CP1E |

These bring their own addressing dialects, which is most of what makes them feel different:
SLC data files (`I:1/0`, `O:2/0`), PLC-5 octal (`I:0100/00`), Micro800 reserved variables
(`_IO_EM_DI_00`), Omron CIO channel.bit (`0.00`, `100.00`), MELSEC hex (`X0`..`XF`),
Emerson references (`%I00001`), LS Electric (`%IX0.1.0`), Keyence relays (`R000` / `DM0`),
Delta and Panasonic octal (`X0` / `Y0`), IDEC (`I0` / `Q0`), Unitronics (`I 0`) and LOGO!
terminals numbered from 1 (`I1`). Ladder mnemonics follow the tool too: `XIC/OTE`,
`LD/LDI/OUT`, `STR/OUT`, `LOD/LODN/OUT`, `ST//OT`, `LD/LD NOT` with `DIFU`/`DIFD`.

Each profile carries its addressing dialect, a performance class (fixed per-scan overhead plus
a per-element cost), a logic-memory budget and a default I/O rack with real catalogue numbers.
The spread is wide on purpose: a MicroLogix 1000 has 1 KB of memory and a 900 us scan
overhead, a C6950 IPC has 128 MB and 25 us - the same program feels completely different on
each. Memory is charged per element at a rate that suits the era: a word-oriented legacy PLC
stores a rung element in a word or two, a modern tag-based controller carries far more
metadata per instruction.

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

## EtherCAT edition

`ethercat.html` swaps the fixed I/O rack for an EtherCAT bus. Everything else — the tag
database, all four editors, the scan engine, the IDE skins — is the same code.

* **Topology** in ring order with live activity, and a **PDO mapping table** per slave:
  object index, name, bit width, type and the process-image address it lands on.
* **Process image laid out the way a master lays it out** — bit packing in PDO order, each
  slave byte-aligned, wide entries byte-aligned. Insert a terminal in the middle of a station
  and every downstream address shifts, which is the single most common way to break a working
  EtherCAT program and now something you can try safely.
* **Master state machine** — INIT / PREOP / SAFEOP / OP, offering only legal transitions.
  Outputs are driven **only in OP**; SAFEOP exchanges inputs and holds outputs in their safe
  state; INIT and PREOP exchange no process data at all. The program keeps running either
  way, so you can watch it compute the right answer while the outputs stay dark.
* **Bus statistics** — process-image size, frame size and time on the wire, bus load at the
  configured cycle, expected working counter, DC propagation delay to the last slave.

### Importing a configuration

**Sid's EtherCAT Configurator** project files import directly — press *Import
configuration…* and pick the file you saved from the configurator. Rails become the EtherCAT
ring in order, an embedded PC on the rail becomes the master rather than a slave, couplers and
end caps stay in the topology as passive slaves, and each terminal's channel count and
direction become its PDOs.

Because configurator projects reference parts by `catId` alone, channel counts are resolved in
three steps — **your overrides**, then **a catalogue**, then **the part number itself**. The
last one means no catalogue is strictly required: Beckhoff numbering decodes directly
(`EL1809` → 16 × DI, `EL3064` → 4 × AI, `EK1100` → infrastructure), so a terminal newer than
any catalogue still imports correctly, marked as inferred.

For a catalogue, either press **Load catalogue…** and pick the configurator's built
`Sids-EtherCAT-Configurator.html` — PLCSIM reads the parts straight out of the bundle and
remembers them — or regenerate the bundled map from source:

```bash
python tools/import-configcat-catalog.py ../ConfigCAT
```

Anything still unresolved can be given a direction and channel count by hand in the PDO panel,
and that sticks.

Any other exporter can feed it too: there is a canonical schema, and the reader also accepts a
range of common key spellings and shapes. Every import prints a report of what it understood
and what it skipped. See **[docs/ethercat-import.md](docs/ethercat-import.md)** for the schema,
the alias table, how to plug in an adapter, and the exact layout rules.

## Layout

| File | Purpose |
|---|---|
| `src/devices.js` | controller/IPC catalogue (perf classes, rack templates, dialects) |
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
| `src/ecat/model.js` | EtherCAT network model, process-image packing, ESM, bus statistics |
| `src/ecat/import.js` | configuration import: configurator adapter + tolerant normaliser |
| `src/ecat/app.js` | EtherCAT edition shell (drives `src/app.js` through its API) |
| `tools/serve.py` | no-cache static server for development |
| `tools/import-configcat-catalog.py` | regenerates the configurator catalogue map |

## Known limits

Single cyclic task (no multi-task priorities or event tasks); no IL editor; SFC supports
alternative branches but not simultaneous (parallel) divergence, and holds a single token; no
user-defined function blocks or UDTs; no arrays or `STRUCT` members beyond function-block
instances. IDE emulation covers theming, chrome, layout, vocabulary and mnemonics - it is a
faithful-feeling skin, not a reimplementation of any vendor's project file format, editor
keybindings, or menu structure. The execution-time model is a plausible approximation, not a cycle-accurate
emulation of any vendor's firmware.
