#!/usr/bin/env bun

import { chmodSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export type CommandRuntime = "node" | "bun";

export type CommandConfig = {
  name: string;
  skill: string;
  runtime: CommandRuntime;
  entry: string;
};

export type SyncConfig = {
  skills: string[];
  commands: CommandConfig[];
};

type SyncOptions = {
  repoRoot?: string;
  codexHome?: string;
  binRoot?: string;
  config?: SyncConfig;
};

type SyncResult = {
  linkedSkills: string[];
  writtenWrappers: string[];
};

function defaultRepoRoot() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

function defaultCodexHome() {
  return path.join(homedir(), ".codex");
}

function defaultBinRoot() {
  return path.join(homedir(), ".local", "bin");
}

export function loadConfig(repoRoot = defaultRepoRoot()): SyncConfig {
  const configPath = path.join(repoRoot, "config", "commands.json");
  return JSON.parse(readFileSync(configPath, "utf8")) as SyncConfig;
}

export function renderWrapper(runtime: CommandRuntime, entryPath: string) {
  return `#!/bin/zsh\nexec ${runtime} ${entryPath} "$@"\n`;
}

function replacePath(targetPath: string) {
  try {
    lstatSync(targetPath);
    rmSync(targetPath, { recursive: true, force: true });
  } catch {}
}

function ensureSymlink(targetPath: string, sourcePath: string) {
  mkdirSync(path.dirname(targetPath), { recursive: true });
  replacePath(targetPath);
  symlinkSync(sourcePath, targetPath);
}

function ensureWrapper(wrapperPath: string, content: string) {
  mkdirSync(path.dirname(wrapperPath), { recursive: true });
  writeFileSync(wrapperPath, content, "utf8");
  chmodSync(wrapperPath, 0o755);
}

export function syncWorkspace(options: SyncOptions = {}): SyncResult {
  const repoRoot = options.repoRoot || defaultRepoRoot();
  const codexHome = options.codexHome || defaultCodexHome();
  const binRoot = options.binRoot || defaultBinRoot();
  const config = options.config || loadConfig(repoRoot);
  const linkedSkills: string[] = [];
  const writtenWrappers: string[] = [];

  for (const skill of config.skills) {
    const sourcePath = path.join(repoRoot, "skills", skill);
    const targetPath = path.join(codexHome, "skills", skill);
    ensureSymlink(targetPath, sourcePath);
    linkedSkills.push(targetPath);
  }

  for (const command of config.commands) {
    const entryPath = path.join(codexHome, "skills", command.skill, command.entry);
    const wrapperPath = path.join(binRoot, command.name);
    ensureWrapper(wrapperPath, renderWrapper(command.runtime, entryPath));
    writtenWrappers.push(wrapperPath);
  }

  return {
    linkedSkills,
    writtenWrappers
  };
}

export function main() {
  const result = syncWorkspace();
  console.log(JSON.stringify(result, null, 2));
  return result;
}

if (import.meta.main) {
  main();
}
