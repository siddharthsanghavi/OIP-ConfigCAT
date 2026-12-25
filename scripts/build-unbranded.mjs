// The production build of the unbranded version, into dist-unbranded/ (docs/editions.md):
// typecheck, vite build with OIP_EDITION=unbranded, the asset optimizer, then the leftover-name check.
//
// The eager-JS check of `npm run build` is not run here: it compares with the last build of the full version.
/* global process */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const env = { ...process.env, OIP_EDITION: 'unbranded' }
for (const step of ['npx tsc -b', 'npx vite build', 'node scripts/optimize-assets.mjs dist-unbranded', 'node scripts/check-brand.mjs dist-unbranded']) {
  const r = spawnSync(step, { cwd: root, env, shell: true, stdio: 'inherit' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
