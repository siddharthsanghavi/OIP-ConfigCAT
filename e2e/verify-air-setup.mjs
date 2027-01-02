// Verify the Inspector's Air Hardware section on the pneumatic parts (src/editor/components/inspector/airSetup.tsx):
//   A. picking a cylinder sets the nearest bore and its rod, as one undo step, and says its force
//   B. a stroke, speed or pressure the maker does not list is pointed out, and so is a bore changed by hand
//   C. the pick-and-place takes two slides and a gripper, and the gripper sets the jaw stroke
//   D. a valve terminal with too few coils for the manifold is pointed out
// In the unbranded edition (OIP_EDITION=unbranded) the section must not be there at all.
// Run: node e2e/verify-air-setup.mjs [--shots <dir>]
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
    const part = (id, pkg, position, params = {}) => ({ id, type: 'part', packageId: pkg, position, rotationY: 0, params })
    st.commit('Add', { ...s, parts: [...s.parts, part('cyl', 'oip.air-cylinder', [0, 0.9, 0], { stroke: 0.05 }), part('arm', 'oip.air-pick-and-place', [1, 0, 0]), part('man', 'oip.valve-manifold', [-1, 0, 0], { stations: 12 })] })
    st.select('cyl')
  })
  await page.waitForSelector('.prop-row[data-param="stroke"]', { state: 'attached' })
  const params = (id) => page.evaluate((i) => window.__oip.store.getState().scene.parts.find((p) => p.id === i).params, id)
  const cursor = () => page.evaluate(() => window.__oip.store.getEditHistory().cursor)
  const edit = async (id, more) => {
    await page.evaluate(([i, m]) => {
      const st = window.__oip.store
      const s = st.getState().scene
      st.commit('Edit', { ...s, parts: s.parts.map((x) => (x.id === i ? { ...x, params: { ...x.params, ...m } } : x)) })
    }, [id, more])
    await page.waitForTimeout(200)
  }
  const box = page.getByTestId('air-setup')
  const pick = async (name, value) => { await box.locator(`[data-air="${name}"] select`).selectOption(value); await page.waitForTimeout(200) }
  const select = async (id) => { await page.evaluate((i) => window.__oip.store.select(i), id); await page.waitForTimeout(400) }
  const shoot = async (name) => { if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: `${shots}/${name}.png` }) } }
  const alerts = () => box.getByRole('alert').allInnerTexts()

  if (unbranded) {
    for (const id of ['cyl', 'arm', 'man']) {
      await select(id)
      await page.waitForTimeout(800)
      check(`no Air Hardware section on ${id} in the unbranded edition`, (await box.count()) === 0)
    }
  } else {
    await box.waitFor()
    const before = await cursor()
    await pick('cylinder', 'smc-cq2')
    let p = await params('cyl')
    check('A a compact cylinder keeps the bore and sets its own rod', p.bore === 32 && p.rodDiameter === 16 && p.airSetup === 'bar=6;cylinder=smc-cq2/32', JSON.stringify(p))
    check('A as one undo step', (await cursor()) === before + 1)
    check('A it says the force at 6 bar', (await box.innerText()).includes('Pushes 483 N and pulls 362 N'), await box.innerText())
    check('B nothing is wrong with a 50 mm stroke', (await alerts()).length === 0)
    await edit('cyl', { stroke: 0.2, extendSpeed: 0.8 })
    const said = (await alerts()).join(' ')
    check('B a stroke and a speed past the listed ones are pointed out', said.includes('200 mm') && said.includes('0.8 m/s'), said)
    await pick('cylinder', 'festo-dsnu')
    p = await params('cyl')
    check('A a round cylinder comes in the nearest bore', p.bore === 25 && p.rodDiameter === 10, JSON.stringify(p))
    check('B 200 mm is in its range', (await alerts()).length === 0)
    await shoot('cylinder')
    await edit('cyl', { bore: 40 })
    check('B a bore changed by hand is pointed out', (await box.innerText()).includes('Pick the size again'))
    await pick('cylinder', '')
    check('A Not chosen clears the setup', (await params('cyl')).airSetup === '')

    await select('arm')
    await pick('slide', 'festo-dgsl')
    await pick('slide-size', '20')
    await pick('lift', 'smc-mxs')
    await pick('grip', 'festo-dhps')
    await pick('grip-size', '20')
    p = await params('arm')
    check('C the three picks are kept, and the gripper sets the jaw stroke', p.airSetup === 'bar=6;slide=festo-dgsl/20;lift=smc-mxs/16;grip=festo-dhps/20' && p.jawStroke === 0.0065, JSON.stringify(p))
    check('C the gripper says what it holds', (await box.innerText()).includes('Closes with 290 N'), await box.innerText())
    check('C the strokes fit', (await alerts()).length === 0)
    await shoot('pick-and-place')
    await pick('bar', '8')
    check('B 8 bar is too much for one of them', (await alerts()).join(' ').includes('takes up to 7 bar'))

    await select('man')
    await pick('terminal', 'smc-sy-sec3')
    check('D 12 stations need more than 16 coils', (await alerts()).join(' ').includes('need 24'))
    await pick('terminal', 'festo-vtug')
    check('D a terminal with enough coils fits', (await alerts()).length === 0)
    await shoot('manifold')
  }
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
} finally {
  await browser.close()
  await vite?.close?.()
}
console.log(failures ? `${failures} FAILED` : 'all passed')
process.exit(failures ? 1 : 0)
