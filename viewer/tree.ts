// Tree model + virtualized renderer for structured formats.
//
// The pure pieces (createTree / rowAt / toggleRow / visibleRange) are exported
// separately from the DOM renderer so they can be unit-tested without a browser.
// Rows are looked up by number, not kept in a list: only opened containers cost
// memory, and the renderer only materializes the rows inside the scroll viewport
// (plus overscan).

import { el } from './dom'

export type NodeKind = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null'

export type PathSegment = string | number

/** A container that is, or has been, open. */
export class Branch {
  /** Rows shown below its own: 0 while closed. */
  rows = 0
  open = false
  /** Child branches in the order of their index. */
  branches: Branch[] = []
  /** For each of them, how many rows of this branch are above its own row. */
  private starts: number[] = []
  private keys: string[] | null = null

  constructor(
    readonly value: object,
    readonly parent: Branch | null,
    readonly index: number,
    readonly depth: number,
    readonly count = countOf(value),
  ) {}

  measure(): void {
    let rows = 0
    this.starts = this.branches.map((branch) => {
      const start = branch.index + rows
      rows += branch.rows
      return start
    })
    this.rows = this.open ? this.count + rows : 0
  }

  keyAt(index: number): PathSegment {
    if (Array.isArray(this.value)) return index
    this.keys ??= Object.keys(this.value)
    return this.keys[index]!
  }

  valueAt(index: number): unknown {
    return (this.value as Record<PathSegment, unknown>)[this.keyAt(index)]
  }

  /** The child branch in which row `row` of this branch lies, or the last one above it. */
  lastBranchAt(row: number): { branch: Branch; start: number } | null {
    let low = -1
    let high = this.starts.length - 1
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (this.starts[middle]! <= row) low = middle
      else high = middle - 1
    }
    return low < 0 ? null : { branch: this.branches[low]!, start: this.starts[low]! }
  }

  /** The child branch with this index; made when there is none yet. */
  branchAt(index: number): Branch {
    let at = this.branches.findIndex((branch) => branch.index >= index)
    if (at < 0) at = this.branches.length
    const found = this.branches[at]
    if (found?.index === index) return found
    const made = new Branch(this.valueAt(index) as object, this, index, this.depth + 1)
    this.branches.splice(at, 0, made)
    return made
  }
}

export interface Row {
  /** The container the row is in; null for the root. */
  readonly parent: Branch | null
  readonly index: number
  /** Object property or array index; null at the root. */
  readonly key: PathSegment | null
  readonly value: unknown
  readonly kind: NodeKind
  /** Child count; 0 for primitives. */
  readonly count: number
  readonly depth: number
  readonly expanded: boolean
}

export interface Tree {
  readonly value: unknown
  /** The top container; null when there is nothing to open. */
  root: Branch | null
}

export function isContainer(kind: NodeKind): boolean {
  return kind === 'object' || kind === 'array'
}

function kindOf(value: unknown): NodeKind {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (value instanceof Date) return 'string'
  switch (typeof value) {
    case 'object':
      return 'object'
    case 'string':
      return 'string'
    case 'number':
      return 'number'
    case 'boolean':
      return 'boolean'
    default:
      // undefined / function / symbol / bigint — render as their string form.
      return 'string'
  }
}

function countOf(value: unknown): number {
  if (typeof value !== 'object' || value === null) return 0
  return Array.isArray(value) ? value.length : Object.keys(value).length
}

export function createTree(value: unknown): Tree {
  return { value, root: countOf(value) > 0 ? new Branch(value as object, null, 0, 0) : null }
}

export function rowCount(tree: Tree): number {
  return 1 + (tree.root?.rows ?? 0)
}

function rowOf(parent: Branch | null, index: number, value: unknown, expanded: boolean): Row {
  const key = parent ? parent.keyAt(index) : null
  const kind = kindOf(value)
  const shown = kind !== 'string' ? value : value instanceof Date ? value.toISOString() : String(value)
  return { parent, index, key, value: shown, kind, count: countOf(value), depth: parent ? parent.depth + 1 : 0, expanded }
}

/** The row with this number from the top; 0 is the root. */
export function rowAt(tree: Tree, number: number): Row {
  if (number === 0 || !tree.root) return rowOf(null, 0, tree.value, tree.root?.open ?? false)
  let branch = tree.root
  let row = number - 1
  for (;;) {
    const above = branch.lastBranchAt(row)
    if (!above) return rowOf(branch, row, branch.valueAt(row), false)
    const below = row - above.start
    if (below === 0) return rowOf(branch, above.branch.index, above.branch.value, above.branch.open)
    if (below > above.branch.rows) {
      const index = above.branch.index + below - above.branch.rows
      return rowOf(branch, index, branch.valueAt(index), false)
    }
    branch = above.branch
    row = below - 1
  }
}

export function toggleRow(tree: Tree, row: Row): void {
  const branch = row.parent ? row.parent.branchAt(row.index) : tree.root
  if (!branch) return
  branch.open = !branch.open
  for (let up: Branch | null = branch; up; up = up.parent) up.measure()
}

export function collapseAll(tree: Tree): void {
  if (tree.root) tree.root = new Branch(tree.root.value, null, 0, 0)
}

/** Opens every container, unless there are more than `limit`: then nothing changes and the answer is false. */
export function expandAll(tree: Tree, limit = Infinity): boolean {
  if (!tree.root) return true
  const all = [new Branch(tree.root.value, null, 0, 0)]
  for (const branch of all) {
    const values: unknown[] = Array.isArray(branch.value) ? branch.value : Object.values(branch.value)
    values.forEach((value, index) => {
      const count = countOf(value)
      if (count > 0) branch.branches.push(new Branch(value as object, branch, index, branch.depth + 1, count))
    })
    for (const child of branch.branches) all.push(child)
    if (all.length > limit) return false
  }
  for (let i = all.length - 1; i >= 0; i--) {
    all[i]!.open = true
    all[i]!.measure()
  }
  tree.root = all[0]!
  return true
}

export function pathOf(row: Row): PathSegment[] {
  if (!row.parent) return []
  const path = [row.key!]
  for (let branch = row.parent; branch.parent; branch = branch.parent) path.push(branch.parent.keyAt(branch.index))
  return path.reverse()
}

/** JS-accessor representation of a node path, e.g. `nested.b[0]` (for copy-path). */
export function formatPath(path: readonly PathSegment[]): string {
  let out = ''
  for (const seg of path) {
    if (typeof seg === 'number') out += `[${seg}]`
    else if (/^[A-Za-z_$][\w$]*$/.test(seg)) out += out ? `.${seg}` : seg
    else out += `[${JSON.stringify(seg)}]`
  }
  return out || '$'
}

export interface VisibleRange {
  start: number
  end: number
}

/**
 * Index range of rows to materialize for a scroll position. `end` is exclusive.
 * Clamped to [0, total].
 */
export function visibleRange(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  total: number,
  overscan = 4,
): VisibleRange {
  if (total === 0 || rowHeight <= 0) return { start: 0, end: 0 }
  const first = Math.floor(scrollTop / rowHeight)
  const visibleCount = Math.ceil(viewportHeight / rowHeight)
  const start = Math.max(0, first - overscan)
  const end = Math.min(total, first + visibleCount + overscan)
  return { start, end }
}

// --- Virtualized DOM renderer -------------------------------------------------

const ROW_HEIGHT = 22
const INDENT = 14
const OVERSCAN = 6
const OPEN_AT_FIRST = 500
const MAX_HEIGHT = 15_000_000
const URL_RE = /^https?:\/\/\S+$/

export interface TreeViewHandle {
  readonly element: HTMLElement
  expandAll(): void
  collapseAll(): void
  /** To be called when the element is in the page again. */
  shown(): void
}

/**
 * Render a tree into a scroll container, materializing only the rows inside the
 * viewport (plus overscan).
 */
export function createTreeView(value: unknown): TreeViewHandle {
  const tree = createTree(value)
  // Expand-all for modest trees, root-only for large ones.
  if (!expandAll(tree, OPEN_AT_FIRST)) toggleRow(tree, rowAt(tree, 0))
  let total = 0
  const drawn = new Map<number, HTMLElement>()
  let focusedIndex = -1

  const scroller = el('div', 'tree-scroller')
  scroller.tabIndex = 0
  const spacer = el('div', 'tree-spacer')
  const viewport = el('div', 'tree-viewport')
  spacer.append(viewport)
  scroller.append(spacer)
  scroller.addEventListener('scroll', renderWindow, { passive: true })

  function rebuild(): void {
    total = rowCount(tree)
    spacer.style.height = `${Math.min(total * ROW_HEIGHT, MAX_HEIGHT)}px`
    drawn.clear()
    viewport.replaceChildren()
    renderWindow()
  }

  /** Pixels of the full list per pixel of scrolling: 1 unless the list is higher than an element can be. */
  function scale(height: number): number {
    return total * ROW_HEIGHT <= MAX_HEIGHT ? 1 : (total * ROW_HEIGHT - height) / (MAX_HEIGHT - height)
  }

  function renderWindow(): void {
    const height = scroller.clientHeight || 600
    const top = scroller.scrollTop * scale(height)
    const { start, end } = visibleRange(top, height, ROW_HEIGHT, total, OVERSCAN)
    viewport.style.transform = `translateY(${start * ROW_HEIGHT - top + scroller.scrollTop}px)`
    for (const [index, row] of drawn) {
      if (index >= start && index < end) continue
      row.remove()
      drawn.delete(index)
    }
    let next: HTMLElement | null = null
    for (let index = end - 1; index >= start; index--) {
      let row = drawn.get(index)
      if (!row) {
        row = renderRow(rowAt(tree, index), index)
        viewport.insertBefore(row, next)
        drawn.set(index, row)
      }
      row.classList.toggle('is-focused', index === focusedIndex)
      next = row
    }
  }

  function scrollToFocused(): void {
    const height = scroller.clientHeight || 600
    const factor = scale(height)
    const top = focusedIndex * ROW_HEIGHT
    if (top < scroller.scrollTop * factor) {
      scroller.scrollTop = top / factor
    } else if (top + ROW_HEIGHT > scroller.scrollTop * factor + height) {
      scroller.scrollTop = (top + ROW_HEIGHT - height) / factor
    }
    renderWindow() // update focus indicator even when no scroll occurs
  }

  function toggle(row: Row): void {
    toggleRow(tree, row)
    rebuild()
  }

  function renderRow(row: Row, rowIndex: number): HTMLElement {
    const div = el('div', 'tree-row')
    div.style.paddingLeft = `${8 + row.depth * INDENT}px`

    const twisty = el('span', 'tree-twisty')
    if (row.count > 0) {
      twisty.textContent = row.expanded ? '▾' : '▸'
      div.classList.add('is-container')
    }
    div.addEventListener('click', (event) => {
      focusedIndex = rowIndex
      scroller.focus({ preventScroll: true })
      if (row.count > 0 && !(event.target as HTMLElement).closest('.tree-copy')) {
        toggle(row) // calls rebuild() → renderWindow()
      } else {
        renderWindow()
      }
    })
    div.append(twisty)

    if (row.key !== null) {
      const isIndex = typeof row.key === 'number'
      const keyEl = el('span', isIndex ? 'tree-index' : 'tok-key')
      keyEl.textContent = String(row.key)
      div.append(keyEl, text('tree-sep', ': '))
    }

    if (isContainer(row.kind)) appendSummary(div, row)
    else div.append(renderValue(row))

    const copy = el('button', 'tree-copy')
    copy.textContent = '⧉'
    copy.title = 'Copy path'
    copy.addEventListener('click', () => {
      void navigator.clipboard.writeText(formatPath(pathOf(row)))
    })
    div.append(copy)
    return div
  }

  scroller.addEventListener('keydown', (e) => {
    // Activate first row on first key press if nothing is focused.
    if (focusedIndex < 0 || focusedIndex >= total) {
      focusedIndex = 0
      scrollToFocused()
      return
    }
    const row = rowAt(tree, focusedIndex)
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (focusedIndex < total - 1) { focusedIndex++; scrollToFocused() }
        break
      case 'ArrowUp':
        e.preventDefault()
        if (focusedIndex > 0) { focusedIndex--; scrollToFocused() }
        break
      case 'ArrowRight':
        if (row.count > 0 && !row.expanded) toggle(row)
        break
      case 'ArrowLeft':
        if (row.expanded) toggle(row)
        break
      case 'Enter':
        void navigator.clipboard.writeText(formatPath(pathOf(row)))
        break
    }
  })

  rebuild()
  return {
    element: scroller,
    expandAll() {
      expandAll(tree)
      focusedIndex = -1
      rebuild()
    },
    collapseAll() {
      collapseAll(tree)
      focusedIndex = -1
      rebuild()
    },
    shown: renderWindow,
  }
}

function appendSummary(div: HTMLElement, row: Row): void {
  const open = row.kind === 'array' ? '[' : '{'
  const close = row.kind === 'array' ? ']' : '}'
  if (row.expanded || row.count === 0) {
    div.append(text('tree-bracket', row.count === 0 ? `${open}${close}` : open))
    return
  }
  div.append(text('tree-bracket', `${open}…${close}`))
  const label = row.kind === 'array'
    ? `${row.count} ${row.count === 1 ? 'item' : 'items'}`
    : `${row.count} ${row.count === 1 ? 'key' : 'keys'}`
  div.append(text('tree-count', label))
}

function renderValue(node: Row): HTMLElement {
  if (node.kind === 'string' && typeof node.value === 'string' && URL_RE.test(node.value)) {
    const link = el('a', 'tok-string')
    link.href = node.value
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.textContent = JSON.stringify(node.value)
    return link
  }
  switch (node.kind) {
    case 'string':
      return text('tok-string', JSON.stringify(node.value))
    case 'number':
      return text('tok-number', String(node.value))
    case 'boolean':
      return text('tok-boolean', String(node.value))
    default:
      return text('tok-null', 'null')
  }
}

function text(className: string, content: string): HTMLElement {
  const node = el('span', className)
  node.textContent = content
  return node
}
