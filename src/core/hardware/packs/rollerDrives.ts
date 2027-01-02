// Interroll, Pulseroller and Beckhoff motor rollers and drive cards, for the EtherCAT version (docs/roller-drives.md).
// Figures are the makers' published ones, from the document each entry names. This names vendors, so nothing the
// unbranded build includes may import it: `npm run check-brand` fails if it does.

import type { DriveCard, MotorRoller, SpeedCode } from '../rollerDrives'

const EC5000 = 'Interroll DC Platform catalog; RollerDrive EC5000 operating manual (speed table, 300 to 6900 rpm)'
const EC5000_GEARS = [9, 13, 18, 21, 30, 42, 49, 78, 108]
const ec5000 = (watts: number, at24: number, at48: number, bus: 'analog' | 'canopen'): MotorRoller => ({
  id: `interroll-ec5000-${bus === 'analog' ? 'ai' : 'bi'}-${watts}w`,
  name: `Interroll RollerDrive EC5000 ${bus === 'analog' ? 'AI' : 'BI'} ${watts} W`,
  interface: bus,
  diameterMm: 50,
  volts: [24, 48],
  ratedA: { 24: at24, 48: at48 },
  motorRpm: [300, 6900],
  gears: EC5000_GEARS,
  source: EC5000,
})

// The makers' speed tables are for a 48.6 mm roller. A 50 mm one carries 3% faster.
const PULSEROLLER = 'Pulseroller Senergy MDR & Gear Drive Technical Guide 1.2, performance tables for the 48.6 mm roller'
const codes = (...rows: [code: number, min: number, max: number][]): SpeedCode[] => rows.map(([code, min, max]) => ({ code: String(code), min, max }))
const ECO = codes([10, 0.02, 0.22], [15, 0.03, 0.33], [20, 0.05, 0.45], [25, 0.06, 0.55], [35, 0.08, 0.81], [45, 0.1, 0.99], [60, 0.13, 1.35], [75, 0.16, 1.64], [95, 0.22, 2.17], [125, 0.29, 2.96], [175, 0.4, 4.04], [215, 0.49, 4.93])
const BOOST = codes([10, 0.02, 0.16], [15, 0.03, 0.24], [20, 0.05, 0.33], [25, 0.06, 0.4], [35, 0.08, 0.58], [45, 0.1, 0.71], [60, 0.13, 0.97], [75, 0.16, 1.19], [95, 0.22, 1.57], [125, 0.29, 2.14], [175, 0.4, 2.92], [215, 0.49, 3.56])
const AT_48 = codes([15, 0.03, 0.4], [20, 0.04, 0.54], [35, 0.08, 0.97], [45, 0.1, 1.19], [60, 0.13, 1.62])
const senergy = (id: string, name: string, volts: number, ratedA: number, table: SpeedCode[]): MotorRoller => ({
  id: `pulseroller-senergy-ai-${id}`,
  name: `Pulseroller Senergy-Ai ${name}`,
  interface: 'phases',
  diameterMm: 48.6,
  volts: [volts],
  ratedA: { [volts]: ratedA },
  motorRpm: null,
  gears: [],
  codes: table,
  source: PULSEROLLER,
})

const BECKHOFF = 'Beckhoff EP7402 documentation; Beckhoff MDR controllers product page'
const EP7402_SETUP: DriveCard['setup'] = {
  modes: { plc: 'PLC control', train: 'Local control, ZPA with train release', singulated: 'Local control, ZPA with singulated release' },
  run: 'STM Control: Enable',
  speed: 'STM Target Velocity: Velocity',
  eyes: 'DI Inputs',
}
const MULTICONTROL = 'Interroll MultiControl operating manual (technical data) and supplement (process images)'
const multiControlSetup = (speed: string): DriveCard['setup'] => ({
  modes: { plc: 'I/O device', train: 'ZPA train release, 4 zones', singulated: 'ZPA single release, 4 zones' },
  speed,
  eyes: 'Sensor 1 to 4',
})

export const MOTOR_ROLLERS: readonly MotorRoller[] = [
  ...(['analog', 'canopen'] as const).flatMap((bus) => [ec5000(20, 1.4, 0.7, bus), ec5000(35, 2.4, 1.2, bus), ec5000(50, 3.4, 1.7, bus)]),
  senergy('24-eco', '24 V (Eco)', 24, 2.5, ECO),
  senergy('24-boost', '24 V (Boost)', 24, 3.5, BOOST),
  senergy('48', '48 V', 48, 1.6, AT_48),
]

export const DRIVE_CARDS: readonly DriveCard[] = [
  { id: 'beckhoff-ep7402-0057', name: 'Beckhoff EP7402-0057', interface: 'phases', channels: 2, volts: [24], channelA: { 24: 3.5 }, fieldbuses: ['EtherCAT'], setup: EP7402_SETUP, source: BECKHOFF },
  { id: 'beckhoff-ep7402-0167', name: 'Beckhoff EP7402-0167', interface: 'phases', channels: 2, volts: [24, 48], channelA: { 24: 3.5, 48: 3.5 }, fieldbuses: ['EtherCAT'], setup: EP7402_SETUP, source: BECKHOFF },
  { id: 'interroll-multicontrol-ai', name: 'Interroll MultiControl AI', interface: 'analog', channels: 4, volts: [24, 48], channelA: { 24: 3.5, 48: 1.75 }, fieldbuses: ['EtherCAT', 'PROFINET', 'EtherNet/IP'], setup: multiControlSetup('SpeedPos 1 to 4, in percent'), source: MULTICONTROL },
  { id: 'interroll-multicontrol-bi', name: 'Interroll MultiControl BI', interface: 'canopen', channels: 4, volts: [24, 48], channelA: { 24: 3.5, 48: 1.75 }, fieldbuses: ['EtherCAT', 'PROFINET', 'EtherNet/IP'], setup: multiControlSetup('Motor RD1 to RD4 Speed, in percent'), source: MULTICONTROL },
]
