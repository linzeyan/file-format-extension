import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import contentScript from '../entrypoints/content'
import { disabledOriginsItem, perfItem } from '../utils/settings'

const state = (): string | undefined => document.documentElement.dataset.prettyRaw
const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 20))

let ready: DocumentReadyState
const visit = (path: string, contentType: string): void => {
  ;(window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(`https://example.com${path}`)
  vi.spyOn(document, 'contentType', 'get').mockReturnValue(contentType)
  vi.spyOn(document, 'readyState', 'get').mockImplementation(() => ready)
  void contentScript.main({} as never)
}
const arrives = (text: string): void => {
  const pre = document.body.querySelector('pre')
  if (pre) return (pre.firstChild as Text).appendData(text) // browsers keep the whole file in one growing node
  document.body.appendChild(document.createElement('pre')).append(text)
}
const finish = (): void => {
  ready = 'interactive'
  document.dispatchEvent(new Event('DOMContentLoaded'))
}

beforeEach(() => {
  fakeBrowser.reset()
  ready = 'loading'
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
  delete document.documentElement.dataset.prettyRaw
})

// Laying out 10 MB of text takes the browser four seconds and 3.7 GB, only for the viewer to replace it.
describe('while a file is still arriving', () => {
  it.each([
    ['/data.json', 'text/plain'],
    ['/api', 'application/json'],
  ])('hides the text of %s (%s)', async (path, type) => {
    visit(path, type)
    arrives('{"a":')
    await settled()
    expect(state()).toBe('loading')
  })

  it.each([
    ['/notes', 'text/plain'],
    ['/server.log', 'text/plain'],
    ['/data.json', 'text/html'],
  ])('leaves %s (%s) alone', async (path, type) => {
    visit(path, type)
    arrives('{"a":')
    await settled()
    expect(state()).toBeUndefined()
  })

  it('leaves a disabled site alone', async () => {
    await disabledOriginsItem.setValue(['https://example.com'])
    visit('/data.json', 'text/plain')
    await settled()
    expect(state()).toBeUndefined()
  })

  it('shows a file again as soon as it is larger than the viewer accepts', async () => {
    await perfItem.setValue({ hardMaxBytes: 10, sniffMaxBytes: 10 })
    visit('/data.json', 'text/plain')
    await settled()
    arrives('[1,2,3,')
    await settled()
    expect(state()).toBe('loading')
    arrives('4,5,6')
    await vi.waitFor(() => expect(state()).toBeUndefined())
    finish()
    await settled()
    expect(state()).toBeUndefined()
  })

  it('shows the page again when it is not a raw file after all', async () => {
    visit('/data.json', 'text/plain')
    await settled()
    document.body.append(document.createElement('h1'), document.createElement('p'))
    finish()
    await settled()
    expect(state()).toBeUndefined()
  })
})
