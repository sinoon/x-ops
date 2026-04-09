import test from "node:test";
import assert from "node:assert/strict";

import { buildXPostArgs, parseArgs } from "./x-reply.js";

test("parseArgs accepts tweet URL in dry-run mode", () => {
  const result = parseArgs([
    "--tweet-id",
    "https://x.com/CLang17792/status/2042094050464223496",
    "--text",
    "follow-up",
    "--dry-run"
  ]);

  assert.equal(result.tweetId, "2042094050464223496");
  assert.equal(result.text, "follow-up");
  assert.equal(result.dryRun, true);
  assert.equal(result.send, false);
});

test("parseArgs rejects missing mode", () => {
  assert.throws(
    () =>
      parseArgs([
        "--tweet-id",
        "2042094050464223496",
        "--text",
        "follow-up"
      ]),
    /Exactly one of --dry-run or --send is required/
  );
});

test("buildXPostArgs maps reply args to x-post flags", () => {
  const args = buildXPostArgs({
    tweetId: "2042094050464223496",
    text: "follow-up",
    imagePath: "/tmp/card.png",
    dryRun: false,
    send: true,
    json: true
  });

  assert.deepEqual(args, [
    "--reply-to",
    "2042094050464223496",
    "--text",
    "follow-up",
    "--image",
    "/tmp/card.png",
    "--send",
    "--json"
  ]);
});
