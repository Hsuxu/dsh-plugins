# FreeHand mode

![The FreeHand meter strip above the composer](preview.svg)

FreeHand mode is a plugin-owned per-Session mode, not an agent preset: DSH
refuses to switch a started Session's preset, so `/freehand` assembles the mode
on that one agent's scoped context and records it in the Session log.

## What changes while it is on

| Surface | Before | In FreeHand mode |
| --- | --- | --- |
| System prompt | The deployment's sections (identity, persona, tool guidance, skills, plan policy, …) | One `freehand:prompt` section, built-in or configured. Runtime contexts (working directory, platform, date) stay. |
| Tools | Every tool the preset and deployment expose | Only `bash`. A route that does not expose it (the PTC transport) keeps its own tools. |
| `AGENTS.md` | A durable `agent-instructions` user message | Dropped from steps entering the model. |
| Meter | None | One `[harness]` user-role notice per turn, and the strip above the composer. |

The strip and the model line read the same numbers: the projection fold for
tokens, `ctx.tokenMeter.contextPressure()` for occupancy, and the configured
price table for cost.

## State

`freehand/mode` is a log-only Session event, folded by the `freehand` projection
(`lib/session-fold.js`). Resume and fork therefore restore the mode, and the
Browser reads it as `useProjection('freehand')`. A selection made during an open
turn waits for the next accepted step before it is appended, the same contract
plan mode uses for its own state.

## The prompt

The built-in prompt is adapted from FreeHand's `src/freehand/prompt.md`. It keeps
the "nothing else is decided for you", the single `bash` tool, and the per-turn
meter. FreeHand also lets the model edit a `transcript.json` file; DSH has no
public API for rewriting durable history, so that paragraph is replaced with the
truth — DSH may summarize older history on its own, so anything that must survive
belongs in a file. The prompt never instructs a capability the plugin cannot
provide.

## Configuration

Everything lives in **Settings → FreeHand**, a dedicated section with its own
navigation icon contributed through `settings.section` and
`settings.section.icon`. Both registrations are guarded by
`ctx.configForms.whileServed(['freehand'])`, so the page and the icon appear and
disappear together with the Host entry that serves the namespace. The page edits
the row's `Config` through the shared `SettingsFormModel`; saving writes the
namespace, and every volatile field applies to the next turn.

The tool set is deliberately not configurable: the mode is defined by having
exactly one shell tool. Pricing is user-supplied because DSH ships no pricing
service.

The prompt field's schema default is the built-in prompt itself, so the editor
opens with the text the mode actually sends rather than an empty box; editing
and saving replaces it whole, and clearing it falls back to the built-in prompt.

The page also carries the meter shape (`compact` or `wide`, the latter adding a
context-occupancy bar), a context-window override for routes that report no
capacity, and two soft budgets: `maxCostUsd` and `maxTurns`. Crossing one turns
the strip into a warning and appends `! over budget` or `! turn limit reached`
to the model's meter line. Budgets warn instead of aborting the turn: a rejected
step in DSH would swallow the user's message, so the model is asked to wrap up.

The pricing fields, the currency, and the cost budget are folded into a
collapsed **Model cost** group rendered as a native `<details>`; the group owns
no form state, so a re-render never fights the user's toggle, and its summary
shows the current prices or "not set".

## Permissions

- `sessionProjections` — registers the `freehand` unit (required).
- `agents` — reads turn boundaries and re-assembles the mode on `agent/created`.
- `systemPrompt`, `tools` — scoped prompt waterfall and tool restriction.
- `tokenMeter` — optional read for context occupancy; the fold supplies fallbacks.
- `commands` — registers `/freehand`.

No filesystem, process, or model access.

## Limitations

- A preset with a complete prompt section (`minimal`) wins over the waterfall;
  the mode's other effects still apply.
- The PTC transport tool `run_code` cannot be restricted, so the tool set is not
  narrowed there.
- Already-admitted `AGENTS.md` history is not removable.
- Automatic compaction stays at the deployment setting; it cannot be disabled
  per Session. The prompt states that instead of pretending otherwise.
- Cost uses a user-supplied price table; DSH ships no pricing service.
- Reloading the plugin or its row does not re-assemble live agents.

## Uninstall

Remove the bundle (`dsh plugin --profile web remove dsh-freehand`) or switch the
row off. Sessions keep their `freehand/mode` events; with the plugin gone they
are simply ignored, and the mode no longer applies to new turns.
