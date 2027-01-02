// Hepco belt-driven axes with the maker's published figures, read from the catalogues in `source` in January 2027. It
// names a vendor, so nothing in the unbranded build may import it (docs/editions.md).
import type { BeltAxis } from '../servoDrives'

const SITE = 'https://www.hepcomotion.com/'
const DLS = `${SITE}wp-content/uploads/2021/10/Updated-UK-DLS-Catalogue-Text-09-09-13-min.pdf`
const SBD = `${SITE}wp-content/uploads/2021/10/UK-SBD-Catalogue-21-10-13-min.pdf`
const PDU2 = `${SITE}fr/wp-content/uploads/sites/2/2017/03/PDU2-UK-FR-NL-Catalogue-5.2-March2025.pdf`
const HDLS = 'https://crm.bwc.com/hubfs/Catalogs/HDLS-HepcoMotion-Catalog.pdf'

// `load` is the lower of the two directions a catalogue rates the carriage in. For SBD and HDLS it is the load for a life
// of 10 000 km. `travel` is the longest one-piece beam less what the carriage and pulleys take up.
export const BELT_AXES: readonly BeltAxis[] = [
  { id: 'hepco-pdu2', name: 'Hepco PDU2', feed: 0.096, force: 280, load: 500, maxSpeed: 6, travel: 5.825, source: PDU2 },
  { id: 'hepco-dls3', name: 'Hepco DLS3', feed: 0.135, force: 560, load: 1600, maxSpeed: 6, travel: 7.826, friction: 25, source: DLS },
  { id: 'hepco-dls4', name: 'Hepco DLS4', feed: 0.2, force: 1225, load: 3500, maxSpeed: 6, travel: 7.776, friction: 40, source: DLS },
  { id: 'hepco-sbd15-60', name: 'Hepco SBD15-60', feed: 0.12, force: 700, load: 726, maxSpeed: 4, travel: 5.76, friction: 24, source: SBD },
  { id: 'hepco-sbd20-80', name: 'Hepco SBD20-80', feed: 0.15, force: 1000, load: 1813, maxSpeed: 4, travel: 5.7, friction: 25, source: SBD },
  { id: 'hepco-sbd30-100', name: 'Hepco SBD30-100', feed: 0.22, force: 3300, load: 4455, maxSpeed: 4, travel: 5.635, friction: 35, source: SBD },
  { id: 'hepco-hdls-64', name: 'Hepco HDLS-64, 50 mm belt', feed: 0.4, force: 4900, load: 3100, maxSpeed: 6, friction: 90, source: HDLS },
  { id: 'hepco-hdls-95', name: 'Hepco HDLS-95, 50 mm belt', feed: 0.4, force: 4900, load: 9570, maxSpeed: 6, friction: 90, source: HDLS },
]
