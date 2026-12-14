import { copyFile, mkdir, readdir, readFile, stat, unlink } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = new URL('../derived/web-data/', import.meta.url)
const targets = ['public']
if (process.argv.includes('--preview')) {
  await stat(new URL('../web/dist/index.html', import.meta.url))
  targets.push('dist')
}
// Only the aggregate export belongs in the static bundle.
const names = ['index', 'operator_profiles', 'utility_heatmaps', 'utility_sides']
for (const target of targets) {
  const dir = new URL('../web/' + target + '/data/', import.meta.url)
  await mkdir(dir, { recursive: true })
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !names.some((name) => name + '.json' === entry.name))
      throw new Error('Unexpected entry in ' + fileURLToPath(dir) + entry.name)
  }
}
let bytes = 0
for (const name of names) {
  const file = new URL(name + '.json', source)
  const optional = name === 'utility_sides'
  const data = await readFile(file).catch((error) => {
    if (optional && error.code === 'ENOENT') return null
    throw new Error('Missing aggregate ' + fileURLToPath(file) + '. Run the local ETL first.', {
      cause: error,
    })
  })
  if (data && JSON.parse(data).schema !== 1) throw new Error('Unexpected schema in ' + name)
  bytes += data?.length ?? 0
  for (const target of targets) {
    const dir = new URL('../web/' + target + '/data/', import.meta.url)
    const dest = new URL(name + '.json', dir)
    if (data) await copyFile(file, dest)
    else
      await unlink(dest).catch((error) => {
        if (error.code !== 'ENOENT') throw error
      })
  }
  if (!data) console.warn('Side filters unavailable. Rerun the ETL to include utility_sides.json.')
}
console.log(
  'Synced ' +
    bytes.toLocaleString('en-US') +
    ' bytes of scouting aggregates to web/' +
    targets.join('/data/ and web/') +
    '/data/',
)
