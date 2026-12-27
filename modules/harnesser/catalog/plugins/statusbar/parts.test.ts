import { expect, test } from "bun:test"
import {
  callTps,
  cells,
  clock,
  contextFill,
  dateTime,
  goMeters,
  gitFiles,
  heat,
  loadedModels,
  llamaCounters,
  parseGitStatus,
  recentCallTps,
  recentTps,
  resolveModel,
  segments,
  short,
  since,
  tokenBrief,
  turnBrief,
  turnCache,
  turnCost,
  turnTps,
} from "./parts"

test("loadedModels", () => {
  const body = { data: [{ id: "qwen35", status: { value: "unloaded" } }, { id: "qwen35-9b", status: { value: "loaded" } }, { id: "qwen36", status: { value: "loading" } }] }
  expect(loadedModels(body)).toEqual(["qwen35-9b", "qwen36"])
  expect(loadedModels({})).toEqual([])
  expect(loadedModels(null)).toEqual([])
})

test("llamaCounters: raw counters, scientific notation", () => {
  const text = ["llamacpp:tokens_predicted_total 1200", "llamacpp:tokens_predicted_seconds_total 60"].join("\n")
  expect(llamaCounters(text)).toEqual({ tokens: 1200, seconds: 60, prompt: undefined, processing: undefined, deferred: undefined })
  const sci = ["llamacpp:tokens_predicted_total 1.46559e+07", "llamacpp:tokens_predicted_seconds_total 3.3e+05"].join("\n")
  expect(llamaCounters(sci)).toEqual({ tokens: 14655900, seconds: 330000, prompt: undefined, processing: undefined, deferred: undefined })
  expect(llamaCounters("")).toEqual({ tokens: undefined, seconds: undefined, prompt: undefined, processing: undefined, deferred: undefined })
})

test("callTps and recentCallTps: provider speed", () => {
  const call = (first: number, streamed: number, output: number, providerID = "local") => ({
    type: "assistant",
    model: { providerID, id: "m" },
    tokens: { input: 0, reasoning: 0, output, cache: { read: 0, write: 0 } },
    time: { created: 0, firstToken: first, streamed },
  })
  expect(callTps(call(0, 1000, 50))).toBeCloseTo(50)
  expect(callTps({ type: "user" })).toBeUndefined()
  const messages = [call(0, 1000, 100), call(1000, 2000, 200), call(2000, 3000, 900, "other")]
  expect(recentCallTps(messages, "local")).toBeCloseTo(150)
  expect(recentCallTps(messages, "other")).toBeCloseTo(900)
})

test("turnTps and recentTps: output speed per prompt and per model", () => {
  const model = { providerID: "local", id: "m1" }
  const msg = (created: number, first: number, streamed: number, output: number, m = model) => ({
    type: "assistant",
    model: { providerID: m.providerID, id: m.id },
    tokens: { input: 1, reasoning: 0, output, cache: { read: 0, write: 0 } },
    time: { created, firstToken: first, streamed },
  })
  // 100 output over 1 s = 100 tok/s
  const turn = [msg(0, 1000, 2000, 100)]
  expect(turnTps(turn)).toBeCloseTo(100)
  expect(turnTps(turn, { providerID: "other", modelID: "m1" })).toBeUndefined()
  const messages = [
    { type: "user" },
    ...turn,
    { type: "user" },
    msg(3000, 4000, 5000, 200),
    { type: "user" },
    msg(6000, 7000, 9000, 100, { providerID: "other", id: "m2" }),
  ]
  expect(recentTps(messages, { providerID: "local", modelID: "m1" })).toBeCloseTo(150) // (100 + 200) / 2
  expect(recentTps(messages, { providerID: "other", modelID: "m2" })).toBeCloseTo(50)
})

test("turnCost and turnCache: latest prompt only", () => {
  const tokens = (input: number, reasoning: number, output: number, read = 0, write = 0) => ({
    input,
    reasoning,
    output,
    cache: { read, write },
  })
  const messages = [
    { type: "assistant", tokens: tokens(100, 0, 0), cost: 9 },
    { type: "user" },
    { type: "assistant", tokens: tokens(10, 0, 0, 30, 10), cost: 0.1 },
    { type: "assistant", tokens: tokens(20, 0, 0, 30, 0), cost: 0.2 },
  ]
  expect(turnCost(messages)).toBeCloseTo(0.3)
  expect(turnCache(messages)).toBeCloseTo((60 / 100) * 100)
  expect(turnCache([{ type: "user" }])).toBeUndefined()
})

test("segments: proportional, fills exactly", () => {
  expect(segments([1, 1, 1], 14)).toEqual([5, 5, 4])
  expect(segments([10, 0, 0], 14)).toEqual([14, 0, 0])
  expect(segments([0, 0, 0], 14)).toEqual([0, 0, 0])
  expect(segments([], 14)).toEqual([])
})

test("dateTime: full reset date", () => {
  expect(dateTime(new Date(2026, 11, 15, 9, 5).getTime())).toBe("15 Dec 2026 09:05")
  expect(dateTime(0)).toBe("")
})

test("clock: wall-clock reset time", () => {
  const now = new Date(2026, 11, 10, 14, 0, 0).getTime()
  expect(clock(new Date(2026, 11, 10, 18, 30).getTime(), now)).toBe("18:30")
  expect(clock(new Date(2026, 11, 12, 9, 5).getTime(), now)).toBe("12 Dec 09:05")
  expect(clock(0, now)).toBe("")
})

test("since", () => {
  expect([since(1000, 1000), since(1000, 9000), since(1000, 121_000), since(1000, 3_601_000)]).toEqual(["0s", "8s", "2m", "1h"])
})

test("goMeters", () => {
  const m = (percent: number) => ({ percent, limited: false, resetsAt: 0 })
  const show = (info: any) => goMeters(info).map(([l, x]) => `${l}${x?.percent ?? "-"}`)
  expect(show(null)).toEqual(["5h-", "wk-", "mo-"]) // signed out: all three, unknown
  expect(show({ budgets: [] })).toEqual(["5h-", "wk-", "mo-"]) // Console without Go
  expect(show({ go: { rolling: m(40), weekly: m(12), monthly: m(5) } })).toEqual(["5h40", "wk12", "mo5"])
  expect(show({ go: { rolling: m(40) } })).toEqual(["5h40", "wk-", "mo-"]) // missing meters unknown
})

test("cells clamp and fill", () => {
  expect(cells(42)).toEqual(["▰▰▰", "▱▱▱▱▱"])
  expect(cells(150)[0].length).toBe(8)
  expect(cells(-5)[0]).toBe("")
  expect(cells(94)[0].length).toBe(8) // 93.6 prints as 94%, so the bar fills too
})

test("short", () => {
  expect([short(999), short(1234), short(565333), short(2_400_000)]).toEqual(["999", "1.2k", "565k", "2.4M"])
})

test("heat thresholds", () => {
  expect([heat(69), heat(70), heat(90)]).toEqual(["success", "warning", "error"])
})

test("resolveModel: selection wins, history labelled", () => {
  const last = { providerID: "opencode-go", modelID: "old" }
  expect(resolveModel({ providerID: "local", modelID: "new" }, last)).toEqual({ providerID: "local", modelID: "new", lastUsed: false })
  expect(resolveModel(undefined, last)).toEqual({ ...last, lastUsed: true })
  expect(resolveModel(undefined, undefined)).toBeUndefined()
})

test("contextFill: selected model limit", () => {
  expect(contextFill(42_000, 200_000)).toEqual({ used: 42_000, pct: 21 })
  expect(contextFill(42_000, 20_000)?.pct).toBe(100) // clamped
  expect(contextFill(42_000, undefined)).toEqual({ used: 42_000, pct: undefined })
  expect(contextFill(0, 200_000)).toBeUndefined()
  expect(contextFill(undefined, 200_000)).toBeUndefined()
})

test("turnBrief: sums one prompt's assistant messages", () => {
  const tokens = (input: number, reasoning: number, output: number) => ({ input, reasoning, output, cache: { read: 9, write: 9 } })
  const messages = [
    { type: "assistant", tokens: tokens(100, 10, 20) }, // before the prompt: ignored
    { type: "user" },
    { type: "assistant", tokens: tokens(1, 2, 3) },
    { type: "tool" },
    { type: "assistant", tokens: tokens(10, 20, 30) },
  ]
  expect(turnBrief(messages)).toEqual({ input: 11, thinking: 22, output: 33, cacheRead: 18, cacheWrite: 18 })
  expect(turnBrief([...messages, { type: "user" }])).toBeUndefined() // new prompt, no answer yet
  expect(turnBrief([{ type: "assistant", tokens: tokens(5, 0, 0) }])).toEqual({
    input: 5,
    thinking: 0,
    output: 0,
    cacheRead: 9,
    cacheWrite: 9,
  })
  expect(turnBrief([])).toBeUndefined()
})

test("gitFiles: changed, renamed and untracked paths", () => {
  const text = [
    "1 .M N... 100644 100644 100644 abc abc src/a.ts",
    "2 R. N... 100644 100644 100644 abc abc R100 new name.ts\told name.ts",
    "u UU N... 100644 100644 100644 100644 abc abc abc dir/conflict.ts",
    "? notes/inbox.md",
    "# branch.head main",
  ].join("\n")
  expect(gitFiles(text)).toEqual(["src/a.ts", "new name.ts", "dir/conflict.ts", "notes/inbox.md"])
})

test("parseGitStatus: branch, ahead/behind, dirty counts", () => {
  const text = [
    "# branch.oid abc",
    "# branch.head main",
    "# branch.upstream origin/main",
    "# branch.ab +1 -2",
    "1 .M N... 100644 100644 100644 abc abc file.txt",
    "1 A. N... 000000 100644 100644 abc abc added.txt",
    "u UU N... 100644 100644 100644 100644 abc abc abc conflict.txt",
    "? new.txt",
    "? dir/other.txt",
  ].join("\n")
  expect(parseGitStatus(text)).toEqual({ branch: "main", ahead: 1, behind: 2, changed: 3, untracked: 2 })
  expect(parseGitStatus("# branch.head (detached)")).toEqual({ branch: "detached", ahead: 0, behind: 0, changed: 0, untracked: 0 })
  expect(parseGitStatus("fatal: not a git repository")).toBeUndefined()
})
