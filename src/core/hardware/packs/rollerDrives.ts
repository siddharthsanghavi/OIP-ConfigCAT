// Interroll, Pulseroller and Beckhoff motor rollers and drive cards, for the EtherCAT version (docs/roller-drives.md).
// Figures are the makers' published ones, from the document each entry names. This names vendors, so nothing the
// unbranded build includes may import it: `npm run check-brand` fails if it does.

import type { DriveCard, MotorRoller } from '../rollerDrives'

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

const PULSEROLLER = 'Kyowa / Pulseroller catalogue 03/24'
const BECKHOFF = 'Beckhoff EP7402 documentation; Beckhoff MDR controllers product page'
const MULTICONTROL = 'Interroll MultiControl AI and BI product sheets'

export const MOTOR_ROLLERS: readonly MotorRoller[] = [
  ...(['analog', 'canopen'] as const).flatMap((bus) => [ec5000(20, 1.4, 0.7, bus), ec5000(35, 2.4, 1.2, bus), ec5000(50, 3.4, 1.7, bus)]),
  { id: 'pulseroller-senergy-ai-24-eco', name: 'Pulseroller Senergy-Ai 24 V (Eco)', interface: 'phases', diameterMm: 50, volts: [24], ratedA: { 24: 2.5 }, motorRpm: null, gears: [], source: PULSEROLLER },
  { id: 'pulseroller-senergy-ai-24-boost', name: 'Pulseroller Senergy-Ai 24 V (Boost)', interface: 'phases', diameterMm: 50, volts: [24], ratedA: { 24: 3.5 }, motorRpm: null, gears: [], source: PULSEROLLER },
  { id: 'pulseroller-senergy-ai-48', name: 'Pulseroller Senergy-Ai 48 V', interface: 'phases', diameterMm: 50, volts: [48], ratedA: { 48: 1.6 }, motorRpm: null, gears: [], source: PULSEROLLER },
]

export const DRIVE_CARDS: readonly DriveCard[] = [
  { id: 'beckhoff-ep7402-0057', name: 'Beckhoff EP7402-0057', interface: 'phases', channels: 2, volts: [24], channelA: 3.5, fieldbuses: ['EtherCAT'], source: BECKHOFF },
  { id: 'beckhoff-ep7402-0167', name: 'Beckhoff EP7402-0167', interface: 'phases', channels: 2, volts: [24, 48], channelA: 3.5, fieldbuses: ['EtherCAT'], source: BECKHOFF },
  { id: 'interroll-multicontrol-ai', name: 'Interroll MultiControl AI', interface: 'analog', channels: 4, volts: [24, 48], channelA: null, fieldbuses: ['EtherCAT', 'PROFINET', 'EtherNet/IP'], source: MULTICONTROL },
  { id: 'interroll-multicontrol-bi', name: 'Interroll MultiControl BI', interface: 'canopen', channels: 4, volts: [24, 48], channelA: null, fieldbuses: ['EtherCAT', 'PROFINET', 'EtherNet/IP'], source: MULTICONTROL },
]
