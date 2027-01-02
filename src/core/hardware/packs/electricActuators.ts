// Festo and SMC electric actuators, motors and drives with the makers' published figures, read from the documents in
// `source` in January 2027. It names vendors, so nothing in the unbranded build may import it (docs/editions.md).
import type { ActuatorSet, Gearhead, ServoDrive, ServoMotor } from '../servoDrives'

const FTP = 'https://ftp.festo.com/public/PNEUMATIC/SOFTWARE_SERVICE/Documentation/'
const SMC = 'https://ca01.smcworld.com/catalog/Electric-en/mpv/'
const EPCS = `${FTP}2021/EN/EPCS_EN.PDF`
const ELGS_BS = `${FTP}2024/EN/ELGS_BS_EN.PDF`
const ELGS_TB = `${FTP}2020/US/ELGS-TB_ENUS.PDF`
const EMMT = `${FTP}2021/EN/EMMT-AS_EN.PDF`
const EMGA = `${FTP}2021/EN/EMGA_EN.PDF`
const CMMT = `${FTP}2021/EN/CMMT-AS_EN.PDF`
const LEY = `${SMC}Electric-LEY_en/data/Electric-LEY_en.pdf`
const LEFS = 'https://static.smc.eu/pdf/LEF-F_EU.pdf'
const LER = `${SMC}Electric-LER-ABS_en/data/Electric-LER-ABS_en.pdf`

const DEG = Math.PI / 180
const festo = { controller: 'built-in drive', link: 'iolink' } as const
const smc = { controller: 'JXCE1 controller', link: 'ethercat' } as const
// SMC's loads are at 3 m/s² with a guide beside the rod
const ley = { ...smc, kind: 'cylinder', maxAccel: 3, loadFalls: true, source: LEY } as const
const lefs = { ...smc, kind: 'linear', maxAccel: 3, loadFalls: true, fullSpeedStroke: 0.45, source: LEFS } as const

export const ACTUATOR_SETS: readonly ActuatorSet[] = [
  // electric cylinders
  { ...festo, id: 'festo-epcs-45-10p', name: 'Festo EPCS-45, 10 mm pitch', kind: 'cylinder', load: 40, lift: 13, maxSpeed: 0.23, maxAccel: 5, stroke: 0.3, flange: 0.045, source: EPCS },
  { ...festo, id: 'festo-epcs-45-3p', name: 'Festo EPCS-45, 3 mm pitch', kind: 'cylinder', load: 60, lift: 23, maxSpeed: 0.074, maxAccel: 1.5, stroke: 0.3, flange: 0.045, source: EPCS },
  { ...festo, id: 'festo-epcs-60-12p', name: 'Festo EPCS-60, 12 mm pitch', kind: 'cylinder', load: 56, lift: 18, maxSpeed: 0.22, maxAccel: 5, stroke: 0.5, flange: 0.06, source: EPCS },
  { ...festo, id: 'festo-epcs-60-5p', name: 'Festo EPCS-60, 5 mm pitch', kind: 'cylinder', load: 120, lift: 46, maxSpeed: 0.09, maxAccel: 1.5, stroke: 0.5, flange: 0.06, source: EPCS },
  { ...ley, id: 'smc-ley25-12', name: 'SMC LEY25, 12 mm lead', load: 20, lift: 8, maxSpeed: 0.5, stroke: 0.4 },
  { ...ley, id: 'smc-ley25-6', name: 'SMC LEY25, 6 mm lead', load: 40, lift: 16, maxSpeed: 0.25, stroke: 0.4 },
  { ...ley, id: 'smc-ley32-16', name: 'SMC LEY32, 16 mm lead', load: 30, lift: 11, maxSpeed: 0.5, stroke: 0.5 },
  { ...ley, id: 'smc-ley32-8', name: 'SMC LEY32, 8 mm lead', load: 45, lift: 22, maxSpeed: 0.3, stroke: 0.5 },
  { ...ley, id: 'smc-ley40-16', name: 'SMC LEY40, 16 mm lead', load: 50, lift: 13, maxSpeed: 0.5, stroke: 0.5 },
  { ...ley, id: 'smc-ley40-8', name: 'SMC LEY40, 8 mm lead', load: 60, lift: 27, maxSpeed: 0.35, stroke: 0.5 },
  // linear axes. The ELGS-BS catalogue prints two speeds, one for each way of mounting the motor: this is the lower.
  { ...festo, id: 'festo-elgs-bs-45', name: 'Festo ELGS-BS-45, screw', kind: 'linear', load: 10, lift: 5, maxSpeed: 0.235, maxAccel: 5, stroke: 0.8, source: ELGS_BS },
  { ...festo, id: 'festo-elgs-bs-60', name: 'Festo ELGS-BS-60, screw', kind: 'linear', load: 20, lift: 13, maxSpeed: 0.215, maxAccel: 5, stroke: 0.8, source: ELGS_BS },
  { ...festo, id: 'festo-elgs-tb-45', name: 'Festo ELGS-TB-45, belt', kind: 'linear', load: 2.5, lift: null, maxSpeed: 1.2, maxAccel: 6, stroke: 1.5, source: ELGS_TB },
  { ...festo, id: 'festo-elgs-tb-60', name: 'Festo ELGS-TB-60, belt', kind: 'linear', load: 4, lift: null, maxSpeed: 1.3, maxAccel: 6, stroke: 2, source: ELGS_TB },
  { ...lefs, id: 'smc-lefs25e-20', name: 'SMC LEFS25E, 20 mm lead', load: 12, lift: 0.5, maxSpeed: 1.1, stroke: 0.8 },
  { ...lefs, id: 'smc-lefs25e-12', name: 'SMC LEFS25E, 12 mm lead', load: 25, lift: 7.5, maxSpeed: 0.75, stroke: 0.8 },
  { ...lefs, id: 'smc-lefs32e-16', name: 'SMC LEFS32E, 16 mm lead', load: 45, lift: 10, maxSpeed: 0.8, stroke: 1 },
  { ...lefs, id: 'smc-lefs40e-10', name: 'SMC LEFS40E, 10 mm lead', load: 65, lift: 23, maxSpeed: 0.3, stroke: 1.2 },
  // rotary tables
  { ...smc, id: 'smc-ler50ek', name: 'SMC LER50EK, high torque', kind: 'table', inertia: 0.13, turn: 320, maxSpeed: 280 * DEG, maxAccel: 3000 * DEG, source: LER },
  { ...smc, id: 'smc-ler50ej', name: 'SMC LER50EJ, basic', kind: 'table', inertia: 0.05, turn: 320, maxSpeed: 420 * DEG, maxAccel: 3000 * DEG, source: LER },
]

/** The windings for a 400 V drive, without a brake. */
export const MORE_MOTORS: readonly ServoMotor[] = [
  { id: 'festo-emmt-as-60-m-hs', name: 'Festo EMMT-AS-60-M-HS', kind: 'rotary', supply: 'ac400', rated: 1.1, peak: 3.4, ratedA: 2.4, peakA: 11, maxSpeed: 11800, ratedSpeed: 3000, frame: 60, inertia: 0.286e-4, source: EMMT },
  { id: 'festo-emmt-as-80-m-hs', name: 'Festo EMMT-AS-80-M-HS', kind: 'rotary', supply: 'ac400', rated: 2.2, peak: 6.4, ratedA: 2.2, peakA: 9, maxSpeed: 5650, ratedSpeed: 3000, frame: 80, inertia: 1.77e-4, source: EMMT },
  { id: 'festo-emmt-as-100-m-hs', name: 'Festo EMMT-AS-100-M-HS', kind: 'rotary', supply: 'ac400', rated: 6.3, peak: 22.4, ratedA: 4.3, peakA: 22.1, maxSpeed: 3980, ratedSpeed: 2700, frame: 100, inertia: 4.46e-4, source: EMMT },
]

/** Each takes a faster input than the motor of its size can turn. */
export const MORE_GEARHEADS: readonly Gearhead[] = [
  { id: 'festo-emga-60-p-g3-eas-60', name: 'Festo EMGA-60-P, 3:1', ratio: 3, rated: 28, peak: 45, frames: [60], source: EMGA },
  { id: 'festo-emga-60-p-g5-eas-60', name: 'Festo EMGA-60-P, 5:1', ratio: 5, rated: 40, peak: 64, frames: [60], source: EMGA },
  { id: 'festo-emga-80-p-g3-eas-80', name: 'Festo EMGA-80-P, 3:1', ratio: 3, rated: 85, peak: 136, frames: [80], source: EMGA },
  { id: 'festo-emga-80-p-g5-eas-80', name: 'Festo EMGA-80-P, 5:1', ratio: 5, rated: 110, peak: 176, frames: [80], source: EMGA },
  { id: 'festo-emga-80-p-g3-sas-100', name: 'Festo EMGA-80-P, 3:1, for size 100', ratio: 3, rated: 85, peak: 136, frames: [100], source: EMGA },
  { id: 'festo-emga-80-p-g5-sas-100', name: 'Festo EMGA-80-P, 5:1, for size 100', ratio: 5, rated: 110, peak: 176, frames: [100], source: EMGA },
]

/** The EtherCAT versions. Their peak current lasts 2 s. */
export const MORE_DRIVES: readonly ServoDrive[] = [
  { id: 'festo-cmmt-as-c2-11a-p3-ec', name: 'Festo CMMT-AS-C2-11A-P3-EC', supply: 'ac400', ratedA: 1.7, peakA: 5.1, source: CMMT },
  { id: 'festo-cmmt-as-c3-11a-p3-ec', name: 'Festo CMMT-AS-C3-11A-P3-EC', supply: 'ac400', ratedA: 2.5, peakA: 7.5, source: CMMT },
  { id: 'festo-cmmt-as-c5-11a-p3-ec', name: 'Festo CMMT-AS-C5-11A-P3-EC', supply: 'ac400', ratedA: 5, peakA: 15, source: CMMT },
  { id: 'festo-cmmt-as-c7-11a-p3-ec', name: 'Festo CMMT-AS-C7-11A-P3-EC', supply: 'ac400', ratedA: 7, peakA: 21, source: CMMT },
]
