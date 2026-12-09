# JustFocus — Agent & Reverse Engineering Guidelines

This repository is configured with **REA (Reverse Engineer Anything)** skills and MCP configuration for evidence-backed web application reverse engineering and clean-room reconstruction of `https://app.flocus.com`.

## Installed Tooling & Skills

- **REA Skill (repo-local & global):** `.agents/skills/reverse-engineer-anything/SKILL.md` (v42, 207 MCP tools, `rea@6.5.0`).
- **REA MCP Server:** Registered globally for Antigravity in `~/.gemini/config/mcp_config.json` and mirrored at repo root in `.mcp.json` using Node `v26.3.1` (`/Users/swarajbangar/.nvm/versions/node/v26.3.1/bin/rea mcp`).
- **CLI Fallback (when running in terminal / before MCP reconnect):**
  ```bash
  export PATH="/Users/swarajbangar/.nvm/versions/node/v26.3.1/bin:$PATH"
  rea doctor --client antigravity --json
  ```
- **Evidence Workspace:**
  - `rea/captures/` — Playwright scenario captures & passive web captures
  - `rea/scripts/` — Exported web scripts (`rea export-web-scripts`)
  - `rea/evidence/` — Static JS Application Graph Evidence JSON (`rea analyze-javascript-application`)
  - `rea/reports/` — Tracked markdown analysis ledgers, feature matrices, and verification reports

## Engineering Policies

- **Evidence Discipline (REA):** Separate direct observations (cite Evidence IDs & artifact digests), inferences, and residual unknowns. Never claim static analysis proved runtime behavior without corroborating browser evidence.
- **Modern Web Guidance:** Before writing UI primitives, CSS layouts/animations, dialogs/popovers, forms, audio/media, or client-side JS, consult `modern-web-guidance` (`npx -y modern-web-guidance@latest search/retrieve`).
- **Browser Verification:** Use Chrome DevTools / browser visual & functional checks to verify pixel fidelity, keyboard accessibility, Web Audio/timer precision, and responsive behavior.
- **Clean-Room Implementation:** Replicate UX, layout, interactions, and complete feature parity cleanly without copying proprietary third-party media assets or trademarks verbatim unless explicitly supplied by the user.
