---
name: security-review
description: Review a diff, file, or repo for security flaws before merge. Use on authentication, sessions, permissions, payments, file uploads, shell calls, SQL, deserialization, secrets, dependencies, or when asked for a security review, threat model, or "is this safe".
---

# Security Review

Scope: the named diff or files. Whole repo only when asked.

## Checklist

1. **Secrets**: `git diff` for keys/tokens/passwords; secrets in logs, errors, fixtures, frontend bundles. Never print a found secret; say `path:line` and rotate.
2. **Input boundaries**: every request body, query, header, filename, upload, webhook. Validate type, length, range, encoding before use.
3. **Injection**: SQL/NoSQL built by string concat, shell with interpolated input, template/SSTI, LDAP, XPath, regex DoS.
4. **Paths**: `../`, absolute paths, archive extraction, symlinks; writes confined to an allowlisted root.
5. **Authn/Authz**: every route checks identity and ownership; no client-trusted role; IDOR on ids; session fixation; logout invalidates.
6. **Session/cookies**: `HttpOnly`, `Secure`, `SameSite`; CSRF on state-changing requests; token entropy; expiry and rotation.
7. **Crypto**: password hashing (bcrypt/argon2, cost), constant-time compare, random from CSPRNG, no homebrew crypto.
8. **Deserialization and parsing**: `eval`, `Function`, `pickle`, `yaml.load` without safe loader, XML entities, `JSON.parse` of untrusted with prototype pollution.
9. **SSRF/outbound**: user-controlled URLs, redirects, metadata endpoints, allowlist hosts.
10. **Dependencies**: run the project's audit (`npm audit --omit=dev`, `pip-audit`, `cargo audit`, `govulncheck`) only if available; report, do not auto-upgrade.
11. **Fail closed**: errors do not leak internals; denied path returns 403, not a working default.

## Output

One finding per line, worst first:

```
P1 path:line — <flaw>. Attacker: <input>. Impact: <what they get>. Fix: <change>.
```

P0 exploitable now, P1 likely, P2 hardening, P3 note. No padding; if nothing found, say so and list what was checked. Verify each claim by reading the code path, not by pattern alone.

## Rules

- Read the caller and the sink before calling it a flaw.
- Do not echo secret values, tokens, or credentials.
- Do not fix unasked; propose the smallest patch.
- Done when every trust boundary in scope has a verdict and residual risk is stated.
