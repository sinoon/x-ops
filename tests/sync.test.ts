import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readlinkSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { renderWrapper, syncWorkspace, type SyncConfig } from "../scripts/sync.ts";

describe("renderWrapper", () => {
  test("renders a node wrapper that forwards args", () => {
    expect(renderWrapper("node", "/Users/bytedance/.codex/skills/x-post/scripts/x-post.js")).toBe(
      "#!/bin/zsh\nexec node /Users/bytedance/.codex/skills/x-post/scripts/x-post.js \"$@\"\n"
    );
  });

  test("renders a bun wrapper that forwards args", () => {
    expect(renderWrapper("bun", "/Users/bytedance/.codex/skills/x-follow/scripts/x-follow.ts")).toBe(
      "#!/bin/zsh\nexec bun /Users/bytedance/.codex/skills/x-follow/scripts/x-follow.ts \"$@\"\n"
    );
  });
});

describe("syncWorkspace", () => {
  test("links skills into codex home and writes wrappers into bin root", () => {
    const root = mkdtempSync(path.join(tmpdir(), "x-ops-sync-"));
    const repoRoot = path.join(root, "repo");
    const codexHome = path.join(root, "codex-home");
    const binRoot = path.join(root, "bin");
    const skillDir = path.join(repoRoot, "skills", "x-post");
    mkdirSync(path.join(skillDir, "scripts"), { recursive: true });
    writeFileSync(path.join(skillDir, "scripts", "x-post.js"), "console.log('ok');\n", "utf8");

    const config: SyncConfig = {
      skills: ["x-post"],
      commands: [
        {
          name: "x-post",
          skill: "x-post",
          runtime: "node",
          entry: "scripts/x-post.js"
        }
      ]
    };

    const result = syncWorkspace({
      repoRoot,
      codexHome,
      binRoot,
      config
    });

    const linkedSkillPath = path.join(codexHome, "skills", "x-post");
    const wrapperPath = path.join(binRoot, "x-post");

    expect(readlinkSync(linkedSkillPath)).toBe(skillDir);
    expect(readFileSync(wrapperPath, "utf8")).toBe(
      `#!/bin/zsh\nexec node ${path.join(linkedSkillPath, "scripts", "x-post.js")} "$@"\n`
    );
    expect(result.linkedSkills).toEqual([linkedSkillPath]);
    expect(result.writtenWrappers).toEqual([wrapperPath]);

    rmSync(root, { recursive: true, force: true });
  });

  test("replaces an existing deployed skill with a fresh symlink", () => {
    const root = mkdtempSync(path.join(tmpdir(), "x-ops-sync-"));
    const repoRoot = path.join(root, "repo");
    const codexHome = path.join(root, "codex-home");
    const binRoot = path.join(root, "bin");
    const skillDir = path.join(repoRoot, "skills", "x-like");
    const deployedSkillPath = path.join(codexHome, "skills", "x-like");

    mkdirSync(path.join(skillDir, "scripts"), { recursive: true });
    writeFileSync(path.join(skillDir, "scripts", "x-like.ts"), "console.log('ok');\n", "utf8");
    mkdirSync(deployedSkillPath, { recursive: true });
    writeFileSync(path.join(deployedSkillPath, "stale.txt"), "stale\n", "utf8");

    const config: SyncConfig = {
      skills: ["x-like"],
      commands: [
        {
          name: "x-like",
          skill: "x-like",
          runtime: "bun",
          entry: "scripts/x-like.ts"
        }
      ]
    };

    syncWorkspace({
      repoRoot,
      codexHome,
      binRoot,
      config
    });

    expect(readlinkSync(deployedSkillPath)).toBe(skillDir);

    rmSync(root, { recursive: true, force: true });
  });
});
