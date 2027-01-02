// A robot from modules (src/editor/components/AtroRobot.tsx): the window opens from Import part, refuses a list that
// makes no robot, adds the robot to the scene, and the Inspector changes its modules in place, keeping its tags.
import { chromium } from 'playwright'
import { startServer } from './_server.mjs'

const OUT = process.env.OIP_SHOT_DIR
let failed = 0
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`)
  if (!ok) failed++
}

const { port, vite } = await startServer()
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: OUT ? 2 : 1 })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => localStorage.setItem('oip-web/tutorial-done', '1'))
  await page.goto(`http://localhost:${port}/app/`)
  await page.waitForFunction(() => window.__oip?.store && window.__oip.controller)
  await page.evaluate(() => {
    const s = window.__oip.store
    s.loadScene({ ...s.getState().scene, parts: [] })
  })

  await page.getByTestId('catalog-import').click()
  await page.getByTestId('catalog-module-robot').click()
  const dialog = page.getByTestId('arm-dialog')
  await dialog.waitFor()
  check((await dialog.getByTestId('atro-summary').textContent()).startsWith('6 joints'), 'opens on a robot of six joints')
  await dialog.getByTestId('atro-start').selectOption({ label: '5 joints' })
  check((await dialog.getByTestId('atro-summary').textContent()).startsWith('5 joints'), 'starts from another robot')
  await dialog.getByRole('button', { name: 'Remove module 1', exact: true }).click()
  check(await dialog.getByTestId('atro-make').isDisabled(), 'a list with no base cannot be made')
  check((await dialog.getByRole('alert').first().textContent()).includes('must be a base'), 'and says why')
  await dialog.getByTestId('atro-start').selectOption({ label: '6 joints' })
  await dialog.getByTestId('atro-add').click()
  check((await dialog.getByTestId('atro-summary').textContent()).startsWith('7 joints'), 'an added motor module is a joint more')
  if (OUT) await page.screenshot({ path: `${OUT}/module-window.png` })
  await dialog.getByTestId('atro-name').fill('Cell arm')
  await dialog.getByTestId('atro-make').click()

  const arm = () =>
    page.evaluate(() => {
      const p = window.__oip.store.getState().scene.parts[0]
      const pkg = window.__oip.getPackage(p.packageId)
      return { count: window.__oip.store.getState().scene.parts.length, id: p.packageId, name: pkg.name, joints: pkg.params.waypoints.arity, params: p.params }
    })
  const made = await arm()
  check(made.count === 1 && made.name === 'Cell arm' && made.joints === 7, 'the robot stands in the scene with seven joints')
  await page.evaluate(() => {
    const s = window.__oip.store
    const scene = s.getState().scene
    s.commit('tag', { ...scene, parts: scene.parts.map((p) => ({ ...p, params: { ...p.params, executeTag: 'Go' } })) })
  })
  const section = page.getByTestId('arm-modules')
  await section.waitFor()
  check((await section.locator('li').count()) === 10, 'the Inspector lists its ten modules')
  if (OUT) {
    await page.waitForFunction(() => !window.__oip.assetsBusy())
    await page.screenshot({ path: `${OUT}/module-inspector.png` })
  }
  await section.getByTestId('atro-change').click()
  await dialog.waitFor()
  await dialog.getByTestId('atro-start').selectOption({ label: '4 joints' })
  await dialog.getByTestId('atro-make').click()
  const changed = await arm()
  check(changed.count === 1 && changed.id !== made.id && changed.joints === 4, 'changing the modules replaces the robot where it stands')
  check(changed.params.executeTag === 'Go', 'and keeps its tags')
  await page.evaluate(() => window.__oip.store.undo())
  check((await arm()).joints === 7, 'one undo brings the old one back')
  check(errors.length === 0, `no page errors ${errors.join(' | ')}`)
} finally {
  await browser.close()
  vite.kill()
}
process.exit(failed ? 1 : 0)
