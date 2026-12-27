/** @jsxImportSource @opentui/solid */
// OpenCode's status bar, in OpenCode's own colours (theme tokens, "·"
// separators).
//
// The full picture is a vertical rail in the session sidebar, one labelled
// section per subject:
//
//   SESSION
//     ~/projects/llm
//     ⎇ main · 2±
//     py .venv
//   MODEL  Bonsai 2.5 Q2_0
//     local · think
//     ctx   ▰▰▱▱▱▱▱▱ 21% 42k/200k
//     last  ▰▰▰▰▰▰▰▰▰▰▰▱▱▱ 16k
//           in 12k · think 3k · out 1k
//           prefill 40k · kv 40k/2k
//     total ▰▰▰▰▰▰▰▰▰▰▱▱▱▱ 8.1M
//           in 7.4M · think 306k · out 391k
//           prefill 514M · kv 514M/3.6M
//     cost  last $0.12 · 93% cache
//     tps   last 18.4 tok/s · avg 16.2
//   LOCAL  ● up  ● idle · Bonsai 2.5 Q2_0
//     slot  ▰▱▱▱▱▱▱▱ 8% 3.2k
//     tps   last 34.2 tok/s · avg 31.8
//     ram   14.2/31.2 GB
//     vram  7.3/8.0 GB
//   USAGE · OPENCODE GO
//     5h    ▰▰▱▱▱▱▱▱ 24% 18:30
//     ...
//
// SESSION is the active session's location, git branch with ahead/behind and
// dirty counts (fresh every 10 s), and the Python environment the TUI process
// runs in.
//
// Token rows: `last` sums every model call after the latest user prompt, so it
// names the turn that prompt started and stays there until the next prompt;
// `total` is the whole session. Bars count input/thinking/output; cache R/W is
// printed separately because cache reads repeat the same prompt every call.
// MODEL always shows the nested in/think/out, prefill and KV rows, with a blank
// line between the last and total groups. TPS is output tokens over generation
// time for the latest prompt; `avg` is the mean of the last five prompts of the
// selected model, so a model switch starts fresh.
//
// Commands: `/edit-last` opens the newest file this session changed (message
// snapshots + dirty git files, by mtime) in $VISUAL/$EDITOR; `/edit-changed`
// lists them, ctrl+t picks, ctrl+enter opens the picked set. GUI editors get
// --wait so the TUI stays suspended until their window closes.
//
// Everywhere else a single compact line follows the prompt and sits on the
// home footer: `Bonsai 2.5 · ctx 21% · 5h 24%`.
//
// The prompt's selection is the only source of the active model; the model a
// session last used is only a fallback, labelled "(last used)". Context is the
// last turn's tokens over the *selected* model's limit, so a model swap
// recomputes it instead of showing the previous model's numbers. Usage limits
// refresh after every turn and every 10 s while a surface is mounted; the rail
// prints how old they are, and marks them stale after a minute.
//
// The local model's context is the fullest slot of the loaded model(s) from
// llama.cpp's /slots?model=... (n_prompt_tokens over n_ctx), which also counts
// work other clients handed it. No slot data, it falls back to this session's
// last local turn over the model's context limit. ● is llama.cpp's /health (up,
// loading, offline) and the model the router has loaded (its /models, with the
// key from local-llm.key).
import { Plugin } from "@opencode/plugin/tui"
import { createMemo, For, Show } from "solid-js"
import { execFile, spawn } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import { homedir, freemem, totalmem } from "node:os"
import { join, relative } from "node:path"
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
  WIDTH,
  type GitStatus,
} from "./parts"

const LLAMA_URL = "http://127.0.0.1:8080/health" // the desktop's llama.cpp; /health needs no key
const KEY_FILE = `${homedir()}/.config/harnesser/local-llm.key` // harnesser key, 0600
const REFRESH_MS = 10_000
const STALE_MS = 60_000

type Location = { directory?: string; workspaceID?: string } | undefined

const gitStatus = (dir: string) =>
  new Promise<GitStatus | undefined>((resolve) => {
    execFile("git", ["-C", dir, "status", "--porcelain=v2", "--branch"], { timeout: 3000, maxBuffer: 1 << 20 }, (error, stdout) => {
      resolve(error ? undefined : parseGitStatus(stdout))
    })
  })

const gpuMemory = () =>
  new Promise<string | undefined>((resolve) => {
    execFile(
      "nvidia-smi",
      ["--query-gpu=memory.used,memory.total", "--format=csv,noheader,nounits"],
      { timeout: 2000 },
      (error, stdout) => {
        if (error) return resolve(undefined)
        const [used, total] = stdout.trim().split(",").map(Number)
        if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return resolve(undefined)
        resolve(`${(used / 1024).toFixed(1)}/${(total / 1024).toFixed(1)} GB`)
      },
    )
  })

const pythonEnv = () => {
  const venv = process.env.VIRTUAL_ENV
  const conda = process.env.CONDA_DEFAULT_ENV
  if (venv) return venv.split("/").filter(Boolean).at(-1)
  if (conda) return conda
}

export default Plugin.define({
  id: "panos.statusbar",
  setup(context) {
    const t = context.theme.text // feedback tokens are {base, muted} pairs
    const [live, setLive] = context.storage.memory("live.v2", {
      initial: {
        llama: "off",
        tick: 0,
        loaded: "",
        ctx: undefined as { used: number; limit: number } | undefined,
        usageAt: 0,
        usageLoc: "",
        git: undefined as GitStatus | undefined,
        gitDir: "",
        env: "",
        pyv: "",
        tps: 0,
        slotTps: 0,
        tpsSamples: [] as number[],
        prefillTps: 0,
        metricPrompt: undefined as number | undefined,
        tpsAt: 0,
        metricTokens: undefined as number | undefined,
        metricAt: 0,
        vram: "",
        ram: "",
        busy: false,
        remaining: 0,
        processing: undefined as number | undefined,
        deferred: undefined as number | undefined,
        slotDecoded: 0,
        slotAt: 0,
      },
    })

    let currentLoc: Location
    let gitWanted = false
    let pyv = ""
    execFile("python3", ["--version"], (error, stdout, stderr) => {
      if (!error) pyv = (stdout || stderr).trim().replace(/^Python\s+/, "")
    })

    // One poll at a time: /slots can take 30 s while the router loads a model,
    // and a second overlapping poll used to cancel that load.
    let polling = false
    const poll = async () => {
      if (polling) return
      polling = true
      const next = { llama: "off" as string, loaded: "", ctx: live.ctx, git: live.git, gitDir: live.gitDir, env: live.env, pyv: live.pyv, tps: live.tps, slotTps: live.slotTps, tpsSamples: live.tpsSamples, vram: live.vram, ram: live.ram, busy: live.busy, slotDecoded: live.slotDecoded, slotAt: live.slotAt }
      let ctx: { used: number; limit: number } | undefined
      let decoded = 0
      let busy = false
      let remaining = 0
      try {
        let llama = "off"
        try {
          const res = await fetch(LLAMA_URL, { signal: AbortSignal.timeout(500) })
          llama = res.ok ? "up" : res.status === 503 ? "loading" : "off"
        } catch {}
        let loaded = ""
        if (llama === "up")
          try {
            const key = readFileSync(KEY_FILE, "utf8").trim()
            const res = await fetch(LLAMA_URL.replace("/health", "/models"), {
              headers: { Authorization: `Bearer ${key}` },
              signal: AbortSignal.timeout(30_000),
            })
            const ids = res.ok ? loadedModels(await res.json()) : []
            loaded = ids.join(",")
            // the fullest slot of the loaded model(s): the router's /slots (n_prompt_tokens over n_ctx)
            for (const id of ids) {
              const slots = await fetch(`${LLAMA_URL.replace("/health", "/")}slots?model=${encodeURIComponent(id)}`, {
                headers: { Authorization: `Bearer ${key}` },
                signal: AbortSignal.timeout(30_000),
              })
              if (!slots.ok) continue
              for (const s of await slots.json()) {
                if (typeof s?.n_prompt_tokens === "number" && typeof s?.n_ctx === "number" && s.n_ctx > 0 && (!ctx || s.n_prompt_tokens > ctx.used))
                  ctx = { used: s.n_prompt_tokens, limit: s.n_ctx }
                const progress = s?.next_token?.[0]?.n_decoded ?? s?.n_prompt_tokens_processed ?? 0
                if (typeof progress === "number") decoded += progress
                if (s?.is_processing === true) busy = true
                const left = s?.next_token?.[0]?.n_remain
                if (typeof left === "number" && left >= 0) remaining += left
              }
            }
          } catch {}
        // Decoded tokens between polls: the router's current local speed.
        const at = Date.now()
        if (live.slotAt && at > live.slotAt && decoded >= live.slotDecoded) {
          const measured = ((decoded - live.slotDecoded) / (at - live.slotAt)) * 1000
          if (measured > 0) {
            next.slotTps = measured
            next.tpsSamples = [...(live.tpsSamples ?? []), measured].slice(-10)
          } else if (!busy) next.slotTps = 0
        }
        const dir = gitWanted ? currentLoc?.directory : undefined
        next.llama = llama
        next.loaded = loaded
        next.ctx = ctx
        next.git = dir ? await gitStatus(dir) : undefined
        next.gitDir = dir ?? ""
        next.env = pythonEnv() ?? ""
        next.pyv = pyv
        next.vram = (await gpuMemory()) ?? live.vram
        const gb = 1024 ** 3
        next.ram = `${((totalmem() - freemem()) / gb).toFixed(1)}/${(totalmem() / gb).toFixed(1)} GB`
        next.busy = busy
        next.remaining = remaining
        next.slotDecoded = decoded
        next.slotAt = at
      } finally {
        polling = false
      }
      const ctxChanged = (next.ctx?.used !== live.ctx?.used) || (next.ctx?.limit !== live.ctx?.limit)
      if (
        next.llama !== live.llama ||
        next.loaded !== live.loaded ||
        ctxChanged ||
        JSON.stringify(next.git) !== JSON.stringify(live.git) ||
        next.gitDir !== live.gitDir ||
        next.env !== live.env ||
        next.pyv !== live.pyv ||
        next.tps !== live.tps ||
        next.vram !== live.vram ||
        next.ram !== live.ram ||
        next.busy !== live.busy ||
        next.remaining !== live.remaining ||
        next.slotTps !== live.slotTps ||
        next.loaded !== live.loaded ||
        next.slotDecoded !== live.slotDecoded ||
        next.slotAt !== live.slotAt ||
        Date.now() - live.tick > REFRESH_MS / 2 // keep the freshness line moving
      )
        setLive((d) => {
          d.llama = next.llama
          d.loaded = next.loaded
          d.ctx = next.ctx
          d.git = next.git
          d.gitDir = next.gitDir
          d.env = next.env
          d.pyv = next.pyv
          d.tps = next.tps
          d.vram = next.vram
          d.ram = next.ram
          d.busy = next.busy
          d.remaining = next.remaining
          d.slotTps = next.loaded === live.loaded ? next.slotTps : 0
          d.tpsSamples = next.loaded === live.loaded ? next.tpsSamples : []
          d.slotDecoded = next.slotDecoded
          d.slotAt = next.slotAt
          d.tick = Date.now()
        })
    }
    // The usage API is on the TUI data context but not in the plugin typings of
    // this release, so it is read defensively.
    const usage = (context.data.location as any).usage

    const locFor = (sessionID?: string): Location =>
      (sessionID ? context.data.session.get(sessionID)?.location : undefined) ?? context.location ?? context.data.location.default()

    const keyOf = (loc: Location) => JSON.stringify([loc?.directory, loc?.workspaceID])
    const refreshing = new Set<string>()
    const refreshUsage = async (loc: Location) => {
      if (!usage) return
      const key = keyOf(loc)
      if (refreshing.has(key)) return
      refreshing.add(key)
      try {
        usage.invalidate(loc)
        await usage.sync(loc)
        setLive((d) => {
          d.usageAt = Date.now()
          d.usageLoc = key
        })
      } catch {
      } finally {
        refreshing.delete(key)
      }
    }

    // VCS and model names are stable per location, so sync each once; a model
    // change only moves the selection, and re-rendering reads it directly.
    const synced = new Set<string>()
    const sync = (loc: Location) => {
      const key = keyOf(loc)
      if (synced.has(key)) return
      synced.add(key)
      context.data.location.vcs.sync(loc).catch(() => {})
      context.data.location.model.sync(loc).catch(() => {})
      void refreshUsage(loc)
    }

    const refresh = () => {
      const loc = currentLoc ?? context.data.location.default()
      void refreshUsage(loc)
      void poll()
    }
    poll()
    const timer = setInterval(refresh, REFRESH_MS)

    // Live local speed: delta of the router's generation counters. The
    // cumulative average barely moves, so sample the counters every 5 s.
    let tpsBusy = false
    const pollTps = async () => {
      if (tpsBusy || !live.loaded) return
      tpsBusy = true
      try {
        const key = readFileSync(KEY_FILE, "utf8").trim()
        let tokens = 0
        let seconds = 0
        let prompt = 0
        let processing = 0
        let deferred = 0
        let seen = false
        for (const id of live.loaded.split(",")) {
          const res = await fetch(`${LLAMA_URL.replace("/health", "/")}metrics?model=${encodeURIComponent(id)}`, {
            headers: { Authorization: `Bearer ${key}` },
            signal: AbortSignal.timeout(3000),
          })
          if (!res.ok) continue
          const counters = llamaCounters(await res.text())
          if (counters.tokens === undefined || counters.seconds === undefined) continue
          tokens += counters.tokens
          seconds += counters.seconds
          prompt += counters.prompt ?? 0
          processing += counters.processing ?? 0
          deferred += counters.deferred ?? 0
          seen = true
        }
        if (!seen) return
        setLive((d) => {
          const now = Date.now()
          const dt = now - d.metricAt
          if (d.metricTokens !== undefined && tokens > d.metricTokens && dt > 0) {
            d.tps = ((tokens - d.metricTokens) / dt) * 1000
            d.prefillTps = 0
            d.tpsAt = now
          } else if (d.metricPrompt !== undefined && prompt > d.metricPrompt && dt > 0) {
            d.tps = 0
            d.prefillTps = ((prompt - d.metricPrompt) / dt) * 1000
            d.tpsAt = now
          } else if (now - d.tpsAt > 15_000) {
            d.tps = 0
            d.prefillTps = 0
          }
          d.metricTokens = tokens
          d.metricPrompt = prompt
          d.processing = processing
          d.deferred = deferred
          d.metricAt = now
        })
      } catch {
      } finally {
        tpsBusy = false
      }
    }
    void pollTps()
    const tpsTimer = setInterval(() => void pollTps(), 5_000)

    const stops = [
      "session.execution.started",
      "session.execution.succeeded",
      "session.execution.failed",
      "session.usage.updated",
      "session.model.selected",
      "session.inbox.delivered",
    ].map((type) => context.data.on(type as any, refresh))

    const modelAt = (loc: Location, providerID?: string, modelID?: string): any =>
      (context.data.location.model.list(loc) ?? []).find((m: any) => m.providerID === providerID && m.id === modelID)

    const historyLocalTps = () => {
      for (const session of context.data.session.list()) {
        const messages = context.data.session.message.list(session.id) ?? []
        for (let i = messages.length - 1; i >= 0; i--) {
          const message = messages[i] as any
          if (message.type !== "assistant" || message.model?.providerID !== "local") continue
          const tps = callTps(message)
          if (tps) return tps
        }
      }
    }

    const read = (sessionID?: string) => {
      const loc = locFor(sessionID)
      currentLoc = loc
      gitWanted = Boolean(sessionID)
      sync(loc)
      const messages: any[] = sessionID ? (context.data.session.message.list(sessionID) ?? []) : []
      const last = messages.filter((m: any) => m.type === "assistant" && m.tokens).at(-1)
      const tokens = last
        ? last.tokens.input + last.tokens.output + last.tokens.reasoning + last.tokens.cache.read + last.tokens.cache.write
        : undefined
      // Input, thinking (reasoning) and output, for the latest prompt's turn and the session.
      const session = sessionID ? context.data.session.get(sessionID) : undefined
      const sel = context.ui.model.current()
      const model = resolveModel(
        sel ? { providerID: sel.providerID, modelID: sel.modelID, variant: sel.variant } : undefined,
        last?.model ? { providerID: last.model.providerID, modelID: last.model.id, variant: last.model.variant } : undefined,
      )
      const info = model ? modelAt(loc, model.providerID, model.modelID) : undefined
      const ctx = contextFill(tokens, info?.limit?.context)
      const names = live.loaded ? live.loaded.split(",").map((id) => modelAt(loc, "local", id)?.name ?? id) : []
      const usageInfo = usage?.limits ? usage.limits(loc) : undefined
      const now = live.tick || Date.now()
      const sessionFiles = new Set<string>()
      for (const message of messages) for (const file of (message as any).snapshot?.files ?? []) sessionFiles.add(file)
      const dir = loc?.directory ?? ""
      if (live.gitDir !== dir) queueMicrotask(() => void poll())
      return {
        loc,
        dir: dir ? context.ui.format.path(dir) : "—",
        dirName: dir === homedir() ? "~" : dir.split("/").filter(Boolean).at(-1),
        git: live.gitDir === dir ? live.git : undefined,
        env: live.env,
        model,
        name: model ? (info?.name ?? model.modelID) : undefined,
        provider: model?.providerID,
        variant: model?.variant,
        limit: info?.limit?.context as number | undefined,
        ctx,
        turn: turnBrief(messages),
        total: tokenBrief(session?.tokens),
        speed: turnTps(messages, model ? { providerID: model.providerID, modelID: model.modelID } : undefined),
        avgSpeed: model ? recentTps(messages, { providerID: model.providerID, modelID: model.modelID }) : undefined,
        localSpeed: callTps(messages.filter((m: any) => m.type === "assistant" && m.model?.providerID === "local").at(-1)),
        localAvg: recentCallTps(messages, "local"),
        turnCost: turnCost(messages),
        cache: turnCache(messages),
        changed: Math.max(
          sessionFiles.size,
          live.gitDir === dir && live.git ? live.git.changed + live.git.untracked : 0,
        ),
        jobs: sessionID ? context.data.job.list(sessionID).length : 0,
        perms: sessionID ? (context.data.session.permission.list(sessionID)?.length ?? 0) : 0,
        python: live.pyv,
        cost: sessionID ? context.data.session.cost(sessionID) : 0,
        info: usageInfo,
        now,
        usageAt: live.usageLoc === keyOf(loc) ? live.usageAt : 0,
        local: { state: live.llama, names, ctx: live.ctx },
        serverTps: (live.slotTps ?? 0) || (live.tps ?? 0) || historyLocalTps(),
        avgTps: live.tpsSamples?.length ? live.tpsSamples.reduce((sum, v) => sum + v, 0) / live.tpsSamples.length : 0,
        prefillTps: live.prefillTps ?? 0,
        vram: live.vram,
        ram: live.ram,
        busy: live.busy,
        remaining: live.remaining,
        processing: live.processing,
        deferred: live.deferred,
        child: (() => {
          if (!sessionID) return undefined
          for (const id of context.data.session.family(sessionID) ?? []) {
            if (id === sessionID || context.data.session.status(id) !== "running") continue
            const child = context.data.session.get(id)
            if (!child?.agent) continue
            const m: any = child.model
            return { agent: child.agent, model: m?.providerID && m?.id ? `${m.providerID}/${m.id}${m.variant ? `#${m.variant}` : ""}` : "inherit" }
          }
          return undefined
        })(),
      }
    }

    const Meter = (props: { pct: number; text: string; danger?: boolean; label?: string }) => {
      // The bar is drawn from a memo: a component body runs once, so computing
      // cells there would leave the bar at its first value while the label
      // kept updating.
      const bar = createMemo(() => {
        const [on, off] = cells(props.pct)
        return { on, off, color: props.danger ? t.feedback.error.base : t.feedback[heat(props.pct)].base }
      })
      return (
        <text wrapMode="none">
          <Show when={props.label}>
            <span style={{ fg: t.muted }}>{`${props.label!.padEnd(5)} `}</span>
          </Show>
          <span style={{ fg: bar().color }}>{bar().on}</span>
          <span style={{ fg: t.muted }}>{bar().off}</span>
          <span style={{ fg: props.danger ? t.feedback.error.base : t.base }}>{` ${props.text}`}</span>
        </text>
      )
    }

    const Section = (props: { title: string }) => (
      <text fg={t.base} wrapMode="none">
        <b>{props.title}</b>
      </text>
    )

    const tokenDetail = (value: { input: number; thinking: number; output: number }) => (
      <>
        <span style={{ fg: t.muted }}>in </span>
        <span style={{ fg: t.base }}>{short(value.input)}</span>
        <span style={{ fg: t.muted }}> · think </span>
        <span style={{ fg: t.base }}>{short(value.thinking)}</span>
        <span style={{ fg: t.muted }}> · out </span>
        <span style={{ fg: t.base }}>{short(value.output)}</span>
      </>
    )

    const prefillRow = (value: { input: number; cacheRead: number; cacheWrite: number }) =>
      `prefill ${short(value.input + value.cacheRead + value.cacheWrite)} · kv ${short(value.cacheRead)}/${short(value.cacheWrite)}`

    const tokenBar = (label: string, value: { input: number; thinking: number; output: number }) => {
      const cells = segments([value.input, value.thinking, value.output], 10)
      return (
        <text fg={t.muted} wrapMode="none">
          {`${label.padEnd(5)} `}
          <span style={{ fg: t.feedback.info.base }}>{"▰".repeat(cells[0]!)}</span>
          <span style={{ fg: t.feedback.warning.base }}>{"▰".repeat(cells[1]!)}</span>
          <span style={{ fg: t.feedback.success.base }}>{"▰".repeat(cells[2]!)}</span>
          <span style={{ fg: t.base }}>{` ${short(value.input + value.thinking + value.output)}`}</span>
        </text>
      )
    }

    const Rail = (props: { sessionID: string }) => {
      const value = createMemo(() => read(props.sessionID))
      return (
        <box gap={2}>
          <box>
            <Section title="SESSION" />
            <text wrapMode="none" truncate fg={t.base}>{value().dir}</text>
            <Show when={value().git} fallback={<text fg={t.muted}>not a git repo</text>}>
              <text fg={t.muted} wrapMode="none" truncate>
                <span style={{ fg: t.feedback.success.base }}>{""}</span>
                {" "}
                {value().git!.branch}
                {value().git!.ahead ? ` ↑${value().git!.ahead}` : ""}
                {value().git!.behind ? ` ↓${value().git!.behind}` : ""}
                {value().git!.changed ? ` · ${value().git!.changed}±` : ""}
                {value().git!.untracked ? ` ${value().git!.untracked}?` : ""}
              </text>
            </Show>
            <Show when={value().changed > 0}>
              <text fg={t.muted} wrapMode="none">{`${value().changed} files changed`}</text>
            </Show>
            <Show when={value().jobs + value().perms > 0}>
              <text fg={t.muted} wrapMode="none">
                {`work  ${value().jobs} job${value().jobs === 1 ? "" : "s"} · ${value().perms} perm`}
              </text>
            </Show>
            <Show when={value().env || value().python}>
              <text fg={t.muted} wrapMode="none" truncate>
                {`py ${[value().python, value().env].filter(Boolean).join(" · ")}`}
              </text>
            </Show>
          </box>

          <box>
            <text wrapMode="none" truncate fg={t.base}>
              <b>MODEL</b>
              <span style={{ fg: value().model?.lastUsed ? t.feedback.warning.base : t.base }}>{`  ${value().name ?? "no model"}`}</span>
              <Show when={value().model?.lastUsed}>
                <span style={{ fg: t.feedback.warning.base }}>{" (last used)"}</span>
              </Show>
            </text>
            <text fg={t.muted} wrapMode="none" truncate>
              {[value().provider, value().variant].filter(Boolean).join(" · ") || "—"}
            </text>
            <Show when={value().ctx} fallback={<text fg={t.muted}>ctx   —</text>}>
              <Show when={value().ctx?.pct !== undefined} fallback={<text fg={t.muted}>{`ctx    ${short(value().ctx?.used ?? 0)}`}</text>}>
                <Meter
                  label="ctx"
                  pct={value().ctx?.pct ?? 0}
                  text={`${Math.round(value().ctx?.pct ?? 0)}% ${short(value().ctx?.used ?? 0)}/${short(value().limit ?? 0)}`}
                />
              </Show>
            </Show>
            <text> </text>
            <Show when={value().turn} fallback={<text fg={t.muted}>last  in — · think — · out —</text>}>
              {tokenBar("last", value().turn!)}
                <text fg={t.muted} wrapMode="none" truncate>
                  {"      "}
                  {tokenDetail(value().turn!)}
                </text>
                <Show when={value().turn!.cacheRead + value().turn!.cacheWrite > 0}>
                  <text fg={t.muted} wrapMode="none" truncate>{`      ${prefillRow(value().turn!)}`}</text>
                </Show>
            </Show>
            <text> </text>
            <Show when={value().total}>
              {tokenBar("total", value().total!)}
                <text fg={t.muted} wrapMode="none" truncate>
                  {"      "}
                  {tokenDetail(value().total!)}
                </text>
                <text fg={t.muted} wrapMode="none" truncate>{`      ${prefillRow(value().total!)}`}</text>
            </Show>

            <text> </text>
            <Show when={value().turnCost > 0 || value().cache !== undefined}>
              <text fg={t.muted} wrapMode="none">
                {"cost  last "}
                <span style={{ fg: t.base }}>{`$${value().turnCost.toFixed(2)}`}</span>
                {value().cache !== undefined ? ` · ${Math.round(value().cache)}% cache` : ""}
              </text>
            </Show>
            <Show when={value().cost > 0}>
              <text fg={t.muted} wrapMode="none">
                {"      total "}
                <span style={{ fg: t.base }}>{`$${value().cost.toFixed(2)}`}</span>
              </text>
            </Show>
            <text fg={t.muted} wrapMode="none">
              {"tps   last "}
              <span style={{ fg: t.base }}>{value().speed !== undefined ? `${value().speed!.toFixed(1)} tok/s` : "—"}</span>
              {" · avg "}
              <span style={{ fg: t.base }}>{value().avgSpeed !== undefined ? value().avgSpeed!.toFixed(1) : "—"}</span>
            </text>
          </box>

          <box>
            <text wrapMode="none" truncate fg={t.base}>
              <b>LOCAL</b>
              <span style={{ fg: value().local.state === "up" ? t.feedback.success.base : value().local.state === "loading" ? t.feedback.warning.base : t.muted }}>{"  ●"}</span>
              <span style={{ fg: value().local.state === "off" ? t.muted : t.base }}>{` ${value().local.state === "off" ? "offline" : value().local.state}`}</span>
              <span style={{ fg: value().busy ? t.feedback.warning.base : t.muted }}>{"  ●"}</span>
              <span style={{ fg: value().busy ? t.base : t.muted }}>{` ${value().busy ? "busy" : "idle"}`}</span>
              <Show when={value().local.names.length}>
                <span style={{ fg: t.muted }}>{` · ${value().local.names.join(", ")}`}</span>
              </Show>
            </text>
            <Show when={value().local.ctx} fallback={<Show when={value().local.state === "up"}><text fg={t.muted}>slot  —</text></Show>}>
              <Meter
                label="slot"
                pct={((value().local.ctx?.used ?? 0) / (value().local.ctx?.limit ?? 1)) * 100}
                text={`${Math.round(((value().local.ctx?.used ?? 0) / (value().local.ctx?.limit ?? 1)) * 100)}% ${short(value().local.ctx?.used ?? 0)}`}
              />
            </Show>
            <Show
              when={value().localSpeed !== undefined || value().localAvg !== undefined}
              fallback={
                <Show when={value().local.state === "up"}>
                  <text fg={t.muted} wrapMode="none">
                    {"tps   server "}
                    <span style={{ fg: t.base }}>
                      {value().serverTps > 0
                        ? `${value().serverTps.toFixed(1)} tok/s${value().avgTps > 0 ? ` · avg ${value().avgTps.toFixed(1)}` : ""}`
                        : value().prefillTps > 0
                          ? `prefill ${value().prefillTps.toFixed(0)} tok/s`
                          : value().avgTps > 0
                            ? `idle · avg ${value().avgTps.toFixed(1)}`
                            : "idle"}
                    </span>
                  </text>
                </Show>
              }
            >
              <text fg={t.muted} wrapMode="none">
                {"tps   last "}
                <span style={{ fg: t.base }}>{value().localSpeed !== undefined ? `${value().localSpeed!.toFixed(1)} tok/s` : "—"}</span>
                {" · avg "}
                <span style={{ fg: t.base }}>{value().localAvg !== undefined ? value().localAvg!.toFixed(1) : "—"}</span>
              </text>
            </Show>
            <Show when={value().processing !== undefined || value().deferred !== undefined}>
              <text fg={t.muted} wrapMode="none">
                {"queue  "}
                <span style={{ fg: t.base }}>{`${value().deferred ?? 0} waiting · ${value().processing ?? 0} running`}</span>
              </text>
            </Show>
            <Show when={value().remaining > 0}>
              <text fg={t.muted} wrapMode="none">
                {"left   "}
                <span style={{ fg: t.base }}>{`${short(value().remaining)} tok`}</span>
              </text>
            </Show>
            <Show when={value().ram}>
              <text fg={t.muted} wrapMode="none">
                {"ram   "}
                <span style={{ fg: t.base }}>{value().ram}</span>
              </text>
            </Show>
            <Show when={value().vram}>
              <text fg={t.muted} wrapMode="none">
                {"vram  "}
                <span style={{ fg: t.base }}>{value().vram}</span>
              </text>
            </Show>
          </box>

          <box>
            <Section title="USAGE" />
            <text fg={t.base} wrapMode="none">
              <b>OpenCode Go</b>
            </text>
            <Show when={usage} fallback={<text fg={t.muted}>usage unavailable</text>}>
              <Show when={value().info !== null} fallback={<text fg={t.muted}>/connect for usage</text>}>
                <For each={goMeters(value().info)}>
                  {([label, m]) => (
                    <Show
                      when={m}
                      fallback={
                        <text fg={t.muted} wrapMode="none">
                          {`${label.padEnd(5)} ${"▱".repeat(WIDTH)} –`}
                        </text>
                      }
                    >
                      <Meter
                        label={label.padEnd(5)}
                        pct={m!.percent}
                        danger={m!.limited}
                        text={`${Math.round(m!.percent)}%${label === "5h" && m!.resetsAt ? ` ${clock(m!.resetsAt, value().now)}` : label === "wk" && m!.resetsAt ? ` ${dateTime(m!.resetsAt)}` : label === "mo" && m!.resetsAt ? ` ${dateTime(m!.resetsAt)}` : ""}`}
                      />
                    </Show>
                  )}
                </For>
              </Show>
            </Show>
            <Show when={value().usageAt > 0}>
              <text fg={value().now - value().usageAt > STALE_MS ? t.feedback.warning.base : t.muted} wrapMode="none">
                {value().now - value().usageAt > STALE_MS
                  ? `stale ${since(value().usageAt, value().now)}`
                  : `updated ${since(value().usageAt, value().now)}`}
              </text>
            </Show>
          </box>

        </box>
      )
    }

    const Compact = (props: { sessionID?: string }) => {
      const value = createMemo(() => read(props.sessionID))
      const meters = createMemo(() => {
        const out: string[] = []
        const go = goMeters(value().info).find(([, m]) => m)
        if (go) out.push(`go ${go[0]} ${Math.round(go[1]!.percent)}%`)
        return out
      })
      const place = () => {
        const v = value()
        const git = v.git
          ? `${v.git.branch}${v.git.ahead ? ` ↑${v.git.ahead}` : ""}${v.git.behind ? ` ↓${v.git.behind}` : ""}${v.git.changed ? ` ${v.git.changed}±` : ""}${v.git.untracked ? ` ${v.git.untracked}?` : ""}`
          : ""
        return [v.dirName, git].filter(Boolean).join(" ")
      }
      return (
        <text fg={t.muted} wrapMode="none" truncate>
          <Show when={place()}>
            <span style={{ fg: t.muted }}>{place()}</span>
            <span>{" · "}</span>
          </Show>
          <span style={{ fg: t.base }}>{value().name ?? "no model"}</span>
          <Show when={value().model?.lastUsed}>
            <span style={{ fg: t.feedback.warning.base }}>{" (last used)"}</span>
          </Show>
          <Show when={value().child}>
            <span style={{ fg: t.feedback.info.base }}>{` · ${value().child!.agent} ${value().child!.model}`}</span>
          </Show>
          <Show when={value().ctx?.pct !== undefined}>
            <span>{` · ctx ${Math.round(value().ctx?.pct ?? 0)}%`}</span>
          </Show>
          <Show when={meters().length}>
            <span>{` · ${meters().join(" · ")}`}</span>
          </Show>
        </text>
      )
    }

    // Files changed in this session (message snapshots) plus the working tree,
    // newest first. Snapshots are relative to the session's location.
    const gitText = (dir: string) =>
      new Promise<string | undefined>((resolve) => {
        execFile("git", ["-C", dir, "status", "--porcelain=v2", "--branch"], { timeout: 3000, maxBuffer: 1 << 20 }, (error, stdout) =>
          resolve(error ? undefined : stdout),
        )
      })

    const changedFiles = async (sessionID: string) => {
      const dir = locFor(sessionID)?.directory
      if (!dir) return []
      const paths = new Set<string>()
      for (const message of context.data.session.message.list(sessionID) ?? [])
        for (const file of (message as any).snapshot?.files ?? []) paths.add(join(dir, file))
      for (const file of gitFiles((await gitText(dir)) ?? "")) paths.add(join(dir, file))
      return [...paths]
        .flatMap((path) => {
          try {
            return existsSync(path) ? [{ path, rel: relative(dir, path), mtime: statSync(path).mtimeMs }] : []
          } catch {
            return []
          }
        })
        .sort((a, b) => b.mtime - a.mtime)
    }

    const editorCommand = () => {
      const editor = process.env.VISUAL || process.env.EDITOR
      if (!editor) return
      const parts = editor.split(" ")
      const base = parts[0]!.split("/").pop() ?? parts[0]!
      // GUI editors return before the window closes unless told to wait.
      return { parts, wait: ["code", "code-insiders", "cursor", "zed", "windsurf"].includes(base) }
    }

    const openFiles = async (files: string[], dir: string) => {
      const editor = editorCommand()
      if (!editor) {
        context.ui.toast.show({ title: "No editor", message: "Set $VISUAL or $EDITOR", variant: "warning" })
        return
      }
      if (files.length > 10) {
        const ok = await context.ui.dialog.confirm({
          title: "Open files",
          message: `Open the first 10 of ${files.length} files?`,
          label: { confirm: "Open", cancel: "Cancel" },
        })
        if (!ok) return
        files = files.slice(0, 10)
      }
      const parts = [...editor.parts]
      if (editor.wait && !parts.includes("--wait")) parts.push("--wait")
      await context.renderer.suspend()
      try {
        await new Promise<void>((resolve, reject) => {
          const child = spawn(parts[0]!, [...parts.slice(1), ...files], {
            cwd: existsSync(dir) ? dir : process.cwd(),
            stdio: "inherit",
            shell: process.platform === "win32",
          })
          child.on("error", reject)
          child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Editor exited with code ${code}`))))
        })
      } catch (error) {
        context.ui.toast.show({
          title: "Editor failed",
          message: error instanceof Error ? error.message : String(error),
          variant: "error",
        })
      } finally {
        await context.renderer.resume()
      }
    }

    const sessionNow = () => {
      const route = context.ui.router.current()
      return route.type === "session" ? route.sessionID : undefined
    }

    const editLast = async () => {
      const sessionID = sessionNow()
      if (!sessionID) return
      const files = await changedFiles(sessionID)
      if (!files.length) {
        context.ui.toast.show({ message: "No changed files in this session", variant: "info" })
        return
      }
      await openFiles([files[0]!.path], locFor(sessionID)?.directory ?? process.cwd())
    }

    const editChanged = async () => {
      const sessionID = sessionNow()
      if (!sessionID) return
      const dir = locFor(sessionID)?.directory ?? process.cwd()
      const files = await changedFiles(sessionID)
      if (!files.length) {
        context.ui.toast.show({ message: "No changed files in this session", variant: "info" })
        return
      }
      const picked = new Set<string>()
      while (true) {
        let openPicked = false
        const value = await context.ui.dialog.select({
          title: `Changed files${picked.size ? ` · ${picked.size} picked` : ""}`,
          placeholder: "Filter files",
          options: files.map((file) => ({
            title: file.rel,
            value: file.path,
            description: picked.has(file.path) ? "picked" : undefined,
          })),
          actions: [
            {
              bind: "ctrl+t",
              title: "Pick",
              selection: "required",
              onTrigger: (path) => {
                if (picked.has(path)) picked.delete(path)
                else picked.add(path)
                // Reopen with the tick marks; select resolves undefined on clear.
                context.ui.dialog.clear()
              },
            },
            {
              bind: "ctrl+enter",
              title: "Open picked",
              selection: "none",
              onTrigger: () => {
                openPicked = true
                context.ui.dialog.clear()
              },
            },
          ],
        })
        if (openPicked) {
          await openFiles(picked.size ? [...picked] : files.map((file) => file.path), dir)
          return
        }
        if (value === undefined) return
        await openFiles([value], dir)
        return
      }
    }

    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "panos.edit.last",
          title: "Edit last changed file",
          group: "Files",
          palette: true,
          slash: { name: "edit-last" },
          run: () => void editLast(),
        },
        {
          id: "panos.edit.changed",
          title: "Edit changed files",
          group: "Files",
          palette: true,
          slash: { name: "edit-changed" },
          run: () => void editChanged(),
        },
      ],
    }))

    const offs = [
      context.ui.slot({ prepend: "sidebar.content", render: (props: any) => <Rail sessionID={props.sessionID} /> }),
      context.ui.slot({ append: "home.footer.status", render: () => <Compact /> }),
      context.ui.slot({ append: "prompt.footer", render: (props: any) => <Compact sessionID={props.sessionID} /> }),
    ]
    return () => {
      clearInterval(timer)
      clearInterval(tpsTimer)
      stops.forEach((stop) => stop())
      offs.forEach((off) => off())
    }
  },
})
