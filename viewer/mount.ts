import { createTreeView, type TreeViewHandle } from './tree'
import { el } from './dom'
import { loadTokenizer } from './highlight'
import { createRawView, type RawView } from './raw'
import { providers } from './providers'
import { resolveTheme, watchSystemTheme, type ResolvedTheme } from './theme'
import { disabledOriginsItem, formatsItem, themeItem } from '../utils/settings'
import type { ThemePref } from '../utils/settings'
import { descriptorById } from '../formats'
import type { FormatId } from '../formats'
import { VIEWER_CSS } from './styles'

const HOST_ID = 'pretty-raw-root'

type View = 'tree' | 'raw'

export async function mountViewer(): Promise<void> {
  if (document.getElementById(HOST_ID)) return // idempotent

  const formatId = document.documentElement.dataset.prettyRawFormat as FormatId | undefined
  const raw = await readRawText()

  const [themePref, formats] = await Promise.all([themeItem.getValue(), formatsItem.getValue()])

  const provider = formatId ? providers[formatId] : undefined
  const isTreeFormat = formatId ? descriptorById[formatId]?.view === 'tree' : false

  // Tree is available when the format is structured, has a parser, and parses.
  let parsed: unknown
  let treeAvailable = false
  let parseError = false
  if (isTreeFormat && provider?.parse) {
    try {
      parsed = provider.parse(raw)
      treeAvailable = true
    } catch {
      treeAvailable = false
      parseError = true
    }
  }

  const defaultView = formatId ? (formats[formatId]?.defaultView ?? 'raw') : 'raw'
  let view: View = treeAvailable && defaultView === 'tree' ? 'tree' : 'raw'

  // --- shadow host -----------------------------------------------------------
  const host = el('div')
  host.id = HOST_ID
  const shadow = host.attachShadow({ mode: 'closed' })
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(VIEWER_CSS)
  shadow.adoptedStyleSheets = [sheet]

  let resolvedTheme = resolveTheme(themePref)
  const applyTheme = (theme: ResolvedTheme): void => {
    resolvedTheme = theme
    host.classList.toggle('dark', theme === 'dark')
  }
  applyTheme(resolvedTheme)

  // --- content area ----------------------------------------------------------
  const content = el('div', 'content')
  let tree: TreeViewHandle | null = null
  let rawView: RawView | null = null
  const scrolled: Record<View, number> = { tree: 0, raw: 0 }

  const showView = (next: View): void => {
    const current = content.firstElementChild
    if (current) scrolled[view] = current.scrollTop
    view = next
    const shown =
      next === 'tree'
        ? (tree ??= createTreeView(parsed))
        : (rawView ??= createRawView(raw, provider && (() => loadTokenizer(provider.lang, provider.grammar))))
    content.replaceChildren(shown.element)
    shown.element.scrollTop = scrolled[next]
    shown.shown()
    updateToolbarState()
  }

  // --- toolbar ---------------------------------------------------------------
  const toolbar = el('div', 'toolbar')
  const title = el('span', 'title')
  title.textContent = formatId
    ? parseError
      ? `File Format Viewer · ${formatId} · ⚠ parse error`
      : `File Format Viewer · ${formatId}`
    : 'File Format Viewer'

  const viewToggle = button('', () => showView(view === 'tree' ? 'raw' : 'tree'))
  const expandAllBtn = button('Expand all', () => tree?.expandAll())
  const collapseAllBtn = button('Collapse all', () => tree?.collapseAll())
  const copyBtn = button('Copy', () => {
    void navigator.clipboard.writeText(raw).then(
      () => flash(copyBtn, 'Copied'),
      () => flash(copyBtn, 'Copy failed'),
    )
  })
  const themeBtn = button('', () => cycleTheme())
  const disableBtn = button('Disable site', () => {
    void disabledOriginsItem.getValue().then((origins) => {
      const origin = location.origin
      if (!origins.includes(origin)) {
        void disabledOriginsItem.setValue([...origins, origin]).then(() => {
          location.reload()
        })
      }
    })
  })

  function updateToolbarState(): void {
    viewToggle.textContent = view === 'tree' ? 'Raw' : 'Parsed'
    viewToggle.style.display = treeAvailable ? '' : 'none'
    const treeControls = view === 'tree'
    expandAllBtn.style.display = treeControls ? '' : 'none'
    collapseAllBtn.style.display = treeControls ? '' : 'none'
    themeBtn.textContent = `Theme: ${currentPref}`
  }

  let currentPref: ThemePref = themePref
  const cycleTheme = (): void => {
    const order: ThemePref[] = ['auto', 'light', 'dark']
    currentPref = order[(order.indexOf(currentPref) + 1) % order.length] ?? 'auto'
    void themeItem.setValue(currentPref)
    applyTheme(resolveTheme(currentPref))
    updateToolbarState()
  }

  const spacer = el('span', 'spacer')
  toolbar.append(title, spacer, expandAllBtn, collapseAllBtn, viewToggle, copyBtn, themeBtn, disableBtn)

  // --- assemble + live updates ----------------------------------------------
  shadow.append(toolbar, content)
  document.body.append(host)
  showView(view)

  // Live theme: follow OS while on auto, and follow settings changes elsewhere.
  watchSystemTheme((theme) => {
    if (currentPref === 'auto') applyTheme(theme)
  })
  themeItem.watch((pref) => {
    currentPref = pref
    applyTheme(resolveTheme(pref))
    updateToolbarState()
  })
}

/** Gives the page back as the browser itself shows it. */
export function unmountViewer(): void {
  document.getElementById(HOST_ID)?.remove()
  delete document.documentElement.dataset.prettyRaw
}

// Raw text is the single source of truth for the Raw view and Copy.
async function readRawText(): Promise<string> {
  // For file:// URLs, fetch the raw bytes directly — another extension may have
  // already replaced the <pre> by the time we run, so DOM extraction is unreliable.
  if (location.protocol === 'file:') {
    try {
      const resp = await fetch(location.href)
      if (resp.ok) return await resp.text()
    } catch {
      // fall through to DOM extraction
    }
  }
  const pre = document.body?.querySelector(':scope > pre')
  if (pre?.textContent != null) return pre.textContent
  // Chrome's XML viewer keeps the nodes of the file in a hidden element
  const xmlSource = document.getElementById('webkit-xml-viewer-source-xml')
  if (xmlSource) return Array.from(xmlSource.childNodes, (node) => new XMLSerializer().serializeToString(node)).join('\n')
  return document.body?.textContent ?? ''
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const btn = el('button', 'btn')
  btn.textContent = label
  btn.addEventListener('click', onClick)
  return btn
}

function flash(btn: HTMLButtonElement, label: string): void {
  const previous = 'Copy'
  btn.textContent = label
  window.setTimeout(() => {
    btn.textContent = previous
  }, 1200)
}

