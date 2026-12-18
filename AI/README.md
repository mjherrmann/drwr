# Agent skills (tool-agnostic)

Canonical drwr agent skills live here:

| Directory | Skill |
|-----------|--------|
| `skills/drwr/` | Author loadable diagram JSON |
| `skills/drwr-plugins/` | Author DiagramPlugins |

Each tree is a standard skill folder (`SKILL.md` plus reference docs).

## In this repo

- **Cursor** — `.cursor/skills` → `AI/skills` (symlink)
- **Claude Code** — `.claude/skills` → `AI/skills` (symlink)
- **Other agents** — read `AGENTS.md` at the repo root, or point your tool at `AI/skills/<name>/`

## Other projects

From npm:

```bash
npx @drwr/diagram-skills install
```

Use `--agent all` to install into common Cursor and Claude project paths, or `--target <dir>` for a custom skills root.

The `@drwr/diagram-skills` package copies from `AI/skills` when built in this monorepo.