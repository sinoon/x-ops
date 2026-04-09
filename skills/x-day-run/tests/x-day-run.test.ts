import { describe, expect, test } from "bun:test";

import {
  buildCommandForAction,
  loadManifestFromText,
  parseArgs,
  prepareActions,
  runActions
} from "../scripts/x-day-run.ts";

describe("parseArgs", () => {
  test("accepts manifest with dry-run", () => {
    const result = parseArgs(
      [
        "--manifest",
        "/tmp/x-day-run.json",
        "--dry-run"
      ],
      {
        fileExists: () => true
      }
    );

    expect(result.manifestPath).toBe("/tmp/x-day-run.json");
    expect(result.dryRun).toBe(true);
    expect(result.send).toBe(false);
  });

  test("rejects missing mode", () => {
    expect(() =>
      parseArgs(["--manifest", "/tmp/x-day-run.json"])
    ).toThrow(/Exactly one of --dry-run or --send is required/);
  });
});

describe("loadManifestFromText", () => {
  test("loads and validates action manifest", () => {
    const manifest = loadManifestFromText(
      JSON.stringify({
        actions: [
          {
            type: "reply",
            tweetId: "2042162859983917506",
            text: "reply text"
          },
          {
            type: "like",
            tweetId: "2042163101093548395"
          }
        ]
      })
    );

    expect(manifest.actions).toHaveLength(2);
    expect(manifest.actions[0]?.type).toBe("reply");
    expect(manifest.actions[1]?.type).toBe("like");
  });

  test("rejects reply action without text", () => {
    expect(() =>
      loadManifestFromText(
        JSON.stringify({
          actions: [
            {
              type: "reply",
              tweetId: "2042162859983917506"
            }
          ]
        })
      )
    ).toThrow(/Reply action requires non-empty text/);
  });
});

describe("prepareActions", () => {
  test("dedupes exact duplicate actions and preserves order", () => {
    const result = prepareActions([
      {
        type: "like",
        tweetId: "1"
      },
      {
        type: "like",
        tweetId: "1"
      },
      {
        type: "follow",
        screenName: "chemeris"
      }
    ]);

    expect(result).toHaveLength(2);
    expect(result[0]?.type).toBe("like");
    expect(result[1]?.type).toBe("follow");
  });
});

describe("buildCommandForAction", () => {
  test("maps reply action to x-reply command", () => {
    const result = buildCommandForAction(
      {
        type: "reply",
        tweetId: "2042162859983917506",
        text: "reply text"
      },
      {
        dryRun: true
      }
    );

    expect(result.command).toBe("x-reply");
    expect(result.args).toEqual([
      "--tweet-id",
      "2042162859983917506",
      "--text",
      "reply text",
      "--dry-run",
      "--json"
    ]);
  });

  test("maps follow action to x-follow command", () => {
    const result = buildCommandForAction(
      {
        type: "follow",
        screenName: "chemeris"
      },
      {
        dryRun: false
      }
    );

    expect(result.command).toBe("x-follow");
    expect(result.args).toEqual([
      "--screen-name",
      "chemeris",
      "--send",
      "--json"
    ]);
  });
});

describe("runActions", () => {
  test("runs actions sequentially and keeps going after failures", async () => {
    const seen: string[] = [];
    const result = await runActions(
      [
        {
          type: "like",
          tweetId: "1"
        },
        {
          type: "follow",
          screenName: "chemeris"
        }
      ],
      {
        dryRun: false
      },
      async (command, args) => {
        seen.push(`${command} ${args.join(" ")}`);
        if (command === "x-like") {
          throw new Error("like failed");
        }
        return {
          ok: true
        };
      }
    );

    expect(seen).toEqual([
      "x-like --tweet-id 1 --send --json",
      "x-follow --screen-name chemeris --send --json"
    ]);
    expect(result.summary.total).toBe(2);
    expect(result.summary.succeeded).toBe(1);
    expect(result.summary.failed).toBe(1);
    expect(result.results[0]?.ok).toBe(false);
    expect(result.results[1]?.ok).toBe(true);
  });
});
