// Session history tools: find sessions by title, agent, directory or message
// text, and read a session's recent conversation. No shell, no file globbing.
import { Plugin } from "@opencode/plugin"

type Msg = {
  type?: string
  text?: string
  content?: Array<{ type?: string; text?: string }>
  time?: { created?: number }
}

type Session = {
  id: string
  title?: string
  agent?: string
  model?: { providerID?: string; id?: string }
  directory?: string
  parentID?: string
  time?: { created?: number; updated?: number }
}

const text = (m: Msg): string => {
  if (m.type === "user" || m.type === "synthetic" || m.type === "system") return m.text ?? ""
  if (Array.isArray(m.content)) return m.content.filter((p) => p?.type === "text").map((p) => p.text ?? "").join("\n")
  return ""
}

const day = (ms?: number) => (ms ? new Date(ms).toISOString().slice(0, 10) : "?")

const clip = (s: string, n = 220) => {
  const one = s.replace(/\s+/g, " ").trim()
  return one.length > n ? `${one.slice(0, n)}…` : one
}

const model = (s: Session) => (s.model?.providerID && s.model.id ? `${s.model.providerID}/${s.model.id}` : "inherit")
const dirOf = (s: Session) => (s as Session & { location?: { directory?: string } }).location?.directory ?? s.directory ?? "?"

export default Plugin.define({
  id: "panos.session-search",
  async setup(ctx) {
    await ctx.tool.transform((editor) => {
      editor.namespace({ name: "sessions", description: "Read OpenCode's own session history: find past sessions and read their conversations." })
      editor.add({
        name: "find",
        description:
          "Find previous OpenCode sessions by title, agent, directory or text in their messages. Returns session id, title, agent/model, date, directory and matching snippets. Use session_read with an id to read one.",
        options: { namespace: "sessions", codemode: true },
        input: {
          type: "object",
          properties: {
            query: { type: "string", description: "Words to look for in titles and message text." },
            agent: { type: "string", description: "Only sessions run by this agent id." },
            directory: { type: "string", description: "Only sessions in this exact directory." },
            days: { type: "integer", description: "Only sessions updated in the last N days." },
            limit: { type: "integer", description: "Maximum sessions to return (default 10)." },
            messages: { type: "boolean", description: "Also search message text (default true)." },
          },
          additionalProperties: false,
        },
        execute: async (raw: unknown) => {
          const input = (raw ?? {}) as { query?: string; agent?: string; directory?: string; days?: number; limit?: number; messages?: boolean }
          const q = input.query?.trim().toLowerCase() ?? ""
          const limit = Math.max(1, Math.min(50, input.limit ?? 10))
          const cutoff = input.days ? Date.now() - input.days * 86_400_000 : 0
          const page = await ctx.session.list({ limit: 200, archived: false } as never)
          let sessions = ((page as { data?: Session[] }).data ?? []) as Session[]
          if (input.agent) sessions = sessions.filter((s) => s.agent === input.agent)
          if (input.directory) sessions = sessions.filter((s) => s.directory === input.directory)
          if (cutoff) sessions = sessions.filter((s) => (s.time?.updated ?? s.time?.created ?? 0) >= cutoff)
          sessions = sessions.filter((s) => !s.parentID).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))

          const hits: string[] = []
          for (const s of sessions.slice(0, input.messages === false || !q ? limit : 40)) {
            if (hits.length >= limit) break
            const head = `${s.id} | ${day(s.time?.updated)} | ${s.agent ?? "?"} | ${model(s)} | ${dirOf(s)}\n  ${s.title ?? "(untitled)"}`
            if (!q) {
              hits.push(head)
              continue
            }
            const inTitle = (s.title ?? "").toLowerCase().includes(q)
            let snippet = ""
            if (input.messages !== false) {
              const msgs = (await ctx.session.context({ sessionID: s.id })) as Msg[]
              for (const m of msgs) {
                const body = text(m)
                const at = body.toLowerCase().indexOf(q)
                if (at >= 0) {
                  snippet = `${m.type === "user" ? "you" : "agent"}: …${clip(body.slice(Math.max(0, at - 80), at + 200))}`
                  break
                }
              }
            }
            if (inTitle || snippet) hits.push(`${head}${snippet ? `\n  ${snippet}` : ""}`)
          }
          if (!hits.length) return { content: "No sessions match." }
          return { content: `${hits.length} session(s), newest first:\n\n${hits.join("\n\n")}` }
        },
      })

      editor.add({
        name: "read",
        description:
          "Read one previous OpenCode session: recent user and assistant text, oldest first. Pass a session id from session_find.",
        options: { namespace: "sessions", codemode: true },
        input: {
          type: "object",
          properties: {
            sessionID: { type: "string", description: "Session id from session_find (ses_…)." },
            limit: { type: "integer", description: "Maximum messages to return (default 30)." },
            query: { type: "string", description: "Only messages containing this text." },
          },
          required: ["sessionID"],
          additionalProperties: false,
        },
        execute: async (raw: unknown) => {
          const input = (raw ?? {}) as { sessionID?: string; limit?: number; query?: string }
          if (!input.sessionID) return { content: "session_read needs a sessionID." }
          const limit = Math.max(1, Math.min(200, input.limit ?? 30))
          const q = input.query?.trim().toLowerCase()
          const info = (await ctx.session.get({ sessionID: input.sessionID })) as Session
          const msgs = (await ctx.session.context({ sessionID: input.sessionID })) as Msg[]
          const lines: string[] = []
          for (const m of msgs) {
            const body = text(m)
            if (!body) continue
            if (q && !body.toLowerCase().includes(q)) continue
            const role = m.type === "user" ? "you" : m.type === "assistant" ? "agent" : m.type
            lines.push(`[${role}] ${body.trim()}`)
          }
          const tail = lines.slice(-limit)
          if (!tail.length) return { content: "No matching messages." }
          return {
            content: `${info.title ?? "(untitled)"} | ${input.sessionID} | ${info.agent ?? "?"} | ${dirOf(info)}\n\n${tail.join("\n\n")}`,
          }
        },
      })
    })
  },
})
