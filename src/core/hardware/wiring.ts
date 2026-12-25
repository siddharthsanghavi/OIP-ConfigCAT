// Whether two terminals may be joined by a wire, from what each carries (docs/io-racks.md). The table is ConfigCAT's
// general electrical rules, without the ones about one vendor's parts.

import type { TerminalRole } from './modules'

export interface WireProblem {
  level: 'error' | 'warning'
  message: string
}

const RULES: readonly (readonly [TerminalRole, TerminalRole, WireProblem['level'], string])[] = [
  ['p24', 'gnd', 'error', 'This joins 24 V to 0 V: a short circuit.'],
  ['do', 'p24', 'error', 'This joins an output to 24 V, which feeds back into the output.'],
  ['do', 'gnd', 'error', 'This joins an output to 0 V: a short circuit when the output switches on.'],
  ['do', 'do', 'warning', 'This joins two outputs, which can drive against each other.'],
  ['di', 'di', 'warning', 'This joins two inputs, so nothing drives either.'],
  ['ac', 'p24', 'error', 'This joins mains AC to 24 V DC.'],
  ['ac', 'gnd', 'error', 'This joins mains AC to 0 V.'],
  ['ac', 'di', 'error', 'This joins mains AC to a 24 V input.'],
  ['ac', 'do', 'error', 'This joins mains AC to a 24 V output.'],
  ['ac', 'ai', 'error', 'This joins mains AC to an analog input.'],
  ['ac', 'ao', 'error', 'This joins mains AC to an analog output.'],
  ['ac', 'agnd', 'error', 'This joins mains AC to analog ground.'],
  ['pe', 'ac', 'error', 'This joins protective earth to a mains conductor.'],
  ['pe', 'p24', 'error', 'This joins protective earth to 24 V.'],
  ['pe', 'do', 'error', 'This joins protective earth to an output.'],
  ['pe', 'gnd', 'warning', 'This joins protective earth to 0 V. Do it at one point, on purpose.'],
  ['ao', 'ao', 'warning', 'This joins two analog outputs.'],
  ['ao', 'p24', 'error', 'This puts 24 V on an analog output.'],
  ['ao', 'do', 'error', 'This puts a 24 V digital output on an analog output.'],
  ['ai', 'do', 'warning', 'This puts a 24 V digital output on an analog input. Check the input takes 24 V.'],
  ['agnd', 'p24', 'error', 'This joins 24 V to analog ground.'],
]

/** What is wrong with a wire between terminals of these roles, or null. The order of the two ends does not matter. */
export function checkWire(a: TerminalRole, b: TerminalRole): WireProblem | null {
  const rule = RULES.find(([x, y]) => (x === a && y === b) || (x === b && y === a))
  return rule ? { level: rule[2], message: rule[3] } : null
}
