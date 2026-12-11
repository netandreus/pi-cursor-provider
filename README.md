<div align="center">
  <img src="logo.png" alt="Pi Cursor Provider" width="400" />
</div>

# pi-cursor-provider

[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js ≥20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org)
[![Pi package](https://img.shields.io/badge/pi-package-00b4d8.svg)](https://github.com/badlogic/pi-mono)
[![Cursor](https://img.shields.io/badge/Cursor-AI_IDE-000000?logo=cursor&logoColor=white)](https://cursor.com)

A [Pi Coding Agent](https://github.com/badlogic/pi-mono) custom provider that routes model requests through the **Cursor Agent CLI**, enabling you to use any model available on your Cursor subscription — Claude (Opus, Sonnet), GPT, Gemini, Grok, and more — from inside Pi.

No separate API keys are needed for the models themselves. Authentication is handled by the Cursor CLI using your existing Cursor account.

![Pi with Cursor Agent — Auto model in Cursor IDE](screenshot.png)

---

## Contents
- [pi-cursor-provider](#pi-cursor-provider)
  - [Contents](#contents)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
    - [Option A — Install from npm (recommended)](#option-a--install-from-npm-recommended)
    - [Option B — Install from source](#option-b--install-from-source)
    - [Option C — Try without installing](#option-c--try-without-installing)
  - [Uninstall](#uninstall)
    - [Option A — Installed from npm (recommended)](#option-a--installed-from-npm-recommended)
    - [Option B — Installed from source](#option-b--installed-from-source)
  - [Authentication](#authentication)
    - [First-time setup](#first-time-setup)
    - [Auth commands inside Pi](#auth-commands-inside-pi)
    - [Verify auth](#verify-auth)
  - [Usage](#usage)
  - [Available models](#available-models)
    - [Model reference table](#model-reference-table)
  - [Configuration](#configuration)
  - [How it works](#how-it-works)
  - [Tool calls](#tool-calls)
  - [Installing and enabling MCP tools in Cursor Agent for Pi](#installing-and-enabling-mcp-tools-in-cursor-agent-for-pi)
  - [Image input](#image-input)
  - [Limitations](#limitations)
  - [Troubleshooting](#troubleshooting)
  - [References](#references)
  - [License](#license)


---

## Prerequisites

| Requirement | Details |
|---|---|
| [Pi Coding Agent](https://github.com/badlogic/pi-mono) | `npm install -g @mariozechner/pi-coding-agent` (v0.53.0+) |
| [Cursor Agent CLI](https://cursor.com/docs/cli/overview) | Installed and available on `PATH` (or provide the path via `CURSOR_AGENT_PATH`) |
| Cursor account | Free or paid; available models depend on your subscription |

---

## Installation

### Option A — Install from npm (recommended)

```bash
pi install npm:@netandreus/pi-cursor-provider
```

Or for project-local install:

```bash
pi install npm:@netandreus/pi-cursor-provider -l
```

### Option B — Install from source

From the repository root:

```bash
git clone https://github.com/netandreus/pi-cursor-provider.git
cd pi-cursor-provider
pi install .
```

### Option C — Try without installing

```bash
pi -e npm:@netandreus/pi-cursor-provider
```

## Uninstall

### Option A — Installed from npm (recommended)
```bash
pi remove npm:@netandreus/pi-cursor-provider
```

### Option B — Installed from source
```bash
# You can find installed path right after running "pi"
pi remove ~/sandbox/pi-cursor-provider
```
---

## Authentication

The provider delegates authentication entirely to the Cursor CLI. Your Cursor credentials are stored and managed by the CLI itself (`~/.cursor/`).

### First-time setup

```bash
# Option 1 — Interactive browser-based login (recommended)
agent login

# Option 2 — API key
export CURSOR_API_KEY=your_cursor_api_key
```

If `CURSOR_API_KEY` is set it is forwarded to every `agent` subprocess via `--api-key` automatically.

### Auth commands inside Pi

After loading the extension you can manage auth without leaving Pi. These commands appear in the command palette (e.g. when you type `/cur`):

| Command | Description |
|---|---|
| `/cursor-login` | Log in to Cursor (runs `agent login`) |
| `/cursor-status` | Show Cursor authentication status (runs `agent status`) |
| `/cursor-logout` | Log out of Cursor (runs `agent logout`) |
| `/cursor-models-refresh` | Refresh the cached Cursor model catalog (runs `agent models`) |

### Verify auth

```bash
agent status
# or inside Pi:
# /cursor-status
```

Expected output when authenticated:
```
 ✓ Logged in as you@example.com
```

---

## Usage

After loading the extension, select a Cursor model with the `/model` command:

```
/model cursor/default
/model cursor/claude-sonnet-5-5
/model cursor/gpt-5.4
/model cursor/gemini-4-carbon
```

You can also specify the model on the command line:

```bash
pi -e npm:@netandreus/pi-cursor-provider --provider cursor --model default
```

Or pipe a prompt non-interactively:

```bash
echo "Explain the main function in this file" | \
  pi -e npm:@netandreus/pi-cursor-provider --provider cursor --model claude-sonnet-5-5
```

---

## Available models

At startup the extension registers models from a **disk cache** (`~/.pi/agent/cursor-models-cache.json`, or `CURSOR_MODELS_CACHE`) so Pi does not block on `agent models` (which commonly takes ~2–3s). If the cache is missing or older than 24h, discovery runs after `session_start` in the background, then hot-updates the registered provider models.

If no cache exists yet, a built-in static fallback list is used immediately. If background discovery fails (CLI missing, not authenticated, timeout), the current list is kept — no crash, no user action needed.

Force a refresh anytime with `/cursor-models-refresh` (applies immediately; no restart required).

To see the models currently available to your account:

```bash
agent models
```

Models whose id contains `-thinking`, `-high`, `-xhigh`, or `-max-high` are marked as reasoning models in Pi. All other metadata (contextWindow, maxTokens) is derived from the static lookup table or set to safe defaults (200k context / 32k max tokens) for models not in the table.

When Pi sets a reasoning level, the provider passes `--reasoning-effort` to the CLI for models that support it.

### Model reference table

Subset of models supported by the provider. Use the **Canonical ID** with `/model cursor/<id>`. The full list is discoverable via `agent models`.

| Canonical ID | CLI model ID | Name | R| Canonical ID | CLI model ID | Name | Reasoning |
|---|---|---|---|
| `default` | `default` | Default | — |
| `composer-2.5` | `composer-2.5` | Composer 2.5 | — |
| `claude-opus-5-5` | `claude-opus-5-5` | Claude Opus 5.5 | yes |
| `claude-opus-5` | `claude-opus-5` | Claude Opus 5 | yes |
| `claude-opus-4-8` | `claude-opus-4-8` | Claude Opus 4.8 | yes |
| `claude-opus-4-7` | `claude-opus-4-7` | Claude Opus 4.7 | yes |
| `claude-opus-4-6` | `claude-opus-4-6` | Claude Opus 4.6 | yes |
| `claude-opus-4-5` | `claude-opus-4-5` | Claude Opus 4.5 | yes |
| `claude-sonnet-5-5` | `claude-sonnet-5-5` | Claude Sonnet 5.5 | yes |
| `claude-sonnet-5` | `claude-sonnet-5` | Claude Sonnet 5 | yes |
| `claude-sonnet-4-6` | `claude-sonnet-4-6` | Claude Sonnet 4.6 | yes |
| `claude-sonnet-4-5` | `claude-sonnet-4-5` | Claude Sonnet 4.5 | yes |
| `claude-sonnet-4` | `claude-sonnet-4` | Claude Sonnet 4 | — |
| `claude-haiku-5-5` | `claude-haiku-5-5` | Claude Haiku 5.5 | — |
| `claude-haiku-4-5` | `claude-haiku-4-5` | Claude Haiku 4.5 | — |
| `claude-fable-5-2` | `claude-fable-5-2` | Claude Fable 5.2 | yes |
| `claude-fable-5-1` | `claude-fable-5-1` | Claude Fable 5.1 | yes |
| `claude-fable-5` | `claude-fable-5` | Claude Fable 5 | yes |
| `gpt-6.2-sol` | `gpt-6.2-sol` | GPT-6.2 Sol | yes |
| `gpt-6.1-sol` | `gpt-6.1-sol` | GPT-6.1 Sol | yes |
| `gpt-6-sol` | `gpt-6-sol` | GPT-6 Sol | yes |
| `gpt-6.2-astra` | `gpt-6.2-astra` | GPT-6.2 Astra | yes |
| `gpt-6-astra` | `gpt-6-astra` | GPT-6 Astra | yes |
| `gpt-6.1-terra` | `gpt-6.1-terra` | GPT-6.1 Terra | yes |
| `gpt-6-luna` | `gpt-6-luna` | GPT-6 Luna | yes |
| `gpt-5.6-sol` | `gpt-5.6-sol` | GPT-5.6 Sol | yes |
| `gpt-5.6-terra` | `gpt-5.6-terra` | GPT-5.6 Terra | yes |
| `gpt-5.6-luna` | `gpt-5.6-luna` | GPT-5.6 Luna | yes |
| `gpt-5.5` | `gpt-5.5` | GPT-5.5 | yes |
| `gpt-5.4` | `gpt-5.4` | GPT-5.4 | yes |
| `gpt-5.4-mini` | `gpt-5.4-mini` | GPT-5.4 Mini | — |
| `gpt-5.4-nano` | `gpt-5.4-nano` | GPT-5.4 Nano | — |
| `gpt-5.3-codex` | `gpt-5.3-codex` | GPT-5.3 Codex | yes |
| `gpt-5.2` | `gpt-5.2` | GPT-5.2 | yes |
| `gpt-5.1` | `gpt-5.1` | GPT-5.1 | yes |
| `gpt-5-mini` | `gpt-5-mini` | GPT-5 Mini | — |
| `gemini-4-neon` | `gemini-4-neon` | Gemini 4 Neon | — |
| `gemini-4-carbon` | `gemini-4-carbon` | Gemini 4 Carbon | — |
| `gemini-4-hydrogen` | `gemini-4-hydrogen` | Gemini 4 Hydrogen | — |
| `gemini-4-argon` | `gemini-4-argon` | Gemini 4 Argon | — |
| `gemini-3.8-flash` | `gemini-3.8-flash` | Gemini 3.8 Flash | — |
| `gemini-3.1-pro` | `gemini-3.1-pro` | Gemini 3.1 Pro | — |
| `gemini-3.5-flash` | `gemini-3.5-flash` | Gemini 3.5 Flash | — |
| `gemini-3-flash` | `gemini-3-flash` | Gemini 3 Flash | — |
| `gemini-2.5-flash` | `gemini-2.5-flash` | Gemini 2.5 Flash | — |
| `grok-4.7` | `grok-4.7` | Grok 4.7 | — |
| `grok-4.6` | `grok-4.6` | Grok 4.6 | — |
| `grok-4.5` | `grok-4.5` | Grok 4.5 | — |
| `muse-spark-1.3` | `muse-spark-1.3` | Muse Spark 1.3 | — |
| `muse-wonder-1.0` | `muse-wonder-1.0` | Muse Wonder 1.0 | — |
| `muse-ember-1.1` | `muse-ember-1.1` | Muse Ember 1.1 | — |
| `kimi-k3` | `kimi-k3` | Kimi K3 | — |
| `kimi-k2.7-code` | `kimi-k2.7-code` | Kimi K2.7 Code | — |
| `glm-5.2` | `glm-5.2` | GLM 5.2 | — |
| `glm-5p3` | `glm-5p3` | GLM 5P3 | — |
| `glm-5p3-flash` | `glm-5p3-flash` | GLM 5P3 Flash | — |
| `deepseek-v41-flash-1017` | `deepseek-v41-flash-1017` | DeepSeek V41 Flash 1017 | — |
riable | Default | Description |
|---|---|---|
| `CURSOR_AGENT_PATH` | `agent` | Full path to the Cursor Agent CLI binary. |
| `AGENT_PATH` | `agent` | Fallback if `CURSOR_AGENT_PATH` is not set. |
| `CURSOR_API_KEY` | *(none)* | Cursor API key; passed to CLI via `--api-key` if set. |
| `CURSOR_MODELS_CACHE` | `~/.pi/agent/cursor-models-cache.json` | Path to the on-disk model catalog cache used for non-blocking startup. |

Example:

```bash
export CURSOR_AGENT_PATH=$HOME/.local/bin/agent
pi -e npm:@netandreus/pi-cursor-provider --provider cursor --model default
```

---

## How it works

Each Pi turn spawns a Cursor Agent CLI subprocess:

```
agent --print --output-format stream-json --model <id> --trust --workspace <cwd> "<prompt>"
```

The extension serialises the Pi conversation (system prompt + message history) into a single text prompt that is passed to the CLI. The CLI's NDJSON stdout is read line-by-line; `type: "assistant"` events are mapped to Pi stream events (`text_start`, `text_delta`, `text_end`, `done`).

- **Multi-turn context**: The full message history is serialised as a prefixed transcript (`[User] / [Assistant] / [Tool result]`) and sent as a single prompt. Cursor manages its own internal conversation from that point.
- **Token usage**: Cursor CLI does not expose token counts; usage is reported as 0.
- **Cost tracking**: Models are registered with `cost: 0` since billing goes through your Cursor subscription.

---

## Tool calls

When the Cursor CLI uses tools (Read, Write, Shell, Grep, Ls, Glob, etc.) during a turn, the extension displays those calls inline with the assistant text.

The **Cursor CLI executes all tools** itself — Pi only observes and displays them. Tool arguments and results originate in the Cursor agent's execution environment, not in Pi's tool system.

Supported Cursor CLI tools that appear in Pi's output:

| CLI event key | Display name |
|---|---|
| `shellToolCall` | Shell |
| `readToolCall` | Read |
| `editToolCall` | Edit |
| `writeToolCall` | Write |
| `deleteToolCall` | Delete |
| `grepToolCall` | Grep |
| `globToolCall` | Glob |
| `lsToolCall` | Ls |
| `todoToolCall` | Todo |
| `webFetchToolCall` | WebFetch |
| `webSearchToolCall` | WebSearch |

---

## Installing and enabling MCP tools in Cursor Agent for Pi

To use Pi-related MCP tools (e.g. `pi-auto`) when the Cursor Agent runs on behalf of Pi, connect the MCP server, enable it for the agent, and allow its tools in the CLI config.

### 1. Connect MCP server to agent

Add the server to `~/.cursor/mcp.json`. Example for `pi-auto`:

```bash
cat ~/.cursor/mcp.json
```

```json
{
  "mcpServers": {
    "pi-auto": {
      "command": "pi-auto-mcp",
      "lifecycle": "keep-alive",
      "directTools": true
    }
  }
}
```

### 2. Enable the MCP server

List MCP servers; new ones need approval:

```bash
agent mcp list
```

Example output:
```
pi-auto: not loaded (needs approval)
```

Enable and approve the server:

```bash
agent mcp enable pi-auto
```

Example output:
```
✓ Enabled and approved MCP server: pi-auto
```

Verify tools are available:

```bash
agent mcp list-tools pi-auto
```

Example output:
```
Tools for pi-auto (8):
- pi_get_priority ()
- pi_get_provider (scope, projectPath)
- pi_get_strategy ()
- pi_get_usage (period)
- pi_set_priority (priority)
- pi_set_provider (provider, model, scope, projectPath)
- pi_set_strategy (strategy)
- pi_suggest_provider (period)
```

### 3. Allow tools from this MCP

Ensure `~/.cursor/cli-config.json` allows the MCP tools. For example:

```json
"permissions": {
  "allow": [
    "Shell(ls)",
    "Mcp(pi-auto:*)"
  ],
  "deny": []
}
```

`Mcp(pi-auto:*)` lets the agent use any tool from the `pi-auto` server.

---

## Image input

The Cursor Agent CLI does **not** support image attachments in `--print` mode. When Pi messages contain images (e.g. screenshots), the provider serialises them as a textual placeholder:

```
[Image: image/png, ~48320 bytes — note: image input is not supported by the Cursor Agent CLI; the visual content cannot be passed through]
```

- The text of the conversation is still sent and a response is returned.
- The model is informed that an image was attached but cannot see its contents.
- Models are registered with `input: ["text"]` only to reflect this limitation.

Image input will be enabled automatically if a future Cursor CLI version adds an attachment flag.

---

## Limitations

- Image content cannot be passed to the model (Cursor CLI limitation — see above).
- Multi-turn history is serialised as plain text; very long conversations may exceed the model's context window.
- Token usage is always reported as 0 (the Cursor CLI does not expose token counts).

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `spawn agent ENOENT` | `agent` binary not on PATH | Set `CURSOR_AGENT_PATH=/path/to/agent` |
| Empty response / hangs | Not logged in to Cursor | Run `agent login` or set `CURSOR_API_KEY` |
| `No models available` | Cursor CLI cannot reach the API | Check internet connection and `agent status` |
| Error on a specific model | Model not in your subscription | Run `agent models` or `/cursor-models-refresh` |
| Missing newly released models | Cache still serving previous catalog | Run `/cursor-models-refresh` |
| NDJSON parse errors | Unexpected CLI output | Check stderr; update Cursor Agent CLI |

---

## References

- [Cursor Agent CLI — Overview](https://cursor.com/docs/cli/overview)
- [Pi](https://pi.dev/)

---

## License

[MIT](LICENSE)
