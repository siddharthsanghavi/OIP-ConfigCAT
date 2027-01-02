// The modules of Beckhoff's ATRO robot system, by the order codes of its product overview (read in January 2027). It names
// a vendor, so nothing in the unbranded build may import it (docs/editions.md).
//
// The overview gives each module's size step, kind and gear ratio. No page found gives dimensions, torques or speeds,
// so the radii and lengths below are estimates, chosen so that the robots reach what was announced for the system
// (0.6 to 1.3 m). Replace them with the drawings' figures before laying out a real cell.
import type { ArmModule, ArmProduct } from '../../robot/modularArm'

export const ATRO_SOURCE = 'https://www.beckhoff.com/en-en/products/motion/atro-automation-technology-for-robotics/tabular-product-overview/'

/** estimated body radius by size step (m) */
const RADIUS = [0.036, 0.044, 0.054, 0.066, 0.08]

const body = (code: string, size: number, more = ''): Pick<ArmProduct, 'id' | 'name' | 'size' | 'radius'> => ({ id: code.toLowerCase(), name: `${code}, size ${size}${more}`, size, radius: RADIUS[size]! })
const motor = (code: string, size: number, ratio: number): ArmProduct => ({ ...body(code, size, `, ratio ${ratio}`), kind: 'motor', rise: RADIUS[size]! * 1.7, leg: RADIUS[size]! * 1.7 })
const turnBase = (code: string, size: number): ArmProduct => ({ ...body(code, size, ', ratio 160'), kind: 'turnBase', rise: 0.1 + RADIUS[size]! })
const base = (code: string, size: number, plug: string): ArmProduct => ({ ...body(code, size, `, connection ${plug}`), kind: 'base', rise: 0.06 + RADIUS[size]! })
const angle = (code: string, size: number): ArmProduct => ({ ...body(code, size), kind: 'angle', rise: RADIUS[size]! * 1.5, length: { min: 0.1, max: 0.6, default: 0.3 } })
const straight = (code: string, size: number, ends = ''): ArmProduct => ({ ...body(code, size, ends), kind: 'straight', rise: 0, length: { min: 0.05, max: 0.6, default: 0.2 } })
const flange = (code: string, size: number): ArmProduct => ({ ...body(code, size), kind: 'flange', rise: 0.03 })

export const ATRO_MODULES: readonly ArmProduct[] = [
  turnBase('RM3392', 3),
  turnBase('RM3492', 4),
  base('RB1200', 2, 'at the side'),
  base('RB1300', 3, 'at the side'),
  base('RB1400', 4, 'at the side'),
  base('RB2200', 2, 'below'),
  base('RB2300', 3, 'below'),
  base('RB2400', 4, 'below'),
  motor('RM1000', 0, 100),
  motor('RM111', 1, 120), // spelled so in the overview
  motor('RM1221', 2, 120),
  motor('RM1222', 2, 160),
  motor('RM1331', 3, 120),
  motor('RM1332', 3, 160),
  motor('RM1441', 4, 120),
  motor('RM1442', 4, 160),
  angle('RL1000', 0),
  angle('RL1200', 2),
  angle('RL1310', 3),
  straight('RL2000', 0),
  straight('RL2200', 2),
  straight('RL2202', 2, ', male both ends'),
  straight('RL2310', 3),
  straight('RL2322', 3, ', male both ends'),
  straight('RL2432', 4, ', male both ends'),
  flange('RS1094', 0),
  flange('RS1194', 1),
  flange('RS1294', 2),
  flange('RS1394', 3),
  flange('RS1494', 4),
]

/** Robots to start from: joint counts the maker shows the system with. */
export const ATRO_ROBOTS: readonly { joints: number; modules: readonly ArmModule[] }[] = [
  {
    joints: 4,
    modules: [
      { product: 'rm3392' },
      { product: 'rm1331' },
      { product: 'rl1310', length: 0.35, mount: 180 },
      { product: 'rm1221' },
      { product: 'rl1200', length: 0.3, mount: 90 },
      { product: 'rm1000', mount: 180 },
      { product: 'rl1000', length: 0.1, mount: 90 },
      { product: 'rs1094' },
    ],
  },
  {
    joints: 5,
    modules: [
      { product: 'rm3492' },
      { product: 'rm1442' },
      { product: 'rl1310', length: 0.45, mount: 180 },
      { product: 'rm1332' },
      { product: 'rl1310', length: 0.4, mount: 90 },
      { product: 'rm1222', mount: 180 },
      { product: 'rm1221', mount: 90 },
      { product: 'rs1294' },
    ],
  },
  {
    joints: 6,
    modules: [
      { product: 'rm3392' },
      { product: 'rm1332' },
      { product: 'rl1310', length: 0.4, mount: 180 },
      { product: 'rm1222' },
      { product: 'rm1221', mount: 90 },
      { product: 'rl2200', length: 0.25 },
      { product: 'rm111' },
      { product: 'rm111', mount: 90 },
      { product: 'rs1194' },
    ],
  },
  {
    joints: 7,
    modules: [
      { product: 'rm3392' },
      { product: 'rm1332' },
      { product: 'rm1331', mount: 180 },
      { product: 'rl2310', length: 0.2 },
      { product: 'rm1222' },
      { product: 'rm1221', mount: 90 },
      { product: 'rl2200', length: 0.2 },
      { product: 'rm111' },
      { product: 'rm111', mount: 90 },
      { product: 'rs1194' },
    ],
  },
]
