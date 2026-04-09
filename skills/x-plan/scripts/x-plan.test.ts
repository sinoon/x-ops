import test from "node:test";
import assert from "node:assert/strict";

import {
  buildPlan,
  inferPlanSlot,
  parseArgs
} from "./x-plan.ts";

test("parseArgs defaults to global state csv and codex-growth discover profile", () => {
  const result = parseArgs([]);
  assert.match(result.csvPath, /\/\.codex\/state\/x-growth\/30-day-log\.csv$/);
  assert.equal(result.discoverProfile, "codex-growth");
  assert.equal(result.discoverLimit, 5);
  assert.equal(result.maxAgeHours, 96);
});

test("inferPlanSlot advances from the latest logged day", () => {
  const slot = inferPlanSlot([
    {
      day: "1",
      date: "2026-04-09"
    }
  ]);

  assert.equal(slot.day, 2);
  assert.equal(slot.date, "2026-04-10");
});

test("buildPlan produces a day-two plan from history and shortlist", () => {
  const plan = buildPlan(
    [
      {
        day: "1",
        date: "2026-04-09",
        followers: "13",
        following: "199",
        total_posts: "139",
        main_posts: "1",
        replies_sent: "4",
        follows_added: "5",
        top_post_url: "https://x.com/CLang17792/status/2042094050464223496",
        notes: "seeded replies around spend shock"
      }
    ],
    [
      {
        id: "11",
        author: "olivercamp_",
        name: "Oliver",
        url: "https://x.com/olivercamp_/status/11",
        text: "Codex token spend is worth it if productivity compounds.",
        matchedQuery: "codex token spend",
        score: 52,
        reasons: ["matched query: codex token spend", "keyword: codex", "original post"],
        suggestedAction: "reply_or_follow"
      },
      {
        id: "22",
        author: "akazwz_",
        name: "Akash",
        url: "https://x.com/akazwz_/status/22",
        text: "AGENTS.md is becoming the new README for AI coding workflows.",
        matchedQuery: "ai coding rate limit",
        score: 41,
        reasons: ["matched query: ai coding rate limit", "keyword: agent"],
        suggestedAction: "reply_or_follow"
      }
    ],
    {
      targetDate: "2026-04-10",
      targetDay: 2
    }
  );

  assert.equal(plan.target.day, 2);
  assert.equal(plan.target.date, "2026-04-10");
  assert.equal(plan.replyTargets.length, 2);
  assert.equal(plan.followTargets.length, 2);
  assert.match(plan.mainPost.draft, /CURRENT \/ 7D \/ 30D/);
  assert.match(plan.focus[0], /extend/i);
});
