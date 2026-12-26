import { createHighlighterCore, type GrammarState, type HighlighterCore, type LanguageInput, type ThemedToken } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import githubLight from '@shikijs/themes/github-light'
import githubDark from '@shikijs/themes/github-dark'
import { el } from './dom'

const LINE_TIME_LIMIT_MS = 50

type Rule = NonNullable<typeof githubLight.tokenColors>[number]

const pairs: string[] = []
const pairClass = new Map<string, string>()

function numbered(rule: Rule, i: number): Rule {
  const light = rule.settings.foreground
  const dark = githubDark.tokenColors?.[i]?.settings.foreground
  if (!light || !dark) return rule
  const pair = `${light} ${dark}`
  if (!pairs.includes(pair)) pairs.push(pair)
  const id = `#${(pairs.indexOf(pair) + 1).toString(16).padStart(6, '0')}`
  pairClass.set(id, `t${pairs.indexOf(pair) + 1}`)
  return { ...rule, settings: { foreground: id } }
}

const THEME = 'pairs'
const theme = { ...githubLight, name: THEME, tokenColors: githubLight.tokenColors?.map(numbered) }

/** Rules for the classes that `paint` puts on its spans: one switch of `.dark` on the host changes them all. */
export const TOKEN_CSS = pairs
  .map((pair, i) => {
    const [light, dark] = pair.split(' ')
    return `.t${i + 1} { color: ${light}; } :host(.dark) .t${i + 1} { color: ${dark}; }`
  })
  .join('\n')

export interface Tokenized {
  readonly lines: ThemedToken[][]
  /** What the lines after these depend on. */
  readonly state: GrammarState | undefined
}

/** Tokenizes `text` as the continuation of `state`; without one, as the start of a file. */
export type Tokenize = (text: string, state?: GrammarState) => Tokenized

let highlighterPromise: Promise<HighlighterCore> | null = null

export async function loadTokenizer(lang: string, grammar: LanguageInput): Promise<Tokenize> {
  highlighterPromise ??= createHighlighterCore({ themes: [theme], langs: [], engine: createJavaScriptRegexEngine() })
  const highlighter = await highlighterPromise
  await highlighter.loadLanguage(grammar)
  return (text, grammarState) => {
    const lines = highlighter.codeToTokensBase(text, { lang, theme: THEME, grammarState, tokenizeTimeLimit: LINE_TIME_LIMIT_MS })
    return { lines, state: highlighter.getLastGrammarState(lines) }
  }
}

export function paint(lines: ThemedToken[][]): Node[] {
  const nodes: Node[] = []
  let plain = ''
  const flush = (): void => {
    if (plain) nodes.push(document.createTextNode(plain))
    plain = ''
  }
  lines.forEach((line, i) => {
    if (i > 0) plain += '\n'
    for (const token of line) {
      const className = pairClass.get(token.color?.toLowerCase() ?? '')
      if (!className) {
        plain += token.content
        continue
      }
      flush()
      const span = el('span', className)
      span.textContent = token.content
      nodes.push(span)
    }
  })
  flush()
  return nodes
}
