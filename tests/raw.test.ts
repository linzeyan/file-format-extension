import githubDark from '@shikijs/themes/github-dark'
import githubLight from '@shikijs/themes/github-light'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadTokenizer, paint, TOKEN_CSS } from '../viewer/highlight'
import { providers } from '../viewer/providers'
import { createRawView, rowAtHeight, splitBlocks, textNodes } from '../viewer/raw'

const tokenizer = (id: 'json' | 'yaml' | 'shell') => loadTokenizer(providers[id]!.lang, providers[id]!.grammar)
const html = (nodes: Node[]): string => {
  const box = document.createElement('div')
  box.append(...nodes)
  return box.innerHTML
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('colours', () => {
  // A line that takes over 50 ms keeps only part of its colours; on a busy machine that is any line.
  beforeEach(() => void vi.spyOn(Date, 'now').mockReturnValue(0))
  afterEach(() => void vi.restoreAllMocks())

  it('needs both themes to have the same rules', () => {
    const scopes = (theme: typeof githubLight) => theme.tokenColors?.map((rule) => rule.scope)
    expect(scopes(githubDark)).toEqual(scopes(githubLight))
  })

  it('gives a key and a string their colours in both themes', async () => {
    const { lines } = (await tokenizer('json'))('{"a":"b"}')
    const out = html(paint(lines))
    const classOf = (text: string): string => /class="(\w+)"/.exec(out.slice(0, out.indexOf(`${text}</span>`)).split('<span').at(-1)!)![1]!
    expect(TOKEN_CSS).toContain(`.${classOf('"a"')} { color: #005cc5; } :host(.dark) .${classOf('"a"')} { color: #79b8ff; }`)
    expect(TOKEN_CSS).toContain(`.${classOf('"b"')} { color: #032f62; } :host(.dark) .${classOf('"b"')} { color: #9ecbff; }`)
  })

  it('colours a file in pieces as it does in one go', async () => {
    const tokenize = await tokenizer('shell')
    const script = ['cat <<EOF', 'if this is text', 'EOF', 'if true; then', '  echo "one', '  two"', 'fi'].join('\n')
    const whole = html(paint(tokenize(script).lines))
    let state
    const pieces: string[] = []
    for (const line of script.split('\n')) {
      const result = tokenize(line, state)
      state = result.state
      pieces.push(html(paint(result.lines)))
    }
    expect(pieces.join('\n')).toBe(whole)
  })

  it('keeps markup in the file as text', async () => {
    const box = document.createElement('div')
    box.append(...paint((await tokenizer('yaml'))('a: <img src=x onerror=alert(1)> & more').lines))
    expect(box.querySelector('img')).toBeNull()
    expect(box.textContent).toBe('a: <img src=x onerror=alert(1)> & more')
  })
})

describe('blocks', () => {
  const texts = (raw: string, lines: number, chars: number): string[] => splitBlocks(raw, lines, chars).map((b) => raw.slice(b.start, b.end))

  it('cuts by lines and by characters, never inside a line', () => {
    expect(texts('a\nb\nc\nd\ne', 2, 100)).toEqual(['a\nb', 'c\nd', 'e'])
    expect(texts('aaaaaaaa\nb\nc', 100, 4)).toEqual(['aaaaaaaa', 'b\nc'])
    expect(texts('a\nb\nccccccc\nd', 100, 5)).toEqual(['a\nb', 'ccccccc', 'd'])
    expect(texts('', 2, 100)).toEqual([''])
    expect(texts('a\nb\n', 2, 100)).toEqual(['a\nb', ''])
  })

  it('makes nodes of limited length without cutting a character in two', () => {
    expect(textNodes('ab😀cd', 3).map((n) => n.data)).toEqual(['ab', '😀c', 'd'])
    expect(textNodes('ab\uD83D', 3).map((n) => n.data)).toEqual(['ab\uD83D'])
    expect(textNodes('')).toEqual([])
  })

  it('puts together to the file and counts every line', () => {
    const raw = `${Array.from({ length: 1234 }, (_, i) => 'x'.repeat(i % 70)).join('\n')}\n`
    const blocks = splitBlocks(raw, 100, 2000)
    expect(blocks.map((b) => raw.slice(b.start, b.end)).join('\n')).toBe(raw)
    expect(blocks.reduce((sum, b) => sum + b.lines, 0)).toBe(1235)
    for (let line = 0; line < 1235; line++) {
      const block = blocks[rowAtHeight(blocks.length, (i) => blocks[i]!.firstLine, line)]!
      expect(line >= block.firstLine && line < block.firstLine + block.lines).toBe(true)
    }
  })
})

describe('the raw view', () => {
  beforeEach(() => {
    // happy-dom has no layout
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      let top = 0
      for (let above = this.previousElementSibling; above; above = above.previousElementSibling) top += parseFloat((above as HTMLElement).style.height || '22')
      return top
    })
    return () => vi.restoreAllMocks()
  })

  const lines = Array.from({ length: 20_000 }, (_, i) => `key${i}: "value ${i}"`)
  const raw = lines.join('\n')
  const settled = async (view: HTMLElement, count: number) => {
    await vi.waitFor(() => expect(view.querySelectorAll('span').length).toBeGreaterThan(count), { timeout: 10_000 })
  }

  it('has the whole file as text and colours only what is near the viewport', async () => {
    const view = createRawView(raw, () => tokenizer('yaml'))
    document.body.append(view.element)
    view.shown()
    await settled(view.element, 0)
    const codes = [...view.element.querySelectorAll('code')]
    expect(codes.map((code) => code.textContent).join('\n')).toBe(raw)
    expect(codes.filter((code) => code.querySelector('span')).length).toBeLessThan(5)
    expect(codes[0]!.querySelector('span')).not.toBeNull()
  })

  it('colours the place that was jumped to, and not the way there', async () => {
    const view = createRawView(raw, () => tokenizer('yaml'))
    document.body.append(view.element)
    view.shown()
    await settled(view.element, 0)
    view.element.scrollTop = 19_990 * 22
    view.element.dispatchEvent(new Event('scroll'))
    const codes = [...view.element.querySelectorAll('code')]
    await vi.waitFor(() => expect(codes.at(-1)!.querySelector('span')).not.toBeNull(), { timeout: 10_000 })
    expect(codes[50]!.querySelector('span')).toBeNull()
  })

  it('wraps a line that is wider than an element can be, and goes on colouring after it', async () => {
    const view = createRawView(`${lines.slice(0, 300).join('\n')}\n${'x'.repeat(1_100_000)}\n${lines.slice(0, 300).join('\n')}`, () => tokenizer('yaml'))
    document.body.append(view.element)
    view.shown()
    const wrapped = [...view.element.querySelectorAll('.is-wrapped')]
    expect(wrapped.length).toBe(1)
    expect(wrapped[0]!.querySelector('code')!.childNodes.length).toBe(2)
    view.element.scrollTop = 600 * 22
    view.element.dispatchEvent(new Event('scroll'))
    const codes = [...view.element.querySelectorAll('code')]
    await vi.waitFor(() => expect(codes.at(-1)!.querySelector('span')).not.toBeNull(), { timeout: 10_000 })
    expect(wrapped[0]!.querySelector('span')).toBeNull()
  })

  it('is plain text when the colours cannot be loaded', async () => {
    const view = createRawView('a\nb', () => Promise.reject(new Error('no grammar')))
    document.body.append(view.element)
    view.shown()
    await Promise.resolve()
    expect(view.element.querySelector('code')!.textContent).toBe('a\nb')
  })
})
