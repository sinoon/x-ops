#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { request as httpRequest } from "node:http";
import { randomUUID } from "node:crypto";
import { isCliEntry } from "../../x-shared/scripts/cli-entry.js";

const SETTINGS_URL = "https://x.com/settings/profile";
const X_BEARER_TOKEN =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";
const PIN_TWEET_QUERY_ID = "VIHsNu89pK-kW35JpHq7Xw";
const DAEMON_JSON = path.join(
  process.env.BB_BROWSER_HOME || path.join(homedir(), ".bb-browser"),
  "daemon.json"
);

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-profile --get
  x-profile --name "name" --bio "bio" --website "https://example.com" --dry-run
  x-profile --name "name" --bio "bio" --website "https://example.com" --send
  x-profile --pin-post 2042094050464223496 --dry-run
  x-profile --pin-post 2042094050464223496 --send

Options:
  --get                Read current profile.
  --name <text>        Display name to set.
  --bio <text>         Bio/description to set.
  --website <url>      Website to set. Plain domains will be normalized to https://.
  --pin-post <id>      Pin the target tweet id.
  --dry-run            Validate and print target payload without sending.
  --send               Apply the update or pin action.
  --json               Print machine-readable JSON only.
`;
  const output = usage.trimStart();
  if (code === 0) {
    console.log(output);
  } else {
    console.error(output);
  }
  process.exit(code);
}

function fail(message, details = {}) {
  const error = new Error(message);
  error.details = details;
  throw error;
}

export function normalizeWebsite(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const trimmed = String(value).trim();
  if (!trimmed) {
    return "";
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }

  return `https://${trimmed}`;
}

export function parseArgs(argv) {
  const options = {
    action: null,
    name: null,
    bio: null,
    website: null,
    pinPostId: null,
    dryRun: false,
    send: false,
    json: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--get":
        options.action = options.action || "get";
        break;
      case "--name":
        options.name = argv[index + 1] ?? "";
        index += 1;
        break;
      case "--bio":
        options.bio = argv[index + 1] ?? "";
        index += 1;
        break;
      case "--website":
        options.website = normalizeWebsite(argv[index + 1] ?? "");
        index += 1;
        break;
      case "--pin-post":
        options.pinPostId = argv[index + 1] ?? "";
        index += 1;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--send":
        options.send = true;
        break;
      case "--json":
        options.json = true;
        break;
      case "--help":
      case "-h":
        printUsageAndExit(0);
        break;
      default:
        fail(`Unknown argument: ${arg}`);
    }
  }

  const wantsUpdate =
    options.name !== null || options.bio !== null || options.website !== null;
  const wantsPin = options.pinPostId !== null;
  const wantsGet = options.action === "get";
  const selectedActions = [wantsGet, wantsUpdate, wantsPin].filter(Boolean).length;

  if (selectedActions !== 1) {
    fail("Choose exactly one action: --get, profile update fields, or --pin-post");
  }

  if (wantsGet) {
    if (options.dryRun || options.send) {
      fail("--get does not accept --dry-run or --send");
    }
    return options;
  }

  if (options.dryRun === options.send) {
    fail("Exactly one of --dry-run or --send is required");
  }

  if (wantsPin && !String(options.pinPostId).trim()) {
    fail("Missing required tweet id for --pin-post");
  }

  options.action = wantsPin ? "pin" : "update";
  return options;
}

export function normalizeProfile(viewerUser, profileSettings = null) {
  const websiteEntry = viewerUser?.entities?.url?.urls?.[0];
  const website =
    websiteEntry?.expanded_url ||
    websiteEntry?.url ||
    viewerUser?.url ||
    profileSettings?.url ||
    "";

  return {
    id: viewerUser?.id_str || viewerUser?.id || null,
    name: profileSettings?.name ?? viewerUser?.name ?? "",
    screenName: viewerUser?.screen_name || "",
    bio: profileSettings?.description ?? viewerUser?.description ?? "",
    website,
    location: profileSettings?.location ?? viewerUser?.location ?? "",
    pinnedTweetIds:
      viewerUser?.pinned_tweet_ids_str ||
      viewerUser?.pinned_tweet_ids ||
      []
  };
}

function runBbBrowser(args) {
  const result = spawnSync("bb-browser", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (result.status !== 0) {
    fail(`bb-browser ${args.join(" ")} failed`, {
      status: result.status,
      stdout: result.stdout.trim(),
      stderr: result.stderr.trim()
    });
  }

  return result.stdout;
}

function ensureDaemonReady() {
  runBbBrowser(["status", "--json"]);

  if (!existsSync(DAEMON_JSON)) {
    fail(`bb-browser daemon info not found: ${DAEMON_JSON}`);
  }

  const daemonInfo = JSON.parse(readFileSync(DAEMON_JSON, "utf8"));
  if (!daemonInfo.host || !daemonInfo.port || !daemonInfo.token) {
    fail("Invalid bb-browser daemon.json", { daemonInfo });
  }
  return daemonInfo;
}

function daemonRequest(daemonInfo, pathName, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : "";
    const request = httpRequest(
      {
        hostname: daemonInfo.host,
        port: daemonInfo.port,
        path: pathName,
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${daemonInfo.token}`,
          ...(body
            ? {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(payload)
              }
            : {})
        },
        timeout: 15_000
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        response.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          if ((response.statusCode ?? 500) >= 400) {
            const error = new Error(
              `bb-browser daemon HTTP ${response.statusCode}`
            );
            error.details = { raw };
            reject(error);
            return;
          }

          try {
            resolve(JSON.parse(raw));
          } catch (error) {
            const parseError = new Error(
              "Failed to parse bb-browser daemon response"
            );
            parseError.details = {
              raw,
              error: String(error)
            };
            reject(parseError);
          }
        });
      }
    );

    request.on("error", reject);
    request.on("timeout", () => {
      request.destroy();
      reject(new Error("bb-browser daemon request timed out"));
    });

    if (payload) {
      request.write(payload);
    }
    request.end();
  });
}

async function sendCommand(daemonInfo, action, extra = {}) {
  const response = await daemonRequest(daemonInfo, "/command", {
    id: randomUUID(),
    action,
    ...extra
  });

  if (!response.success) {
    fail(`bb-browser daemon action failed: ${action}`, response);
  }

  return response.data;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function listTabs(daemonInfo) {
  const data = await sendCommand(daemonInfo, "tab_list");
  return data.tabs || [];
}

function createContextProbeScript() {
  return `(() => {
    const findProfileScreenInstance = () => {
      const container = [...document.querySelectorAll("div")].find((node) =>
        Object.keys(node).some((key) => key.startsWith("__reactContainer$"))
      );
      if (!container) return null;
      const rootKey = Object.keys(container).find((key) =>
        key.startsWith("__reactContainer$")
      );
      const root = container[rootKey];
      const seen = new Set();
      const stack = [root];
      while (stack.length) {
        const current = stack.pop();
        if (!current || seen.has(current)) continue;
        seen.add(current);
        const stateNode = current.stateNode;
        if (stateNode && typeof stateNode._saveChanges === "function") {
          return stateNode;
        }
        if (current.child) stack.push(current.child);
        if (current.sibling) stack.push(current.sibling);
      }
      return null;
    };

    return {
      href: location.href,
      hasWebpack: !!window.webpackChunk_twitter_responsive_web,
      hasCt0: /(?:^|; )ct0=/.test(document.cookie),
      hasProfileScreen: !!findProfileScreenInstance()
    };
  })()`;
}

async function isReadyProfileTab(daemonInfo, tabId) {
  try {
    const data = await sendCommand(daemonInfo, "eval", {
      tabId,
      script: createContextProbeScript()
    });
    return Boolean(
      data.result?.href?.startsWith("https://x.com") &&
        data.result?.hasWebpack &&
        data.result?.hasCt0 &&
        data.result?.hasProfileScreen
    );
  } catch {
    return false;
  }
}

async function waitForProfileTabReady(daemonInfo, tabId) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await isReadyProfileTab(daemonInfo, tabId)) {
      return;
    }
    await sleep(500);
  }

  fail("Timed out waiting for x.com profile settings context");
}

async function ensureProfileTab(daemonInfo) {
  const existingTabs = await listTabs(daemonInfo);
  const knownIds = new Set(existingTabs.map((tab) => tab.tabId));
  runBbBrowser(["open", SETTINGS_URL]);

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const tabs = await listTabs(daemonInfo);
    const created = tabs.find(
      (tab) => !knownIds.has(tab.tabId) && String(tab.url || "").startsWith(SETTINGS_URL)
    );
    if (created) {
      await waitForProfileTabReady(daemonInfo, created.tabId);
      return {
        tabId: created.tabId,
        createdByScript: true
      };
    }
    await sleep(500);
  }

  const fallbackTabs = await listTabs(daemonInfo);
  const fallback = [...fallbackTabs].reverse().find((tab) =>
    String(tab.url || "").startsWith(SETTINGS_URL)
  );
  if (fallback) {
    await waitForProfileTabReady(daemonInfo, fallback.tabId);
    return {
      tabId: fallback.tabId,
      createdByScript: false
    };
  }

  fail("Could not open x.com profile settings tab");
}

function createPageWorkerScript(payload) {
  const pageWorker = async (args) => {
    const getWebpackRequire = () => {
      const chunkId = "__bb_x_profile_" + Date.now();
      let webpackRequire;
      window.webpackChunk_twitter_responsive_web.push([
        [chunkId],
        {},
        (requireFn) => {
          webpackRequire = requireFn;
        }
      ]);
      if (!webpackRequire) {
        throw new Error("Cannot access x.com webpack runtime");
      }
      return webpackRequire;
    };

    const getCt0 = () => {
      const match = document.cookie.match(/(?:^|; )ct0=([^;]+)/);
      return match?.[1] || null;
    };

    const findProfileScreenInstance = () => {
      const container = [...document.querySelectorAll("div")].find((node) =>
        Object.keys(node).some((key) => key.startsWith("__reactContainer$"))
      );
      if (!container) return null;
      const rootKey = Object.keys(container).find((key) =>
        key.startsWith("__reactContainer$")
      );
      const root = container[rootKey];
      const seen = new Set();
      const stack = [root];
      while (stack.length) {
        const current = stack.pop();
        if (!current || seen.has(current)) continue;
        seen.add(current);
        const stateNode = current.stateNode;
        if (stateNode && typeof stateNode._saveChanges === "function") {
          return stateNode;
        }
        if (current.child) stack.push(current.child);
        if (current.sibling) stack.push(current.sibling);
      }
      return null;
    };

    const normalizeProfile = (viewerUser, profileSettings = null) => {
      const websiteEntry = viewerUser?.entities?.url?.urls?.[0];
      const website =
        websiteEntry?.expanded_url ||
        websiteEntry?.url ||
        viewerUser?.url ||
        profileSettings?.url ||
        "";

      return {
        id: viewerUser?.id_str || viewerUser?.id || null,
        name: profileSettings?.name ?? viewerUser?.name ?? "",
        screenName: viewerUser?.screen_name || "",
        bio: profileSettings?.description ?? viewerUser?.description ?? "",
        website,
        location: profileSettings?.location ?? viewerUser?.location ?? "",
        pinnedTweetIds:
          viewerUser?.pinned_tweet_ids_str ||
          viewerUser?.pinned_tweet_ids ||
          []
      };
    };

    const discoverTransactionIdGenerator = (webpackRequire) => {
      for (const id of Object.keys(webpackRequire.m)) {
        try {
          const module = webpackRequire(id);
          if (typeof module?.jJ === "function") {
            return {
              moduleId: id,
              generator: module.jJ
            };
          }
        } catch {}
      }
      throw new Error("Cannot find x-client-transaction-id generator");
    };

    try {
      const instance = findProfileScreenInstance();
      if (!instance) {
        return { error: "ProfileScreen instance not found", step: "PROFILE_CONTEXT" };
      }

      const currentProfile = normalizeProfile(
        instance.props.viewerUser,
        instance.state?.profileSettings
      );

      if (args.action === "get") {
        return {
          ok: true,
          action: "get",
          profile: currentProfile
        };
      }

      if (args.action === "update") {
        const target = {
          name: args.name !== null ? args.name : currentProfile.name,
          description: args.bio !== null ? args.bio : currentProfile.bio,
          url: args.website !== null ? args.website : currentProfile.website
        };

        const changedFields = Object.entries({
          name: target.name !== currentProfile.name,
          bio: target.description !== currentProfile.bio,
          website: target.url !== currentProfile.website
        })
          .filter(([, changed]) => changed)
          .map(([field]) => field);

        if (args.dryRun) {
          return {
            ok: true,
            action: "update",
            dryRun: true,
            current: currentProfile,
            target: {
              ...currentProfile,
              name: target.name,
              bio: target.description,
              website: target.url
            },
            changedFields
          };
        }

        const result = await instance.props.updateProfile(target);
        const updatedUser =
          result?.entities?.users?.[String(currentProfile.id)] ||
          Object.values(result?.entities?.users || {})[0] ||
          instance.props.viewerUser;

        return {
          ok: true,
          action: "update",
          sent: true,
          changedFields,
          profile: normalizeProfile(updatedUser, {
            ...instance.state?.profileSettings,
            name: target.name,
            description: target.description,
            url: target.url
          }),
          rawResult: result
        };
      }

      if (args.action === "pin") {
        const ct0 = getCt0();
        if (!ct0) {
          return { error: "Missing ct0 cookie", step: "AUTH" };
        }

        const webpackRequire = getWebpackRequire();
        const tx = discoverTransactionIdGenerator(webpackRequire);
        const path = `/i/api/graphql/${args.queryId}/PinTweet`;
        const transactionId = await tx.generator("x.com", path, "POST");
        const requestBody = {
          variables: {
            tweet_id: args.pinPostId
          },
          features: {},
          fieldToggles: {}
        };

        if (args.dryRun) {
          return {
            ok: true,
            action: "pin",
            dryRun: true,
            tweetId: args.pinPostId,
            queryId: args.queryId,
            transactionId,
            requestBody
          };
        }

        const response = await fetch(path, {
          method: "POST",
          credentials: "include",
          headers: {
            Authorization: `Bearer ${args.bearerToken}`,
            "Content-Type": "application/json",
            "X-Csrf-Token": ct0,
            "X-Twitter-Auth-Type": "OAuth2Session",
            "X-Twitter-Active-User": "yes",
            "X-Client-Transaction-Id": transactionId
          },
          body: JSON.stringify(requestBody)
        });

        const responseText = await response.text();
        let responseJson = null;
        try {
          responseJson = JSON.parse(responseText);
        } catch {}

        if (!response.ok) {
          return {
            error: "PinTweet request failed",
            step: "PIN_TWEET",
            status: response.status,
            body: responseText.slice(0, 1500)
          };
        }

        return {
          ok: true,
          action: "pin",
          sent: true,
          tweetId: args.pinPostId,
          transactionId,
          result: responseJson || responseText
        };
      }

      return {
        error: `Unsupported action: ${args.action}`,
        step: "ARGS"
      };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : String(error),
        step: "UNCAUGHT"
      };
    }
  };

  return `(${pageWorker.toString()})(${JSON.stringify(payload)})`;
}

function formatOutput(result) {
  if (result.action === "get") {
    const profile = result.profile;
    return [
      `Profile: ${profile.name} (@${profile.screenName})`,
      `Bio: ${profile.bio || "(empty)"}`,
      `Website: ${profile.website || "(empty)"}`,
      `Pinned posts: ${
        Array.isArray(profile.pinnedTweetIds) && profile.pinnedTweetIds.length > 0
          ? profile.pinnedTweetIds.join(", ")
          : "(none)"
      }`
    ].join("\n");
  }

  if (result.action === "update" && result.dryRun) {
    return [
      "Profile update dry run succeeded.",
      `Changed fields: ${
        result.changedFields.length > 0 ? result.changedFields.join(", ") : "(none)"
      }`,
      `Target name: ${result.target.name}`,
      `Target bio: ${result.target.bio || "(empty)"}`,
      `Target website: ${result.target.website || "(empty)"}`
    ].join("\n");
  }

  if (result.action === "update" && result.sent) {
    return [
      "Profile update sent successfully.",
      `Name: ${result.profile.name}`,
      `Bio: ${result.profile.bio || "(empty)"}`,
      `Website: ${result.profile.website || "(empty)"}`
    ].join("\n");
  }

  if (result.action === "pin" && result.dryRun) {
    return [
      "Pin post dry run succeeded.",
      `Tweet id: ${result.tweetId}`,
      `Query id: ${result.queryId}`
    ].join("\n");
  }

  if (result.action === "pin" && result.sent) {
    const message = result.result?.data?.pin_tweet?.message || "PinTweet sent";
    return `${message} (${result.tweetId})`;
  }

  return JSON.stringify(result, null, 2);
}

async function closeCreatedTab(tabId) {
  if (!tabId) return;
  try {
    runBbBrowser(["tab", "close", "--id", tabId]);
  } catch {}
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const daemonInfo = ensureDaemonReady();
  const { tabId, createdByScript } = await ensureProfileTab(daemonInfo);

  try {
    const payload = {
      action: options.action,
      name: options.name,
      bio: options.bio,
      website: options.website,
      pinPostId: options.pinPostId,
      dryRun: options.dryRun,
      queryId: PIN_TWEET_QUERY_ID,
      bearerToken: X_BEARER_TOKEN
    };

    const data = await sendCommand(daemonInfo, "eval", {
      tabId,
      script: createPageWorkerScript(payload)
    });

    const result = data.result;
    if (result?.error) {
      fail(result.error, result);
    }

    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(formatOutput(result));
    }

    return result;
  } finally {
    if (createdByScript) {
      await closeCreatedTab(tabId);
    }
  }
}

const isMainModule = isCliEntry(import.meta.url);

if (isMainModule) {
  main().catch((error) => {
    const payload = {
      error: error.message,
      details: error.details || null
    };
    if (process.argv.includes("--json")) {
      console.error(JSON.stringify(payload, null, 2));
    } else {
      console.error(`Error: ${error.message}`);
      if (error.details) {
        console.error(JSON.stringify(error.details, null, 2));
      }
    }
    process.exit(1);
  });
}
