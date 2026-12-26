import { defineContentScript, browser } from '#imports'
import { detectFromDocument, expectsFormat } from '../utils/detect'
import { loadDetectOptions } from '../utils/settings'
import '../assets/content.css'

// The detector must stay tiny: it imports ONLY the light detection layer
// (formats descriptors + settings), never grammars/parsers. The heavy viewer is
// lazy-loaded as a separate IIFE only after a format is detected.
export default defineContentScript({
  matches: ['*://*/*', 'file:///*'],
  runAt: 'document_start',
  cssInjectionMode: 'manifest',
  async main() {
    // Top frame only in v1.
    if (window.top !== window.self) return

    const parsed = documentParsed()
    const options = await loadDetectOptions(location.origin)
    if (!options) return // disabled for this origin

    const showText = expectsFormat(document.contentType, location.pathname, options)
      ? hideText(options.hardMaxBytes)
      : null
    await parsed

    const found = detectFromDocument(document, location, options)
    if (!found) return showText?.()

    const root = document.documentElement
    root.dataset.prettyRaw = 'active' // triggers the flicker-suppression CSS
    root.dataset.prettyRawFormat = found.result.formatId // handed to the viewer

    try {
      await import(/* @vite-ignore */ browser.runtime.getURL('/viewer.js'))
    } catch {
      delete root.dataset.prettyRaw
    }
  },
})

function documentParsed(): Promise<void> {
  if (document.readyState !== 'loading') return Promise.resolve()
  return new Promise((done) => document.addEventListener('DOMContentLoaded', () => done(), { once: true }))
}

/**
 * Keeps the browser from laying out text that the viewer is about to replace. A file that turns out to be larger than
 * the viewer accepts is shown again while the rest still arrives. Returns what shows the text again.
 */
function hideText(maxLength: number): () => void {
  const { dataset } = document.documentElement
  if (!dataset) return () => {} // the root of an XML file
  dataset.prettyRaw = 'loading'
  const show = (): void => {
    clearInterval(timer)
    delete dataset.prettyRaw
  }
  const timer = setInterval(() => {
    const text = document.body?.firstElementChild?.firstChild as Text | null | undefined
    if (document.readyState !== 'loading') clearInterval(timer)
    else if (text && text.length > maxLength) show()
  }, 200)
  return show
}
