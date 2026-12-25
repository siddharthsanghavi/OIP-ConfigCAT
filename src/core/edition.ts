/**
 * Which version of the app this build is (docs/editions.md).
 *
 * One repository builds two versions. `full` is the app under its own name. `unbranded` carries no product or vendor
 * name: a placeholder name, no links to the project's services, and no link protocol that belongs to one PLC vendor.
 * Anything that names the product, or an address it runs a service on, is read from here rather than written where it
 * is used, so `npm run check-brand` can hold the unbranded build to that.
 *
 * vite.config.ts sets `__EDITION__` from OIP_EDITION. Outside a vite build (the unit tests, the node CLIs) it is
 * undeclared, and the version is `full`.
 */

declare const __EDITION__: string | undefined

/** True in the unbranded build. The minifier folds it, so code behind it is left out of the build, not only hidden. */
export const UNBRANDED: boolean = typeof __EDITION__ === 'string' && __EDITION__ === 'unbranded'

/** Links that speak one PLC vendor's protocol. Modbus TCP, OPC UA and MQTT are open standards and are always in. */
export const VENDOR_LINKS: boolean = !UNBRANDED

/** Publishing a part to the project's own part library, which needs the project's sign-in service and repository. */
export const PUBLISHING: boolean = !UNBRANDED

export interface Edition {
  /** the product's name, as titles and messages give it */
  name: string
  /** the name where there is little room (a phone's home screen) */
  shortName: string
  /** what a project file is saved as; every version opens every extension in PROJECT_EXTENSIONS */
  projectExt: string
  /** what a part file is saved as; every version opens every extension in PART_EXTENSIONS */
  partExt: string
  /** the mark and the full logo, served from the site root */
  icon: string
  logo: string
  /** the web app's own address, for a link copied where the page has none; null: no public address */
  appUrl: string | null
  /** the folder the step-by-step guides are under; null: none are published */
  guidesUrl: string | null
  sourceUrl: string | null
  /** where a newer desktop build is offered when the shell cannot check for one */
  updateUrl: string | null
  privacyUrl: string | null
  /** the published list of what the ST engine accepts */
  capabilitiesUrl: string | null
  /** the collaboration server a production build uses when nothing else names one; null: sharing is off until one is set */
  collabServer: string | null
  /** the link scheme the installed desktop app answers; null: no desktop app to hand a project to */
  desktopScheme: string | null
  partLibraries: readonly string[]
  /** hosts whose `oip.*` libraries are the built-ins' own, without a signature */
  libraryHosts: readonly string[]
  /** who a first-party library's parts are credited to */
  credit: { by: string; url: string } | null
  /** the namespace this app's own PLCopen XML `addData` is written under (plc/ladder/ladderXml.ts) */
  xmlNamespace: string
  xmlVendor: string
}

export const FULL_EDITION: Edition = {
  name: 'Open Industry Project',
  shortName: 'OIP',
  projectExt: '.oip',
  partExt: '.oippart',
  icon: '/oip-icon.svg',
  logo: '/oip-logo.svg',
  appUrl: 'https://www.openindustryproject.org/app/',
  guidesUrl: 'https://www.openindustryproject.org/guides/',
  sourceUrl: 'https://github.com/Open-Industry-Project/Open-Industry-Project',
  updateUrl: 'https://www.openindustryproject.org/',
  privacyUrl: 'https://www.openindustryproject.org/privacy/',
  capabilitiesUrl: 'https://www.openindustryproject.org/st-capabilities.json',
  collabServer: 'wss://collab.openindustryproject.org',
  desktopScheme: 'openindustry',
  partLibraries: ['https://parts.openindustryproject.org/oip.containers/index.json', 'https://parts.openindustryproject.org/oip.community/index.json'],
  libraryHosts: ['parts.openindustryproject.org'],
  credit: { by: 'Open Industry Project', url: 'https://www.openindustryproject.org' },
  xmlNamespace: 'http://www.openindustryproject.org/plcopenxml',
  xmlVendor: 'http://www.openindustryproject.org',
}

/** "Workbench" is a placeholder: the name, the mark (editions/unbranded/public) and nothing else change with it. */
export const UNBRANDED_EDITION: Edition = {
  name: 'Workbench',
  shortName: 'Workbench',
  projectExt: '.simproj',
  partExt: '.simpart',
  icon: '/app-icon.svg',
  logo: '/app-logo.svg',
  appUrl: null,
  guidesUrl: null,
  sourceUrl: null,
  updateUrl: null,
  privacyUrl: null,
  capabilitiesUrl: null,
  collabServer: null,
  desktopScheme: null,
  partLibraries: [],
  libraryHosts: [],
  credit: null,
  xmlNamespace: 'urn:plc-simulator:plcopenxml',
  xmlVendor: 'urn:plc-simulator',
}

export const EDITION: Edition = UNBRANDED ? UNBRANDED_EDITION : FULL_EDITION

/** Every extension a project file may have, this version's own first: a project opens in either version. */
export const PROJECT_EXTENSIONS: readonly string[] = UNBRANDED ? ['.simproj', '.oip'] : ['.oip', '.simproj']

/** The same for a part file. */
export const PART_EXTENSIONS: readonly string[] = UNBRANDED ? ['.simpart', '.oippart'] : ['.oippart', '.simpart']
