// Servo products with the makers' published figures, read from the product pages in `source` in January 2027. It names a
// vendor, so nothing in the unbranded build may import it (docs/editions.md).
import type { Gearhead, ServoDrive, ServoMotor } from '../servoDrives'

const SITE = 'https://www.beckhoff.com/en-en/products/'
const CYL = `${SITE}motion/translatory-servomotors/aa3000-electric-cylinder/`
const LIN = `${SITE}motion/translatory-servomotors/al8000-highly-dynamic-linear-servomotors/`
const ROT = `${SITE}motion/rotary-servomotors/`
const AMI = `${SITE}motion/distributed-drive-systems/ami8100-compact-integrated-servo-drives/`
const AMP = `${SITE}motion/distributed-drive-systems/amp8000-distributed-servo-drive-system/amp8000-distributed-servo-drives/`
const ASI = `${SITE}motion/compact-drive-technology/asi8100-compact-integrated-stepper-motor-drives/`
const AS2000 = 'https://download.beckhoff.com/download/document/motion/as2000_ba_en.pdf'
const GEAR = `${SITE}motion/planetary-gears/`
const AX5 = `${SITE}motion/servo-drives/ax5000-digital-compact-servo-drives/`
const IO = `${SITE}i-o/ethercat-terminals/el-ed-elm7xxx-compact-drive-technology/`

const ami = { kind: 'rotary', supply: 'dc48', builtIn: true } as const
const amp = { kind: 'rotary', supply: 'ac400', builtIn: true, note: 'Its power comes from an AMP8600 supply module.' } as const
// The maker prints no torque at speed, and says steppers are mostly used well below 1000 rpm, which is the limit here.
const stepper = (holding: number, amps?: number) =>
  ({ kind: 'rotary', supply: 'dc48', stepper: true, rated: holding, peak: holding, maxSpeed: 1000, ...(amps ? { ratedA: amps, peakA: amps } : { builtIn: true }) }) as const

export const SERVO_MOTORS: readonly ServoMotor[] = [
  // rotary: rated torque at rated speed, which is the lower of the two continuous figures
  { id: 'beckhoff-am8121-wj', name: 'Beckhoff AM8121-wJ', kind: 'rotary', supply: 'dc48', rated: 0.48, peak: 1.93, ratedA: 8, peakA: 30.1, maxSpeed: 6000, frame: 'F2', inertia: 0.134e-4, source: `${ROT}am8100-servomotors-for-compact-drive-technology/am8121-wjyz.html` },
  { id: 'beckhoff-am8131-wf', name: 'Beckhoff AM8131-wF', kind: 'rotary', supply: 'dc48', rated: 1.35, peak: 6.07, ratedA: 5, peakA: 27.8, maxSpeed: 1000, frame: 'F3', inertia: 0.462e-4, source: `${ROT}am8100-servomotors-for-compact-drive-technology/am8131-wfyz.html` },
  { id: 'beckhoff-am8032-wh', name: 'Beckhoff AM8032-wH', kind: 'rotary', supply: 'ac400', rated: 1.85, peak: 11.65, ratedA: 5.1, peakA: 29.5, maxSpeed: 9000, frame: 'F3', inertia: 0.847e-4, source: `${ROT}am8000-servomotors/am8032-whyz.html` },
  { id: 'beckhoff-am8042-wf', name: 'Beckhoff AM8042-wF', kind: 'rotary', supply: 'ac400', rated: 3.7, peak: 18.9, ratedA: 4.1, peakA: 22.7, maxSpeed: 5000, frame: 'F4', inertia: 1.98e-4, source: `${ROT}am8000-servomotors/am8042-wfyz.html` },
  { id: 'beckhoff-am8053-wl', name: 'Beckhoff AM8053-wL', kind: 'rotary', supply: 'ac400', rated: 12.9, peak: 53.1, ratedA: 11.9, peakA: 50.9, maxSpeed: 4000, frame: 'F5', inertia: 5.93e-4, source: `${ROT}am8000-servomotors/am8053-wlyz.html` },
  { id: 'beckhoff-am8063-wl', name: 'Beckhoff AM8063-wL', kind: 'rotary', supply: 'ac400', rated: 33.9, peak: 111, ratedA: 11.6, peakA: 38.9, maxSpeed: 1400, frame: 'F6', inertia: 29e-4, source: `${ROT}am8000-servomotors/am8063-wlyz.html` },
  { id: 'beckhoff-am8073-wq', name: 'Beckhoff AM8073-wQ', kind: 'rotary', supply: 'ac400', rated: 38.8, peak: 275, ratedA: 27.9, peakA: 97.4, maxSpeed: 2000, frame: 'F7', inertia: 135e-4, source: `${ROT}am8000-servomotors/am8073-wqyz.html` },
  // rotary, with the drive built in
  { ...ami, id: 'beckhoff-ami8121-wj', name: 'Beckhoff AMI8121-wJ', rated: 0.48, peak: 1.18, maxSpeed: 6000, frame: 'F2', inertia: 0.314e-4, source: `${AMI}ami8121-abcc-wjyz.html` },
  { ...ami, id: 'beckhoff-ami8131-wj', name: 'Beckhoff AMI8131-wJ', rated: 1.2, peak: 3.24, maxSpeed: 1800, frame: 'F3', inertia: 0.462e-4, source: `${AMI}ami8131-abcc-wjyz.html` },
  { ...amp, id: 'beckhoff-amp8032-e', name: 'Beckhoff AMP8032-E', rated: 2.05, peak: 11.7, maxSpeed: 6000, frame: 'F3', inertia: 0.85e-4, source: 'https://infosys.beckhoff.com/content/1033/amp8000_ba/11507212555.html' },
  { ...amp, id: 'beckhoff-amp8042-f', name: 'Beckhoff AMP8042-F', rated: 3.15, peak: 16.2, maxSpeed: 5000, frame: 'F4', inertia: 1.98e-4, source: `${AMP}amp8042-fx4z.html` },
  { ...amp, id: 'beckhoff-amp8051-g', name: 'Beckhoff AMP8051-G', rated: 3.9, peak: 16.4, maxSpeed: 5000, frame: 'F5', inertia: 2.25e-4, source: `${AMP}amp8051-gx3z.html` },
  { ...amp, id: 'beckhoff-amp8053-g', name: 'Beckhoff AMP8053-G', rated: 8.2, peak: 41.6, maxSpeed: 2000, frame: 'F5', inertia: 5.93e-4, source: `${AMP}amp8053-gx3z.html` },
  // steppers
  { ...stepper(0.83, 2), id: 'beckhoff-as2021', name: 'Beckhoff AS2021 stepper', frame: 'N2', inertia: 0.21e-4, source: AS2000 },
  { ...stepper(1.53, 5.6), id: 'beckhoff-as2022', name: 'Beckhoff AS2022 stepper', frame: 'N2', inertia: 0.36e-4, source: AS2000 },
  { ...stepper(2.3, 6.4), id: 'beckhoff-as2023-j', name: 'Beckhoff AS2023-0J stepper', frame: 'N2', inertia: 0.49e-4, source: AS2000 },
  { ...stepper(3.3, 5.6), id: 'beckhoff-as2041', name: 'Beckhoff AS2041 stepper', frame: 'N3', inertia: 1.48e-4, source: AS2000 },
  { ...stepper(6.4, 5.6), id: 'beckhoff-as2042', name: 'Beckhoff AS2042 stepper', frame: 'N3', inertia: 3e-4, source: AS2000 },
  { ...stepper(8, 6.5), id: 'beckhoff-as2043', name: 'Beckhoff AS2043 stepper', frame: 'N3', inertia: 4.5e-4, source: AS2000 },
  // steppers with the drive built in
  { ...stepper(0.8), id: 'beckhoff-asi8114', name: 'Beckhoff ASI8114 stepper', frame: 'N1', inertia: 0.094e-4, source: 'https://download.beckhoff.com/download/Document/motion/asi8100_ba_en.pdf' },
  { ...stepper(2.35), id: 'beckhoff-asi8123', name: 'Beckhoff ASI8123 stepper', frame: 'N2', inertia: 0.5e-4, source: `${ASI}asi8123-abcc-w3yz.html` },
  { ...stepper(2.5), id: 'beckhoff-asi8124', name: 'Beckhoff ASI8124 stepper', frame: 'N2', inertia: 0.6e-4, source: `${ASI}asi8124.html` },
  // linear motors
  { id: 'beckhoff-al8022-0e', name: 'Beckhoff AL8022-0E', kind: 'linear', supply: 'ac400', rated: 120, peak: 240, ratedA: 3, peakA: 7.3, maxSpeed: 12, source: `${LIN}al8022-0eyz-0000.html` },
  { id: 'beckhoff-al8043-0g', name: 'Beckhoff AL8043-0G', kind: 'linear', supply: 'ac400', rated: 300, peak: 690, ratedA: 4.1, peakA: 12, maxSpeed: 7, source: `${LIN}al8043-0gyz-0000.html` },
  { id: 'beckhoff-al8048-0k', name: 'Beckhoff AL8048-0K', kind: 'linear', supply: 'ac400', rated: 800, peak: 1840, ratedA: 10, peakA: 29, maxSpeed: 7, source: `${LIN}al8048-0kyz-0000.html` },
  { id: 'beckhoff-al8064-0k', name: 'Beckhoff AL8064-0K', kind: 'linear', supply: 'ac400', rated: 760, peak: 1800, ratedA: 8.3, peakA: 24, maxSpeed: 6, source: `${LIN}al8064-0kyz-0000.html` },
  { id: 'beckhoff-al8065-0k', name: 'Beckhoff AL8065-0K', kind: 'linear', supply: 'ac400', rated: 950, peak: 2250, ratedA: 8.3, peakA: 24, maxSpeed: 6, source: `${LIN}al8065-0kyz-0000.html` },
  { id: 'beckhoff-aa2518-2h', name: 'Beckhoff AA2518-2H, tubular', kind: 'linear', supply: 'ac400', rated: 370, peak: 1050, ratedA: 4.7, peakA: 15, maxSpeed: 8, stroke: 1, note: 'Its continuous force is with water cooling. The travel is shorter than the rod by the length of the motor.', source: `${SITE}motion/translatory-servomotors/aa2500-tubular-motors/aa2518.html` },
  // electric cylinders
  { id: 'beckhoff-aa3123-2', name: 'Beckhoff AA3123-2, 5 mm pitch', kind: 'cylinder', supply: 'dc48', rated: 1300, peak: 5300, ratedA: 8, peakA: 32, maxSpeed: 0.28, maxAccel: 10, stroke: 0.15, flange: 0.058, source: `${SITE}motion/translatory-servomotors/aa3100-electric-cylinder-for-compact-drive-technology/aa3123-2xyz.html` },
  { id: 'beckhoff-aa3023-4', name: 'Beckhoff AA3023-4, 10 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 700, peak: 3125, ratedA: 2, peakA: 8.8, maxSpeed: 1, maxAccel: 20, stroke: 0.15, flange: 0.058, source: `${CYL}aa3023-4xyz.html` },
  { id: 'beckhoff-aa3023-2', name: 'Beckhoff AA3023-2, 5 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 1400, peak: 6250, ratedA: 2, peakA: 8.8, maxSpeed: 0.5, maxAccel: 10, stroke: 0.15, flange: 0.058, source: `${CYL}aa3023-2xyz.html` },
  { id: 'beckhoff-aa3033-4', name: 'Beckhoff AA3033-4, 10 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 1850, peak: 6250, ratedA: 4.7, peakA: 15, maxSpeed: 1, maxAccel: 20, stroke: 0.2, flange: 0.075, source: `${CYL}aa3033-4xyz.html` },
  { id: 'beckhoff-aa3033-2', name: 'Beckhoff AA3033-2, 5 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 3700, peak: 12500, ratedA: 4.7, peakA: 15, maxSpeed: 0.5, maxAccel: 10, stroke: 0.2, flange: 0.075, source: `${CYL}aa3033-2xyz.html` },
  { id: 'beckhoff-aa3053-6', name: 'Beckhoff AA3053-6, 20 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 3175, peak: 12500, ratedA: 7.6, peakA: 36.8, maxSpeed: 1, maxAccel: 40, stroke: 0.25, flange: 0.11, source: `${CYL}aa3053-6xyz.html` },
  { id: 'beckhoff-aa3053-4', name: 'Beckhoff AA3053-4, 10 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 6350, peak: 25000, ratedA: 7.6, peakA: 36.8, maxSpeed: 0.5, maxAccel: 20, stroke: 0.25, flange: 0.11, source: `${CYL}aa3053-4xyz.html` },
  { id: 'beckhoff-aa3053-1', name: 'Beckhoff AA3053-1, 5 mm pitch', kind: 'cylinder', supply: 'ac400', rated: 12700, peak: 25000, ratedA: 7.4, peakA: 18.4, maxSpeed: 0.25, maxAccel: 10, stroke: 0.25, flange: 0.11, source: `${CYL}aa3053-1xyz.html` },
]

/** Their pages give no top input speed, so that is not checked. */
export const GEARHEADS: readonly Gearhead[] = [
  { id: 'beckhoff-ag2250-ple60-10', name: 'Beckhoff AG2250 PLE60, 10:1', ratio: 10, rated: 15, peak: 24, frames: ['F2', 'F3', 'F4', 'N1', 'N2', 'N3'], source: `${GEAR}ag2250-planetary-gear-units-for-servo-and-stepper-motors/ag2250-ple60-m01-10.html` },
  { id: 'beckhoff-ag2250-ple80-10', name: 'Beckhoff AG2250 PLE80, 10:1', ratio: 10, rated: 38, peak: 61, frames: ['F2', 'F3', 'F4', 'F5', 'N3'], source: `${GEAR}ag2250-planetary-gear-units-for-servo-and-stepper-motors/ag2250-ple80-m01-10.html` },
  { id: 'beckhoff-ag3210-np035s-10', name: 'Beckhoff AG3210 NP035S, 10:1', ratio: 10, rated: 110, peak: 220, frames: ['F3', 'F4', 'F5', 'F6', 'F7'], source: `${GEAR}ag3210-economy-planetary-gear-units/ag3210-np035s-mf1-10.html` },
  { id: 'beckhoff-ag3210-np025s-25', name: 'Beckhoff AG3210 NP025S, 25:1', ratio: 25, rated: 50, peak: 100, frames: ['F2', 'F3', 'F4'], source: `${GEAR}ag3210-economy-planetary-gear-units/ag3210-np025s-mf2-25.html` },
  { id: 'beckhoff-ag3210-np045s-25', name: 'Beckhoff AG3210 NP045S, 25:1', ratio: 25, rated: 350, peak: 500, frames: ['F3', 'F4', 'F5', 'F6', 'F7'], source: `${GEAR}ag3210-economy-planetary-gear-units/ag3210-np045s-mf2-25.html` },
]

export const SERVO_DRIVES: readonly ServoDrive[] = [
  { id: 'beckhoff-el7211-9014', name: 'Beckhoff EL7211-9014', supply: 'dc48', ratedA: 4.5, peakA: 9, source: `${IO}el7211-9014.html` },
  { id: 'beckhoff-el7221-9014', name: 'Beckhoff EL7221-9014 with ZB8610 fan', supply: 'dc48', ratedA: 7, peakA: 16, source: `${IO}el7221-9014.html` },
  { id: 'beckhoff-elm7231-0010', name: 'Beckhoff ELM7231-0010', supply: 'dc48', ratedA: 16, peakA: 30, source: `${IO}elm7231-0010.html` },
  { id: 'beckhoff-ax1103-3', name: 'Beckhoff AX1103-3xxx', supply: 'ac400', ratedA: 3.4, peakA: null, source: `${SITE}motion/servo-drives/ax1000-economy-servo-drives/ax1103-3xxx.html` },
  { id: 'beckhoff-ax1106-3', name: 'Beckhoff AX1106-3xxx', supply: 'ac400', ratedA: 6.9, peakA: null, source: `${SITE}motion/servo-drives/ax1000-economy-servo-drives/ax1106-3xxx.html` },
  { id: 'beckhoff-ax8108', name: 'Beckhoff AX8108', supply: 'ac400', ratedA: 8, peakA: 20, source: `${SITE}motion/servo-drives/ax8000-multi-axis-servo-system/ax8108-0100-0000.html` },
  { id: 'beckhoff-ax8118', name: 'Beckhoff AX8118', supply: 'ac400', ratedA: 18, peakA: 40, source: `${SITE}motion/servo-drives/ax8000-multi-axis-servo-system/ax8118-0110-0000.html` },
  { id: 'beckhoff-ax8128', name: 'Beckhoff AX8128', supply: 'ac400', ratedA: 28, peakA: 50, source: `${SITE}motion/servo-drives/ax8000-multi-axis-servo-system/ax8128-0100-0000.html` },
  { id: 'beckhoff-ax5103', name: 'Beckhoff AX5103', supply: 'ac400', ratedA: 3, peakA: 7.5, source: `${AX5}ax5103.html` },
  { id: 'beckhoff-ax5106', name: 'Beckhoff AX5106', supply: 'ac400', ratedA: 6, peakA: 13, source: `${AX5}ax5106.html` },
  { id: 'beckhoff-ax5112', name: 'Beckhoff AX5112', supply: 'ac400', ratedA: 12, peakA: 26, source: `${AX5}ax5112.html` },
  { id: 'beckhoff-ax5118', name: 'Beckhoff AX5118', supply: 'ac400', ratedA: 18, peakA: 36, source: `${AX5}ax5118.html` },
  { id: 'beckhoff-ax5125', name: 'Beckhoff AX5125', supply: 'ac400', ratedA: 25, peakA: 50, source: `${AX5}ax5125.html` },
  { id: 'beckhoff-ax5140', name: 'Beckhoff AX5140', supply: 'ac400', ratedA: 40, peakA: 80, source: `${AX5}ax5140.html` },
  // for steppers. Their pages give one current, with no peak above it.
  { id: 'beckhoff-el7041', name: 'Beckhoff EL7041', supply: 'dc48', stepper: true, ratedA: 5, peakA: 5, source: `${IO}el7041.html` },
  { id: 'beckhoff-el7047', name: 'Beckhoff EL7047', supply: 'dc48', stepper: true, ratedA: 5, peakA: 5, source: `${IO}el7047.html` },
  { id: 'beckhoff-el7047-fan', name: 'Beckhoff EL7047 with ZB8610 fan', supply: 'dc48', stepper: true, ratedA: 6.5, peakA: 6.5, source: `${IO}el7047.html` },
]
