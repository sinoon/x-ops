#!/usr/bin/env bun

import { spawnSync } from "node:child_process";
import { withActionLock } from "../../x-shared/scripts/action-lock.js";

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

type RepostState = "not_reposted" | "reposted" | "unknown";

type RepostDetection = {
  state: RepostState;
  label: string;
};

type PageButtonsPayload = {
  url?: string;
  buttons?: ButtonEntry[];
};

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-repost --tweet-id 2041945287917236642 --dry-run
  x-repost --tweet-id https://x.com/olivercamp_/status/2041945287917236642 --send

Options:
  --tweet-id <id|url>  Required tweet id or X status URL.
  --dry-run            Inspect current repost state without clicking.
  --send               Open the repost menu and confirm a repost when needed.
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

export function detectRepostState(buttons: ButtonEntry[]): RepostDetection {
  for (const button of buttons) {
    const label = String(button.ariaLabel || button.text || "").trim();
    const lowerLabel = label.toLowerCase();

    if (!lowerLabel.includes("repost")) {
      continue;
    }

    if (
      lowerLabel.includes("reply") ||
      lowerLabel.includes("like") ||
      lowerLabel.includes("share") ||
      lowerLabel.includes("follow")
    ) {
      continue;
    }

    if (lowerLabel.includes("reposted") || lowerLabel.includes("undo repost")) {
      return {
        state: "reposted",
        label
      };
    }

    if (lowerLabel.endsWith(". repost") || lowerLabel === "repost") {
      return {
        state: "not_reposted",
        label
      };
    }
  }

  return {
    state: "unknown",
    label: ""
  };
}

async function readRepostState() {
  const payload = runEvalJsonCommand<PageButtonsPayload>(`
    (() => {
      const article = document.querySelector("article");
      const buttons = article
        ? [...article.querySelectorAll("button")].map((button) => ({
            ariaLabel: button.getAttribute("aria-label"),
            text: (button.innerText || "").trim()
          }))
        : [];

      return JSON.stringify({
        url: window.location.href,
        buttons
      });
    })()
  `);

  return {
    url: payload.url || "",
    detection: detectRepostState(payload.buttons || [])
  };
}

async function waitForRepostState(
  acceptedStates: RepostState[],
  attempts = 20
) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const current = await readRepostState();
    if (acceptedStates.includes(current.detection.state)) {
      return current;
    }
    await sleep(500);
  }

  return readRepostState();
}

function clickMainRepostButton(label: string) {
  const script = `
    (() => {
      const article = document.querySelector("article");
      if (!article) {
        throw new Error("article not found");
      }

      const label = ${JSON.stringify(label)};
      const button = [...article.querySelectorAll("button")].find(
        (element) => (element.getAttribute("aria-label") || (element.innerText || "").trim()) === label
      );

      if (!button) {
        throw new Error("repost button not found");
      }

      button.click();
      return label;
    })()
  `.trim();

  return runEvalCommand(script);
}

function confirmRepostMenuItem() {
  const script = `
    (() => {
      const item = [...document.querySelectorAll('[role="menuitem"]')].find(
        (element) => ((element.innerText || element.textContent || "").trim()) === "Repost"
      );

      if (!item) {
        throw new Error("repost menu item not found");
      }

      item.click();
      return "Repost";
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
      "Repost dry run succeeded.",
      `Tweet: ${result.tweetId}`,
      `State: ${result.state}`,
      `Button: ${result.buttonLabel || "(none)"}`
    ].join("\n");
  }

  if (result.action === "send" && result.status === "already_reposted") {
    return `Already reposted tweet ${result.tweetId}.`;
  }

  if (result.action === "send" && result.status === "reposted") {
    return `Reposted tweet ${result.tweetId}.`;
  }

  return JSON.stringify(result, null, 2);
}

export async function main(argv = process.argv.slice(2)) {
  return withActionLock(async () => {
    const options = parseArgs(argv);
    const targetUrl = `https://x.com/i/web/status/${options.tweetId}`;

    runTextCommand(["open", targetUrl]);

    try {
      const initial = await waitForRepostState(["not_reposted", "reposted"]);

      if (initial.detection.state === "unknown") {
        fail("Could not determine repost state on target tweet", {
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

      if (initial.detection.state === "reposted") {
        const result = {
          action: "send",
          status: "already_reposted",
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

      clickMainRepostButton(initial.detection.label);
      confirmRepostMenuItem();

      const afterClick = await waitForRepostState(["reposted"]);

      if (afterClick.detection.state !== "reposted") {
        fail("Repost action did not converge to a reposted state", {
          tweetId: options.tweetId,
          finalState: afterClick.detection.state,
          buttonLabel: afterClick.detection.label
        });
      }

      const result = {
        action: "send",
        status: "reposted",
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
    owner: "x-repost"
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
