import { createHash } from 'node:crypto'
import { copyFile, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = fileURLToPath(new URL('../', import.meta.url))
const dist = join(frontend, 'dist')
const basePath = process.env.VITE_BASE_PATH || '/'
const offlineUrl = `${basePath}index.html`
const excluded = new Set(['sw.js', '404.html', '_headers', '_redirects'])

if (!basePath.startsWith('/') || !basePath.endsWith('/')) {
  throw new Error('VITE_BASE_PATH must start and end with "/"')
}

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
hash.update(basePath)
hash.update('\0')
for (const file of files) {
  hash.update(file)
  hash.update('\0')
  hash.update(await readFile(join(dist, file)))
  hash.update('\0')
}
const cacheHash = hash.digest('hex').slice(0, 12)
const precacheUrls = [basePath, ...files.map((file) => `${basePath}${file}`)]
if (!precacheUrls.includes(offlineUrl)) throw new Error('The offline HTML URL is not precached')
if (new Set(precacheUrls).size !== precacheUrls.length) {
  throw new Error('Precache URLs must be unique')
}

const template = await readFile(join(frontend, 'public/sw.js'), 'utf8')
for (const placeholder of [
  '__FITBOII_CACHE_HASH__',
  '__FITBOII_PRECACHE_URLS__',
  '__FITBOII_BASE_PATH__',
  '__FITBOII_OFFLINE_URL__',
]) {
  if (!template.includes(placeholder)) throw new Error(`Service-worker placeholder ${placeholder} is missing`)
}
const serviceWorker = template
  .replace('__FITBOII_CACHE_HASH__', cacheHash)
  .replace('__FITBOII_PRECACHE_URLS__', JSON.stringify(precacheUrls))
  .replace('__FITBOII_BASE_PATH__', JSON.stringify(basePath))
  .replace('__FITBOII_OFFLINE_URL__', JSON.stringify(offlineUrl))
if (serviceWorker.includes('__FITBOII_')) throw new Error('Unexpanded service-worker placeholder')
await writeFile(join(dist, 'sw.js'), serviceWorker)

for (const file of files) await stat(join(dist, file))
const manifest = JSON.parse(await readFile(join(dist, 'manifest.webmanifest'), 'utf8'))
for (const icon of manifest.icons) {
  const iconPath = icon.src.replace(/^\.?\//, '')
  await stat(join(dist, iconPath))
}
const redirects = await readFile(join(dist, '_redirects'), 'utf8')
if (!redirects.includes('/* /index.html 200')) throw new Error('SPA redirect fallback is missing')
await copyFile(join(dist, 'index.html'), join(dist, '404.html'))

console.log(
  `Static build verified for ${basePath}: ${precacheUrls.length} precache URLs, cache fitboii-${cacheHash}, catalog ${catalog}`,
)
