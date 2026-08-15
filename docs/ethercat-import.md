# Importing an EtherCAT configuration

The EtherCAT edition (`ethercat.html`) builds its process image from a bus
configuration. It reads three things:

1. **Sid's EtherCAT Configurator** project files — detected automatically.
2. The **canonical schema** below — what a purpose-built export should emit.
3. Anything close enough to the canonical schema that the tolerant reader can
   recognise it (see *Key aliases*).

Every import prints a report: how many slaves and PDO entries it understood,
what it skipped, and why.

---

## 1. Sid's EtherCAT Configurator

Use **Save file** in the configurator, then **Import configuration…** here.
No conversion step.

A configurator project stores placed parts by `catId` and nothing about their
process data, so something has to say how many channels an EL1809 has. PLCSIM
resolves each part through three sources, in order, and tells you which one it
used:

### 1. Your overrides

Select a slave and set its direction and channel count in the **PDO panel**.
Overrides are keyed by part number, persist in the browser, and win over
everything else. This is the first resort when you have the real mapping in
front of you from TwinCAT, and the last resort for a device nothing else can
identify.

### 2. A catalogue

Two ways to get one, both optional:

* **Load catalogue…** and pick the configurator's built
  `Sids-EtherCAT-Configurator.html`. PLCSIM reads the catalogue straight out of
  the bundle — the Vite build inlines it and does not rename object keys, so the
  records survive minification. Whatever build you have is what PLCSIM resolves
  against, with no repo access and no script to run. The catalogue is remembered
  between sessions.
* Or regenerate the bundled map from the configurator's sources:

  ```bash
  python tools/import-configcat-catalog.py ../ConfigCAT
  ```

  which writes `src/ecat/configcat-catalog.json` (1552 parts, 174 with process
  data). Both routes produce the same result.

### 3. The part number

With no catalogue at all, PLCSIM reads the part number. Beckhoff numbering is
regular enough to decode directly:

| Pattern | Meaning |
|---|---|
| `EL1xxx` / `EL2xxx` / `EL3xxx` / `EL4xxx` | DI / DO / AI / AO |
| second digit `8` (`EL1809`, `EL2889`) | high-density, 16 channels |
| otherwise the last digit | channel count — `EL1008` → 8, `EL3064` → 4 |
| `EK`, `CU`, `ZS`, `ZB`, `x9xxx` | infrastructure — no process data |
| `CX…`, `C6…`, `IPC…` | embedded / industrial PC → treated as the master |
| `EL5xxx` / `6xxx` / `7xxx` | encoder / comms / drive — flagged, not guessed |

Applies to `EL ES EJ EM` (E-bus), `EP EQ ER` (IP67) and `KL KS` (K-bus). This is
why a terminal released after the catalogue was generated still imports with the
right process data. Anything inferred is labelled as such in the PDO panel and
listed in the import report — a guess presented as fact would be worse than a
gap.

How a project is interpreted:

| Configurator concept | Becomes |
|---|---|
| `rails[].items[]`, in order | slaves in EtherCAT ring order |
| multiple rails | concatenated in order into one ring (noted in the report) |
| an embedded/industrial PC on the rail (`fn: "epc"`) | the **master**, not a slave |
| couplers, junctions, end caps (`io: null`) | passive slaves — shown in the topology, no PDOs |
| `io: "di" / "do"`, `ch: n` | *n* × 1-bit entries, `0x6000+i*0x10:01` / `0x7000+i*0x10:01` |
| `io: "ai" / "ao"`, `ch: n` | *n* × 16-bit entries, subindex `0x11` |
| `idNum` | station alias |
| `free[]` (free-standing components) | not on the E-bus — skipped, noted |

An example project in this exact format is in
[`examples/configcat-project.json`](../examples/configcat-project.json).

**Limitations worth knowing**

* The configurator describes *hardware layout*, not PDO configuration. Terminals
  with selectable PDO sets (an EL3064 in compact vs standard mode) import in
  their default mapping. Override the channel count if you need the other one.
* Encoder, communication and drive terminals (`EL5xxx`, `EL6xxx`, `EL7xxx`) have
  process data whose shape is not derivable from the part number and is not in
  the configurator's catalogue. They import as passive; set them by hand.
* Rail order is taken as E-bus order, and multiple rails are concatenated. A
  station wired through EK1122 junctions may not match that order.

None of these require changes to the configurator — they are all fixable in the
PDO panel. Extending the configurator to emit the canonical schema below removes
them at the source.

---

## 2. Canonical schema

```json
{
  "name": "Line_1_EtherCAT",
  "master": "TwinCAT 3 (CX5140)",
  "cycleTimeUs": 1000,
  "dc": true,
  "slaves": [
    {
      "name": "EL1809",
      "position": 1,
      "alias": 0,
      "vendorId": "0x00000002",
      "productCode": "0x07113052",
      "revision": "0x00100000",
      "txPdos": [
        {
          "index": "0x1A00",
          "name": "Channel 1..16",
          "entries": [
            { "index": "0x6000", "subindex": 1, "name": "Input 1", "bitLength": 1, "type": "BOOL" }
          ]
        }
      ],
      "rxPdos": []
    }
  ]
}
```

* `txPdos` are slave → master (**inputs**), `rxPdos` are master → slave (**outputs**).
* `bitLength` is required — an entry without one is skipped and reported.
* `type` is optional; without it the width decides (1 → `BOOL`, ≤8 → `BYTE`,
  ≤16 → `INT`, else `DINT`).
* Numbers may be decimal, `"0x1A00"`, `"1A00h"` or `"#x1A00"`.
* An entry with no index, or named `pad…`, consumes bits without creating a
  variable — use it to reproduce a real mapping's padding.
* `position` sets ring order; slaves are sorted by it and renumbered.

Press **Download example JSON** in the app to get a valid file to work from.

## Process-image layout

Offsets are computed the way a master computes them, which is why they are worth
seeing:

* entries pack bit by bit in PDO order;
* **each slave starts on a byte boundary**;
* an entry wider than one bit is byte-aligned.

So inserting an 8-channel input terminal in the middle of a station shifts every
downstream address — the single most common way to break a working program, and
something you can now try safely.

## Key aliases

The tolerant reader accepts these spellings, case-insensitively:

| Field | Accepted keys |
|---|---|
| slave list | `slaves`, `devices`, `nodes`, `terminals`, `modules`, `slaveList`, `items` |
| name | `name`, `title`, `label`, `deviceName`, `type`, `productName`, `description`, `id` |
| position | `position`, `pos`, `index`, `address`, `addr`, `autoIncAddress`, `ring`, `order` |
| inputs | `txPdos`, `txPdo`, `tx`, `inputs`, `inputPdos`, `txPDOs`, `inputPdo` |
| outputs | `rxPdos`, `rxPdo`, `rx`, `outputs`, `outputPdos`, `rxPDOs`, `outputPdo` |
| entries | `entries`, `entry`, `variables`, `vars`, `objects`, `items`, `signals` |
| bit width | `bitLength`, `bitLen`, `bits`, `bitSize`, `length`, `size`, `width` |
| cycle time | `cycleTimeUs`, `cycleTime`, `cycle_us`, `cycle`, `taskCycleUs`, `cycleTimeMs` |

It also copes with the slave list nested under `network` / `config` /
`configuration` / `ethercat` / `bus` / `project`, a bare array of slaves, and a
PDO given as a flat list of entries rather than `{index, entries}`.

If your exporter uses something else, add it to `ALIASES` in
[`src/ecat/import.js`](../src/ecat/import.js), or pass an adapter:

```js
import { importNetwork } from './src/ecat/import.js';
const { network, report } = importNetwork(raw, (doc) => doc.payload.busConfig);
```

## What the EtherCAT edition adds

* **Topology** in ring order, with process-data counts and live activity.
* **Master state machine** — INIT / PREOP / SAFEOP / OP with only legal
  transitions offered. Outputs are driven **only in OP**; SAFEOP still exchanges
  inputs and holds outputs in their safe state; INIT and PREOP exchange no
  process data at all. Your logic keeps running — watching a program compute the
  right answer while the outputs stay dark is the point.
* **PDO mapping table** per slave: object index, name, width, type, and the
  process-image address it lands on.
* **Bus statistics** — process-image size, frame size and time on the wire, bus
  load at the configured cycle, expected working counter, DC propagation delay
  to the last slave.
