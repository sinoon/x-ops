#!/usr/bin/env node

import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";

const DEFAULT_LOCK_PATH = path.join(
  homedir(),
  ".codex",
  "state",
  "x-growth",
  "browser-action.lock"
);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeReadLock(lockPath) {
  try {
    return JSON.parse(readFileSync(lockPath, "utf8"));
  } catch {
    return null;
  }
}

export async function acquireActionLock(options = {}) {
  const lockPath = options.lockPath || DEFAULT_LOCK_PATH;
  const owner = options.owner || "x-action";
  const timeoutMs = options.timeoutMs ?? 45_000;
  const pollMs = options.pollMs ?? 250;
  const staleMs = options.staleMs ?? 120_000;
  const startedAt = Date.now();

  mkdirSync(path.dirname(lockPath), { recursive: true });

  while (true) {
    try {
      const payload = {
        owner,
        pid: process.pid,
        startedAt: new Date().toISOString()
      };
      writeFileSync(lockPath, JSON.stringify(payload, null, 2), {
        flag: "wx"
      });
      return {
        lockPath,
        owner
      };
    } catch (error) {
      const code = error && typeof error === "object" ? error.code : null;
      if (code !== "EEXIST") {
        throw error;
      }

      try {
        const ageMs = Date.now() - statSync(lockPath).mtimeMs;
        if (ageMs > staleMs) {
          rmSync(lockPath, { force: true });
          continue;
        }
      } catch {}

      if (Date.now() - startedAt > timeoutMs) {
        const currentLock = safeReadLock(lockPath);
        const timeoutError = new Error("Timed out waiting for X action lock");
        timeoutError.details = {
          lockPath,
          owner,
          currentLock
        };
        throw timeoutError;
      }

      await sleep(pollMs);
    }
  }
}

export function releaseActionLock(lockHandle) {
  if (!lockHandle?.lockPath) {
    return;
  }

  rmSync(lockHandle.lockPath, { force: true });
}

export async function withActionLock(fn, options = {}) {
  const lockHandle = await acquireActionLock(options);
  try {
    return await fn();
  } finally {
    releaseActionLock(lockHandle);
  }
}

export function getDefaultLockPath() {
  return DEFAULT_LOCK_PATH;
}
