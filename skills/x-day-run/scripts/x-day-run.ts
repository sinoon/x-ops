#!/usr/bin/env bun

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

type Args = {
  manifestPath: string;
  dryRun: boolean;
  send: boolean;
  json: boolean;
};

type ReplyAction = {
  type: "reply";
  tweetId: string;
  text: string;
};

type LikeAction = {
  type: "like";
  tweetId: string;
};

type RepostAction = {
  type: "repost";
  tweetId: string;
};

type FollowAction = {
  type: "follow";
  screenName: string;
};

type Action = ReplyAction | LikeAction | RepostAction | FollowAction;

type Manifest = {
  actions: Action[];
};

type ActionResult = {
  index: number;
  action: Action;
  command: string;
  args: string[];
  ok: boolean;
  output?: unknown;
  error?: string;
};

const DEFAULT_COMMAND_TIMEOUT_MS = 20_000;

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-day-run --manifest /abs/path/to/manifest.json --dry-run
  x-day-run --manifest /abs/path/to/manifest.json --send

Manifest shape:
  {
    "actions": [
      { "type": "reply", "tweetId": "204...", "text": "..." },
      { "type": "like", "tweetId": "204..." },
      { "type": "repost", "tweetId": "204..." },
      { "type": "follow", "screenName": "chemeris" }
    ]
  }

Options:
  --manifest <path>  Required manifest JSON path.
  --dry-run          Execute all actions in dry-run mode.
  --send             Execute all actions for real.
  --json             Print machine-readable JSON only.
`;

  const output = usage.trimStart();
  if (code === 0) {
    console.log(output);
  } else {
    console.error(output);
  }
  process.exit(code);
}

function fail(message: string, details: Record<string, unknown> = {}): never {
  const error = new Error(message) as Error & { details?: Record<string, unknown> };
  error.details = details;
  throw error;
}

export function parseArgs(
  argv: string[],
  dependencies: { fileExists?: (path: string) => boolean } = {}
): Args {
  const options: Args = {
    manifestPath: "",
    dryRun: false,
    send: false,
    json: false
  };
  const fileExists = dependencies.fileExists || existsSync;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--manifest":
        options.manifestPath = path.resolve(argv[index + 1] || "");
        index += 1;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--send":
        options.send = true;
        break;
      case "--json":
        options.json = true;
        break;
      case "--help":
      case "-h":
        printUsageAndExit(0);
        break;
      default:
        fail(`Unknown argument: ${arg}`);
    }
  }

  if (!options.manifestPath) {
    fail("Missing required --manifest");
  }

  if (options.dryRun === options.send) {
    fail("Exactly one of --dry-run or --send is required");
  }

  if (!fileExists(options.manifestPath)) {
    fail(`Manifest not found: ${options.manifestPath}`);
  }

  return options;
}

function isTweetTarget(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function isScreenName(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

export function loadManifestFromText(text: string): Manifest {
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    fail("Failed to parse manifest JSON", {
      error: String(error)
    });
  }

  const manifest = payload as Partial<Manifest>;
  if (!Array.isArray(manifest.actions)) {
    fail("Manifest must contain an actions array");
  }

  const actions = manifest.actions.map((action, index) => {
    const current = action as Partial<Action>;
    switch (current.type) {
      case "reply":
        if (!isTweetTarget(current.tweetId)) {
          fail(`Reply action #${index + 1} requires tweetId`);
        }
        if (typeof current.text !== "string" || !current.text.trim()) {
          fail("Reply action requires non-empty text");
        }
        return {
          type: "reply",
          tweetId: current.tweetId,
          text: current.text
        } satisfies ReplyAction;
      case "like":
        if (!isTweetTarget(current.tweetId)) {
          fail(`Like action #${index + 1} requires tweetId`);
        }
        return {
          type: "like",
          tweetId: current.tweetId
        } satisfies LikeAction;
      case "repost":
        if (!isTweetTarget(current.tweetId)) {
          fail(`Repost action #${index + 1} requires tweetId`);
        }
        return {
          type: "repost",
          tweetId: current.tweetId
        } satisfies RepostAction;
      case "follow":
        if (!isScreenName(current.screenName)) {
          fail(`Follow action #${index + 1} requires screenName`);
        }
        return {
          type: "follow",
          screenName: current.screenName
        } satisfies FollowAction;
      default:
        fail(`Unsupported action type at index ${index + 1}`, {
          action: current
        });
    }
  });

  return {
    actions
  };
}

export function prepareActions(actions: Action[]) {
  const seen = new Set<string>();
  const prepared: Action[] = [];

  for (const action of actions) {
    const dedupeKey = JSON.stringify(action);
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    prepared.push(action);
  }

  return prepared;
}

export function buildCommandForAction(
  action: Action,
  options: Pick<Args, "dryRun">
) {
  const modeArg = options.dryRun ? "--dry-run" : "--send";

  switch (action.type) {
    case "reply":
      return {
        command: "x-reply",
        args: ["--tweet-id", action.tweetId, "--text", action.text, modeArg, "--json"]
      };
    case "like":
      return {
        command: "x-like",
        args: ["--tweet-id", action.tweetId, modeArg, "--json"]
      };
    case "repost":
      return {
        command: "x-repost",
        args: ["--tweet-id", action.tweetId, modeArg, "--json"]
      };
    case "follow":
      return {
        command: "x-follow",
        args: ["--screen-name", action.screenName, modeArg, "--json"]
      };
  }
}

function runJsonCommand(command: string, args: string[]) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: DEFAULT_COMMAND_TIMEOUT_MS,
    killSignal: "SIGKILL"
  });

  if (result.error) {
    const error = new Error(
      result.error.message || `${command} ${args.join(" ")} failed`
    ) as Error & { details?: Record<string, unknown> };
    error.details = {
      code: result.error.code || null,
      status: result.status,
      signal: result.signal,
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim()
    };
    throw error;
  }

  const stdout = result.stdout.trim();
  const stderr = result.stderr.trim();
  const raw = stdout || stderr;

  if (result.status !== 0) {
    const payload = raw ? tryParseJson(raw) : null;
    const error = new Error(
      payload?.error || `${command} ${args.join(" ")} failed`
    ) as Error & { details?: Record<string, unknown> };
    error.details = {
      status: result.status,
      stdout,
      stderr
    };
    throw error;
  }

  return tryParseJson(raw) ?? raw;
}

function tryParseJson(raw: string) {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function runActions(
  actions: Action[],
  options: Pick<Args, "dryRun">,
  runner: (command: string, args: string[]) => Promise<unknown> = async (command, args) =>
    runJsonCommand(command, args)
) {
  const results: ActionResult[] = [];

  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index]!;
    const { command, args } = buildCommandForAction(action, options);

    try {
      const output = await runner(command, args);
      results.push({
        index,
        action,
        command,
        args,
        ok: true,
        output
      });
    } catch (error) {
      results.push({
        index,
        action,
        command,
        args,
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  return {
    summary: {
      total: actions.length,
      succeeded: results.filter((item) => item.ok).length,
      failed: results.filter((item) => !item.ok).length
    },
    results
  };
}

function formatResult(payload: Awaited<ReturnType<typeof runActions>>, manifestPath: string) {
  const lines = [
    `Manifest: ${manifestPath}`,
    `Total: ${payload.summary.total}`,
    `Succeeded: ${payload.summary.succeeded}`,
    `Failed: ${payload.summary.failed}`,
    ""
  ];

  for (const result of payload.results) {
    const target =
      result.action.type === "follow"
        ? result.action.screenName
        : result.action.tweetId;
    lines.push(
      `[${result.ok ? "ok" : "failed"}] #${result.index + 1} ${result.action.type} ${target}`
    );
    if (!result.ok && result.error) {
      lines.push(`  ${result.error}`);
    }
  }

  return lines.join("\n");
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const manifest = loadManifestFromText(readFileSync(options.manifestPath, "utf8"));
  const actions = prepareActions(manifest.actions);
  const payload = await runActions(actions, {
    dryRun: options.dryRun
  });

  const result = {
    manifestPath: options.manifestPath,
    mode: options.dryRun ? "dry_run" : "send",
    ...payload
  };

  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatResult(payload, options.manifestPath));
  }

  return result;
}

if (import.meta.main) {
  main().catch((error: Error & { details?: Record<string, unknown> }) => {
    const payload = {
      error: error.message,
      details: error.details || null
    };
    console.error(JSON.stringify(payload, null, 2));
    process.exit(1);
  });
}
