// Keep the hosted build cacheable while making a fully local, single-file edition.
import { readFile, readdir, writeFile } from 'node:fs/promises'

const modules = ['fflate', 'matter-js', '@fontsource-variable/inter', '@fontsource/space-mono']
const licenses = (
  await Promise.all(
    modules.map(async (name) => name + '\n' + (await readFile('node_modules/' + name + '/LICENSE', 'utf8'))),
  )
).join('\n\n')
await writeFile('dist/THIRD-PARTY.txt', licenses)
const license = await readFile('LICENSE', 'utf8')
const [html, style, script] = await Promise.all(
  ['index.html', 'style.css', 'app.js'].map((name) => readFile('dist/' + name, 'utf8')),
)
if (!html.includes('./app.js') || !html.includes('./style.css')) throw Error('Unexpected Vite entry point')

const assets = new Map()
for (const name of await readdir('dist')) {
  const mime = name.endsWith('.woff2') ? 'font/woff2' : name.endsWith('.webp') ? 'image/webp' : null
  if (mime)
    assets.set(name, 'data:' + mime + ';base64,' + (await readFile('dist/' + name)).toString('base64'))
}
const inline = (name) => {
  if (!assets.has(name)) throw Error('Missing asset ' + name)
  return assets.get(name)
}
const css = style.replace(/url\(\.\/([\w.-]+)\)/g, (_, name) => 'url(' + inline(name) + ')')
const js = script.replace(/new URL\("([\w.-]+\.webp)",import\.meta\.url\)\.href/g, (_, name) =>
  JSON.stringify(inline(name)),
)
if (/\.webp"|\.woff2\)/.test(js + css)) throw Error('Unresolved external resource in standalone build')
const bundled = html
  .replace(/<link[^>]+href="\.\/style.css"[^>]*>/, () => '<style>' + css + '</style>')
  .replace(
    /<script[^>]+src="\.\/app.js"[^>]*><\/script>/,
    () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replace(
    '</body>',
    () =>
      '<script type="text/plain" id="third-party-licenses">' +
      (license + '\n' + licenses).replace(/<\/script/gi, '<\\/script') +
      '</script></body>',
  )
await writeFile('dist/ZipPress.html', bundled)
console.log('Built dist/ZipPress.html (' + (Buffer.byteLength(bundled) / 1e6).toFixed(2) + ' MB, offline)')
