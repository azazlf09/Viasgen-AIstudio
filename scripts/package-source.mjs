import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const destination = path.join(root, 'releases', 'source-' + new Date().toISOString().replace(/[:.]/g, '-'))
const entries = ['src', 'server', 'electron', 'tests', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'index.html', 'Launch.vbs', 'Setup.cmd', 'README.md', 'CHANGELOG.md', 'AGENTS.md', '.gitignore', 'artifacts/studio.ico', 'scripts/dev.mjs', 'scripts/setup.ps1', 'scripts/package-source.mjs', 'docs']
fs.mkdirSync(destination, { recursive:true })
for (const entry of entries) fs.cpSync(path.join(root, entry), path.join(destination, entry), { recursive:true, dereference:false, filter:source=>!fs.lstatSync(source).isSymbolicLink() })
const manifest = []
function inventory(directory) {
  for (const entry of fs.readdirSync(directory,{withFileTypes:true})) {
    const file = path.join(directory,entry.name)
    if (entry.isDirectory()) inventory(file)
    else manifest.push({ path:path.relative(destination,file).replaceAll('\\','/'), sha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex') })
  }
}
inventory(destination)
fs.writeFileSync(path.join(destination,'SOURCE-MANIFEST.json'),JSON.stringify({version:JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version,kind:'内部试用源码包',files:manifest},null,2))
console.log(JSON.stringify({directory:destination,files:manifest.length,includesUserData:false},null,2))
