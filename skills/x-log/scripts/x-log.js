#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { isCliEntry } from "../../x-shared/scripts/cli-entry.js";

const DEFAULT_CSV_PATH = path.join(
  homedir(),
  ".codex",
  "state",
  "x-growth",
  "30-day-log.csv"
);
const CSV_HEADER = [
  "day",
  "date",
  "followers",
  "following",
  "total_posts",
  "main_posts",
  "replies_sent",
  "likes_sent",
  "reposts_sent",
  "follows_added",
  "top_post_url",
  "notes"
];

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-log --record --day 2 --screen-name CLang17792 --main-posts 1 --replies-sent 6 --likes-sent 3 --reposts-sent 1 --follows-added 4 --top-post-url https://x.com/... --notes "..." [--csv /abs/path.csv]
  x-log --show [--csv /abs/path.csv]

Options:
  --record             Record or update one daily row.
  --show               Show rows from the target CSV.
  --screen-name <name> Optional explicit screen name. Bypasses x-profile inference.
  --day <n>            Optional experiment day number.
  --date <YYYY-MM-DD>  Optional date. Default: local today.
  --main-posts <n>     Number of main posts sent that day. Default: 0.
  --replies-sent <n>   Number of replies sent that day. Default: 0.
  --likes-sent <n>     Number of likes sent that day. Default: 0.
  --reposts-sent <n>   Number of reposts sent that day. Default: 0.
  --follows-added <n>  Number of follows added that day. Default: 0.
  --top-post-url <url> Optional top post url.
  --notes <text>       Optional notes.
  --csv <path>         CSV path. Default: ~/.codex/state/x-growth/30-day-log.csv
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

function fail(message, details = {}) {
  const error = new Error(message);
  error.details = details;
  throw error;
}

function todayString() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function parseArgs(argv) {
  const options = {
    action: null,
    screenName: "",
    day: "",
    date: todayString(),
    mainPosts: 0,
    repliesSent: 0,
    likesSent: 0,
    repostsSent: 0,
    followsAdded: 0,
    topPostUrl: "",
    notes: "",
    csvPath: DEFAULT_CSV_PATH,
    json: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--record":
        options.action = options.action || "record";
        break;
      case "--show":
        options.action = options.action || "show";
        break;
      case "--day":
        options.day = argv[index + 1] || "";
        index += 1;
        break;
      case "--screen-name":
        options.screenName = argv[index + 1] || "";
        index += 1;
        break;
      case "--date":
        options.date = argv[index + 1] || "";
        index += 1;
        break;
      case "--main-posts":
        options.mainPosts = Number.parseInt(argv[index + 1] || "", 10);
        index += 1;
        break;
      case "--replies-sent":
        options.repliesSent = Number.parseInt(argv[index + 1] || "", 10);
        index += 1;
        break;
      case "--likes-sent":
        options.likesSent = Number.parseInt(argv[index + 1] || "", 10);
        index += 1;
        break;
      case "--reposts-sent":
        options.repostsSent = Number.parseInt(argv[index + 1] || "", 10);
        index += 1;
        break;
      case "--follows-added":
        options.followsAdded = Number.parseInt(argv[index + 1] || "", 10);
        index += 1;
        break;
      case "--top-post-url":
        options.topPostUrl = argv[index + 1] || "";
        index += 1;
        break;
      case "--notes":
        options.notes = argv[index + 1] || "";
        index += 1;
        break;
      case "--csv":
        options.csvPath = path.resolve(argv[index + 1] || "");
        index += 1;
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

  if (!options.action) {
    fail("Choose exactly one action: --record or --show");
  }

  if (options.action === "record") {
    for (const field of ["mainPosts", "repliesSent", "likesSent", "repostsSent", "followsAdded"]) {
      if (!Number.isFinite(options[field]) || options[field] < 0) {
        fail(`Invalid numeric value for ${field}`);
      }
    }
  }

  return options;
}

function runJsonCommand(command, args) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    fail(`${command} ${args.join(" ")} failed`, {
      status: result.status,
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim()
    });
  }

  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    fail(`Failed to parse JSON from ${command}`, {
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim(),
      error: String(error)
    });
  }
}

function inferScreenName() {
  const payload = runJsonCommand("x-profile", ["--get", "--json"]);
  const screenName = payload?.profile?.screenName;
  if (!screenName) {
    fail("Could not infer X screen name from x-profile");
  }
  return screenName;
}

export function resolveScreenName(options, dependencies = {}) {
  if (options.screenName) {
    return options.screenName;
  }

  const inferCurrentScreenName =
    dependencies.inferCurrentScreenName || inferScreenName;
  return inferCurrentScreenName();
}

function fetchAccountMetrics(screenName) {
  return runJsonCommand("bb-browser", ["site", "twitter/user", screenName]);
}

export function parseCsvLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      current += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === "," && !inQuotes) {
      result.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  result.push(current);
  return result;
}

function escapeCsvField(value) {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function rowToCsv(row) {
  return CSV_HEADER.map((field) => escapeCsvField(row[field] ?? "")).join(",");
}

export function readCsv(csvPath) {
  if (!existsSync(csvPath)) {
    return [];
  }

  const content = readFileSync(csvPath, "utf8").trim();
  if (!content) {
    return [];
  }

  const lines = content.split(/\r?\n/);
  const header = parseCsvLine(lines[0]);
  return lines.slice(1).filter(Boolean).map((line) => {
    const values = parseCsvLine(line);
    const row = {};
    header.forEach((field, index) => {
      row[field] = values[index] ?? "";
    });
    return row;
  });
}

function writeCsv(csvPath, rows) {
  mkdirSync(path.dirname(csvPath), { recursive: true });
  const content = [
    CSV_HEADER.join(","),
    ...rows.map((row) => rowToCsv(row))
  ].join("\n");
  writeFileSync(csvPath, `${content}\n`, "utf8");
}

function formatShowOutput(rows, csvPath) {
  const lines = [`CSV: ${csvPath}`, `Rows: ${rows.length}`, ""];
  rows.forEach((row) => {
    lines.push(
      `${row.date} day=${row.day || "-"} followers=${row.followers} following=${row.following} total_posts=${row.total_posts} main_posts=${row.main_posts} replies=${row.replies_sent} likes=${row.likes_sent || 0} reposts=${row.reposts_sent || 0} follows=${row.follows_added}`
    );
    if (row.top_post_url) {
      lines.push(`  ${row.top_post_url}`);
    }
    if (row.notes) {
      lines.push(`  ${row.notes}`);
    }
  });
  return lines.join("\n");
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);

  if (options.action === "show") {
    const rows = readCsv(options.csvPath);
    const payload = {
      csvPath: options.csvPath,
      count: rows.length,
      rows
    };
    if (options.json) {
      console.log(JSON.stringify(payload, null, 2));
    } else {
      console.log(formatShowOutput(rows, options.csvPath));
    }
    return payload;
  }

  const screenName = resolveScreenName(options);
  const metrics = fetchAccountMetrics(screenName);
  const rows = readCsv(options.csvPath);
  const row = {
    day: options.day,
    date: options.date,
    followers: metrics.followers ?? "",
    following: metrics.following ?? "",
    total_posts: metrics.tweets ?? "",
    main_posts: options.mainPosts,
    replies_sent: options.repliesSent,
    likes_sent: options.likesSent,
    reposts_sent: options.repostsSent,
    follows_added: options.followsAdded,
    top_post_url: options.topPostUrl,
    notes: options.notes
  };

  const existingIndex = rows.findIndex((item) => item.date === options.date);
  if (existingIndex >= 0) {
    rows[existingIndex] = row;
  } else {
    rows.push(row);
  }

  rows.sort((left, right) => String(left.date).localeCompare(String(right.date)));
  writeCsv(options.csvPath, rows);

  const payload = {
    action: "record",
    csvPath: options.csvPath,
    row
  };

  if (options.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(JSON.stringify(row, null, 2));
  }

  return payload;
}

const isMainModule = isCliEntry(import.meta.url);

if (isMainModule) {
  main().catch((error) => {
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
