import { createHash } from 'node:crypto'
import { copyFile, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = fileURLToPath(new URL('../', import.meta.url))
const dist = join(frontend, 'dist')
const excluded = new Set(['sw.js', '404.html', '_headers', '_redirects'])

async function walk(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      files.push(...(await walk(join(directory, entry.name), relative)))
    } else if (entry.isFile() && !excluded.has(relative)) {
      files.push(relative)
    }
  }
  return files
}

const files = await walk(dist)
if (!files.includes('index.html')) throw new Error('dist/index.html is missing')
const catalog = files.find(
  (file) => file.startsWith('assets/guest-catalog-') && file.endsWith('.js'),
)
if (!catalog) throw new Error('The lazy guest catalog chunk is missing from dist')

const hash = createHash('sha256')
for (const file of files) {
  hash.update(file)
  hash.update('\0')
  hash.update(await readFile(join(dist, file)))
  hash.update('\0')
}
const cacheHash = hash.digest('hex').slice(0, 12)
const precacheUrls = ['/', ...files.map((file) => `/${file}`)]

const template = await readFile(join(frontend, 'public/sw.js'), 'utf8')
for (const placeholder of ['__FITBOII_CACHE_HASH__', '__FITBOII_PRECACHE_URLS__']) {
  if (!template.includes(placeholder)) throw new Error(`Service-worker placeholder ${placeholder} is missing`)
}
const serviceWorker = template
  .replace('__FITBOII_CACHE_HASH__', cacheHash)
  .replace('__FITBOII_PRECACHE_URLS__', JSON.stringify(precacheUrls))
if (serviceWorker.includes('__FITBOII_')) throw new Error('Unexpanded service-worker placeholder')
await writeFile(join(dist, 'sw.js'), serviceWorker)

for (const url of precacheUrls) {
  const relative = url === '/' ? 'index.html' : url.slice(1)
  await stat(join(dist, relative))
}
const manifest = JSON.parse(await readFile(join(dist, 'manifest.webmanifest'), 'utf8'))
for (const icon of manifest.icons) await stat(join(dist, icon.src))
const redirects = await readFile(join(dist, '_redirects'), 'utf8')
if (!redirects.includes('/* /index.html 200')) throw new Error('SPA redirect fallback is missing')
await copyFile(join(dist, 'index.html'), join(dist, '404.html'))

console.log(
  `Static build verified: ${precacheUrls.length} precache URLs, cache fitboii-${cacheHash}, catalog ${catalog}`,
)
