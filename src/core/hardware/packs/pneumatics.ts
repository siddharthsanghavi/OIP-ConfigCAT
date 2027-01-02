// Festo and SMC cylinders, slides, grippers and valve terminals, for the EtherCAT version (docs/pneumatics.md).
// Figures are the makers' published ones, from the document each entry names. This names vendors, so nothing the
// unbranded build includes may import it: `npm run check-brand` fails if it does.

import type { CylinderSeries, CylinderSize, GripperSeries, ValveTerminal } from '../pneumatics'

const sizes = (...rows: [bore: number, rod: number, min: number, max: number][]): CylinderSize[] => rows.map(([bore, rod, min, max]) => ({ bore, rod, stroke: [min, max] }))

export const CYLINDERS: readonly CylinderSeries[] = [
  {
    id: 'festo-dsnu',
    name: 'Festo DSNU round cylinder',
    kind: 'cylinder',
    sizes: sizes([8, 4, 1, 100], [10, 4, 1, 100], [12, 6, 1, 200], [16, 6, 1, 200], [20, 8, 1, 320], [25, 10, 1, 500]),
    maxBar: 10,
    source: 'Festo DSNU ISO 6432 catalogue, 2012. Rods worked out from the listed forces.',
  },
  {
    id: 'festo-adn-s',
    name: 'Festo ADN-S compact cylinder',
    kind: 'cylinder',
    sizes: sizes([12, 6, 5, 35], [16, 8, 5, 35], [20, 10, 5, 50], [25, 10, 5, 50], [32, 12, 5, 50], [40, 12, 5, 50], [50, 16, 5, 50], [63, 16, 5, 50]),
    source: 'Festo ADN-S catalogue, 2022. Rods worked out from the listed forces.',
  },
  {
    id: 'smc-cj2',
    name: 'SMC CJ2 round cylinder',
    kind: 'cylinder',
    sizes: sizes([10, 4, 15, 150], [16, 5, 15, 200]),
    maxBar: 7,
    speed: [0.05, 0.75],
    source: 'SMC CJ2-Z catalogue (standard strokes); SMC technical data 3 (rods, forces)',
  },
  {
    id: 'smc-cm2',
    name: 'SMC CM2 round cylinder',
    kind: 'cylinder',
    sizes: sizes([20, 8, 25, 300], [25, 10, 25, 300], [32, 12, 25, 300], [40, 14, 25, 300]),
    maxBar: 10,
    speed: [0.05, 0.75],
    source: 'SMC CM2-Z catalogue (standard strokes, rubber bumper); SMC technical data 3 (rods, forces)',
  },
  {
    id: 'smc-cq2',
    name: 'SMC CQ2 compact cylinder',
    kind: 'cylinder',
    sizes: sizes([12, 6, 5, 30], [16, 8, 5, 30], [20, 10, 5, 50], [25, 12, 5, 50], [32, 16, 5, 100], [40, 16, 5, 100], [50, 20, 10, 100], [63, 20, 10, 100], [80, 25, 10, 100], [100, 30, 10, 100]),
    speed: [0.05, 0.5],
    source: 'SMC CQ2-Z catalogue. Rods worked out from the listed forces.',
  },
  {
    id: 'festo-dgsl',
    name: 'Festo DGSL mini slide',
    kind: 'slide',
    sizes: ([[4, 6, 30], [6, 8, 50], [8, 10, 80], [10, 12, 100], [12, 16, 150], [16, 20, 150], [20, 25, 200], [25, 32, 200]] as const).map(([label, bore, max], i) => ({
      label: String(label),
      bore,
      rod: [3, 4, 4, 6, 6, 8, 10, 12][i]!,
      stroke: [10, max] as const,
    })),
    maxBar: 8,
    source: 'Festo DGSL catalogue, 2015. Rods worked out from the listed forces.',
  },
  {
    id: 'smc-mxs',
    name: 'SMC MXS slide table',
    kind: 'slide',
    sizes: sizes([6, 3, 10, 50], [8, 4, 10, 75], [12, 6, 10, 100], [16, 8, 10, 125], [20, 10, 10, 150], [25, 12, 10, 150]).map((s) => ({ ...s, pistons: 2 })),
    maxBar: 7,
    speed: [0.05, 0.5],
    source: 'SMC MXS catalogue (two pistons side by side)',
  },
]

export const GRIPPERS: readonly GripperSeries[] = [
  {
    id: 'festo-dhps',
    name: 'Festo DHPS parallel gripper',
    sizes: ([[6, 2, 25], [10, 3, 70], [16, 5, 190], [20, 6.5, 290], [25, 7.5, 450], [35, 12.5, 910]] as const).map(([label, jawStroke, force]) => ({ label: String(label), jawStroke, force })),
    atBar: 6,
    bar: [2, 8],
    source: 'Festo DHPS catalogue, 2016 (total closing force)',
  },
  {
    id: 'smc-mhz2',
    name: 'SMC MHZ2 parallel gripper',
    // the catalogue gives the force of one finger and the stroke of both
    sizes: ([[10, 4, 11], [16, 6, 34], [20, 10, 42], [25, 14, 65], [32, 22, 158], [40, 30, 254]] as const).map(([label, both, finger]) => ({ label: String(label), jawStroke: both / 2, force: finger * 2 })),
    atBar: 5,
    bar: [2, 7],
    source: 'SMC MHZ2 catalogue, double acting (external grip)',
  },
]

export const VALVE_TERMINALS: readonly ValveTerminal[] = [
  { id: 'festo-vtug', name: 'Festo VTUG with CTEU-EC', stations: 24, coils: 48, fieldbus: 'EtherCAT', source: 'Festo VTUG catalogue (24 valve positions, 48 coils over I-Port); Festo CTEU catalogue (CTEU-EC)' },
  { id: 'smc-sy-sec1', name: 'SMC SY with EX260-SEC1', stations: 24, coils: 32, fieldbus: 'EtherCAT', source: 'SMC SY plug-in manifold and EX260 catalogues (32 PNP outputs)' },
  { id: 'smc-sy-sec3', name: 'SMC SY with EX260-SEC3', stations: 24, coils: 16, fieldbus: 'EtherCAT', source: 'SMC SY plug-in manifold and EX260 catalogues (16 PNP outputs)' },
]
