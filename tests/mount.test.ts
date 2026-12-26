import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import viewerScript from '../entrypoints/viewer'
import * as tree from '../viewer/tree'

const start = (format: string): void => {
  document.documentElement.dataset.prettyRaw = 'active'
  document.documentElement.dataset.prettyRawFormat = format
  void viewerScript.main()
}
const open = (text: string): void => {
  const pre = document.createElement('pre')
  pre.textContent = text
  document.body.replaceChildren(pre)
  start('json')
}
const viewer = (): HTMLElement | null => document.getElementById('pretty-raw-root')

beforeEach(() => {
  fakeBrowser.reset()
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('the viewer on a page', () => {
  it('takes the page over', async () => {
    open('{"a": 1}')
    await vi.waitFor(() => expect(viewer()).not.toBeNull())
    expect(document.documentElement.dataset.prettyRaw).toBe('active')
  })

  // While `data-pretty-raw` is there, the original text is hidden: a viewer that breaks would leave an empty page.
  it('gives the page back when it cannot show the file', async () => {
    vi.spyOn(tree, 'createTreeView').mockImplementation(() => {
      throw new RangeError('Maximum call stack size exceeded')
    })
    open('{"a": 1}')
    await vi.waitFor(() => expect(document.documentElement.dataset.prettyRaw).toBeUndefined())
    expect(viewer()).toBeNull()
    expect(document.body.querySelector('pre')!.textContent).toBe('{"a": 1}')
  })

  // The page of Chrome's XML viewer is itself an XML document, and holds the file as nodes instead of as text.
  it('reads an XML file out of the XML viewer of Chrome', async () => {
    const xml = '<!-- note --><items><item id="1">a &amp; b</item><item id="2"/></items>'
    const source = document.createElement('div')
    source.id = 'webkit-xml-viewer-source-xml'
    source.append(...new DOMParser().parseFromString(xml, 'application/xml').childNodes)
    document.body.replaceChildren(source)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => document.createElementNS(null, tag) as HTMLElement)
    const view = vi.spyOn(tree, 'createTreeView')
    start('xml')
    await vi.waitFor(() => expect(viewer()).not.toBeNull())
    expect(view).toHaveBeenCalledWith({ items: { item: [{ '@id': '1', '#text': 'a & b' }, { '@id': '2' }] } })
  })
})
