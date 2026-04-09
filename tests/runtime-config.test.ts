import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

type CommandConfig = {
  name: string;
  skill: string;
  runtime: string;
  entry: string;
};

type Config = {
  commands: CommandConfig[];
};

const repoRoot = path.resolve(import.meta.dir, "..");
const config = JSON.parse(
  readFileSync(path.join(repoRoot, "config", "commands.json"), "utf8")
) as Config;

describe("commands.json", () => {
  test("routes every global command through bun and a TypeScript entry", () => {
    for (const command of config.commands) {
      expect(command.runtime).toBe("bun");
      expect(command.entry.endsWith(".ts")).toBe(true);
    }
  });
});
