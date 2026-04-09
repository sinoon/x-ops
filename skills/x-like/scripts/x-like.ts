#!/usr/bin/env bun

import { spawnSync } from "node:child_process";
import { withActionLock } from "../../x-shared/scripts/action-lock.ts";

type Args = {
  tweetId: string;
  dryRun: boolean;
  send: boolean;
  json: boolean;
};

type ButtonEntry = {
  ariaLabel?: string | null;
  text?: string | null;
};

type LikeState = "not_liked" | "liked" | "unknown";

type LikeDetection = {
  state: LikeState;
  label: string;
};

type PageButtonsPayload = {
  url?: string;
  buttons?: ButtonEntry[];
};

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-like --tweet-id 2041945287917236642 --dry-run
  x-like --tweet-id https://x.com/olivercamp_/status/2041945287917236642 --send

Options:
  --tweet-id <id|url>  Required tweet id or X status URL.
  --dry-run            Inspect current like state without clicking.
  --send               Click Like when needed.
  --json               Print machine-readable JSON only.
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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runTextCommand(args: string[]) {
  const result = spawnSync("bb-browser", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    fail(`bb-browser ${args.join(" ")} failed`, {
      status: result.status,
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim()
    });
  }

  return result.stdout;
}

function runEvalCommand(script: string) {
  return runTextCommand(["eval", script]).trim();
}

function runEvalJsonCommand<T>(script: string) {
  const stdout = runEvalCommand(script);
  try {
    return JSON.parse(stdout) as T;
  } catch (error) {
    fail("Failed to parse JSON from bb-browser eval", {
      stdout,
      error: String(error)
    });
  }
}

export function normalizeTweetIdOrUrl(value: string) {
  const trimmed = String(value || "").trim();
  if (!trimmed) {
    fail("Missing required value for --tweet-id");
  }

  const urlMatch = trimmed.match(/^https?:\/\/(?:www\.)?x\.com\/[^/?#]+\/status\/(\d+)/i);
  if (urlMatch) {
    return urlMatch[1];
  }

  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }

  fail(`Invalid tweet id or X status URL: ${trimmed}`);
}

export function parseArgs(argv: string[]): Args {
  const options: Args = {
    tweetId: "",
    dryRun: false,
    send: false,
    json: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--tweet-id":
        options.tweetId = normalizeTweetIdOrUrl(argv[index + 1] || "");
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

  if (!options.tweetId) {
    fail("Missing required --tweet-id");
  }

  if (options.dryRun === options.send) {
    fail("Exactly one of --dry-run or --send is required");
  }

  return options;
}

export function detectLikeState(buttons: ButtonEntry[]): LikeDetection {
  for (const button of buttons) {
    const label = String(button.ariaLabel || button.text || "").trim();
    const lowerLabel = label.toLowerCase();

    if (!lowerLabel.includes("like")) {
      continue;
    }

    if (
      lowerLabel.includes("reply") ||
      lowerLabel.includes("repost") ||
      lowerLabel.includes("share") ||
      lowerLabel.includes("follow")
    ) {
      continue;
    }

    if (lowerLabel.includes("liked") || lowerLabel.includes("unlike")) {
      return {
        state: "liked",
        label
      };
    }

    if (lowerLabel.endsWith(". like") || lowerLabel === "like") {
      return {
        state: "not_liked",
        label
      };
    }
  }

  return {
    state: "unknown",
    label: ""
  };
}

async function readLikeState() {
  const payload = runEvalJsonCommand<PageButtonsPayload>(`
    (() => {
      const buttons = [...document.querySelectorAll("button")].map((button) => ({
        ariaLabel: button.getAttribute("aria-label"),
        text: (button.innerText || "").trim()
      }));

      return JSON.stringify({
        url: window.location.href,
        buttons
      });
    })()
  `);

  return {
    url: payload.url || "",
    detection: detectLikeState(payload.buttons || [])
  };
}

async function waitForLikeState(
  acceptedStates: LikeState[],
  attempts = 20
) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const current = await readLikeState();
    if (acceptedStates.includes(current.detection.state)) {
      return current;
    }
    await sleep(500);
  }

  return readLikeState();
}

function clickLikeButton(label: string) {
  const script = `
    (() => {
      const label = ${JSON.stringify(label)};
      const button = [...document.querySelectorAll("button")].find(
        (element) => {
          const current = (element.getAttribute("aria-label") || (element.innerText || "").trim());
          return current === label;
        }
      );

      if (!button) {
        throw new Error("like button not found");
      }

      button.click();
      return label;
    })()
  `.trim();

  return runEvalCommand(script);
}

function closeCurrentTab() {
  try {
    runTextCommand(["close"]);
  } catch {}
}

function formatResult(result: Record<string, unknown>) {
  if (result.action === "dry_run") {
    return [
      "Like dry run succeeded.",
      `Tweet: ${result.tweetId}`,
      `State: ${result.state}`,
      `Button: ${result.buttonLabel || "(none)"}`
    ].join("\n");
  }

  if (result.action === "send" && result.status === "already_liked") {
    return `Already liked tweet ${result.tweetId}.`;
  }

  if (result.action === "send" && result.status === "liked") {
    return `Liked tweet ${result.tweetId}.`;
  }

  return JSON.stringify(result, null, 2);
}

export async function main(argv = process.argv.slice(2)) {
  return withActionLock(async () => {
    const options = parseArgs(argv);
    const targetUrl = `https://x.com/i/web/status/${options.tweetId}`;

    runTextCommand(["open", targetUrl]);

    try {
      const initial = await waitForLikeState(["not_liked", "liked"]);

      if (initial.detection.state === "unknown") {
        fail("Could not determine like state on target tweet", {
          tweetId: options.tweetId,
          url: initial.url
        });
      }

      if (options.dryRun) {
        const result = {
          action: "dry_run",
          tweetId: options.tweetId,
          url: initial.url,
          state: initial.detection.state,
          buttonLabel: initial.detection.label
        };

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatResult(result));
        }
        return result;
      }

      if (initial.detection.state === "liked") {
        const result = {
          action: "send",
          status: "already_liked",
          tweetId: options.tweetId,
          url: initial.url
        };

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatResult(result));
        }
        return result;
      }

      clickLikeButton(initial.detection.label);

      const afterClick = await waitForLikeState(["liked"]);

      if (afterClick.detection.state !== "liked") {
        fail("Like action did not converge to a liked state", {
          tweetId: options.tweetId,
          finalState: afterClick.detection.state,
          buttonLabel: afterClick.detection.label
        });
      }

      const result = {
        action: "send",
        status: "liked",
        tweetId: options.tweetId,
        url: afterClick.url,
        buttonLabel: afterClick.detection.label
      };

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(formatResult(result));
      }

      return result;
    } finally {
      closeCurrentTab();
    }
  }, {
    owner: "x-like"
  });
}

if (import.meta.main) {
  main().catch((error: Error & { details?: Record<string, unknown> }) => {
    const payload = {
      error: error.message,
      details: error.details || null
    };

    if (process.argv.includes("--json")) {
      console.error(JSON.stringify(payload, null, 2));
    } else {
      console.error(`Error: ${error.message}`);
      if (error.details) {
        console.error(JSON.stringify(error.details, null, 2));
      }
    }
    process.exit(1);
  });
}
