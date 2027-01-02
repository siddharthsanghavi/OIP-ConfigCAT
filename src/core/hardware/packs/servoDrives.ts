// Servo products with the makers' published figures, read from the product pages in `source` in January 2027. It names a
// vendor, so nothing in the unbranded build may import it (docs/editions.md).
import type { Gearhead, ServoDrive, ServoMotor } from '../servoDrives'

const SITE = 'https://www.beckhoff.com/en-en/products/'
const CYL = `${SITE}motion/translatory-servomotors/aa3000-electric-cylinder/`
const LIN = `${SITE}motion/translatory-servomotors/al8000-highly-dynamic-linear-servomotors/`
const ROT = `${SITE}motion/rotary-servomotors/`
const IO = `${SITE}i-o/ethercat-terminals/el-ed-elm7xxx-compact-drive-technology/`

export const SERVO_MOTORS: readonly ServoMotor[] = [
  // rotary: rated torque at rated speed, which is the lower of the two continuous figures
  { id: 'beckhoff-am8121-wj', name: 'Beckhoff AM8121-wJ', kind: 'rotary', supply: 'dc48', rated: 0.48, peak: 1.93, ratedA: 8, peakA: 30.1, maxSpeed: 6000, inertia: 0.134e-4, source: `${ROT}am8100-servomotors-for-compact-drive-technology/am8121-wjyz.html` },
  { id: 'beckhoff-am8131-wf', name: 'Beckhoff AM8131-wF', kind: 'rotary', supply: 'dc48', rated: 1.35, peak: 6.07, ratedA: 5, peakA: 27.8, maxSpeed: 1000, inertia: 0.462e-4, source: `${ROT}am8100-servomotors-for-compact-drive-technology/am8131-wfyz.html` },
  { id: 'beckhoff-am8032-wh', name: 'Beckhoff AM8032-wH', kind: 'rotary', supply: 'ac400', rated: 1.85, peak: 11.65, ratedA: 5.1, peakA: 29.5, maxSpeed: 9000, inertia: 0.847e-4, source: `${ROT}am8000-servomotors/am8032-whyz.html` },
  { id: 'beckhoff-am8042-wf', name: 'Beckhoff AM8042-wF', kind: 'rotary', supply: 'ac400', rated: 3.7, peak: 18.9, ratedA: 4.1, peakA: 22.7, maxSpeed: 5000, inertia: 1.98e-4, source: `${ROT}am8000-servomotors/am8042-wfyz.html` },
  // linear motors
  { id: 'beckhoff-al8022-0e', name: 'Beckhoff AL8022-0E', kind: 'linear', supply: 'ac400', rated: 120, peak: 240, ratedA: 3, peakA: 7.3, maxSpeed: 12, source: `${LIN}al8022-0eyz-0000.html` },
  { id: 'beckhoff-al8043-0g', name: 'Beckhoff AL8043-0G', kind: 'linear', supply: 'ac400', rated: 300, peak: 690, ratedA: 4.1, peakA: 12, maxSpeed: 7, source: `${LIN}al8043-0gyz-0000.html` },
  { id: 'beckhoff-al8048-0k', name: 'Beckhoff AL8048-0K', kind: 'linear', supply: 'ac400', rated: 800, peak: 1840, ratedA: 10, peakA: 29, maxSpeed: 7, source: `${LIN}al8048-0kyz-0000.html` },
  // electric cylinders
  { id: 'beckhoff-aa3123-2', name: 'Beckhoff AA3123-2, 5 mm pitch', kind: 'cylinder', supply: 'dc48', rated: 1300, peak: 5300, ratedA: 8, peakA: 32, maxSpeed: 0.28, maxAccel: 10, stroke: 0.15, flange: 0.058, source: `${SITE}motion/translatory-servomotors/aa3100-electric-cylinder-for-compact-drive-technology/aa3123-2xyz.html` },
  { id: 'beckhoff-aa3023-4', name: 'Beckhoff AA3023-4, 10 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 700, peak: 3125, ratedA: 2, peakA: 8.8, maxSpeed: 1, maxAccel: 20, stroke: 0.15, flange: 0.058, source: `${CYL}aa3023-4xyz.html` },
  { id: 'beckhoff-aa3023-2', name: 'Beckhoff AA3023-2, 5 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 1400, peak: 6250, ratedA: 2, peakA: 8.8, maxSpeed: 0.5, maxAccel: 10, stroke: 0.15, flange: 0.058, source: `${CYL}aa3023-2xyz.html` },
  { id: 'beckhoff-aa3033-4', name: 'Beckhoff AA3033-4, 10 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 1850, peak: 6250, ratedA: 4.7, peakA: 15, maxSpeed: 1, maxAccel: 20, stroke: 0.2, flange: 0.075, source: `${CYL}aa3033-4xyz.html` },
  { id: 'beckhoff-aa3033-2', name: 'Beckhoff AA3033-2, 5 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 3700, peak: 12500, ratedA: 4.7, peakA: 15, maxSpeed: 0.5, maxAccel: 10, stroke: 0.2, flange: 0.075, source: `${CYL}aa3033-2xyz.html` },
]

/** Both fit the flanges of every rotary motor above. Their pages give no top input speed, so that is not checked. */
export const GEARHEADS: readonly Gearhead[] = [
  { id: 'beckhoff-ag2250-ple60-10', name: 'Beckhoff AG2250 PLE60, 10:1', ratio: 10, rated: 15, peak: 24, source: `${SITE}motion/planetary-gears/ag2250-planetary-gear-units-for-servo-and-stepper-motors/ag2250-ple60-m01-10.html` },
  { id: 'beckhoff-ag3210-np025s-25', name: 'Beckhoff AG3210 NP025S, 25:1', ratio: 25, rated: 50, peak: 100, source: `${SITE}motion/planetary-gears/ag3210-economy-planetary-gear-units/ag3210-np025s-mf2-25.html` },
]

export const SERVO_DRIVES: readonly ServoDrive[] = [
  { id: 'beckhoff-el7211-9014', name: 'Beckhoff EL7211-9014', supply: 'dc48', ratedA: 4.5, peakA: 9, source: `${IO}el7211-9014.html` },
  { id: 'beckhoff-el7221-9014', name: 'Beckhoff EL7221-9014 with ZB8610 fan', supply: 'dc48', ratedA: 7, peakA: 16, source: `${IO}el7221-9014.html` },
  { id: 'beckhoff-elm7231-0010', name: 'Beckhoff ELM7231-0010', supply: 'dc48', ratedA: 16, peakA: 30, source: `${IO}elm7231-0010.html` },
  { id: 'beckhoff-ax1103-3', name: 'Beckhoff AX1103-3xxx', supply: 'ac400', ratedA: 3.4, peakA: null, source: `${SITE}motion/servo-drives/ax1000-economy-servo-drives/ax1103-3xxx.html` },
  { id: 'beckhoff-ax1106-3', name: 'Beckhoff AX1106-3xxx', supply: 'ac400', ratedA: 6.9, peakA: null, source: `${SITE}motion/servo-drives/ax1000-economy-servo-drives/ax1106-3xxx.html` },
  { id: 'beckhoff-ax8108', name: 'Beckhoff AX8108', supply: 'ac400', ratedA: 8, peakA: 20, source: `${SITE}motion/servo-drives/ax8000-multi-axis-servo-system/ax8108-0100-0000.html` },
  { id: 'beckhoff-ax8118', name: 'Beckhoff AX8118', supply: 'ac400', ratedA: 18, peakA: 40, source: `${SITE}motion/servo-drives/ax8000-multi-axis-servo-system/ax8118-0110-0000.html` },
]
