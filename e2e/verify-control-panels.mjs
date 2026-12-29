// Verify the Control Panels window (src/editor/components/panels/ControlPanelWindow.tsx) with real pointer and key input:
// a new enclosure, devices added by click and by drag, the drawing to scale, a module dropped into a rack, addresses from
// the rack's order and the machine field wired to one, a check that names its device, undo that stops at the panels as
// they were when the window opened, a reload that keeps them, and no change while the simulation runs.
// Run: node e2e/verify-control-panels.mjs [--headed] [--shots <dir>]
/* global process, console, window, document, localStorage */
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright'
import { startServer } from './_server.mjs'

const { port: PORT, vite } = await startServer()
const URL = `http://localhost:${PORT}/app/`
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null

let failures = 0
function check(name, ok, info = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? `  (${info})` : ''}`)
}

async function main() {
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') })
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: shots ? 2 : 1 })
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  const ready = () => page.waitForFunction(() => !!(window.__oip && window.__oip.store && window.__oip.controller), null, { timeout: 60000 })
  const id = (t) => page.getByTestId(t)
  const panels = () => page.evaluate(() => window.__oip.store.getState().scene.panels ?? [])
  const devices = async () => (await panels())[0].devices.map((d) => d).sort((a, b) => a.x - b.x)
  const rail1 = async () => (await devices()).filter((d) => d.rail === 'rail1').map((d) => d.item)
  const card = (item) => page.locator(`[data-testid="panel-card"][data-item="${item}"]`)
  const device = (d) => page.locator(`[data-testid="panel-device"][data-id="${d}"]`)
  // the 3D view is out of sight behind the window, and drawing it in software takes most of the machine
  const parkView = () => page.evaluate(() => window.cancelAnimationFrame(window.__oip.view.rafId))
  const open = async () => {
    await parkView()
    await id('toolbar-control-panels').click()
    await id('control-panels').waitFor()
  }
  const dragTo = async (from, to) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await page.mouse.up()
  }
  const middle = async (loc) => {
    const b = await loc.boundingBox()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded' })
    await ready()
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('oip-web/tutorial-done', '1')
    })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await ready()
    await page.evaluate(() => {
      const { store, getPackage } = window.__oip
      store.loadScene({
        version: 4,
        packages: [getPackage('oip.diffuse-sensor')],
        parts: [{ id: 's1', name: 'Eye1', type: 'part', packageId: 'oip.diffuse-sensor', position: [2, 0.75, 0], rotationY: 0, params: { tag: '%IX0.1' } }],
      })
    })

    await open()
    await id('panel-size').selectOption('2')
    await id('panel-new').click()
    check('a new enclosure has rails and ducts', (await panels())[0]?.rails.length === 3 && (await panels())[0].ducts.length === 6)

    for (const item of ['main-switch-3p', 'breaker-1p', 'supply-24v-10a', 'head', 'di-8', 'do-8', 'end-cover']) await card(item).click()
    check('a click puts each device after the last', (await rail1()).join() === 'main-switch-3p,breaker-1p,supply-24v-10a,head,di-8,do-8,end-cover', (await rail1()).join())

    // to scale: the drawn width of two devices is in the ratio of their real ones
    const widthOf = async (d) => page.evaluate((q) => document.querySelector(`[data-id="${q}"] .panel-body`).getBoundingClientRect().width, d)
    const plate = await page.evaluate(() => document.querySelector('.panel-plate').getBoundingClientRect())
    const perMm = plate.width / 550
    check('the drawing is to scale', Math.abs((await widthOf('d1')) - 54 * perMm) < 1.5 && Math.abs((await widthOf('d5')) - 12 * perMm) < 1.5 && Math.abs(plate.height - 750 * perMm) < 1.5)

    // a module dragged from the list to between the head and the first module
    const at = await device('d5').boundingBox()
    await dragTo(await middle(card('ai-4')), { x: at.x, y: at.y + at.height / 2 })
    check('a module dropped into the rack pushes the rest along', (await rail1()).slice(3).join() === 'head,ai-4,di-8,do-8,end-cover', (await rail1()).slice(3).join())

    await device('d5').click()
    const channels = await id('panel-channels').innerText()
    check('the module lists its addresses', channels.includes('%IX0.0') && channels.includes('%IX0.7'))
    check('and the machine field wired to one', /%IX0\.1\s+Eye1/.test(channels), channels.split('\n')[2])

    // a drag past the neighbour changes places
    const [from, past] = [await middle(device('d5')), await device('d6').boundingBox()]
    await dragTo(from, { x: past.x + past.width - 1, y: from.y })
    check('a module dragged past its neighbour changes places', (await rail1()).slice(4, 7).join() === 'ai-4,do-8,di-8', (await rail1()).slice(4, 7).join())
    await page.keyboard.press('Control+z')
    check('Ctrl+Z puts it back', (await rail1()).slice(4, 7).join() === 'ai-4,di-8,do-8')
    await page.keyboard.press('Control+y')
    check('Ctrl+Y does it again', (await rail1()).slice(4, 7).join() === 'ai-4,do-8,di-8')
    await page.keyboard.press('Control+z')

    // a drag let go off the plate changes nothing, and Escape ends a drag without closing the window
    const before = JSON.stringify(await panels())
    await dragTo(await middle(device('d4')), { x: 60, y: 900 })
    check('a device let go outside goes back', JSON.stringify(await panels()) === before)
    const grab = await middle(device('d4'))
    await page.mouse.move(grab.x, grab.y)
    await page.mouse.down()
    await page.mouse.move(grab.x, grab.y + 200, { steps: 3 })
    await page.keyboard.press('Escape')
    await page.mouse.up()
    check('Escape ends a drag', JSON.stringify(await panels()) === before && (await id('control-panels').isVisible()))

    await device('d7').click()
    await page.keyboard.press('Delete')
    check('a check says what is missing', (await id('panel-problem').allInnerTexts()).join().includes('no end cover'))
    await page.keyboard.press('Control+z')
    check('and goes when it is back', (await id('panel-problem').count()) === 0, (await id('panel-problem').allInnerTexts()).join(' | '))

    await device('d1').click()
    await id('panel-tag').fill('QB9')
    await page.keyboard.press('Enter')
    check('a designation is typed', (await devices()).find((d) => d.id === 'd1').tag === 'QB9')

    for (const item of ['terminals-20', 'terminals-20', 'earth-terminals-5']) {
      await page.locator('[data-testid="panel-rail"][data-id="rail3"]').click({ position: { x: 300, y: 5 } })
      await card(item).click()
    }
    check('a chosen rail takes what is added', (await devices()).filter((d) => d.rail === 'rail3').length === 3)
    await dragTo(await middle(card('drive-0k75')), await middle(page.locator('[data-testid="panel-rail"][data-id="rail2"]')))
    const drive = (await devices()).find((d) => d.item === 'drive-0k75')
    check('a drive goes on the plate where it is dropped', drive && drive.rail === undefined && drive.x > 150)
    check('and is said to be over the rail', (await id('panel-problem').allInnerTexts()).join().includes('over a rail'))
    if (shots) {
      await page.locator('[data-testid="panel-rail"][data-id="rail2"]').click({ position: { x: 5, y: 5 } })
      await id('panel-length').fill('170')
      await page.keyboard.press('Enter')
      await device('d5').click()
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme })
        await page.screenshot({ path: `${shots}/control-panel-${colorScheme}.png` })
      }
    }

    await id('panel-done').click()
    const saved = JSON.stringify(await panels())
    await open()
    await page.keyboard.press('Control+z')
    check('undo does not reach past what the window opened on', JSON.stringify(await panels()) === saved)
    await page.keyboard.press('Escape')
    await id('control-panels').waitFor({ state: 'detached' })
    await page.waitForTimeout(1500) // the autosave's own delay
    await page.reload({ waitUntil: 'domcontentloaded' })
    await ready()
    check('a reload keeps the panel', isDeepStrictEqual(await panels(), JSON.parse(saved)))

    await page.evaluate(() => window.__oip.controller.start?.() ?? window.__oip.store.setState({ running: true }))
    await page.waitForFunction(() => window.__oip.store.getState().running)
    await open()
    check('nothing can be added while it runs', await card('head').isDisabled())
    check('no page errors', pageErrors.length === 0, pageErrors.join(' | '))
  } finally {
    await browser.close()
  }
}

try {
  await main()
} catch (e) {
  failures++
  console.error(e)
} finally {
  vite.kill()
}
console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
