import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  acquireActionLock,
  getDefaultLockPath,
  releaseActionLock,
  withActionLock
} from "./action-lock.js";

test("default lock path points to codex state directory", () => {
  assert.match(getDefaultLockPath(), /\/\.codex\/state\/x-growth\/browser-action\.lock$/);
});

test("withActionLock creates and removes the lock file", async () => {
  const lockPath = path.join(tmpdir(), `x-action-lock-${Date.now()}-1.lock`);

  await withActionLock(async () => {
    assert.equal(existsSync(lockPath), true);
  }, { lockPath, owner: "test-lock" });

  assert.equal(existsSync(lockPath), false);
});

test("acquireActionLock removes stale lock files", async () => {
  const dir = path.join(tmpdir(), `x-action-lock-${Date.now()}-2`);
  const lockPath = path.join(dir, "browser-action.lock");
  mkdirSync(dir, { recursive: true });
  rmSync(lockPath, { force: true });
  mkdirSync(path.dirname(lockPath), { recursive: true });

  const stalePayload = {
    owner: "stale-owner",
    pid: 1,
    startedAt: "2026-01-01T00:00:00.000Z"
  };

  await withActionLock(async () => {}, {
    lockPath,
    owner: "prime-lock"
  });

  mkdirSync(path.dirname(lockPath), { recursive: true });
  rmSync(lockPath, { force: true });
  await import("node:fs").then(({ writeFileSync }) => {
    writeFileSync(lockPath, JSON.stringify(stalePayload), "utf8");
  });
  const staleTime = new Date(Date.now() - 5 * 60 * 1000);
  utimesSync(lockPath, staleTime, staleTime);

  const handle = await acquireActionLock({
    lockPath,
    owner: "fresh-owner",
    staleMs: 1_000
  });

  const current = JSON.parse(readFileSync(lockPath, "utf8"));
  assert.equal(current.owner, "fresh-owner");
  releaseActionLock(handle);
  assert.equal(existsSync(lockPath), false);
});
