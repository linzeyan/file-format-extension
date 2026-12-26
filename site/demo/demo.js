const query = new URLSearchParams(location.search)
const formats = { 'forecast.json': 'json', 'compose.yaml': 'yaml', 'feed.xml': 'xml', 'settings.toml': 'toml', 'deploy.sh': 'shell' }
const file = Object.hasOwn(formats, query.get('file')) ? query.get('file') : 'forecast.json'

document.querySelector('pre').textContent = await (await fetch(file)).text()

if (!query.has('plain')) {
  const saved = {}
  const area = {
    get: async (key) => (key in saved ? { [key]: saved[key] } : {}),
    set: async (items) => void Object.assign(saved, items),
    onChanged: { addListener() {}, removeListener() {} },
  }
  globalThis.browser = { runtime: { id: 'demo' }, storage: { sync: area, onChanged: area.onChanged } }
  document.documentElement.dataset.prettyRaw = 'active'
  document.documentElement.dataset.prettyRawFormat = formats[file]
  await import('./viewer.js')
}
