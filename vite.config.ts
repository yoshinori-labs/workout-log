import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const version: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
const worker = readFileSync(new URL('./src/service-worker.js', import.meta.url), 'utf8')

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [{
    name: 'workout-log-offline-release',
    apply: 'build',
    writeBundle({ dir }) {
      if (!dir) throw new Error('Workout Log requires a static output directory')
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile())
        .map(entry => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
        .sort()
      const hash = createHash('sha256').update(version).update(worker)
      for (const file of files) hash.update(file).update(readFileSync(join(dir, file)))
      const id = hash.digest('hex').slice(0, 20)
      const shell = 'shell-' + id + '.html'
      writeFileSync(join(dir, shell), readFileSync(join(dir, 'index.html')))
      const release = { id, version, shell, files: [shell, ...files.filter(file => file !== 'index.html')] }
      writeFileSync(join(dir, 'sw.js'), worker.replace('/* BUILD_RELEASE */ null', () => JSON.stringify(release)))
    },
  }],
})
