import test from "node:test";
import assert from "node:assert/strict";

import { normalizeProfile, normalizeWebsite, parseArgs } from "./x-profile.ts";

test("parseArgs accepts get mode", () => {
  const result = parseArgs(["--get"]);
  assert.equal(result.action, "get");
  assert.equal(result.dryRun, false);
  assert.equal(result.send, false);
});

test("parseArgs accepts update dry run", () => {
  const result = parseArgs([
    "--name",
    "沧浪 | Codex Rate Watcher",
    "--bio",
    "Building Codex Rate Watcher.",
    "--website",
    "github.com/sinoon/codex-rate-watcher",
    "--dry-run"
  ]);

  assert.equal(result.action, "update");
  assert.equal(result.name, "沧浪 | Codex Rate Watcher");
  assert.equal(result.bio, "Building Codex Rate Watcher.");
  assert.equal(
    result.website,
    "https://github.com/sinoon/codex-rate-watcher"
  );
  assert.equal(result.dryRun, true);
});

test("parseArgs rejects missing mutation mode", () => {
  assert.throws(
    () => parseArgs(["--pin-post", "2042094050464223496"]),
    /Exactly one of --dry-run or --send is required/
  );
});

test("normalizeWebsite preserves explicit schemes and trims blanks", () => {
  assert.equal(normalizeWebsite("https://x.com/test"), "https://x.com/test");
  assert.equal(normalizeWebsite(" github.com/foo "), "https://github.com/foo");
  assert.equal(normalizeWebsite("   "), "");
});

test("normalizeProfile returns expanded website when available", () => {
  const profile = normalizeProfile(
    {
      id_str: "1",
      name: "沧浪",
      screen_name: "CLang17792",
      description: "树洞",
      entities: {
        url: {
          urls: [
            {
              expanded_url: "https://github.com/sinoon/codex-rate-watcher"
            }
          ]
        }
      },
      pinned_tweet_ids_str: ["2042094050464223496"]
    },
    {
      name: "沧浪 | Codex Rate Watcher",
      description: "Building Codex Rate Watcher."
    }
  );

  assert.deepEqual(profile, {
    id: "1",
    name: "沧浪 | Codex Rate Watcher",
    screenName: "CLang17792",
    bio: "Building Codex Rate Watcher.",
    website: "https://github.com/sinoon/codex-rate-watcher",
    location: "",
    pinnedTweetIds: ["2042094050464223496"]
  });
});
