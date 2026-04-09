import { describe, expect, test } from "bun:test";

import {
  detectLikeState,
  normalizeTweetIdOrUrl,
  parseArgs
} from "../scripts/x-like.ts";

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

describe("detectLikeState", () => {
  test("detects likeable post from aria label", () => {
    const result = detectLikeState([
      {
        ariaLabel: "1 Reply. Reply",
        text: "1"
      },
      {
        ariaLabel: "3 Likes. Like",
        text: "3"
      }
    ]);

    expect(result.state).toBe("not_liked");
    expect(result.label).toBe("3 Likes. Like");
  });

  test("detects liked post from aria label", () => {
    const result = detectLikeState([
      {
        ariaLabel: "4 Likes. Liked",
        text: "4"
      }
    ]);

    expect(result.state).toBe("liked");
    expect(result.label).toBe("4 Likes. Liked");
  });

  test("prefers liked over sidebar noise", () => {
    const result = detectLikeState([
      {
        ariaLabel: "Follow @Someone",
        text: "Follow"
      },
      {
        ariaLabel: "10 Likes. Liked",
        text: "10"
      }
    ]);

    expect(result.state).toBe("liked");
    expect(result.label).toBe("10 Likes. Liked");
  });

  test("returns unknown when no like button is present", () => {
    const result = detectLikeState([
      {
        ariaLabel: "1 Reply. Reply",
        text: "1"
      }
    ]);

    expect(result.state).toBe("unknown");
    expect(result.label).toBe("");
  });
});
