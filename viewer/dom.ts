const XHTML = 'http://www.w3.org/1999/xhtml'

/** `document.createElement` makes elements without a style or a click in an XML document. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElementNS(XHTML, tag) as HTMLElementTagNameMap[K]
  if (className) node.className = className
  return node
}
