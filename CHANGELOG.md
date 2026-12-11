# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.5]

### Changed

- **Model catalog**: Updated the static fallback list to the current `agent models` catalog (57 models), including Claude Opus/Sonnet/Haiku/Fable 5.x, GPT-6 / GPT-5.x, Gemini 4, Grok 4.x, Muse, Kimi, GLM, and DeepSeek.
- **Model discovery parser**: Accept the current bullet-list `agent models` output (`- id` / `* id (default)`). The previous `id - Name` parser matched zero models on current CLI output.
- **Aliases**: Legacy short ids (`auto`, `sonnet-4.5`, `opus-4.6`, …) still resolve when selected, but are not listed as separate catalog entries.
- **Reasoning**: Forward Pi reasoning level to the CLI via `--reasoning-effort`.

## [0.1.2]

### Added

- **Duration and TTFT**: Assistant messages now include optional `duration` (total turn time) and `ttft` (time to first token) for display or logging.
- **Canonical model ID mapping**: You can select models by canonical IDs (e.g. `claude-sonnet-4-5`). When Pi provides a reasoning/thinking level, the provider resolves to the correct CLI model (e.g. thinking variant). Unmapped model IDs continue to work as before.
- **README model reference table**: Documented available models in a single table (Canonical ID, CLI model ID, Name, Reasoning) and noted that canonical IDs can use the thinking variant when reasoning is enabled.
- **Tooling**: `npm run lint` (Biome check), `npm run format` (Biome check --write), and `npm run typecheck` (TypeScript noEmit). Added `biome.json` and `tsconfig.json`.

## [0.1.1]

Small fixes.

## [0.1.0]

Initial release with Cursor Agent CLI provider, dynamic model discovery, and auth commands.