// Pure helpers for the status bar (tui.tsx), kept apart so bun can test them.

export const WIDTH = 8 // cells in a bar

/** Filled and empty cells for a percentage, clamped to 0-100 and rounded first so the bar matches the printed percent. */
export function cells(pct: number): [string, string] {
  const value = Math.round(Math.max(0, Math.min(100, pct)))
  const full = Math.round((value / 100) * WIDTH)
  return ["▰".repeat(full), "▱".repeat(WIDTH - full)]
}

/** 1234 -> 1.2k, 565333 -> 565k, 2400000 -> 2.4M. */
export function short(n: number): string {
  for (const [unit, size] of [["M", 1e6], ["k", 1e3]] as const)
    if (n >= size) return n / size < 10 ? `${(n / size).toFixed(1)}${unit}` : `${Math.round(n / size)}${unit}`
  return String(n)
}

/** green below 70%, yellow from 70%, red from 90%. */
export const heat = (pct: number) => (pct >= 90 ? "error" : pct >= 70 ? "warning" : "success")

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Full wall-clock reset: "15 Dec 2026 09:00". */
export function dateTime(resetsAt: number): string {
  if (!resetsAt) return ""
  const at = new Date(resetsAt)
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()} ${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`
}

/** When a window resets, as a wall-clock time: "18:30", or "10 Dec 18:30" when not today. */
export function clock(resetsAt: number, nowMs: number): string {
  if (!resetsAt) return ""
  const at = new Date(resetsAt)
  const now = new Date(nowMs)
  const time = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`
  if (at.toDateString() === now.toDateString()) return time
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${time}`
}

/** How long ago a timestamp was, for the freshness line: "8s", "2m", "1h". */
export function since(at: number, nowMs: number): string {
  const seconds = Math.max(0, Math.floor((nowMs - at) / 1000))
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  return `${Math.floor(seconds / 3600)}h`
}

/** OpenCode Go's three meters (usage limits -> go), always in display order; undefined where unknown. */
export type Meter = { percent: number; limited: boolean; resetsAt: number }
export function goMeters(info: any): [label: string, meter: Meter | undefined][] {
  const go = info?.go
  const ok = (m: any) => (typeof m?.percent === "number" ? (m as Meter) : undefined)
  return [["5h", ok(go?.rolling)], ["wk", ok(go?.weekly)], ["mo", ok(go?.monthly)]]
}

/** Ids of the models the llama.cpp router has loaded or is loading (its /models answer). */
export function loadedModels(body: any): string[] {
  const data = Array.isArray(body?.data) ? body.data : []
  return data
    .filter((m: any) => ["loaded", "loading"].includes(m?.status?.value) && typeof m?.id === "string")
    .map((m: any) => m.id)
}

export type ModelSelection = { providerID: string; modelID: string; variant?: string }

/** The prompt's selection wins. The last used model only labels history, so a swap never reads as current. */
export function resolveModel(
  selection: ModelSelection | undefined,
  lastUsed: ModelSelection | undefined,
): (ModelSelection & { lastUsed: boolean }) | undefined {
  if (selection) return { ...selection, lastUsed: false }
  if (lastUsed) return { ...lastUsed, lastUsed: true }
}

/** Context fill: last turn's tokens over the selected model's limit; a bare count when the limit is unknown. */
export function contextFill(
  tokens: number | undefined,
  limit: number | undefined,
): { used: number; pct: number | undefined } | undefined {
  if (!tokens || tokens <= 0) return
  if (!limit || limit <= 0) return { used: tokens, pct: undefined }
  return { used: tokens, pct: Math.min(100, (tokens / limit) * 100) }
}

/** Split `width` cells across values by proportion, largest remainder winning ties. */
export function segments(values: number[], width: number): number[] {
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0)
  const out = values.map(() => 0)
  if (total <= 0 || width <= 0) return out
  const raw = values.map((value) => (Math.max(0, value) / total) * width)
  for (let i = 0; i < raw.length; i++) out[i] = Math.floor(raw[i]!)
  let left = width - out.reduce((sum, value) => sum + value, 0)
  const order = raw.map((value, i) => ({ i, frac: value - Math.floor(value) })).sort((a, b) => b.frac - a.frac)
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length]!.i]!++
  return out
}
/** Input, thinking (reasoning), output and cache tokens as the rail shows them. */
export type Brief = { input: number; thinking: number; output: number; cacheRead: number; cacheWrite: number }
export function tokenBrief(tokens: any): Brief | undefined {
  if (!tokens) return
  return {
    input: tokens.input ?? 0,
    thinking: tokens.reasoning ?? 0,
    output: tokens.output ?? 0,
    cacheRead: tokens.cache?.read ?? 0,
    cacheWrite: tokens.cache?.write ?? 0,
  }
}

/** The assistant messages after the latest user message: one prompt's turn. */
const turnMessages = (messages: any[]) => {
  const prompt = messages.findLastIndex((m) => m.type === "user")
  return prompt >= 0 ? messages.slice(prompt + 1) : messages
}

/** One prompt's turn: the assistant messages after the latest user message, summed. */
export function turnBrief(messages: any[]): Brief | undefined {
  const assistants = turnMessages(messages).filter((m) => m.type === "assistant" && m.tokens)
  if (!assistants.length) return
  return assistants.reduce<Brief>(
    (sum, m) => {
      const t = tokenBrief(m.tokens)!
      return {
        input: sum.input + t.input,
        thinking: sum.thinking + t.thinking,
        output: sum.output + t.output,
        cacheRead: sum.cacheRead + t.cacheRead,
        cacheWrite: sum.cacheWrite + t.cacheWrite,
      }
    },
    { input: 0, thinking: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  )
}

/** Output tokens per second for one assistant message. */
export function callTps(m: any): number | undefined {
  if (m?.type !== "assistant" || !m.tokens || !m.time) return
  const start = m.time.firstToken ?? m.time.created
  const end = m.time.streamed ?? m.time.completed
  if (typeof start !== "number" || typeof end !== "number" || end <= start) return
  const output = m.tokens.output ?? 0
  return output > 0 ? (output / (end - start)) * 1000 : undefined
}

/** Mean tok/s over the last `window` calls of one provider. */
export function recentCallTps(messages: any[], providerID: string, window = 5): number | undefined {
  const samples = messages
    .filter((m) => m.type === "assistant" && m.model?.providerID === providerID)
    .map(callTps)
    .filter((value): value is number => value !== undefined)
    .slice(-window)
  if (!samples.length) return
  return samples.reduce((sum, value) => sum + value, 0) / samples.length
}

/** Output tokens per second for one turn, optionally only calls of one model. */
export function turnTps(messages: any[], model?: { providerID: string; modelID: string }): number | undefined {
  let output = 0
  let span = 0
  for (const m of turnMessages(messages)) {
    if (m.type !== "assistant" || !m.tokens || !m.time) continue
    if (model && (m.model?.providerID !== model.providerID || m.model?.id !== model.modelID)) continue
    const start = m.time.firstToken ?? m.time.created
    const end = m.time.streamed ?? m.time.completed
    if (typeof start !== "number" || typeof end !== "number" || end <= start) continue
    output += m.tokens.output ?? 0
    span += end - start
  }
  return span > 0 && output > 0 ? (output / span) * 1000 : undefined
}

/** Mean tok/s over the last `window` prompts of one model; switching models starts a fresh average. */
export function recentTps(
  messages: any[],
  model: { providerID: string; modelID: string },
  window = 5,
): number | undefined {
  const turns: any[][] = []
  let current: any[] = []
  for (const m of messages) {
    if (m.type === "user") {
      if (current.length) turns.push(current)
      current = []
      continue
    }
    current.push(m)
  }
  if (current.length) turns.push(current)
  const samples = turns.map((turn) => turnTps(turn, model)).filter((value): value is number => value !== undefined)
  if (!samples.length) return
  const recent = samples.slice(-window)
  return recent.reduce((sum, value) => sum + value, 0) / recent.length
}

/** What the latest prompt's turn cost, from its assistant messages. */
export function turnCost(messages: any[]): number {
  return turnMessages(messages)
    .filter((m) => m.type === "assistant")
    .reduce((sum, m) => sum + (typeof m.cost === "number" ? m.cost : 0), 0)
}

/** Fraction of prompt tokens that came from cache during the latest prompt, 0-100. */
export function turnCache(messages: any[]): number | undefined {
  const assistants = turnMessages(messages).filter((m) => m.type === "assistant" && m.tokens)
  if (!assistants.length) return
  let read = 0
  let prompt = 0
  for (const m of assistants) {
    read += m.tokens.cache?.read ?? 0
    prompt += (m.tokens.input ?? 0) + (m.tokens.cache?.read ?? 0) + (m.tokens.cache?.write ?? 0)
  }
  return prompt > 0 ? (read / prompt) * 100 : undefined
}


/** llama.cpp's Prometheus generation counters (scientific notation included). */
export function llamaCounters(text: string): {
  tokens?: number
  seconds?: number
  prompt?: number
  processing?: number
  deferred?: number
} {
  const value = (name: string) => {
    const match = new RegExp(`^${name}\\s+([0-9.eE+-]+)`, "m").exec(text)
    return match ? Number(match[1]) : undefined
  }
  return {
    tokens: value("llamacpp:tokens_predicted_total"),
    seconds: value("llamacpp:tokens_predicted_seconds_total"),
    prompt: value("llamacpp:prompt_tokens_total"),
    processing: value("llamacpp:requests_processing"),
    deferred: value("llamacpp:requests_deferred"),
  }
}

/** Files `git status --porcelain=v2` reports as changed, renamed or untracked. */
export function gitFiles(text: string): string[] {
  const out: string[] = []
  for (const line of text.split("\n")) {
    let at = -1
    if (line.startsWith("? ")) out.push(line.slice(2))
    else if (line.startsWith("1 ")) at = 8
    else if (line.startsWith("2 ")) at = 9
    else if (line.startsWith("u ")) at = 10
    if (at < 0) continue
    const path = line.split(" ").slice(at).join(" ").split("\t")[0]!
    out.push(path.startsWith('"') ? path.slice(1, -1) : path)
  }
  return out
}

/** Branch, ahead/behind and dirty counts from `git status --porcelain=v2 --branch`. */
export type GitStatus = { branch: string; ahead: number; behind: number; changed: number; untracked: number }
export function parseGitStatus(text: string): GitStatus | undefined {
  let branch = ""
  let ahead = 0
  let behind = 0
  let changed = 0
  let untracked = 0
  let repo = false
  for (const line of text.split("\n")) {
    if (line.startsWith("# branch.head ")) {
      repo = true
      branch = line.slice(14).trim()
    } else if (line.startsWith("# branch.ab ")) {
      const match = /\+(\d+) -(\d+)/.exec(line)
      if (match) {
        ahead = Number(match[1])
        behind = Number(match[2])
      }
    } else if (/^[12u] /.test(line)) changed++
    else if (line.startsWith("? ")) untracked++
  }
  if (!repo) return
  return { branch: branch === "(detached)" ? "detached" : branch, ahead, behind, changed, untracked }
}

