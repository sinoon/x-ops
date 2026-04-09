import { describe, expect, test } from "bun:test";

import {
  detectFollowState,
  normalizeScreenNameOrUrl,
  parseArgs
} from "../scripts/x-follow.ts";

describe("parseArgs", () => {
  test("accepts a screen name with dry-run", () => {
    const result = parseArgs(["--screen-name", "KrauseFx", "--dry-run"]);
    expect(result.screenName).toBe("KrauseFx");
    expect(result.dryRun).toBe(true);
    expect(result.send).toBe(false);
  });

  test("accepts a profile URL", () => {
    const result = parseArgs([
      "--screen-name",
      "https://x.com/olivercamp_",
      "--send"
    ]);
    expect(result.screenName).toBe("olivercamp_");
    expect(result.send).toBe(true);
  });

  test("rejects missing mode", () => {
    expect(() => parseArgs(["--screen-name", "KrauseFx"])).toThrow(
      /Exactly one of --dry-run or --send is required/
    );
  });
});

describe("normalizeScreenNameOrUrl", () => {
  test("rejects invalid target", () => {
    expect(() => normalizeScreenNameOrUrl("https://example.com/test")).toThrow(
      /Invalid screen name or X profile URL/
    );
  });
});

describe("detectFollowState", () => {
  test("detects followable target from profile header button", () => {
    const result = detectFollowState(
      {
        "90": {
          role: "button",
          name: "More",
          tagName: "button"
        },
        "91": {
          role: "button",
          name: "Follow @KrauseFx",
          tagName: "button"
        }
      },
      "KrauseFx"
    );

    expect(result.state).toBe("not_following");
    expect(result.ref).toBe("91");
  });

  test("detects already-following target", () => {
    const result = detectFollowState(
      {
        "55": {
          role: "button",
          name: "Following @olivercamp_",
          tagName: "button"
        }
      },
      "olivercamp_"
    );

    expect(result.state).toBe("following");
    expect(result.ref).toBe("55");
  });

  test("detects unlabeled following state after a click converges", () => {
    const result = detectFollowState(
      {
        "22": {
          role: "button",
          name: "Following",
          tagName: "button"
        }
      },
      "olivercamp_"
    );

    expect(result.state).toBe("following");
    expect(result.ref).toBe("22");
  });

  test("detects unlabeled requested state after a click converges", () => {
    const result = detectFollowState(
      {
        "31": {
          role: "button",
          name: "Requested",
          tagName: "button"
        }
      },
      "private_account"
    );

    expect(result.state).toBe("requested");
    expect(result.ref).toBe("31");
  });

  test("ignores who-to-follow buttons for other accounts", () => {
    const result = detectFollowState(
      {
        "507": {
          role: "button",
          name: "Follow @clattner_llvm",
          tagName: "button"
        },
        "639": {
          role: "button",
          name: "Follow @KrauseFx",
          tagName: "button"
        }
      },
      "KrauseFx"
    );

    expect(result.state).toBe("not_following");
    expect(result.ref).toBe("639");
  });

  test("returns own_profile when edit button is present without follow button", () => {
    const result = detectFollowState(
      {
        "92": {
          role: "button",
          name: "Edit profile",
          tagName: "button"
        }
      },
      "CLang17792"
    );

    expect(result.state).toBe("own_profile");
    expect(result.ref).toBe(null);
  });
});
