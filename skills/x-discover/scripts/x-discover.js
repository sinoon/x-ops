#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { isCliEntry } from "../../x-shared/scripts/cli-entry.js";

const DEFAULT_PROFILE = "codex-growth";
const PRESET_QUERIES = {
  "codex-growth": [
    "codex rate limit",
    "codex token spend",
    "claude code codex",
    "codex cli",
    "ai coding rate limit"
  ]
};

const HIGH_SIGNAL_KEYWORDS = [
  "codex",
  "rate limit",
  "rate limits",
  "token",
  "tokens",
  "spend",
  "usage",
  "claude code",
  "ai coding",
  "agent",
  "agents",
  "builder",
  "menubar",
  "macos"
];

const LOW_SIGNAL_PATTERNS = [
  /changelog/i,
  /daily/i,
  /tracker/i,
  /alert/i,
  /news/i,
  /grok$/i
];

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-discover --profile codex-growth --limit 8
  x-discover --query "codex rate limit" --query "claude code" --limit 10 --max-age-hours 72 --json

Options:
  --profile <name>     Preset query bundle. Default: codex-growth.
  --query <text>       Add a custom query. Can be repeated.
  --limit <n>          Max shortlist size. Default: 8.
  --max-age-hours <n>  Ignore posts older than this window. Default: 120.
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

export function parseArgs(argv) {
  const options = {
    profile: DEFAULT_PROFILE,
    queries: [],
    limit: 8,
    maxAgeHours: 120,
    json: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--profile":
        options.profile = argv[index + 1] || "";
        index += 1;
        break;
      case "--query":
        options.queries.push(argv[index + 1] || "");
        index += 1;
        break;
      case "--limit":
        options.limit = Number.parseInt(argv[index + 1] || "", 10);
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

  if (!Number.isFinite(options.limit) || options.limit <= 0) {
    fail("Invalid --limit value");
  }

  if (!Number.isFinite(options.maxAgeHours) || options.maxAgeHours <= 0) {
    fail("Invalid --max-age-hours value");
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

function resolveQueries(profile, customQueries) {
  const normalizedCustom = customQueries
    .map((item) => item.trim())
    .filter(Boolean);

  if (normalizedCustom.length > 0) {
    return normalizedCustom;
  }

  const preset = PRESET_QUERIES[profile];
  if (!preset) {
    fail(`Unknown profile preset: ${profile}`);
  }

  return preset;
}

function parseDate(value) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : new Date(timestamp);
}

export function scoreTweet(tweet, query, now = new Date()) {
  const text = `${tweet.name || ""} ${tweet.author || ""} ${tweet.text || ""}`.toLowerCase();
  const reasons = [];
  let score = 0;

  score += 12;
  reasons.push(`matched query: ${query}`);

  for (const keyword of HIGH_SIGNAL_KEYWORDS) {
    if (text.includes(keyword)) {
      score += 6;
      reasons.push(`keyword: ${keyword}`);
    }
  }

  const createdAt = parseDate(tweet.created_at);
  if (createdAt) {
    const ageHours = Math.max(0, (now.getTime() - createdAt.getTime()) / 3_600_000);
    if (ageHours <= 6) {
      score += 16;
      reasons.push("recent: <=6h");
    } else if (ageHours <= 24) {
      score += 10;
      reasons.push("recent: <=24h");
    } else if (ageHours <= 72) {
      score += 4;
      reasons.push("recent: <=72h");
    }
  }

  const likes = Number(tweet.likes || 0);
  const retweets = Number(tweet.retweets || 0);
  if (likes > 0 || retweets > 0) {
    const engagementScore = Math.min(18, likes + retweets * 3);
    score += engagementScore;
    reasons.push(`engagement: ${likes} likes / ${retweets} retweets`);
  }

  if (!tweet.in_reply_to) {
    score += 5;
    reasons.push("original post");
  } else {
    score -= 2;
    reasons.push("reply thread");
  }

  const accountText = `${tweet.author || ""} ${tweet.name || ""}`;
  if (LOW_SIGNAL_PATTERNS.some((pattern) => pattern.test(accountText))) {
    score -= 18;
    reasons.push("likely low-signal or automated account");
  }

  if ((tweet.author || "").toLowerCase() === "clang17792") {
    score -= 100;
    reasons.push("own account");
  }

  let suggestedAction = "reply";
  if (score >= 38) {
    suggestedAction = "reply_or_follow";
  }
  if (score < 20) {
    suggestedAction = "skip";
  }

  return {
    score,
    reasons
  };
}

function discoverTweets(queries) {
  const collected = [];

  for (const query of queries) {
    const payload = runJsonCommand("bb-browser", ["site", "twitter/search", query]);
    for (const tweet of payload.tweets || []) {
      collected.push({
        ...tweet,
        matchedQuery: query
      });
    }
  }

  return collected;
}

export function dedupeAndRankTweets(
  tweets,
  limit,
  now = new Date(),
  maxAgeHours = 120
) {
  const bestById = new Map();

  for (const tweet of tweets) {
    const createdAt = parseDate(tweet.created_at);
    if (createdAt) {
      const ageHours = (now.getTime() - createdAt.getTime()) / 3_600_000;
      if (ageHours > maxAgeHours) {
        continue;
      }
    }

    const { score, reasons } = scoreTweet(tweet, tweet.matchedQuery, now);
    const candidate = {
      ...tweet,
      score,
      reasons,
      suggestedAction: score >= 38 ? "reply_or_follow" : score >= 20 ? "reply" : "skip"
    };

    const existing = bestById.get(tweet.id);
    if (!existing || candidate.score > existing.score) {
      bestById.set(tweet.id, candidate);
    }
  }

  return [...bestById.values()]
    .filter((tweet) => tweet.suggestedAction !== "skip")
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

function formatOutput(shortlist, queries) {
  const lines = [];
  lines.push(`Queries: ${queries.join(" | ")}`);
  lines.push(`Shortlist: ${shortlist.length}`);
  lines.push("");

  shortlist.forEach((tweet, index) => {
    lines.push(
      `${index + 1}. [${tweet.score}] ${tweet.name} (@${tweet.author})`
    );
    lines.push(`   ${tweet.url}`);
    lines.push(`   Query: ${tweet.matchedQuery}`);
    lines.push(`   Action: ${tweet.suggestedAction}`);
    lines.push(`   ${tweet.text.replace(/\s+/g, " ").slice(0, 220)}`);
  });

  return lines.join("\n");
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const queries = resolveQueries(options.profile, options.queries);
  const tweets = discoverTweets(queries);
  const shortlist = dedupeAndRankTweets(
    tweets,
    options.limit,
    new Date(),
    options.maxAgeHours
  );
  const payload = {
    profile: options.profile,
    queries,
    maxAgeHours: options.maxAgeHours,
    count: shortlist.length,
    shortlist
  };

  if (options.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(formatOutput(shortlist, queries));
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
