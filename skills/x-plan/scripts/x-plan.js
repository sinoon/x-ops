#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { isCliEntry } from "../../x-shared/scripts/cli-entry.js";

import { readCsv } from "../../x-log/scripts/x-log.js";

const DEFAULT_CSV_PATH = path.join(
  homedir(),
  ".codex",
  "state",
  "x-growth",
  "30-day-log.csv"
);

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-plan
  x-plan --date 2026-04-10 --json
  x-plan --csv /abs/path.csv --discover-profile codex-growth --discover-limit 6

Options:
  --date <YYYY-MM-DD>         Optional target date. Default: next day after latest log row.
  --csv <path>                CSV path. Default: ~/.codex/state/x-growth/30-day-log.csv
  --discover-profile <name>   x-discover preset. Default: codex-growth.
  --discover-limit <n>        Max tweets to pull from x-discover. Default: 5.
  --max-age-hours <n>         Ignore discover results older than this window. Default: 96.
  --json                      Print machine-readable JSON only.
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

function formatDate(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function parseDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) {
    return null;
  }

  const [yyyy, mm, dd] = value.split("-").map((item) => Number.parseInt(item, 10));
  return new Date(yyyy, mm - 1, dd);
}

function nextDateString(value) {
  const date = parseDateOnly(value);
  if (!date) {
    return formatDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
  }
  date.setDate(date.getDate() + 1);
  return formatDate(date);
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

export function parseArgs(argv) {
  const options = {
    targetDate: "",
    csvPath: DEFAULT_CSV_PATH,
    discoverProfile: "codex-growth",
    discoverLimit: 5,
    maxAgeHours: 96,
    json: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--date":
        options.targetDate = argv[index + 1] || "";
        index += 1;
        break;
      case "--csv":
        options.csvPath = path.resolve(argv[index + 1] || "");
        index += 1;
        break;
      case "--discover-profile":
        options.discoverProfile = argv[index + 1] || "";
        index += 1;
        break;
      case "--discover-limit":
        options.discoverLimit = Number.parseInt(argv[index + 1] || "", 10);
        index += 1;
        break;
      case "--max-age-hours":
        options.maxAgeHours = Number.parseInt(argv[index + 1] || "", 10);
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

  if (!Number.isFinite(options.discoverLimit) || options.discoverLimit <= 0) {
    fail("Invalid --discover-limit value");
  }

  if (!Number.isFinite(options.maxAgeHours) || options.maxAgeHours <= 0) {
    fail("Invalid --max-age-hours value");
  }

  if (options.targetDate && !parseDateOnly(options.targetDate)) {
    fail("Invalid --date value, expected YYYY-MM-DD");
  }

  return options;
}

export function inferPlanSlot(rows, explicitDate = "") {
  const sortedRows = [...rows].sort((left, right) => {
    const leftDay = Number.parseInt(left.day || "0", 10);
    const rightDay = Number.parseInt(right.day || "0", 10);
    return leftDay - rightDay;
  });
  const latest = sortedRows.at(-1);
  const nextDay = latest ? Number.parseInt(latest.day || "0", 10) + 1 : 1;
  const nextDate = explicitDate || (latest?.date ? nextDateString(latest.date) : nextDateString(formatDate(new Date())));

  return {
    day: Number.isFinite(nextDay) && nextDay > 0 ? nextDay : 1,
    date: nextDate
  };
}

function loadDiscoverShortlist(options) {
  const payload = runJsonCommand("x-discover", [
    "--profile",
    options.discoverProfile,
    "--limit",
    String(options.discoverLimit),
    "--max-age-hours",
    String(options.maxAgeHours),
    "--json"
  ]);

  return payload.shortlist || [];
}

function buildFocus(latestRow, targetDay) {
  const focus = [];
  if (targetDay <= 7) {
    focus.push("Extend the current spend-shock hook instead of introducing a brand-new angle.");
  }

  const repliesSent = Number.parseInt(latestRow?.replies_sent || "0", 10);
  if (!Number.isFinite(repliesSent) || repliesSent < 5) {
    focus.push("Raise reply volume to at least 5 high-relevance threads today.");
  }

  const followers = Number.parseInt(latestRow?.followers || "0", 10);
  if (!Number.isFinite(followers) || followers < 50) {
    focus.push("Bias toward graph-building replies and selective follows over link-heavy standalone promotion.");
  }

  if (focus.length === 0) {
    focus.push("Keep the current cadence and compound on the strongest angle from the previous day.");
  }

  return focus;
}

function buildMainPost(targetDate) {
  return {
    angle: "Extend the token-burn hook with one concrete product proof point.",
    rationale:
      "Day 2 should deepen the same story: the spend number attracts attention, then the native menubar workflow and CURRENT / 7D / 30D visibility convert that attention into product interest.",
    draft: `Day 2 with Codex Rate Watcher:\n\nThe surprising part is not just the spend.\nIt's how fast token burn turns into a real operating metric when you use Codex heavily.\n\nThat's why I built the app around CURRENT / 7D / 30D windows instead of one flat dashboard.\nNative macOS menubar app, built for seeing the burn before it gets weird.\n\n${targetDate} check-in.`
  };
}

function buildReplyAngle(tweet) {
  const text = String(tweet.text || "").toLowerCase();
  if (text.includes("rate limit")) {
    return "Add one concrete observation about limits or spend visibility becoming an operating metric.";
  }
  if (text.includes("token") || text.includes("spend")) {
    return "Reply with a short data point about how tracking CURRENT / 7D / 30D changes decision-making.";
  }
  if (text.includes("agent") || text.includes("agents.md")) {
    return "Tie the discussion back to real heavy-usage workflows and why visibility matters once agents start spending for you.";
  }
  return "Add a concrete builder point, not praise: one screenshot, one metric, or one workflow lesson.";
}

function buildReplyTargets(shortlist) {
  return shortlist.slice(0, 3).map((tweet) => ({
    tweetId: tweet.id,
    author: tweet.author,
    name: tweet.name,
    url: tweet.url,
    matchedQuery: tweet.matchedQuery,
    score: tweet.score,
    why: (tweet.reasons || []).slice(0, 3),
    replyAngle: buildReplyAngle(tweet)
  }));
}

function buildFollowTargets(shortlist) {
  const seen = new Set();
  const targets = [];

  for (const tweet of shortlist) {
    if (!tweet.author || seen.has(tweet.author)) {
      continue;
    }
    seen.add(tweet.author);
    targets.push({
      author: tweet.author,
      name: tweet.name,
      url: tweet.url,
      why: (tweet.reasons || []).slice(0, 2)
    });
    if (targets.length >= 3) {
      break;
    }
  }

  return targets;
}

export function buildPlan(historyRows, shortlist, options = {}) {
  const target = inferPlanSlot(historyRows, options.targetDate || "");
  const latestRow = [...historyRows].sort((left, right) => {
    const leftDay = Number.parseInt(left.day || "0", 10);
    const rightDay = Number.parseInt(right.day || "0", 10);
    return leftDay - rightDay;
  }).at(-1) || null;

  return {
    target,
    focus: buildFocus(latestRow, target.day),
    mainPost: buildMainPost(target.date),
    replyTargets: buildReplyTargets(shortlist),
    followTargets: buildFollowTargets(shortlist),
    logging: {
      csvPath: options.csvPath || DEFAULT_CSV_PATH,
      reminder: `At end of day, run x-log --record --day ${target.day} --date ${target.date} --main-posts 1 --replies-sent <n> --likes-sent <n> --reposts-sent <n> --follows-added <n> --top-post-url <url> --notes "..."`,
      latestSnapshot: latestRow
    }
  };
}

function formatPlan(plan) {
  const lines = [];
  lines.push(`Target: Day ${plan.target.day} (${plan.target.date})`);
  lines.push("");
  lines.push("Focus:");
  plan.focus.forEach((item) => lines.push(`- ${item}`));
  lines.push("");
  lines.push("Main post:");
  lines.push(`- Angle: ${plan.mainPost.angle}`);
  lines.push(`- Why: ${plan.mainPost.rationale}`);
  lines.push("- Draft:");
  lines.push(plan.mainPost.draft);
  lines.push("");
  lines.push("Reply targets:");
  if (plan.replyTargets.length === 0) {
    lines.push("- No reply targets found. Re-run x-discover closer to posting time.");
  } else {
    plan.replyTargets.forEach((target, index) => {
      lines.push(`${index + 1}. @${target.author} — ${target.url}`);
      lines.push(`   Why: ${target.why.join(" | ")}`);
      lines.push(`   Reply angle: ${target.replyAngle}`);
    });
  }
  lines.push("");
  lines.push("Follow targets:");
  if (plan.followTargets.length === 0) {
    lines.push("- No follow targets found.");
  } else {
    plan.followTargets.forEach((target) => {
      lines.push(`- @${target.author} — ${target.url}`);
      lines.push(`  Why: ${target.why.join(" | ")}`);
    });
  }
  lines.push("");
  lines.push("Logging:");
  lines.push(`- CSV: ${plan.logging.csvPath}`);
  lines.push(`- ${plan.logging.reminder}`);
  return lines.join("\n");
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const historyRows = readCsv(options.csvPath);
  const shortlist = loadDiscoverShortlist(options);
  const plan = buildPlan(historyRows, shortlist, options);

  if (options.json) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    console.log(formatPlan(plan));
  }

  return plan;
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
