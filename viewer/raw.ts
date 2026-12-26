import type { GrammarState } from 'shiki/core'
import { el } from './dom'
import { paint, type Tokenize } from './highlight'

const LINE_HEIGHT = 22
const GUTTER_CHARS = 10
const BLOCK_LINES = 200
const BLOCK_CHARS = 16 * 1024
const LONG_LINE = 1_000_000
const SLICE_MS = 12
const KEEP_PAINTED = 12

export interface Block {
  /** Where the block's text starts and ends in the file, without the line break after it. */
  readonly start: number
  readonly end: number
  readonly firstLine: number
  readonly lines: number
  /** Characters in its longest line. */
  readonly longest: number
}

export interface RawView {
  readonly element: HTMLElement
  /** To be called when the element is in the page again. */
  shown(): void
}

/** Cuts a file into runs of whole lines; a line longer than `maxChars` is a block of its own. */
export function splitBlocks(raw: string, maxLines = BLOCK_LINES, maxChars = BLOCK_CHARS): Block[] {
  const blocks: Block[] = []
  let start = 0
  let firstLine = 0
  let lines = 0
  let longest = 0
  const close = (end: number): void => {
    blocks.push({ start, end, firstLine, lines, longest })
    firstLine += lines
    lines = 0
    longest = 0
    start = end + 1
  }
  for (let from = 0; ; ) {
    const newline = raw.indexOf('\n', from)
    const end = newline < 0 ? raw.length : newline
    if (lines > 0 && end - from > maxChars) close(from - 1)
    lines++
    longest = Math.max(longest, end - from)
    if (newline < 0 || lines === maxLines || end - start >= maxChars) close(end)
    if (newline < 0) return blocks
    from = newline + 1
  }
}

/** The text in nodes of at most `size` characters, never between the two halves of one character. */
export function textNodes(text: string, size = LONG_LINE): Text[] {
  const nodes: Text[] = []
  for (let from = 0; from < text.length; ) {
    let to = Math.min(from + size, text.length)
    if (to < text.length && /[\uD800-\uDBFF]/.test(text[to - 1]!)) to--
    nodes.push(document.createTextNode(text.slice(from, to)))
    from = to
  }
  return nodes
}

/** Index of the last of `count` rows that starts at or above `y`. */
export function rowAtHeight(count: number, topOf: (index: number) => number, y: number): number {
  let low = 0
  let high = count - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (topOf(middle) <= y) low = middle
    else high = middle - 1
  }
  return low
}

/**
 * The whole file as text, so that the browser can find and select in all of it. Colours are added to the blocks near
 * the viewport only, in short slices of work, and taken off again further away.
 */
export function createRawView(raw: string, load?: () => Promise<Tokenize>): RawView {
  const blocks = splitBlocks(raw)
  const last = blocks[blocks.length - 1]!
  const scroller = el('div', load ? 'raw has-colors' : 'raw')
  const body = el('div', 'lines')
  body.style.setProperty('--digits', `${String(last.firstLine + last.lines).length}ch`)

  const textOf = (block: Block): string => raw.slice(block.start, block.end)
  const isLong = (index: number): boolean => blocks[index]!.longest > LONG_LINE
  const codes = blocks.map((block, index) => {
    const row = el('div', 'block')
    if (isLong(index)) {
      row.classList.add('is-wrapped')
    } else {
      row.style.height = `${block.lines * LINE_HEIGHT}px`
      row.style.containIntrinsicWidth = `${block.longest + GUTTER_CHARS}ch`
    }
    row.dataset.numbers = Array.from({ length: block.lines }, (_, i) => block.firstLine + i + 1).join('\n')
    const code = el('code')
    code.append(...textNodes(textOf(block)))
    row.append(code)
    body.append(row)
    return code
  })
  scroller.append(body)
  if (!load) return { element: scroller, shown: () => {} }

  const states: (GrammarState | undefined)[] = [undefined]
  const painted = new Set<number>()
  let tokenize: Tokenize | null = null
  let waiting = false

  const near = (): { first: number; final: number } => {
    const height = scroller.clientHeight || 600
    const topOf = (index: number): number => codes[index]!.parentElement!.offsetTop
    return {
      first: rowAtHeight(blocks.length, topOf, scroller.scrollTop - height),
      final: rowAtHeight(blocks.length, topOf, scroller.scrollTop + 2 * height),
    }
  }

  function step({ first, final }: { first: number; final: number }): boolean {
    let index = first
    while (index <= final && (painted.has(index) || isLong(index))) index++
    if (index > final) return false
    const visible = index < states.length
    if (!visible) index = states.length - 1
    if (isLong(index)) {
      states.push(states[index])
      return true
    }
    const { lines, state } = tokenize!(textOf(blocks[index]!), states[index])
    states[index + 1] ??= state
    if (visible) {
      codes[index]!.replaceChildren(...paint(lines))
      painted.add(index)
    }
    return true
  }

  function forget({ first, final }: { first: number; final: number }): void {
    if (painted.size <= KEEP_PAINTED) return
    const root = scroller.getRootNode() as ShadowRoot & { getSelection?: () => Selection | null }
    const selection = root.getSelection?.() ?? document.getSelection()
    if (selection && !selection.isCollapsed) return
    for (const index of painted) {
      if (index >= first && index <= final) continue
      codes[index]!.textContent = textOf(blocks[index]!)
      painted.delete(index)
    }
  }

  function work(): void {
    waiting = false
    if (!tokenize || !scroller.isConnected) return
    const range = near()
    forget(range)
    const until = performance.now() + SLICE_MS
    try {
      while (step(range)) {
        if (performance.now() >= until) {
          schedule()
          return
        }
      }
    } catch {
      tokenize = null
    }
  }

  function schedule(): void {
    if (waiting) return
    waiting = true
    window.setTimeout(work, 0)
  }

  scroller.addEventListener('scroll', schedule, { passive: true })
  load().then(
    (loaded) => {
      tokenize = loaded
      work()
    },
    () => {},
  )
  return { element: scroller, shown: schedule }
}
