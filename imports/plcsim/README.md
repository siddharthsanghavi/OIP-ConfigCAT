# PLCSIM — an IEC 61131-3 practice environment

A browser-based PLC/IPC simulator for practising IEC 61131-3 programming. Four languages -
**Ladder Diagram**, **Function Block Diagram**, **Sequential Function Chart** and
**Structured Text** - over a tag database, a simulated I/O rack, and a scan-cycle engine with
online monitoring. It targets **EtherCAT masters**: 43 PLC and IPC profiles from Beckhoff,
Omron, CODESYS, ABB and Keyence, plus an **IDE emulation mode** that re-skins the shell with
each vendor's vocabulary and mnemonics.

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
| `index.html` | the standard simulator — 43 EtherCAT masters, each with a default local I/O layout |
| `ethercat.html` | the **EtherCAT edition** — the same engine over a real process image built from a bus configuration |

## Simulated controllers

PLCSIM covers **EtherCAT masters only**: 43 PLCs and IPCs that can run an EtherCAT master,
either natively or with their standard EtherCAT option. The device menu is grouped by the
tool that programs them.

| Engineering tool | Models | Coverage | EtherCAT master |
|---|---|---|---|
| TwinCAT XAE (Beckhoff) | 16 | CX7000-CX2062 embedded PCs, C6015-C6950 IPCs, CP3921 panel PC | native |
| Sysmac Studio (Omron) | 9 | NX1P2 / NX102 / NX502 / NX701, NJ101 / NJ301 / NJ501, NY industrial PCs | native |
| CODESYS V3 | 8 | Control Win / RTE / Linux / ARM64, Raspberry Pi, BeagleBone, PLCnext, IOT2000 | CODESYS EtherCAT stack |
| Automation Builder (ABB) | 8 | AC500 V3 PM56xx, V2 PM573 / 583 / 590, XC | CM579-ETHCAT module |
| KV STUDIO (Keyence) | 2 | KV-8000, KV-7500 | KV-XH16EC unit |

Each profile carries its addressing dialect, a performance class (fixed per-scan overhead plus
a per-element cost), a logic-memory budget and a default I/O layout. The spread is still wide:
a CX7000 and a C6950 IPC run the same program very differently.

Projects saved with a controller that is no longer listed open on the first device in the
menu (CX7000); the logic is kept.

Switching the device offers either a fresh demo project for that controller or keeping your
current logic against the new I/O.

## IDE emulation modes

The **IDE mode** selector follows the chosen controller by default, or can be pinned to any
tool. It repaints the entire application - this is a skin of the engineering tool, not just a
relabelling. The execution engine never changes; only the presentation does, which is exactly
the part that trips people up when moving between ecosystems.

What a mode changes:

* **colour scheme** - the Visual Studio dark of TwinCAT XAE, the CODESYS-style sheet shared
  by CODESYS, Sysmac Studio and Automation Builder (each with its own accent), the classic
  Windows sheet of KV STUDIO
* **window chrome** - `vs` (transparent toolbar, top-lit document tabs), `flat` (pill
  buttons, accent rule under the toolbar), `win` (gradient toolbar, square controls)
* **panel layout** - TwinCAT mirrors the workspace, docking the Solution Explorer on the
  right the way Visual Studio does
* **rung presentation** - IEC `Network 1:` title bands, or numbered `000` rungs in KV STUDIO
* **vocabulary** - *Activate Configuration* / *Login + Download* / *Transfer to Controller* / *Transfer to PLC*;
  *Solution Explorer* vs *Devices* vs *Multiview Explorer* vs *Project Tree*; *POU* vs *Program*
* **mode names** - CONFIG / RUN vs STOP / RUN vs PROGRAM / RUN
* **ladder mnemonics** - IEC `NO / NC / COIL`, Keyence `LD / LDB / OUT`

Five tool profiles are offered - TwinCAT XAE, Sysmac Studio, CODESYS V3, Automation Builder
and KV STUDIO - plus **PLCSIM (neutral dark)** for a vendor-agnostic dark theme.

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

## Licence and disclaimer

Source code is released under the [MIT License](LICENSE). [NOTICE](NOTICE) lists what
that does not cover: third-party trademarks, and the catalogue data taken from Sid's
EtherCAT Configurator.

PLCSIM is an independent hobby project. It is not affiliated with, authorized, endorsed
or sponsored by Beckhoff, the EtherCAT Technology Group, Omron, ABB, Keyence, CODESYS
Group or any other company named in it. Product names are trademarks of their owners,
used for identification only; EtherCAT® is a registered trademark and patented
technology licensed by Beckhoff Automation GmbH. It is a practice tool: do not use it to
validate a real machine.
