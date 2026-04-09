#!/usr/bin/env node

import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function resolveEntryPath(targetPath) {
  try {
    return realpathSync(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

export function isCliEntry(importMetaUrl, argvPath = process.argv[1]) {
  if (!argvPath) {
    return false;
  }

  return resolveEntryPath(argvPath) === resolveEntryPath(fileURLToPath(importMetaUrl));
}
