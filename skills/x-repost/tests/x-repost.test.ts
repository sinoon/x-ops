import { describe, expect, test } from "bun:test";

import {
  detectRepostState,
  normalizeTweetIdOrUrl,
  parseArgs
} from "../scripts/x-repost.ts";

describe("parseArgs", () => {
  test("accepts a tweet id with dry-run", () => {
    const result = parseArgs(["--tweet-id", "2041945287917236642", "--dry-run"]);
    expect(result.tweetId).toBe("2041945287917236642");
    expect(result.dryRun).toBe(true);
    expect(result.send).toBe(false);
  });

  test("accepts a tweet url with send", () => {
    const result = parseArgs([
      "--tweet-id",
      "https://x.com/olivercamp_/status/2041945287917236642",
      "--send"
    ]);
    expect(result.tweetId).toBe("2041945287917236642");
    expect(result.send).toBe(true);
  });

  test("rejects missing mode", () => {
    expect(() => parseArgs(["--tweet-id", "2041945287917236642"])).toThrow(
      /Exactly one of --dry-run or --send is required/
    );
  });
});

describe("normalizeTweetIdOrUrl", () => {
  test("rejects invalid target", () => {
    expect(() => normalizeTweetIdOrUrl("https://example.com/test")).toThrow(
      /Invalid tweet id or X status URL/
    );
  });
});

describe("detectRepostState", () => {
  test("detects repostable post from aria label", () => {
    const result = detectRepostState([
      {
        ariaLabel: "4 reposts. Repost",
        text: "4"
      }
    ]);

    expect(result.state).toBe("not_reposted");
    expect(result.label).toBe("4 reposts. Repost");
  });

  test("detects reposted post from aria label", () => {
    const result = detectRepostState([
      {
        ariaLabel: "1 repost. Reposted",
        text: "1"
      }
    ]);

    expect(result.state).toBe("reposted");
    expect(result.label).toBe("1 repost. Reposted");
  });

  test("ignores like buttons", () => {
    const result = detectRepostState([
      {
        ariaLabel: "4 Likes. Liked",
        text: "4"
      },
      {
        ariaLabel: "3 reposts. Repost",
        text: "3"
      }
    ]);

    expect(result.state).toBe("not_reposted");
    expect(result.label).toBe("3 reposts. Repost");
  });

  test("returns unknown when no repost button is present", () => {
    const result = detectRepostState([
      {
        ariaLabel: "1 Reply. Reply",
        text: "1"
      }
    ]);

    expect(result.state).toBe("unknown");
    expect(result.label).toBe("");
  });
});
