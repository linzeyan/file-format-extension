import { afterEach, describe, expect, it } from 'vitest'
import {
  collapseAll,
  createTree,
  createTreeView,
  expandAll,
  formatPath,
  pathOf,
  rowAt,
  rowCount,
  toggleRow,
  visibleRange,
  type Row,
  type Tree,
} from '../viewer/tree'

const SAMPLE = {
  name: 'demo',
  version: 1,
  nested: { a: true, b: [10, 20, 30] },
  list: ['x', 'y'],
  empty: {},
}

const rowsOf = (tree: Tree): Row[] => Array.from({ length: rowCount(tree) }, (_, i) => rowAt(tree, i))
const paths = (tree: Tree): string[] => rowsOf(tree).map((row) => formatPath(pathOf(row)))
const toggle = (tree: Tree, path: string): void => {
  toggleRow(tree, rowAt(tree, paths(tree).indexOf(path)))
}

describe('rows', () => {
  it('shows only the root of a new tree, with its child count', () => {
    const rows = rowsOf(createTree(SAMPLE))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: null, kind: 'object', count: 5, depth: 0, expanded: false })
  })

  it('knows the kind and value of every row', () => {
    const tree = createTree({ a: [null, { b: 1 }], text: 'x', yes: true, none: [] })
    expandAll(tree)
    expect(rowsOf(tree).map((r) => [r.depth, r.key, r.kind, r.count])).toEqual([
      [0, null, 'object', 4],
      [1, 'a', 'array', 2],
      [2, 0, 'null', 0],
      [2, 1, 'object', 1],
      [3, 'b', 'number', 0],
      [1, 'text', 'string', 0],
      [1, 'yes', 'boolean', 0],
      [1, 'none', 'array', 0],
    ])
  })

  it('shows a document that is a single value as one row', () => {
    const tree = createTree('only')
    expandAll(tree)
    expect(rowsOf(tree)).toMatchObject([{ kind: 'string', value: 'only', key: null }])
  })
})

describe('opening and closing', () => {
  it('opens one container at a time', () => {
    const tree = createTree(SAMPLE)
    toggle(tree, '$')
    expect(paths(tree)).toEqual(['$', 'name', 'version', 'nested', 'list', 'empty'])
    toggle(tree, 'list')
    toggle(tree, 'nested')
    expect(paths(tree)).toEqual(['$', 'name', 'version', 'nested', 'nested.a', 'nested.b', 'list', 'list[0]', 'list[1]', 'empty'])
  })

  it('remembers what was open inside a container that is closed and opened again', () => {
    const tree = createTree(SAMPLE)
    toggle(tree, '$')
    toggle(tree, 'nested')
    toggle(tree, 'nested.b')
    const before = paths(tree)
    toggle(tree, 'nested')
    expect(paths(tree)).toEqual(['$', 'name', 'version', 'nested', 'list', 'empty'])
    toggle(tree, 'nested')
    expect(paths(tree)).toEqual(before)
  })

  it('opens and closes everything', () => {
    const tree = createTree(SAMPLE)
    expandAll(tree)
    expect(rowCount(tree)).toBe(13)
    collapseAll(tree)
    expect(rowCount(tree)).toBe(1)
    toggle(tree, '$')
    expect(rowCount(tree)).toBe(6)
  })

  it('leaves a tree with too many containers as it is', () => {
    const tree = createTree([[1], [2], [3]])
    expect(expandAll(tree, 3)).toBe(false)
    expect(rowCount(tree)).toBe(1)
    expect(expandAll(tree, 4)).toBe(true)
    expect(rowCount(tree)).toBe(7)
  })

  it('finds the same rows as walking the whole document, whatever is open', () => {
    let seed = 1
    const random = (n: number): number => {
      seed = (seed * 48271) % 2147483647
      return seed % n
    }
    const make = (depth: number): unknown => {
      const size = random(5)
      if (depth === 0 || size === 0) return random(2) ? random(100) : {}
      const items = Array.from({ length: size }, () => make(depth - 1))
      return random(2) ? items : Object.fromEntries(items.map((item, i) => [`k${i}`, item]))
    }
    for (let round = 0; round < 60; round++) {
      const value = [make(4), make(4), make(4)]
      const tree = createTree(value)
      const open = new Set<string>()
      const walk = (item: unknown, path: (string | number)[], out: string[]): string[] => {
        const key = formatPath(path)
        out.push(key)
        if (!open.has(key)) return out
        for (const [k, v] of Object.entries(item as object)) walk(v, [...path, Array.isArray(item) ? Number(k) : k], out)
        return out
      }
      if (round % 3 === 0) {
        expandAll(tree)
        for (const row of rowsOf(tree)) if (row.count > 0) open.add(formatPath(pathOf(row)))
      }
      for (let i = 0; i < 25; i++) {
        const row = rowAt(tree, random(rowCount(tree)))
        if (row.count > 0) {
          const key = formatPath(pathOf(row))
          expect(row.expanded).toBe(open.has(key))
          if (!open.delete(key)) open.add(key)
          toggleRow(tree, row)
        }
        expect(paths(tree)).toEqual(walk(value, [], []))
      }
    }
  })

  // A recursive walk overflows the stack here: the page stayed blank under the toolbar.
  it('opens a document nested 100,000 levels deep', () => {
    const tree = createTree(JSON.parse(`${'['.repeat(100_000)}1${']'.repeat(100_000)}`))
    expandAll(tree)
    expect(rowCount(tree)).toBe(100_001)
    expect(rowAt(tree, 100_000)).toMatchObject({ value: 1, depth: 100_000 })
    expect(pathOf(rowAt(tree, 100_000))).toHaveLength(100_000)
  })
})

describe('the view', () => {
  const rows = (view: { element: HTMLElement }): HTMLElement[] => [...view.element.querySelectorAll<HTMLElement>('.tree-row')]
  const texts = (view: { element: HTMLElement }): string[] => rows(view).map((row) => row.textContent!.replace(/[▾▸⧉]/g, ''))
  const scrollTo = (view: { element: HTMLElement }, top: number): void => {
    view.element.scrollTop = top
    view.element.dispatchEvent(new Event('scroll'))
  }
  const press = (view: { element: HTMLElement }, key: string): void => {
    view.element.dispatchEvent(new KeyboardEvent('keydown', { key }))
  }

  afterEach(() => {
    document.body.replaceChildren()
  })

  it('opens small documents completely and large ones at the first level', () => {
    expect(texts(createTreeView(SAMPLE))).toHaveLength(13)
    const large = Array.from({ length: 501 }, (_, i) => [i])
    expect(texts(createTreeView(large))[1]).toBe('0: […]1 item')
  })

  it('keeps the rows that stay in the window, in order', () => {
    const view = createTreeView(Array.from({ length: 1000 }, (_, i) => i))
    scrollTo(view, 220)
    const before = rows(view)
    scrollTo(view, 264)
    const after = rows(view)
    expect(after[0]).toBe(before[2])
    scrollTo(view, 220)
    expect(texts(view)).toEqual(before.map((row) => row.textContent!.replace(/[▾▸⧉]/g, '')))
  })

  it('moves the focus with the keyboard and opens the focused row', () => {
    const view = createTreeView(Array.from({ length: 501 }, (_, i) => [i]))
    const focused = (): (string | null)[] => rows(view).filter((row) => row.classList.contains('is-focused')).map((row) => row.textContent)
    press(view, 'ArrowDown')
    press(view, 'ArrowDown')
    press(view, 'ArrowDown')
    expect(focused()).toEqual(['▸1: […]1 item⧉'])
    press(view, 'ArrowRight')
    expect(focused()).toEqual(['▾1: [⧉'])
    expect(texts(view)[3]).toBe('0: 1')
  })

  // Browsers cut an element off at 33.5 million px (Chrome) or 17.9 million (Firefox): 813,000 rows.
  it('reaches the last row of a list that is higher than an element can be', () => {
    const view = createTreeView(Array.from({ length: 5_000_000 }, (_, i) => i))
    const height = Number.parseFloat(view.element.querySelector<HTMLElement>('.tree-spacer')!.style.height)
    expect(height).toBeLessThan(17_800_000)
    scrollTo(view, height - 600)
    expect(texts(view).at(-1)).toBe('4999999: 4999999')
  })
})

describe('visibleRange', () => {
  it('windows around the scroll position with overscan', () => {
    const r = visibleRange(0, 100, 20, 1000, 2)
    expect(r.start).toBe(0)
    expect(r.end).toBe(7) // ceil(100/20)=5 + overscan 2
  })

  it('clamps to bounds', () => {
    expect(visibleRange(0, 100, 20, 0)).toEqual({ start: 0, end: 0 })
    const r = visibleRange(19_980, 100, 20, 1000, 2)
    expect(r.end).toBe(1000)
    expect(r.start).toBeLessThan(1000)
  })

  it('only materializes a viewport-sized window for a huge tree', () => {
    const r = visibleRange(5000, 400, 20, 100_000, 4)
    expect(r.end - r.start).toBeLessThanOrEqual(20 + 8) // viewport rows + 2*overscan
  })
})
