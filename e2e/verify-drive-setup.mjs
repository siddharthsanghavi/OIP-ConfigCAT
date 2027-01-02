// Verify the Inspector's Rollers and Cards section on a zoned conveyor (src/editor/components/inspector/driveSetup.tsx):
//   A. picking a roller suggests a card that fits, and sets the conveyor's speed range and cards, as one undo step
//   B. a pair that cannot work is refused in words, and the zone list goes
//   C. the zone list and the card setting follow the card and the conveyor's own Zone control
//   D. a speed limit changed by hand is pointed out
// In the unbranded edition (OIP_EDITION=unbranded) the section must not be there at all.
// Run: node e2e/verify-drive-setup.mjs [--shots <dir>]
/* global process, console, window, localStorage */
import { startServer } from './_server.mjs'
import { chromium } from 'playwright'

const { port: PORT, vite } = await startServer()
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null
const unbranded = process.env.OIP_EDITION === 'unbranded'
let failures = 0
const check = (n, ok, info = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? `  (${info})` : ''}`) }

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.addInitScript(() => localStorage.setItem('oip-web/tutorial-done', '1'))
  await page.goto(`http://localhost:${PORT}/app/?scene=empty`)
  await page.waitForFunction(() => !!(window.__oip?.store && window.__oip.view && window.__oip.controller))
  await page.evaluate(() => {
    const st = window.__oip.store
    const s = st.getState().scene
    st.commit('Add', { ...s, parts: [...s.parts, { id: 'mdr', type: 'part', packageId: 'oip.zoned-roller-conveyor', position: [0, 0.8, 0], rotationY: 0, params: {} }] })
    st.select('mdr')
  })
  await page.waitForSelector('.prop-row[data-param="maxSpeed"]', { state: 'attached' })
  const params = () => page.evaluate(() => window.__oip.store.getState().scene.parts.find((p) => p.id === 'mdr').params)
  const cursor = () => page.evaluate(() => window.__oip.store.getEditHistory().cursor)
  const box = page.getByTestId('drive-setup')
  const pick = async (name, value) => { await box.locator(`[data-drive="${name}"] select`).selectOption(value); await page.waitForTimeout(200) }

  if (unbranded) {
    await page.waitForTimeout(1500)
    check('no Rollers and Cards section in the unbranded edition', (await box.count()) === 0)
  } else {
    await box.waitFor()
    const before = await cursor()
    await pick('roller', 'pulseroller-senergy-ai-24-eco')
    let p = await params()
    check('A picking a roller suggests its slowest gearing that reaches the speed, and a card', p.driveSetup === 'pulseroller-senergy-ai-24-eco/35/24/beckhoff-ep7402-0057', p.driveSetup)
    check('A it sets the speed range and two cards', p.minSpeed === 0.08 && p.maxSpeed === 0.81 && p.cards === 'two2', JSON.stringify(p))
    check('A as one undo step', (await cursor()) === before + 1)
    check('C zone 3 is on the second card', (await box.innerText()).includes('Zone 3: card 2, channel 1'))
    check('C the card setting is train release', (await box.innerText()).includes('train release'))
    if (shots) {
      await page.waitForTimeout(2500)
      await page.screenshot({ path: `${shots}/senergy-ep7402.png` })
    }

    await pick('roller', 'interroll-ec5000-ai-35w')
    p = await params()
    check('A an Interroll roller is suggested its own card, one for four zones', p.driveSetup.endsWith('/interroll-multicontrol-ai') && p.cards === 'one4', p.driveSetup)
    check('C zone 4 is on channel 4', (await box.innerText()).includes('Zone 4: card 1, channel 4'))
    if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: `${shots}/ec5000-multicontrol.png` }) }
    await pick('card', 'beckhoff-ep7402-0057')
    check('B a roller with a controller inside is refused on a card that drives the phases', (await box.getByRole('alert').first().innerText()).includes('built in'))
    check('B and no zones are listed for it', !(await box.innerText()).includes('Zone 1:'))

    await pick('card', 'interroll-multicontrol-ai')
    await page.evaluate(() => {
      const st = window.__oip.store
      const s = st.getState().scene
      st.commit('Edit', { ...s, parts: s.parts.map((x) => (x.id === 'mdr' ? { ...x, params: { ...x.params, control: 'plc', maxSpeed: 1.8 } } : x)) })
    })
    await page.waitForTimeout(300)
    const said = await box.innerText()
    check('C with PLC control the card is an I/O device', said.includes('Card setting: I/O device'))
    check('D a speed limit changed by hand is pointed out', said.includes('not this roller'))
    await pick('roller', '')
    check('A Not chosen clears the setup', (await params()).driveSetup === '')
  }
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
} finally {
  await browser.close()
  await vite?.close?.()
}
console.log(failures ? `${failures} FAILED` : 'all passed')
process.exit(failures ? 1 : 0)
