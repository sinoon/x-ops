import test from "node:test";
import assert from "node:assert/strict";

import {
  buildExecutionPayload,
  detectImageMimeType,
  normalizeTweetIdOrUrl,
  parseArgs,
  resolveMediaId
} from "./x-post.ts";

test("parseArgs accepts text plus dry-run", () => {
  const result = parseArgs(["--text", "hello world", "--dry-run"]);
  assert.equal(result.text, "hello world");
  assert.equal(result.dryRun, true);
  assert.equal(result.send, false);
  assert.equal(result.imagePath, null);
  assert.equal(result.json, false);
});

test("parseArgs rejects missing mode", () => {
  assert.throws(
    () => parseArgs(["--text", "hello world"]),
    /Exactly one of --dry-run or --send is required/
  );
});

test("parseArgs resolves image path", () => {
  const result = parseArgs([
    "--text",
    "hello world",
    "--image",
    "/tmp/example.png",
    "--send"
  ], {
    fileExists: (targetPath) => targetPath === "/tmp/example.png"
  });

  assert.equal(result.imagePath, "/tmp/example.png");
  assert.equal(result.send, true);
});

test("parseArgs accepts reply target as tweet id", () => {
  const result = parseArgs([
    "--reply-to",
    "2042094050464223496",
    "--text",
    "follow-up",
    "--dry-run"
  ]);

  assert.equal(result.replyToTweetId, "2042094050464223496");
});

test("parseArgs accepts reply target as tweet URL", () => {
  const result = parseArgs([
    "--reply-to",
    "https://x.com/CLang17792/status/2042094050464223496",
    "--text",
    "follow-up",
    "--dry-run"
  ]);

  assert.equal(result.replyToTweetId, "2042094050464223496");
});

test("normalizeTweetIdOrUrl rejects invalid input", () => {
  assert.throws(
    () => normalizeTweetIdOrUrl("https://x.com/CLang17792"),
    /Invalid tweet id or URL/
  );
});

test("buildExecutionPayload keeps reply target for page worker", () => {
  const payload = buildExecutionPayload({
    text: "follow-up",
    dryRun: true,
    replyToTweetId: "2042094050464223496",
    imagePath: null
  });

  assert.equal(payload.replyToTweetId, "2042094050464223496");
  assert.equal(payload.text, "follow-up");
  assert.equal(payload.dryRun, true);
});

test("detectImageMimeType supports common formats", () => {
  assert.equal(detectImageMimeType("/tmp/a.png"), "image/png");
  assert.equal(detectImageMimeType("/tmp/a.jpg"), "image/jpeg");
  assert.equal(detectImageMimeType("/tmp/a.webp"), "image/webp");
  assert.equal(detectImageMimeType("/tmp/a.gif"), "image/gif");
});

test("detectImageMimeType rejects unsupported formats", () => {
  assert.throws(
    () => detectImageMimeType("/tmp/a.svg"),
    /Unsupported image type/
  );
});

test("resolveMediaId falls back to raw INIT response text", () => {
  const result = resolveMediaId({}, "{\"media_id_string\":\"2042089148107124736\"}");
  assert.equal(result, "2042089148107124736");
});
