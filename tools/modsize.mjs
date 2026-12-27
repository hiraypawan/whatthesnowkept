import fs from 'node:fs'
import path from 'node:path'

const mapPath = process.argv[2]
const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
const rows = []
for (let i = 0; i < map.sources.length; i++) {
  const src = map.sources[i]
  const content = map.sourcesContent?.[i] ?? ''
  rows.push({ src: src.replace(/^.*node_modules\//, 'nm/'), len: content.length })
}
rows.sort((a, b) => b.len - a.len)
const total = rows.reduce((a, r) => a + r.len, 0)
console.log('modules', rows.length, 'total chars', total)
for (const r of rows.slice(0, 25)) console.log(String(r.len).padStart(8), r.src)