#!/usr/bin/env bun

import { spawnSync } from "node:child_process";
import { withActionLock } from "../../x-shared/scripts/action-lock.js";

type Args = {
  screenName: string;
  dryRun: boolean;
  send: boolean;
  json: boolean;
};

type RefEntry = {
  role?: string;
  name?: string;
  tagName?: string;
};

type FollowState =
  | "not_following"
  | "following"
  | "requested"
  | "own_profile"
  | "unknown";

type FollowDetection = {
  state: FollowState;
  ref: string | null;
  label: string;
};

type PageButtonsPayload = {
  url?: string;
  buttons?: Array<{
    ariaLabel?: string | null;
    text?: string | null;
  }>;
};

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-follow --screen-name KrauseFx --dry-run
  x-follow --screen-name https://x.com/KrauseFx --send

Options:
  --screen-name <name|url>  Required screen name or profile URL.
  --dry-run                 Inspect current state without clicking.
  --send                    Click Follow when needed.
  --json                    Print machine-readable JSON only.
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

export function normalizeScreenNameOrUrl(value: string) {
  const trimmed = String(value || "").trim();
  if (!trimmed) {
    fail("Missing required value for --screen-name");
  }

  const urlMatch = trimmed.match(/^https?:\/\/(?:www\.)?x\.com\/([^/?#]+)/i);
  if (urlMatch) {
    return urlMatch[1].replace(/^@/, "");
  }

  const bare = trimmed.replace(/^@/, "");
  if (/^[A-Za-z0-9_]{1,15}$/.test(bare)) {
    return bare;
  }

  fail(`Invalid screen name or X profile URL: ${trimmed}`);
}

export function parseArgs(argv: string[]): Args {
  const options: Args = {
    screenName: "",
    dryRun: false,
    send: false,
    json: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--screen-name":
        options.screenName = normalizeScreenNameOrUrl(argv[index + 1] || "");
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

  if (!options.screenName) {
    fail("Missing required --screen-name");
  }

  if (options.dryRun === options.send) {
    fail("Exactly one of --dry-run or --send is required");
  }

  return options;
}

export function detectFollowState(
  refs: Record<string, RefEntry>,
  screenName: string
): FollowDetection {
  const normalizedScreenName = screenName.replace(/^@/, "").toLowerCase();
  const orderedRefs = Object.entries(refs).sort(
    ([left], [right]) => Number(left) - Number(right)
  );
  const unlabeledStateCandidates: Array<FollowDetection> = [];

  for (const [ref, entry] of orderedRefs) {
    const name = String(entry.name || "");
    if (entry.role !== "button") {
      continue;
    }

    const lowerName = name.toLowerCase();
    if (!lowerName.includes(`@${normalizedScreenName}`)) {
      continue;
    }

    if (lowerName.startsWith("following")) {
      return {
        state: "following",
        ref,
        label: name
      };
    }

    if (lowerName.startsWith("requested")) {
      return {
        state: "requested",
        ref,
        label: name
      };
    }

    if (lowerName.startsWith("follow back")) {
      return {
        state: "not_following",
        ref,
        label: name
      };
    }

    if (lowerName.startsWith("follow")) {
      return {
        state: "not_following",
        ref,
        label: name
      };
    }
  }

  for (const [ref, entry] of orderedRefs) {
    const name = String(entry.name || "");
    if (entry.role !== "button") {
      continue;
    }

    const lowerName = name.toLowerCase();

    if (lowerName === "following") {
      unlabeledStateCandidates.push({
        state: "following",
        ref,
        label: name
      });
    }

    if (lowerName === "requested") {
      unlabeledStateCandidates.push({
        state: "requested",
        ref,
        label: name
      });
    }
  }

  if (unlabeledStateCandidates.length === 1) {
    return unlabeledStateCandidates[0];
  }

  for (const [, entry] of orderedRefs) {
    if (entry.role === "button" && entry.name === "Edit profile") {
      return {
        state: "own_profile",
        ref: null,
        label: "Edit profile"
      };
    }
  }

  return {
    state: "unknown",
    ref: null,
    label: ""
  };
}

async function readFollowState(screenName: string) {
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
  const refs = Object.fromEntries(
    (payload.buttons || []).map((button, index) => {
      const name = String(button.ariaLabel || button.text || "");
      return [
        String(index),
        {
          role: "button",
          name,
          tagName: "button"
        } satisfies RefEntry
      ];
    })
  );
  return {
    url: payload.url || "",
    detection: detectFollowState(refs, screenName)
  };
}

async function waitForFollowState(
  screenName: string,
  acceptedStates: FollowState[],
  attempts = 20
) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const current = await readFollowState(screenName);
    if (acceptedStates.includes(current.detection.state)) {
      return current;
    }
    await sleep(500);
  }

  return readFollowState(screenName);
}

function clickFollowButton(label: string) {
  const script = `
    (() => {
      const label = ${JSON.stringify(label)};
      const button = [...document.querySelectorAll("button")].find(
        (element) => (element.getAttribute("aria-label") || "") === label
      );

      if (!button) {
        throw new Error("follow button not found");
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
      "Follow dry run succeeded.",
      `Target: @${result.screenName}`,
      `State: ${result.state}`,
      `Button: ${result.buttonLabel || "(none)"}`
    ].join("\n");
  }

  if (result.action === "send" && result.status === "already_following") {
    return `Already following @${result.screenName}.`;
  }

  if (result.action === "send" && result.status === "requested") {
    return `Follow request already pending for @${result.screenName}.`;
  }

  if (result.action === "send" && result.status === "followed") {
    return `Followed @${result.screenName}.`;
  }

  return JSON.stringify(result, null, 2);
}

export async function main(argv = process.argv.slice(2)) {
  return withActionLock(async () => {
    const options = parseArgs(argv);
    const targetUrl = `https://x.com/${options.screenName}`;

    runTextCommand(["open", targetUrl]);
    let shouldClose = true;

    try {
      const initial = await waitForFollowState(options.screenName, [
        "not_following",
        "following",
        "requested",
        "own_profile"
      ]);

      if (initial.detection.state === "unknown") {
        fail("Could not determine follow state on target profile", {
          screenName: options.screenName,
          url: initial.url
        });
      }

      if (initial.detection.state === "own_profile") {
        fail("Target profile is the current account", {
          screenName: options.screenName
        });
      }

      if (options.dryRun) {
        const result = {
          action: "dry_run",
          screenName: options.screenName,
          url: initial.url,
          state: initial.detection.state,
          buttonRef: initial.detection.ref,
          buttonLabel: initial.detection.label
        };

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatResult(result));
        }
        return result;
      }

      if (initial.detection.state === "following") {
        const result = {
          action: "send",
          status: "already_following",
          screenName: options.screenName,
          url: initial.url
        };
        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatResult(result));
        }
        return result;
      }

      if (initial.detection.state === "requested") {
        const result = {
          action: "send",
          status: "requested",
          screenName: options.screenName,
          url: initial.url
        };
        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatResult(result));
        }
        return result;
      }

      if (!initial.detection.ref) {
        fail("Follow button ref missing for target profile", {
          screenName: options.screenName
        });
      }

      clickFollowButton(initial.detection.label);

      const afterClick = await waitForFollowState(options.screenName, [
        "following",
        "requested"
      ]);

      if (!["following", "requested"].includes(afterClick.detection.state)) {
        fail("Follow action did not converge to a followed state", {
          screenName: options.screenName,
          finalState: afterClick.detection.state,
          buttonLabel: afterClick.detection.label
        });
      }

      const result = {
        action: "send",
        status:
          afterClick.detection.state === "requested" ? "requested" : "followed",
        screenName: options.screenName,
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
      if (shouldClose) {
        closeCurrentTab();
      }
    }
  }, {
    owner: "x-follow"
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
