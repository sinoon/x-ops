import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { isCliEntry } from "./cli-entry.ts";

test("isCliEntry matches when argv uses a symlinked path", () => {
  const root = mkdtempSync(path.join(tmpdir(), "x-cli-entry-"));
  const realDir = path.join(root, "real");
  const linkDir = path.join(root, "link");
  const realFile = path.join(realDir, "entry.ts");
  const linkFile = path.join(linkDir, "entry.ts");

  mkdirSync(realDir, { recursive: true });
  mkdirSync(linkDir, { recursive: true });
  writeFileSync(realFile, "console.log('ok');\n", "utf8");
  symlinkSync(realFile, linkFile);

  assert.equal(isCliEntry(pathToFileURL(realFile).href, linkFile), true);

  rmSync(root, { recursive: true, force: true });
});

test("isCliEntry returns false when argv path is missing", () => {
  assert.equal(isCliEntry(import.meta.url, ""), false);
});
