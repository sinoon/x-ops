import test from "node:test";
import assert from "node:assert/strict";

import { dedupeAndRankTweets, parseArgs, scoreTweet } from "./x-discover.ts";

test("parseArgs accepts repeated queries", () => {
  const result = parseArgs([
    "--query",
    "codex rate limit",
    "--query",
    "claude code",
    "--limit",
    "5",
    "--max-age-hours",
    "72"
  ]);

  assert.deepEqual(result.queries, ["codex rate limit", "claude code"]);
  assert.equal(result.limit, 5);
  assert.equal(result.maxAgeHours, 72);
});

test("scoreTweet rewards relevant recent original posts", () => {
  const result = scoreTweet(
    {
      author: "builder",
      name: "Builder",
      text: "Codex rate limit is brutal for AI coding workflows",
      likes: 4,
      retweets: 1,
      created_at: "2026-04-09T06:00:00.000Z"
    },
    "codex rate limit",
    new Date("2026-04-09T08:00:00.000Z")
  );

  assert.ok(result.score > 30);
  assert.ok(result.reasons.some((item) => item.includes("matched query")));
});

test("dedupeAndRankTweets keeps the strongest duplicate", () => {
  const shortlist = dedupeAndRankTweets(
    [
      {
        id: "1",
        author: "builder",
        name: "Builder",
        url: "https://x.com/builder/status/1",
        text: "Codex rate limit hurts",
        likes: 0,
        retweets: 0,
        created_at: "2026-04-09T06:00:00.000Z",
        matchedQuery: "codex rate limit"
      },
      {
        id: "1",
        author: "builder",
        name: "Builder",
        url: "https://x.com/builder/status/1",
        text: "Codex token spend and rate limit hurts",
        likes: 5,
        retweets: 1,
        created_at: "2026-04-09T06:00:00.000Z",
        matchedQuery: "codex token spend"
      }
    ],
    5,
    new Date("2026-04-09T08:00:00.000Z"),
    120
  );

  assert.equal(shortlist.length, 1);
  assert.equal(shortlist[0].matchedQuery, "codex token spend");
  assert.ok(shortlist[0].score > 30);
});

test("dedupeAndRankTweets drops stale posts outside max age", () => {
  const shortlist = dedupeAndRankTweets(
    [
      {
        id: "1",
        author: "builder",
        name: "Builder",
        url: "https://x.com/builder/status/1",
        text: "Codex rate limit hurts",
        likes: 10,
        retweets: 2,
        created_at: "2026-03-20T06:00:00.000Z",
        matchedQuery: "codex rate limit"
      }
    ],
    5,
    new Date("2026-04-09T08:00:00.000Z"),
    72
  );

  assert.equal(shortlist.length, 0);
});
