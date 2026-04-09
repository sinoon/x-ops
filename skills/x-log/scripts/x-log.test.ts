import test from "node:test";
import assert from "node:assert/strict";

import {
  parseArgs,
  parseCsvLine,
  readCsv,
  resolveScreenName,
  rowToCsv
} from "./x-log.ts";

test("parseArgs defaults csv path to global state directory", () => {
  const result = parseArgs(["--show"]);
  assert.match(result.csvPath, /\/\.codex\/state\/x-growth\/30-day-log\.csv$/);
});

test("parseArgs accepts record mode", () => {
  const result = parseArgs([
    "--record",
    "--screen-name",
    "CLang17792",
    "--day",
    "2",
    "--main-posts",
    "1",
    "--replies-sent",
    "5",
    "--likes-sent",
    "4",
    "--reposts-sent",
    "2",
    "--follows-added",
    "3"
  ]);

  assert.equal(result.action, "record");
  assert.equal(result.screenName, "CLang17792");
  assert.equal(result.day, "2");
  assert.equal(result.mainPosts, 1);
  assert.equal(result.repliesSent, 5);
  assert.equal(result.likesSent, 4);
  assert.equal(result.repostsSent, 2);
  assert.equal(result.followsAdded, 3);
});

test("resolveScreenName prefers explicit screen name over x-profile inference", () => {
  const result = resolveScreenName(
    {
      screenName: "CLang17792"
    },
    {
      inferCurrentScreenName: () => {
        throw new Error("should not call inferCurrentScreenName");
      }
    }
  );

  assert.equal(result, "CLang17792");
});

test("parseCsvLine handles quoted commas", () => {
  const result = parseCsvLine('1,2026-04-09,13,199,138,1,3,5,https://x.com/test,"hello, world"');
  assert.equal(result[0], "1");
  assert.equal(result[9], "hello, world");
});

test("rowToCsv escapes quotes", () => {
  const line = rowToCsv({
    day: "1",
    date: "2026-04-09",
    followers: "13",
    following: "199",
    total_posts: "138",
    main_posts: "1",
    replies_sent: "3",
    likes_sent: "2",
    reposts_sent: "1",
    follows_added: "5",
    top_post_url: "https://x.com/test",
    notes: 'hello "codex"'
  });

  assert.ok(line.includes('"hello ""codex"""'));
});

test("parseCsvLine keeps likes_sent column in place", () => {
  const result = parseCsvLine(
    '1,2026-04-09,13,201,142,1,7,2,1,6,https://x.com/test,"hello, world"'
  );
  assert.equal(result[7], "2");
  assert.equal(result[8], "1");
  assert.equal(result[9], "6");
});
