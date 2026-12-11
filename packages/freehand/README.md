# dsh-freehand

**English** | [简体中文](README.zh.md)

A FreeHand-style minimal agent mode for one DeepSeek Harness Session. While it
is on, the Session sends a single ~170-word system prompt, sees one `bash` tool,
skips `AGENTS.md`, and gets a `[harness]` meter line each turn with context,
tokens, cost, and elapsed time. `/freehand` toggles it; **Settings → FreeHand**
configures it.

## Origin and credits

This package is an independent adaptation for DSH, not a port of Microsoft's
FreeHand.

- **Original harness** — [microsoft/FreeHand](https://github.com/microsoft/FreeHand):
  one `bash` tool, a runtime description of roughly 200 words, a transcript the
  model edits itself, and a meter it reads after every turn. It ships as
  `freehand-ai` on PyPI for macOS and Linux.
- **Paper** — "Freehand: The Bitter Lesson Comes to Agent Harnesses"
  ([arXiv:2612.02442](https://arxiv.org/abs/2612.02442), Microsoft Research and
  collaborators, December 2026). Its argument: the decisions a harness fixes
  before it sees a task — prompt scaffolding, tool suites, compaction thresholds
  — help weaker models and hold frontier ones back. Across eleven settings it
  reports a 5.1-point average gain at 45% lower cost against each model's
  first-party harness, while losing on lower-tier models.
- **Reused here** — the prompt's stance and wording, adapted from
  `src/freehand/prompt.md`; the single `bash` tool; and the per-turn meter line.
- **Not reusable in DSH** — DSH has no public API for rewriting durable history,
  so the model cannot edit its transcript; automatic compaction is deployment
  configuration; and permissions stay DSH's own. The prompt states these facts
  instead of promising otherwise.
- **Attribution** — FreeHand is a Microsoft project; this package is not
  affiliated with or endorsed by Microsoft. No FreeHand source code is copied:
  only the prompt wording is adapted, with the differences above.

## What it does

- `/freehand [on|off|status]` enters, leaves, or reports the mode for the current
  Session. With no argument it toggles.
- The system prompt is replaced for that Session only, through the
  `system-prompt/assemble` waterfall.
- The visible tool set is narrowed to the single `bash` tool with the scoped tool
  restriction; on a route that does not expose `bash` (the PTC transport) the
  restriction is skipped instead of failing the turn.
- `AGENTS.md` and other `agent-instructions` messages are dropped from steps
  entering the model.
- One `[harness] turn N | context X / W tokens | total in … (cached …) out … |
  $… | … min elapsed` line is appended at the start of each turn, and the same
  numbers render in a strip above the composer.
- The mode is recorded in the Session log, so resume and fork restore it.
- Every number is configurable in **Settings → FreeHand**.

See [docs/DETAIL.md](docs/DETAIL.md) for the behavior and the exact limits.

## Install

From this repository checkout:

```sh
dsh plugin --profile web add link:./packages/freehand
```

Then open Plugins, switch `dsh-freehand` on, and reload the page. Its page is
**Settings → FreeHand**.

## Configuration

| Key | Default | Needs setting? | Meaning |
| --- | --- | --- | --- |
| `prompt` | built-in prompt | Advanced only | The prompt the mode sends. The editor starts from the built-in text; clearing it falls back to the built-in prompt. |
| `showMeter` | `true` | Optional | Show the context/token/cost/elapsed strip above the composer. |
| `meterNote` | `true` | Optional | Append one `[harness]` meter line to the model-visible conversation each turn. |
| `meterStyle` | `'compact'` | Optional | `compact` is one line; `wide` adds a context-occupancy bar under it. |
| `dropAgentInstructions` | `true` | Optional | Keep `AGENTS.md` messages out of model steps. |
| `priceInput` | `0` | Yes, to show cost | Uncached input price per million tokens; cost is hidden while all prices are 0. |
| `priceCached` | `0` | Yes, to show cost | Cached input price per million tokens. |
| `priceOutput` | `0` | Yes, to show cost | Output price per million tokens. |
| `currency` | `'USD'` | With prices | `USD` or `CNY`; the meter renders `$` or `¥`. |
| `maxCostUsd` | `0` | Optional | Warn once cumulative cost passes it; 0 disables. The meter turns into a warning and the `[harness]` line says `! over budget`. |
| `maxTurns` | `0` | Optional | Warn once the Session reaches this many turns; 0 disables. The meter shows `turn N/max`. |
| `contextWindowOverride` | `0` | When the route reports no window | Window the meter uses for occupancy; 0 uses the routed value. |

The tool set is not configurable: the mode always keeps the single `bash` tool.
Turning the mode itself on or off is a Session action (`/freehand`), not a
setting. Budgets warn rather than stop: DSH would otherwise swallow the user's
message, so the model is told to wrap up instead. The four cost fields sit in a
collapsed **Model cost** group on the page, whose summary shows the current
prices (or "not set").

Fields are volatile: a save applies to the next turn without reloading the row.
They can also be edited in the profile's `cordis.patch.yml`:

```yaml
- insert:
    - id: freehand
      name: dsh-freehand
      config:
        priceInput: 0.27
        priceCached: 0.07
        priceOutput: 1.1
        currency: USD
```

## Permissions

The Host half registers one Session projection, one `/freehand` command, an
agent-scoped prompt waterfall, an agent-scoped pre-step listener, a scoped tool
restriction, and reads the optional `tokenMeter` service. It does not execute
commands, read files, or call a model itself. The Browser half registers a
composer strip and the row's configuration page.

## Limitations

- A preset that declares its own complete prompt section (`minimal`) keeps that
  prompt: the waterfall cannot replace it. The rest of the mode still applies.
- Under the PTC preset the transport tool is `run_code`, which cannot be
  restricted, so the tool set is not narrowed there.
- `AGENTS.md` content already admitted before `/freehand on` stays in history;
  the drop only affects steps entering from then on.
- Automatic compaction is deployment configuration (`dsh-compaction-basic`);
  it cannot be disabled per Session. The prompt says so instead of pretending
  the model can edit its context.
- Cost is a user-supplied estimate, not a bill.
- Subagents are separate Sessions and are unaffected.
- Reloading the plugin does not re-assemble the mode on agents that are already
  live; send `/freehand on` again in those Sessions.
