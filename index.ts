/**
 * Pi Cursor Provider Extension
 *
 * Routes Pi model requests through the Cursor Agent CLI (`agent`) so that any
 * active Cursor subscription can be used from inside Pi.
 *
 * Authentication is handled by the CLI itself — run `agent login` (or set the
 * CURSOR_API_KEY environment variable) before using this provider.
 *
 * Usage:
 *   pi install npm:@netandreus/pi-cursor-provider
 *   # Then /model cursor/<model-id>, e.g. /model cursor/claude-sonnet-5-5
 *
 * Configuration env vars:
 *   CURSOR_AGENT_PATH   Path to the Cursor Agent CLI binary (default: "agent")
 *   CURSOR_API_KEY      API key for Cursor (used by the agent subprocess if set)
 *   CURSOR_MODELS_CACHE Path to cached model catalog JSON (default: ~/.pi/agent/cursor-models-cache.json)
 */

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import type {
  Api,
  AssistantMessage,
  AssistantMessageEventStream,
  Context,
  Model,
  SimpleStreamOptions,
  TextContent,
} from "@mariozechner/pi-ai";
import { createAssistantMessageEventStream } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";

// ---------------------------------------------------------------------------
// Model definitions
// ---------------------------------------------------------------------------

interface CursorModelDef {
  id: string;
  name: string;
  reasoning: boolean;
  contextWindow: number;
  maxTokens: number;
}

/**
 * Static fallback list. Used when `agent models` fails or times out, and as
 * an attribute lookup table for models discovered dynamically.
 *
 * Source: `agent models` output (Cursor / unified Agent CLI, 2026-12-11).
 */
const STATIC_MODELS: CursorModelDef[] = [
  // Default / Auto
  { id: "default", name: "Default", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  // Composer
  { id: "composer-2.5", name: "Composer 2.5", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  // Claude Opus
  { id: "claude-opus-5-5", name: "Claude Opus 5.5", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-opus-5", name: "Claude Opus 5", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-opus-4-8", name: "Claude Opus 4.8", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-opus-4-7", name: "Claude Opus 4.7", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-opus-4-6", name: "Claude Opus 4.6", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-opus-4-5", name: "Claude Opus 4.5", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  // Claude Sonnet
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-sonnet-5", name: "Claude Sonnet 5", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-sonnet-4", name: "Claude Sonnet 4", reasoning: false, contextWindow: 200000, maxTokens: 32000 },
  // Claude Haiku
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", reasoning: false, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-haiku-4-5", name: "Claude Haiku 4.5", reasoning: false, contextWindow: 200000, maxTokens: 32000 },
  // Claude Fable
  { id: "claude-fable-5-2", name: "Claude Fable 5.2", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-fable-5-1", name: "Claude Fable 5.1", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  { id: "claude-fable-5", name: "Claude Fable 5", reasoning: true, contextWindow: 200000, maxTokens: 32000 },
  // GPT
  { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-6.1-sol", name: "GPT-6.1 Sol", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-6-sol", name: "GPT-6 Sol", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.6-sol", name: "GPT-5.6 Sol", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.5", name: "GPT-5.5", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-6.2-astra", name: "GPT-6.2 Astra", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-6-astra", name: "GPT-6 Astra", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-6.1-terra", name: "GPT-6.1 Terra", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.6-terra", name: "GPT-5.6 Terra", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.3-codex", name: "GPT-5.3 Codex", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.4", name: "GPT-5.4", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.2", name: "GPT-5.2", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-6-luna", name: "GPT-6 Luna", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.6-luna", name: "GPT-5.6 Luna", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.4-mini", name: "GPT-5.4 Mini", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.4-nano", name: "GPT-5.4 Nano", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5.1", name: "GPT-5.1", reasoning: true, contextWindow: 200000, maxTokens: 32768 },
  { id: "gpt-5-mini", name: "GPT-5 Mini", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  // Gemini
  { id: "gemini-4-neon", name: "Gemini 4 Neon", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  { id: "gemini-4-carbon", name: "Gemini 4 Carbon", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  { id: "gemini-4-argon", name: "Gemini 4 Argon", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  { id: "gemini-3.1-pro", name: "Gemini 3.1 Pro", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  { id: "gemini-3-flash", name: "Gemini 3 Flash", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  { id: "gemini-3.5-flash", name: "Gemini 3.5 Flash", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", reasoning: false, contextWindow: 1000000, maxTokens: 65536 },
  // Grok
  { id: "grok-4.7", name: "Grok 4.7", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "grok-4.6", name: "Grok 4.6", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "grok-4.5", name: "Grok 4.5", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  // Muse
  { id: "muse-spark-1.3", name: "Muse Spark 1.3", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "muse-wonder-1.0", name: "Muse Wonder 1.0", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "muse-ember-1.1", name: "Muse Ember 1.1", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  // Other
  { id: "kimi-k3", name: "Kimi K3", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "kimi-k2.7-code", name: "Kimi K2.7 Code", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "glm-5.2", name: "GLM 5.2", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "glm-5p3", name: "GLM 5P3", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "glm-5p3-flash", name: "GLM 5P3 Flash", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
  { id: "deepseek-v41-flash-1017", name: "DeepSeek V41 Flash 1017", reasoning: false, contextWindow: 200000, maxTokens: 32768 },
];

/** Fast lookup: static model id → definition */
const STATIC_MODELS_MAP = new Map<string, CursorModelDef>(
  STATIC_MODELS.map((m) => [m.id, m]),
);

// ---------------------------------------------------------------------------
// Canonical model ID mapping and legacy CLI aliases
// Current CLI ids are listed as-is. Legacy short ids resolve via CLI_ALIASES.
// ---------------------------------------------------------------------------

type ReasoningLevel = "minimal" | "low" | "medium" | "high" | "xhigh";

interface ModelVariants {
  default: string;
  minimal?: string;
  low?: string;
  medium?: string;
  high?: string;
  xhigh?: string;
}

/**
 * Canonical families with reasoning-level variants.
 * Current CLI model ids are already canonical; this map is empty unless a
 * family exposes separate CLI ids per effort level again.
 */
const MODEL_MAP: Record<string, ModelVariants> = {};

/**
 * Legacy Pi / Cursor CLI ids → current CLI ids.
 * Applied only when resolving a selected model for the CLI (not when listing).
 */
const CLI_ALIASES: Record<string, string> = {
  auto: "default",
  "composer-1": "composer-2.5",
  "composer-1.5": "composer-2.5",
  grok: "grok-4.7",
  "grok-code-fast-1": "grok-4.7",
  "gemini-3-pro": "gemini-3.1-pro",
  "gemini-3-pro-preview": "gemini-3.1-pro",
  "gemini-3-flash-preview": "gemini-3-flash",
  "sonnet-4.5": "claude-sonnet-4-5",
  "sonnet-4.5-thinking": "claude-sonnet-4-5",
  "sonnet-4.6": "claude-sonnet-4-6",
  "sonnet-4.6-thinking": "claude-sonnet-4-6",
  "opus-4.5": "claude-opus-4-5",
  "opus-4.5-thinking": "claude-opus-4-5",
  "opus-4.6": "claude-opus-4-6",
  "opus-4.6-thinking": "claude-opus-4-6",
};

const cursorDefaultToCanonical = new Map<string, string>();
const allMappedCursorIds = new Set<string>();
for (const [canonicalId, variants] of Object.entries(MODEL_MAP)) {
  if (variants.default) cursorDefaultToCanonical.set(variants.default, canonicalId);
  for (const cursorId of Object.values(variants)) {
    if (cursorId) allMappedCursorIds.add(cursorId);
  }
}

/**
 * Convert a Cursor CLI model ID to its canonical ID.
 * Returns null for variant-only IDs (e.g. thinking); they are not shown as separate models.
 * Returns the id as-is for unmapped models.
 */
function toCanonicalId(cursorId: string): string | null {
  const canonical = cursorDefaultToCanonical.get(cursorId);
  if (canonical) return canonical;
  if (allMappedCursorIds.has(cursorId)) return null;
  return cursorId;
}

/**
 * Resolve a canonical model ID (and optional reasoning level) to the Cursor CLI model ID.
 * Returns the id as-is for unmapped models.
 */
function toCursorId(canonicalId: string, reasoning?: string): string {
  const resolved = CLI_ALIASES[canonicalId] ?? canonicalId;
  const family = MODEL_MAP[resolved] ?? MODEL_MAP[canonicalId];
  if (!family) return resolved;
  const level = reasoning as ReasoningLevel | undefined;
  const variant = level && family[level];
  return variant ?? family.default ?? resolved;
}

// ---------------------------------------------------------------------------
// Dynamic model discovery via `agent models`
// ---------------------------------------------------------------------------

/** Timeout (ms) for `agent models` discovery call. */
const DISCOVERY_TIMEOUT_MS = 15_000;

/**
 * Infer the `reasoning` flag for a model that is not in the static list.
 * Models whose id ends with -thinking, -high, -xhigh, -max-high, or -max are
 * treated as reasoning/extended-thinking models.
 */
function inferReasoning(id: string): boolean {
  return /(-thinking|-high|-xhigh|-max-high)$/.test(id);
}

/**
 * Build a display name for a model id that is not in the static table.
 * Example: "claude-opus-5-5" → "Claude Opus 5.5".
 */
function humanizeModelId(id: string): string {
  if (id === "default" || id === "auto") return id === "auto" ? "Auto" : "Default";
  const acronyms = new Set(["gpt", "glm", "cli", "api"]);
  const tokens = id.split("-");
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (/^\d+$/.test(t) && i + 1 < tokens.length && /^\d+$/.test(tokens[i + 1]!)) {
      out.push(`${t}.${tokens[i + 1]}`);
      i++;
      continue;
    }
    if (acronyms.has(t.toLowerCase())) {
      out.push(t.toUpperCase());
    } else if (/^\d/.test(t) || /^v\d/i.test(t) || /^\d+p\d+/i.test(t)) {
      out.push(t);
    } else {
      out.push(t.charAt(0).toUpperCase() + t.slice(1));
    }
  }
  return out.join(" ");
}

/**
 * Default context window for a discovered model id.
 */
function defaultContextWindow(id: string): number {
  if (id.startsWith("gemini-")) return 1_000_000;
  return 200_000;
}

/**
 * Default max tokens for a discovered model id.
 */
function defaultMaxTokens(id: string): number {
  if (id.startsWith("gemini-")) return 65_536;
  if (id.startsWith("claude-")) return 32_000;
  return 32_768;
}

/**
 * Parse the text output of `agent models` into a list of model definitions.
 *
 * Supports both formats:
 *   Current: "  - model-id" / "  * model-id (default)"
 *   Legacy:  "model-id - Display Name  [(current|default)]"
 */
function parseAgentModelsOutput(output: string): CursorModelDef[] {
  const results: CursorModelDef[] = [];
  // Current CLI format: "  - model-id" or "  * model-id (default)"
  const bulletRe = /^[*-]\s+([a-zA-Z0-9][a-zA-Z0-9._-]*)(?:\s+\((?:current|default|current,\s*default)\))?$/;
  // Older format: "model-id - Display Name  (optional flags)"
  const lineRe = /^([a-zA-Z0-9][a-zA-Z0-9._-]*)\s+-\s+(.+?)(?:\s+\((?:current|default|current,\s*default)\))?$/;

  for (const line of output.split("\n")) {
    const trimmed = line.trim();
    if (
      !trimmed ||
      trimmed.startsWith("Available") ||
      trimmed.startsWith("Tip:") ||
      trimmed.startsWith("You are") ||
      trimmed.startsWith("Default model:")
    ) {
      continue;
    }

    const bulletMatch = bulletRe.exec(trimmed);
    if (bulletMatch) {
      const id = bulletMatch[1]!.trim();
      const known = STATIC_MODELS_MAP.get(id);
      results.push({
        id,
        name: known?.name ?? humanizeModelId(id),
        reasoning: known?.reasoning ?? inferReasoning(id),
        contextWindow: known?.contextWindow ?? defaultContextWindow(id),
        maxTokens: known?.maxTokens ?? defaultMaxTokens(id),
      });
      continue;
    }

    const match = lineRe.exec(trimmed);
    if (!match) continue;

    const id = match[1]!.trim();
    const rawName = match[2]!.trim();

    // Use static attributes if available, otherwise infer
    const known = STATIC_MODELS_MAP.get(id);
    results.push({
      id,
      name: rawName,
      reasoning: known?.reasoning ?? inferReasoning(id),
      contextWindow: known?.contextWindow ?? defaultContextWindow(id),
      maxTokens: known?.maxTokens ?? defaultMaxTokens(id),
    });
  }
  return results;
}

/**
 * Run `agent models` and return the parsed model list.
 * Rejects if the CLI exits with an error, produces no usable output, or
 * exceeds the discovery timeout.
 */
function runAgentModels(agentPath: string): Promise<CursorModelDef[]> {
  return new Promise((resolve, reject) => {
    const args = ["models"];
    if (process.env["CURSOR_API_KEY"]) {
      args.unshift("--api-key", process.env["CURSOR_API_KEY"]);
    }

    let stdout = "";
    let stderr = "";
    const child = spawn(agentPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });

    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`agent models timed out after ${DISCOVERY_TIMEOUT_MS}ms`));
    }, DISCOVERY_TIMEOUT_MS);

    child.stdout?.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });

    child.on("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(new Error(`agent models exited with code ${code}: ${stderr.trim()}`));
        return;
      }
      const models = parseAgentModelsOutput(stdout);
      if (models.length === 0) {
        reject(new Error("agent models returned no models"));
        return;
      }
      resolve(models);
    });
  });
}

// ---------------------------------------------------------------------------
// Prompt serialisation
// Serialises the Pi context into a single text prompt for the CLI.
// Cursor CLI receives the conversation as one -p "..." argument; multi-turn
// history is included as a prefixed transcript (best-effort).
// ---------------------------------------------------------------------------

/**
 * Convert a content block (text or image) to a plain string for the CLI prompt.
 * Images are serialised as a textual placeholder because the Cursor Agent CLI
 * (v2026.02.13) does not support image attachments in the `--print` prompt.
 * The placeholder preserves the image's MIME type and byte-size so the model
 * can at least acknowledge that an image was intended.
 */
function contentBlockToText(block: TextContent | import("@mariozechner/pi-ai").ImageContent): string {
  if (block.type === "text") return block.text;
  // ImageContent: { type: "image", data: string (base64), mimeType: string }
  const bytes = Math.round((block.data.length * 3) / 4);
  return `[Image: ${block.mimeType}, ~${bytes} bytes — note: image input is not supported by the Cursor Agent CLI; the visual content cannot be passed through]`;
}

function serializeContext(context: Context): string {
  const lines: string[] = [];

  if (context.systemPrompt) {
    lines.push(`[System]\n${context.systemPrompt}\n`);
  }

  for (const msg of context.messages) {
    if (msg.role === "user") {
      const text =
        typeof msg.content === "string"
          ? msg.content
          : msg.content.map(contentBlockToText).join("\n");
      lines.push(`[User]\n${text}`);
    } else if (msg.role === "assistant") {
      const text = msg.content
        .filter((c): c is TextContent => c.type === "text")
        .map((c) => c.text)
        .join("\n");
      if (text.trim()) {
        lines.push(`[Assistant]\n${text}`);
      }
    } else if (msg.role === "toolResult") {
      const text = msg.content.map(contentBlockToText).join("\n");
      if (text.trim()) {
        lines.push(`[Tool result: ${msg.toolName}]\n${text}`);
      }
    }
  }

  return lines.join("\n\n");
}

// ---------------------------------------------------------------------------
// NDJSON event types — Cursor CLI stream-json shape
// ---------------------------------------------------------------------------

interface CursorAssistantEvent {
  type: "assistant";
  message: { role: "assistant"; content: Array<{ type: "text"; text: string }> };
  session_id: string;
}

/**
 * A single Cursor CLI tool call (the value keyed by tool name).
 * The key is the tool name in camelCase (e.g. "shellToolCall", "readToolCall").
 * args are present on both started and completed; result only on completed.
 */
interface CursorToolCallPayload {
  args: Record<string, unknown>;
  result?: {
    success?: Record<string, unknown>;
    rejected?: { reason?: string };
    error?: { message?: string };
  };
}

interface CursorToolCallEvent {
  type: "tool_call";
  subtype: "started" | "completed";
  /** The outer object has exactly one key: the tool name (e.g. "shellToolCall"). */
  tool_call: Record<string, CursorToolCallPayload>;
}

interface CursorResultEvent {
  type: "result";
  subtype: string;
  duration_ms: number;
}

type CursorStreamEvent =
  | CursorAssistantEvent
  | CursorToolCallEvent
  | CursorResultEvent
  | { type: string };

function parseLine(line: string): CursorStreamEvent | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as CursorStreamEvent;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Tool name mapping — CLI camelCase key → Pi display name
// ---------------------------------------------------------------------------

const TOOL_NAME_MAP: Record<string, string> = {
  shellToolCall: "Shell",
  readToolCall: "Read",
  editToolCall: "Edit",
  writeToolCall: "Write",
  deleteToolCall: "Delete",
  grepToolCall: "Grep",
  globToolCall: "Glob",
  lsToolCall: "Ls",
  todoToolCall: "Todo",
  updateTodosToolCall: "UpdateTodos",
  findToolCall: "Find",
  webFetchToolCall: "WebFetch",
  webSearchToolCall: "WebSearch",
};

/** Convert a CLI tool event key (e.g. "shellToolCall") to a Pi tool name. */
function toPiToolName(cliKey: string): string {
  return TOOL_NAME_MAP[cliKey] ?? cliKey.replace(/ToolCall$/, "");
}

// ---------------------------------------------------------------------------
// streamSimple — the custom backend for the cursor provider
// ---------------------------------------------------------------------------

function streamCursorCli(
  model: Model<Api>,
  context: Context,
  options?: SimpleStreamOptions,
): AssistantMessageEventStream {
  const stream = createAssistantMessageEventStream();

  (async () => {
    const startTime = Date.now();
    let firstTokenTime: number | undefined;

    const output: AssistantMessage & { duration?: number; ttft?: number } = {
      role: "assistant",
      content: [],
      api: model.api,
      provider: model.provider,
      model: model.id,
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
      stopReason: "stop",
      timestamp: Date.now(),
    };

    const setTiming = () => {
      output.duration = Date.now() - startTime;
      output.ttft = firstTokenTime != null ? firstTokenTime - startTime : undefined;
    };

    try {
      const agentPath =
        process.env["CURSOR_AGENT_PATH"] ??
        process.env["AGENT_PATH"] ??
        "agent";

      const workspacePath = process.cwd();
      const prompt = serializeContext(context);
      const reasoningLevel = (options as { reasoning?: string })?.reasoning;
      const cliModelId = toCursorId(model.id, reasoningLevel);

      const args = [
        "--print",
        "--output-format", "stream-json",
        "--model", cliModelId,
        "--trust",
        "--workspace", workspacePath,
        prompt,
      ];

      if (reasoningLevel) {
        args.splice(args.indexOf(prompt), 0, "--reasoning-effort", reasoningLevel);
      }

      if (process.env["CURSOR_API_KEY"]) {
        args.unshift("--api-key", process.env["CURSOR_API_KEY"]);
      }

      stream.push({ type: "start", partial: output });

      const child = spawn(agentPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: process.env,
      });

      const onAbort = () => {
        child.kill("SIGTERM");
      };
      options?.signal?.addEventListener("abort", onAbort, { once: true });

      const stderrChunks: string[] = [];
      child.stderr?.on("data", (chunk: Buffer) => {
        stderrChunks.push(chunk.toString());
      });

      let textBlockOpen = false;
      let accumulatedText = "";

      const rl = createInterface({ input: child.stdout!, crlfDelay: Infinity });

      rl.on("line", (line: string) => {
        const event = parseLine(line);
        if (!event) return;

        if (event.type === "assistant") {
          const ae = event as CursorAssistantEvent;
          for (const block of ae.message.content) {
            if (block.type !== "text") continue;
            if (!block.text.trim()) continue;

            if (firstTokenTime === undefined) firstTokenTime = Date.now();
            if (!textBlockOpen) {
              output.content.push({ type: "text", text: "" });
              const idx = output.content.length - 1;
              stream.push({ type: "text_start", contentIndex: idx, partial: output });
              textBlockOpen = true;
            }

            const idx = output.content.length - 1;
            const textBlock = output.content[idx] as TextContent;
            textBlock.text += block.text;
            accumulatedText += block.text;
            stream.push({ type: "text_delta", contentIndex: idx, delta: block.text, partial: output });
          }
          return;
        }

        // Tool calls are rendered as informational text, not as Pi toolcall_*
        // events, to prevent Pi's agentic loop from re-invoking streamSimple.
        if (event.type === "tool_call") {
          const tce = event as CursorToolCallEvent;
          const cliKey = Object.keys(tce.tool_call)[0];
          if (!cliKey) return;
          const toolName = toPiToolName(cliKey);

          if (tce.subtype === "started") {
            const payload = tce.tool_call[cliKey];
            const argsSnippet = JSON.stringify(payload.args ?? {});
            const brief = argsSnippet.length > 120 ? argsSnippet.slice(0, 120) + "…" : argsSnippet;
            const marker = `\n⏳ [${toolName}] ${brief}\n`;

            if (!textBlockOpen) {
              output.content.push({ type: "text", text: "" });
              const idx = output.content.length - 1;
              stream.push({ type: "text_start", contentIndex: idx, partial: output });
              textBlockOpen = true;
            }
            const idx = output.content.length - 1;
            const textBlock = output.content[idx] as TextContent;
            textBlock.text += marker;
            accumulatedText += marker;
            stream.push({ type: "text_delta", contentIndex: idx, delta: marker, partial: output });
          }
        }
      });

      await new Promise<void>((resolve) => {
        child.on("close", (code) => {
          options?.signal?.removeEventListener("abort", onAbort);

          if (textBlockOpen) {
            const idx = output.content.length - 1;
            stream.push({ type: "text_end", contentIndex: idx, content: accumulatedText, partial: output });
            textBlockOpen = false;
          }

          if (options?.signal?.aborted) {
            output.stopReason = "aborted";
            setTiming();
            stream.push({ type: "error", reason: "aborted", error: output });
            stream.end();
            resolve();
            return;
          }

          if (code !== 0 && !accumulatedText) {
            const stderr = stderrChunks.join("").trim();
            output.stopReason = "error";
            output.errorMessage = stderr || `Cursor CLI exited with code ${code}`;
            setTiming();
            stream.push({ type: "error", reason: "error", error: output });
            stream.end();
            resolve();
            return;
          }

          setTiming();
          stream.push({ type: "done", reason: "stop", message: output });
          stream.end();
          resolve();
        });

        child.on("error", (err) => {
          options?.signal?.removeEventListener("abort", onAbort);
          output.stopReason = "error";
          output.errorMessage = err.message;
          setTiming();
          stream.push({ type: "error", reason: "error", error: output });
          stream.end();
          resolve();
        });
      });
    } catch (error) {
      output.stopReason = options?.signal?.aborted ? "aborted" : "error";
      output.errorMessage = error instanceof Error ? error.message : String(error);
      setTiming();
      stream.push({ type: "error", reason: output.stopReason, error: output });
      stream.end();
    }
  })();

  return stream;
}

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------

/**
 * Spawn `agent login` in an interactive child process so the user can
 * authenticate with Cursor from within a Pi session.
 * Returns a promise that resolves when login completes (exit 0) and rejects
 * on non-zero exit or spawn error.
 */
function runAgentLogin(agentPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const args: string[] = ["login"];
    // Suppress browser-open so login is purely CLI-driven (prints URL/code)
    const env = { ...process.env, NO_OPEN_BROWSER: "1" };

    const child = spawn(agentPath, args, {
      stdio: "inherit",
      env,
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`agent login exited with code ${code}`));
    });
  });
}

/**
 * Run `agent status` and return the trimmed output (e.g. "✓ Logged in as …").
 */
function runAgentStatus(agentPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let out = "";
    const child = spawn(agentPath, ["status"], {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    child.stdout?.on("data", (c: Buffer) => { out += c.toString(); });
    child.stderr?.on("data", (c: Buffer) => { out += c.toString(); });
    child.on("error", (err) => reject(err));
    child.on("close", () => resolve(out.trim()));
  });
}

// ---------------------------------------------------------------------------
// Extension entry point
// ---------------------------------------------------------------------------

/**
 * Build a ProviderModelConfig array from a list of CursorModelDef entries.
 * Uses canonical IDs where a mapping exists and omits variant-only entries.
 */
function toProviderModels(defs: CursorModelDef[]) {
  const seen = new Set<string>();
  return defs.flatMap((m) => {
    const canonicalId = toCanonicalId(m.id);
    if (canonicalId === null) return []; // variant-only; hide
    const id = canonicalId !== m.id ? canonicalId : m.id;
    if (seen.has(id)) return [];
    seen.add(id);
    return [
      {
        id,
        name: `${m.name} (Cursor)`,
        reasoning: m.reasoning,
        input: ["text"] as ("text" | "image")[],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: m.contextWindow,
        maxTokens: m.maxTokens,
      },
    ];
  });
}


// ---------------------------------------------------------------------------
// Model catalog cache (non-blocking startup)
// ---------------------------------------------------------------------------

/**
 * Cursor's `agent models` commonly takes ~2–3s. Awaiting it inside the
 * extension factory blocks Pi startup for every session. Instead we register
 * immediately from a disk cache (falling back to STATIC_MODELS) and refresh
 * the catalog from `session_start` when the cache is stale.
 *
 * Override path with CURSOR_MODELS_CACHE. Default TTL is 24h.
 */
const CACHE_PATH =
  process.env["CURSOR_MODELS_CACHE"] ??
  join(homedir(), ".pi", "agent", "cursor-models-cache.json");
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface ModelsCache {
  at: number;
  models: CursorModelDef[];
}

function loadModelsCache(): CursorModelDef[] | null {
  try {
    const parsed = JSON.parse(readFileSync(CACHE_PATH, "utf-8")) as ModelsCache;
    if (Array.isArray(parsed?.models) && parsed.models.length > 0) return parsed.models;
  } catch {
    // no cache yet
  }
  return null;
}

function saveModelsCache(models: CursorModelDef[]): void {
  try {
    mkdirSync(dirname(CACHE_PATH), { recursive: true });
    const tmpPath = `${CACHE_PATH}.${process.pid}.tmp`;
    writeFileSync(
      tmpPath,
      JSON.stringify({ at: Date.now(), models } satisfies ModelsCache),
    );
    renameSync(tmpPath, CACHE_PATH);
  } catch {
    // cache write is best-effort
  }
}

function cacheIsFresh(): boolean {
  try {
    const parsed = JSON.parse(readFileSync(CACHE_PATH, "utf-8")) as ModelsCache;
    return typeof parsed?.at === "number" && Date.now() - parsed.at < CACHE_TTL_MS;
  } catch {
    return false;
  }
}

/** Refresh cache from `agent models`. Safe to call without awaiting at session start. */
async function refreshModelsCache(agentPath: string): Promise<CursorModelDef[] | null> {
  try {
    const defs = await runAgentModels(agentPath);
    saveModelsCache(defs);
    return defs;
  } catch {
    return null;
  }
}

function registerCursorProvider(pi: ExtensionAPI, modelDefs: CursorModelDef[]): void {
  pi.registerProvider("cursor", {
    baseUrl: "cli://cursor-agent",
    apiKey: "CURSOR_API_KEY",
    api: "cursor-cli" as Api,
    models: toProviderModels(modelDefs),
    streamSimple: streamCursorCli,
  });
}

export default function (pi: ExtensionAPI) {
  const agentPath =
    process.env["CURSOR_AGENT_PATH"] ??
    process.env["AGENT_PATH"] ??
    "agent";

  // Non-blocking startup: register from cache (or static list) immediately.
  // Background discovery is deferred to session_start so factory-only
  // invocations (e.g. --list-models) do not spawn `agent models`.
  registerCursorProvider(pi, loadModelsCache() ?? STATIC_MODELS);

  pi.on("session_start", () => {
    if (!cacheIsFresh()) {
      void (async () => {
        const defs = await refreshModelsCache(agentPath);
        if (defs) registerCursorProvider(pi, defs);
      })();
    }
  });

  // ---------------------------------------------------------------------------
  // Slash commands for Cursor auth management
  // ---------------------------------------------------------------------------

  pi.registerCommand("cursor-models-refresh", {
    description: "Refresh cached Cursor model catalog (run `agent models`)",
    handler: async (_args, ctx) => {
      const defs = await refreshModelsCache(agentPath);
      if (defs) {
        registerCursorProvider(pi, defs);
        ctx.ui.notify(
          `Cursor model catalog refreshed (${defs.length} models).`,
          "info",
        );
      } else {
        ctx.ui.notify(
          "Failed to refresh Cursor model catalog (agent models error); keeping cached list.",
          "error",
        );
      }
    },
  });

  pi.registerCommand("cursor-login", {
    description: "Log in to Cursor (runs `agent login`)",
    handler: async (_args, ctx) => {
      ctx.ui.notify("Starting Cursor login (NO_OPEN_BROWSER=1 — copy the URL from the output)…", "info");
      try {
        await runAgentLogin(agentPath);
        ctx.ui.notify("Cursor login successful.", "info");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.ui.notify(`Cursor login failed: ${msg}`, "error");
      }
    },
  });

  pi.registerCommand("cursor-status", {
    description: "Show Cursor authentication status (runs `agent status`)",
    handler: async (_args, ctx) => {
      try {
        const status = await runAgentStatus(agentPath);
        ctx.ui.notify(status || "No output from `agent status`.", "info");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.ui.notify(`Could not get Cursor status: ${msg}`, "error");
      }
    },
  });

  pi.registerCommand("cursor-logout", {
    description: "Log out of Cursor (runs `agent logout`)",
    handler: async (_args, ctx) => {
      try {
        await new Promise<void>((resolve, reject) => {
          const child = spawn(agentPath, ["logout"], {
            stdio: "inherit",
            env: process.env,
          });
          child.on("error", reject);
          child.on("close", (code) => {
            if (code === 0) resolve();
            else reject(new Error(`agent logout exited with code ${code}`));
          });
        });
        ctx.ui.notify("Logged out of Cursor.", "info");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.ui.notify(`Cursor logout failed: ${msg}`, "error");
      }
    },
  });
}
