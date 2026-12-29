import { readFileSync, writeFileSync } from 'node:fs'
const packages = ['react', 'react-dom', 'scheduler', 'lucide-react', 'fflate', '@e965/xlsx']
const sections = ['兼职助手 · 第三方软件许可 / Open source notices']
for (const name of packages) {
  const folder = 'node_modules/' + name + '/'
  const p = JSON.parse(readFileSync(folder + 'package.json', 'utf8'))
  const license = readFileSync(folder + 'LICENSE', 'utf8')
  sections.push(name + ' ' + p.version + '\n\n' + license.trim())
}
writeFileSync(
  'public/third-party-notices.txt',
  sections.join('\n\n----------------------------------------\n\n') + '\n'
)
