#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { normalizeTweetIdOrUrl } from "../../x-post/scripts/x-post.js";
import { isCliEntry } from "../../x-shared/scripts/cli-entry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const X_POST_SCRIPT = path.resolve(__dirname, "../../x-post/scripts/x-post.js");

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-reply --tweet-id 2042094050464223496 --text "follow-up" --dry-run
  x-reply --tweet-id https://x.com/user/status/2042094050464223496 --text "follow-up" --send
  x-reply --tweet-id 2042094050464223496 --text "follow-up" --image /abs/path.png --send

Options:
  --tweet-id <id|url>  Required reply target tweet id or tweet URL.
  --text <text>        Reply text. Required.
  --image <path>       Optional single image path.
  --dry-run            Validate upload + mutation payload without sending.
  --send               Send the reply for real.
  --json               Pass through x-post JSON output.
`;
  const output = usage.trimStart();
  if (code === 0) {
    console.log(output);
  } else {
    console.error(output);
  }
  process.exit(code);
}

function fail(message) {
  throw new Error(message);
}

export function parseArgs(argv, dependencies = {}) {
  const options = {
    tweetId: "",
    text: "",
    imagePath: null,
    dryRun: false,
    send: false,
    json: false
  };
  const fileExists = dependencies.fileExists || existsSync;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--tweet-id":
        options.tweetId = normalizeTweetIdOrUrl(argv[index + 1] || "");
        index += 1;
        break;
      case "--text":
        options.text = argv[index + 1] || "";
        index += 1;
        break;
      case "--image":
        options.imagePath = argv[index + 1] || "";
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

  if (!options.text.trim()) {
    fail("Missing required --text");
  }

  if (options.dryRun === options.send) {
    fail("Exactly one of --dry-run or --send is required");
  }

  if (options.imagePath) {
    options.imagePath = path.resolve(options.imagePath);
    if (!fileExists(options.imagePath)) {
      fail(`Image not found: ${options.imagePath}`);
    }
  }

  return options;
}

export function buildXPostArgs(options) {
  const args = [
    "--reply-to",
    options.tweetId,
    "--text",
    options.text
  ];

  if (options.imagePath) {
    args.push("--image", options.imagePath);
  }

  args.push(options.dryRun ? "--dry-run" : "--send");

  if (options.json) {
    args.push("--json");
  }

  return args;
}

export function main(argv = process.argv.slice(2), dependencies = {}) {
  const options = parseArgs(argv, dependencies);
  const runner = dependencies.spawn || spawnSync;
  const child = runner(process.execPath, [X_POST_SCRIPT, ...buildXPostArgs(options)], {
    stdio: "inherit"
  });

  if (child.error) {
    throw child.error;
  }

  if (typeof child.status === "number") {
    process.exit(child.status);
  }

  process.exit(1);
}

const isCliEntryModule = isCliEntry(import.meta.url);

if (isCliEntryModule) {
  try {
    main();
  } catch (error) {
    console.error(
      JSON.stringify(
        {
          error: error instanceof Error ? error.message : String(error)
        },
        null,
        2
      )
    );
    process.exit(1);
  }
}
