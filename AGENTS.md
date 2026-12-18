# Agent guidance (drwr monorepo)

## Diagram authoring

Load these skills when creating or editing drwr diagram JSON or DiagramPlugins:

| Skill | Path | Use when |
|-------|------|----------|
| `drwr` | [AI/skills/drwr/SKILL.md](AI/skills/drwr/SKILL.md) | Diagram documents, nodes, connectors, layout |
| `drwr-plugins` | [AI/skills/drwr-plugins/SKILL.md](AI/skills/drwr-plugins/SKILL.md) | New shapes, tools, plugin registration |

Reference files sit next to each `SKILL.md` (e.g. `json.md`, `nodes.md`).

## Tool-specific layout

- **Cursor** — project skills: `.cursor/skills/` (symlink to `AI/skills/`)
- **Claude Code** — project skills: `.claude/skills/` (symlink to `AI/skills/`)
- **Install elsewhere** — `npx @drwr/diagram-skills install` (see [packages/drwr-diagram-skills/README.md](packages/drwr-diagram-skills/README.md))

## Build and test (code changes)

From the repo root, use the workspace runner (not per-package builds in isolation):

```bash
npm run build
npm test
```

Use `npm run build:full` and `npm run test:full` when a change may impact packages
outside the git-affected set. Do not mark implementation work complete until both succeed.