// Verify the Inspector's Motor and Drive section on a servo axis (src/editor/components/inspector/servoSetup.tsx):
//   A. picking a cylinder suggests a drive that fits and sizes the part, as one undo step
//   B. a drive of the wrong supply is refused in words
//   C. a change on the part (a heavier load) is checked at once
//   E. an actuator with its own controller holds the part to its limits, and checks its load
//   F. a motor is offered only its own maker's drives and gearheads
//   G. a motor with its drive built in has none to choose, and a stepper is offered only stepper drives
//   H. a belt axis takes a catalogue guide and belt, which sets its feed and limits and checks its load
//   D. a rotary table gets a gearhead, and an axis offers linear or rotary motors by its own Drive
// In the unbranded edition (OIP_EDITION=unbranded) the section must not be there at all.
// Run: node e2e/verify-servo-setup.mjs [--shots <dir>]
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
    const at = (id, packageId, x) => ({ id, type: 'part', packageId, position: [x, 0, 0], rotationY: 0, params: {} })
    st.commit('Add', { ...s, parts: [...s.parts, at('cyl', 'oip.electric-cylinder', 0), at('table', 'oip.rotary-table', 1.2), at('axis', 'oip.linear-axis', -1.4)] })
    st.select('cyl')
  })
  await page.waitForSelector('.prop-row[data-param="stroke"]', { state: 'attached' })
  const params = (id) => page.evaluate((i) => window.__oip.store.getState().scene.parts.find((p) => p.id === i).params, id)
  const set = (id, more) => page.evaluate(([i, m]) => {
    const st = window.__oip.store
    const s = st.getState().scene
    st.commit('Edit', { ...s, parts: s.parts.map((x) => (x.id === i ? { ...x, params: { ...x.params, ...m } } : x)) })
  }, [id, more])
  const cursor = () => page.evaluate(() => window.__oip.store.getEditHistory().cursor)
  const box = page.getByTestId('servo-setup')
  const select = (name) => box.locator(`[data-servo="${name}"] select`)
  const settle = () => page.waitForTimeout(200)

  if (unbranded) {
    await page.waitForTimeout(1500)
    check('no Motor and Drive section in the unbranded edition', (await box.count()) === 0)
  } else {
    await box.waitFor()
    const before = await cursor()
    await select('motor').selectOption('beckhoff-aa3123-2')
    await settle()
    let p = await params('cyl')
    check('A a 48 V cylinder is suggested a 48 V drive', p.servoSetup === 'beckhoff-aa3123-2//beckhoff-elm7231-0010', p.servoSetup)
    check('A it sizes the part and keeps a speed it can reach', p.stroke === 0.15 && p.flange === 0.058 && p.speed === 0.25, JSON.stringify(p))
    check('A as one undo step', (await cursor()) === before + 1)
    check('A and it fits', (await box.innerText()).includes('figures fit') && (await box.getByRole('alert').count()) === 0)
    check('A a cylinder is offered no gearhead', (await select('gear').count()) === 0)
    if (shots) { await page.waitForTimeout(2500); await page.screenshot({ path: `${shots}/cylinder.png` }) }

    await select('drive').selectOption('beckhoff-ax8108')
    await settle()
    check('B a mains drive on a 48 V cylinder is refused', (await box.getByRole('alert').first().innerText()).includes('48 V DC'))
    await select('drive').selectOption('beckhoff-elm7231-0010')
    await set('cyl', { movingMass: 2000, accel: 5 })
    await settle()
    check('C too heavy a load is pointed out', (await box.getByRole('alert').first().innerText()).includes('Speeding up takes 10000 N'))

    await page.evaluate(() => window.__oip.store.select('table'))
    await settle()
    await select('motor').selectOption('beckhoff-am8042-wf')
    await settle()
    p = await params('table')
    check('D a table gets a gearhead and a drive', p.servoSetup === 'beckhoff-am8042-wf/beckhoff-ag2250-ple60-10/beckhoff-ax5106', p.servoSetup)
    check('D in newton metres', (await box.innerText()).includes('Nm'))
    if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: `${shots}/table.png` }) }

    await select('motor').selectOption('beckhoff-amp8042-f')
    await settle()
    check('G a motor with its drive built in has no drive to choose', (await params('table')).servoSetup.endsWith('/set') && (await select('drive').count()) === 0 && (await select('gear').count()) === 1)
    check('G and says so, and fits', (await box.innerText()).includes('built into the motor') && (await box.getByRole('alert').count()) === 0)
    await select('motor').selectOption('beckhoff-as2042')
    await settle()
    const stepperDrives = await select('drive').locator('option').allInnerTexts()
    check('G a stepper is offered only stepper drives', stepperDrives.length === 3 && stepperDrives.every((n) => n.includes('EL70')), stepperDrives.join())
    check('G and its torque is said to fall with speed', (await box.innerText()).includes('torque curve'))
    if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: `${shots}/stepper.png` }) }

    await page.evaluate(() => window.__oip.store.select('axis'))
    await settle()
    const names = () => select('motor').locator('option').allInnerTexts()
    check('D an axis with a linear motor offers those', (await names()).join().includes('AL8022') && !(await names()).join().includes('AM8'))
    await select('motor').selectOption('beckhoff-al8022-0e')
    await settle()
    await set('axis', { drive: 'belt' })
    await settle()
    check('D a belt axis offers rotary ones, and drops the linear choice', (await names()).join().includes('AM8042') && (await select('motor').inputValue()) === '')
    await select('motor').selectOption('beckhoff-am8032-wh')
    await settle()
    check('D a belt axis fits a rotary motor', (await box.getByRole('alert').count()) === 0, (await params('axis')).servoSetup)
    await select('motor').selectOption('')
    await settle()
    await select('motor').selectOption('festo-emmt-as-80-m-hs')
    await settle()
    const offered = (await select('gear').locator('option').allInnerTexts()).concat(await select('drive').locator('option').allInnerTexts()).filter((n) => n !== 'None')
    check('F a Festo motor is offered only Festo gearheads and drives', offered.length === 6 && offered.every((n) => n.startsWith('Festo')), offered.join())
    check('F and it fits', (await box.getByRole('alert').count()) === 0, (await params('axis')).servoSetup)
    await set('axis', { speed: 6, travel: 8, movingMass: 20 })
    await select('axis').selectOption('hepco-dls3')
    await settle()
    p = await params('axis')
    check('H a guide and belt sets the feed and holds the travel', p.servoSetup.endsWith('/hepco-dls3') && Object.values(p).includes(0.135) && p.travel <= 7.826, JSON.stringify(p))
    check('H the motor stays', (await select('motor').inputValue()) === 'festo-emmt-as-80-m-hs')
    if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: `${shots}/belt.png` }) }
    await set('axis', { movingMass: 400 })
    await settle()
    check('H too heavy a load for the carriage is pointed out', (await box.getByRole('alert').allInnerTexts()).join().includes('DLS3'), (await box.getByRole('alert').allInnerTexts()).join(' | '))
    await select('axis').selectOption('')
    await settle()
    check('H None clears the guide and belt', !(await params('axis')).servoSetup.includes('hepco'))
    await set('axis', { drive: 'linear', speed: 1, travel: 1, movingMass: 10 })
    await settle()
    await select('motor').selectOption('smc-lefs25e-12')
    await settle()
    p = await params('axis')
    check('E a slider holds the axis to its speed and travel', p.servoSetup === 'smc-lefs25e-12//set' && p.speed === 0.75 && p.travel === 0.8 && p.accel === 3, JSON.stringify(p))
    check('E it has no drive to choose, and names its controller', (await select('drive').count()) === 0 && (await box.innerText()).includes('JXCE1'))
    check('E it fits', (await box.getByRole('alert').count()) === 0)
    if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: `${shots}/slider.png` }) }
    await set('axis', { movingMass: 30 })
    await settle()
    check('E too heavy a load is pointed out', (await box.getByRole('alert').first().innerText()).includes('25.0 kg level'))
    await page.evaluate(() => window.__oip.store.select('cyl'))
    await settle()
    await set('cyl', { movingMass: 10, accel: 2 })
    await select('motor').selectOption('festo-epcs-60-12p')
    await settle()
    p = await params('cyl')
    check('E a cylinder sets the body size', p.flange === 0.06 && p.speed === 0.22 && p.stroke === 0.15, JSON.stringify(p))
    check('E an IO-Link one says so', (await box.innerText()).includes('IO-Link master'))
    await page.evaluate(() => window.__oip.store.select('table'))
    await settle()
    await select('motor').selectOption('smc-ler50ek')
    await settle()
    p = await params('table')
    check('E a table is held to speed in degrees, and its load is checked', p.speed === 180 && (await box.getByRole('alert').first().innerText()).includes('inertia'), JSON.stringify(p))
    await page.evaluate(() => window.__oip.store.select('axis'))
    await settle()
    await select('motor').selectOption('')
    await settle()
    check('A Not chosen clears the setup', (await params('axis')).servoSetup === '')
  }
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
} finally {
  await browser.close()
  await vite?.close?.()
}
console.log(failures ? `${failures} FAILED` : 'all passed')
process.exit(failures ? 1 : 0)
