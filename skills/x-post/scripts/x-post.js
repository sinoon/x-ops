#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { request as httpRequest } from "node:http";
import { randomUUID } from "node:crypto";
import { withActionLock } from "../../x-shared/scripts/action-lock.js";
import { isCliEntry } from "../../x-shared/scripts/cli-entry.js";

const COMPOSE_URL = "https://x.com/compose/post";
const X_BEARER_TOKEN =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";
const DAEMON_JSON = path.join(
  process.env.BB_BROWSER_HOME || path.join(homedir(), ".bb-browser"),
  "daemon.json"
);

function printUsageAndExit(code = 0) {
  const usage = `
Usage:
  x-post --text "hello" --dry-run
  x-post --text "hello" --image /abs/path.png --send
  x-post --reply-to 2042094050464223496 --text "nice" --send

Options:
  --text <text>        Post text. Required.
  --image <path>       Optional single image path.
  --reply-to <id|url>  Optional reply target tweet id or tweet URL.
  --dry-run            Validate upload + mutation payload without sending.
  --send               Send the post for real.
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

export function parseArgs(argv, dependencies = {}) {
  const options = {
    text: "",
    imagePath: null,
    replyToTweetId: null,
    dryRun: false,
    send: false,
    json: false
  };
  const fileExists = dependencies.fileExists || existsSync;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    switch (arg) {
      case "--text":
        options.text = argv[index + 1] || "";
        index += 1;
        break;
      case "--image":
        options.imagePath = argv[index + 1] || "";
        index += 1;
        break;
      case "--reply-to":
        options.replyToTweetId = normalizeTweetIdOrUrl(argv[index + 1] || "");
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

  if (!options.text.trim()) {
    fail("Missing required --text");
  }

  if (options.dryRun === options.send) {
    fail("Exactly one of --dry-run or --send is required");
  }

  if (options.imagePath) {
    options.imagePath = path.resolve(options.imagePath);
    if (!fileExists(options.imagePath)) {
      fail(`Image not found: ${options.imagePath}`);
    }
  }

  return options;
}

export function normalizeTweetIdOrUrl(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) {
    fail("Missing required value for --reply-to");
  }

  const urlMatch = trimmed.match(/\/status\/([0-9]+)/);
  if (urlMatch) {
    return urlMatch[1];
  }

  if (/^[0-9]+$/.test(trimmed)) {
    return trimmed;
  }

  fail(`Invalid tweet id or URL: ${trimmed}`);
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
      const timeoutError = new Error("bb-browser daemon request timed out");
      reject(timeoutError);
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

export function detectImageMimeType(imagePath) {
  const ext = path.extname(imagePath).toLowerCase();
  switch (ext) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    default:
      fail(`Unsupported image type: ${ext || "(no extension)"}`);
  }
}

export function resolveMediaId(payload, rawText = "") {
  const directValue = payload?.media_id_string ?? payload?.media_id;
  if (directValue !== undefined && directValue !== null) {
    return String(directValue);
  }

  const textMatch = rawText.match(/"media_id_string"\s*:\s*"([^"]+)"/);
  if (textMatch) {
    return textMatch[1];
  }

  const numericMatch = rawText.match(/"media_id"\s*:\s*([0-9]+)/);
  if (numericMatch) {
    return numericMatch[1];
  }

  return null;
}

export function buildExecutionPayload(options, dependencies = {}) {
  const readFile = dependencies.readFile || readFileSync;
  const detectMimeType = dependencies.detectImageMimeType || detectImageMimeType;
  const basename = dependencies.basename || path.basename;

  return {
    dryRun: options.dryRun,
    text: options.text,
    bearerToken: X_BEARER_TOKEN,
    replyToTweetId: options.replyToTweetId || null,
    imageBase64: options.imagePath
      ? readFile(options.imagePath).toString("base64")
      : null,
    imageMimeType: options.imagePath ? detectMimeType(options.imagePath) : null,
    imageName: options.imagePath ? basename(options.imagePath) : null
  };
}

function createPageWorkerScript(payload) {
  const pageWorker = async (args) => {
    const bearerToken = args.bearerToken;

    const getWebpackRequire = () => {
      const chunkId = "__bb_x_post_" + Date.now();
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

    const parseQuotedList = (source) => {
      return Array.from(source.matchAll(/"([^"]+)"/g), (match) => match[1]);
    };

    const resolveMediaId = (responsePayload, rawText = "") => {
      const directValue =
        responsePayload?.media_id_string ?? responsePayload?.media_id;
      if (directValue !== undefined && directValue !== null) {
        return String(directValue);
      }

      const textMatch = rawText.match(/"media_id_string"\s*:\s*"([^"]+)"/);
      if (textMatch) {
        return textMatch[1];
      }

      const numericMatch = rawText.match(/"media_id"\s*:\s*([0-9]+)/);
      if (numericMatch) {
        return numericMatch[1];
      }

      return null;
    };

    const discoverCreateTweetMetadata = (webpackRequire) => {
      for (const id of Object.keys(webpackRequire.m)) {
        try {
          const source = webpackRequire.m[id].toString();
          const match = source.match(
            /queryId:\s*"([^"]+)",\s*operationName:\s*"CreateTweet",\s*operationType:\s*"mutation",\s*metadata:\s*\{featureSwitches:\s*\[([^\]]*)\],\s*fieldToggles:\s*\[([^\]]*)\]/
          );
          if (match) {
            return {
              moduleId: id,
              queryId: match[1],
              featureSwitches: parseQuotedList(match[2]),
              fieldToggles: parseQuotedList(match[3])
            };
          }
        } catch {}
      }
      throw new Error("Cannot find CreateTweet query metadata");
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

    const featureDefaults = {
      premium_content_api_read_enabled: false,
      communities_web_enable_tweet_community_results_fetch: true,
      c9s_tweet_anatomy_moderator_badge_enabled: true,
      responsive_web_grok_analyze_button_fetch_trends_enabled: false,
      responsive_web_grok_analyze_post_followups_enabled: false,
      responsive_web_jetfuel_frame: false,
      responsive_web_grok_share_attachment_enabled: false,
      responsive_web_grok_annotations_enabled: false,
      responsive_web_edit_tweet_api_enabled: true,
      graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
      view_counts_everywhere_api_enabled: true,
      longform_notetweets_consumption_enabled: true,
      responsive_web_twitter_article_tweet_consumption_enabled: true,
      content_disclosure_indicator_enabled: true,
      content_disclosure_ai_generated_indicator_enabled: true,
      responsive_web_grok_show_grok_translated_post: false,
      responsive_web_grok_analysis_button_from_backend: false,
      post_ctas_fetch_enabled: true,
      longform_notetweets_rich_text_read_enabled: true,
      longform_notetweets_inline_media_enabled: false,
      profile_label_improvements_pcf_label_in_post_enabled: true,
      responsive_web_profile_redirect_enabled: false,
      rweb_tipjar_consumption_enabled: false,
      verified_phone_label_enabled: false,
      articles_preview_enabled: true,
      responsive_web_grok_community_note_auto_translation_is_enabled: false,
      responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
      freedom_of_speech_not_reach_fetch_enabled: true,
      standardized_nudges_misinfo: true,
      tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
      responsive_web_grok_image_annotation_enabled: false,
      responsive_web_grok_imagine_annotation_enabled: false,
      responsive_web_graphql_timeline_navigation_enabled: true,
      responsive_web_enhance_cards_enabled: false
    };

    const fieldToggleDefaults = {
      withArticleRichContentState: true,
      withArticlePlainText: true,
      withArticleSummaryText: true,
      withArticleVoiceOver: true,
      withGrokAnalyze: false,
      withDisallowedReplyControls: true,
      withPayments: false,
      withAuxiliaryUserLabels: true
    };

    const buildFeatures = (names) => {
      const result = {};
      for (const name of names) {
        result[name] = featureDefaults[name] ?? false;
      }
      return result;
    };

    const buildFieldToggles = (names) => {
      const result = {};
      for (const name of names) {
        result[name] = fieldToggleDefaults[name] ?? false;
      }
      return result;
    };

    const decodeBase64 = (base64) =>
      Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

    const getCt0 = () => {
      const match = document.cookie.match(/(?:^|; )ct0=([^;]+)/);
      return match?.[1] || null;
    };

    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const uploadMedia = async ({ base64, mimeType, fileName, ct0 }) => {
      if (!base64) return null;

      const bytes = decodeBase64(base64);
      const mediaCategory = mimeType === "image/gif" ? "tweet_gif" : "tweet_image";
      const uploadHeaders = {
        "X-Csrf-Token": ct0,
        "X-Twitter-Auth-Type": "OAuth2Session",
        "X-Twitter-Active-User": "yes"
      };

      const initUrl =
        "https://upload.x.com/1.1/media/upload.json?command=INIT" +
        `&total_bytes=${bytes.length}` +
        `&media_type=${encodeURIComponent(mimeType)}` +
        `&media_category=${encodeURIComponent(mediaCategory)}`;
      const initResponse = await fetch(initUrl, {
        method: "POST",
        credentials: "include",
        headers: uploadHeaders
      });
      const initText = await initResponse.text();
      let initJson = null;
      try {
        initJson = JSON.parse(initText);
      } catch {}

      if (!initResponse.ok) {
        return {
          error: "Media INIT failed",
          step: "INIT",
          status: initResponse.status,
          body: initText.slice(0, 1000)
        };
      }

      const mediaId = resolveMediaId(initJson, initText);
      if (!mediaId) {
        return {
          error: "Media INIT response missing media id",
          step: "INIT",
          status: initResponse.status,
          body: initText.slice(0, 1000)
        };
      }
      const chunkSize = 5 * 1024 * 1024;
      const chunkCount = Math.ceil(bytes.length / chunkSize);

      for (let index = 0; index < chunkCount; index += 1) {
        const chunk = bytes.slice(index * chunkSize, (index + 1) * chunkSize);
        const form = new FormData();
        form.append("command", "APPEND");
        form.append("media_id", mediaId);
        form.append("segment_index", String(index));
        form.append("media", new Blob([chunk], { type: mimeType }), fileName);

        const appendResponse = await fetch(
          "https://upload.x.com/1.1/media/upload.json",
          {
            method: "POST",
            credentials: "include",
            headers: uploadHeaders,
            body: form
          }
        );

        if (!appendResponse.ok) {
          return {
            error: "Media APPEND failed",
            step: "APPEND",
            status: appendResponse.status,
            body: (await appendResponse.text()).slice(0, 1000),
            mediaId,
            segmentIndex: index
          };
        }
      }

      const finalizeResponse = await fetch(
        "https://upload.x.com/1.1/media/upload.json",
        {
          method: "POST",
          credentials: "include",
          headers: {
            ...uploadHeaders,
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"
          },
          body: new URLSearchParams({
            command: "FINALIZE",
            media_id: mediaId
          }).toString()
        }
      );

      const finalizeText = await finalizeResponse.text();
      let finalizeJson = null;
      try {
        finalizeJson = JSON.parse(finalizeText);
      } catch {}

      if (!finalizeResponse.ok) {
        return {
          error: "Media FINALIZE failed",
          step: "FINALIZE",
          status: finalizeResponse.status,
          body: finalizeText.slice(0, 1000),
          mediaId
        };
      }

      let processing = finalizeJson?.processing_info;
      while (processing && ["pending", "in_progress"].includes(processing.state)) {
        await wait((processing.check_after_secs || 1) * 1000);
        const statusResponse = await fetch(
          `https://upload.x.com/1.1/media/upload.json?command=STATUS&media_id=${encodeURIComponent(mediaId)}`,
          {
            method: "GET",
            credentials: "include",
            headers: uploadHeaders
          }
        );
        const statusText = await statusResponse.text();
        let statusJson = null;
        try {
          statusJson = JSON.parse(statusText);
        } catch {}

        if (!statusResponse.ok) {
          return {
            error: "Media STATUS failed",
            step: "STATUS",
            status: statusResponse.status,
            body: statusText.slice(0, 1000),
            mediaId
          };
        }

        processing = statusJson?.processing_info;
        if (processing?.state === "failed") {
          return {
            error: "Media processing failed",
            step: "STATUS",
            status: 400,
            body: JSON.stringify(statusJson),
            mediaId
          };
        }
      }

      return {
        mediaId,
        mediaKey: finalizeJson?.media_key || null,
        size: bytes.length,
        mimeType
      };
    };

    try {
      const ct0 = getCt0();
      if (!ct0) {
        return { error: "Missing ct0 cookie", step: "AUTH" };
      }

      const webpackRequire = getWebpackRequire();
      const createTweet = discoverCreateTweetMetadata(webpackRequire);
      const tx = discoverTransactionIdGenerator(webpackRequire);
      const mediaUpload = await uploadMedia({
        base64: args.imageBase64,
        mimeType: args.imageMimeType,
        fileName: args.imageName,
        ct0
      });

      if (mediaUpload?.error) {
        return mediaUpload;
      }

      const variables = {
        tweet_text: args.text,
        ...(args.replyToTweetId
          ? {
              reply: {
                in_reply_to_tweet_id: args.replyToTweetId,
                exclude_reply_user_ids: []
              }
            }
          : {}),
        media: {
          media_entities: mediaUpload?.mediaId
            ? [{ media_id: mediaUpload.mediaId, tagged_users: [] }]
            : [],
          possibly_sensitive: false
        },
        semantic_annotation_ids: []
      };
      const features = buildFeatures(createTweet.featureSwitches);
      const fieldToggles = buildFieldToggles(createTweet.fieldToggles);
      const mutationPath = `/i/api/graphql/${createTweet.queryId}/CreateTweet`;
      const transactionId = await tx.generator("x.com", mutationPath, "POST");
      const requestBody = {
        variables,
        features,
        fieldToggles
      };

      if (args.dryRun) {
        return {
          dryRun: true,
          composeUrl: location.href,
          createTweet,
          transactionGeneratorModuleId: tx.moduleId,
          transactionId,
          mediaUpload,
          replyToTweetId: args.replyToTweetId,
          requestBody
        };
      }

      const mutationResponse = await fetch(mutationPath, {
        method: "POST",
        credentials: "include",
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          "Content-Type": "application/json",
          "X-Csrf-Token": ct0,
          "X-Twitter-Auth-Type": "OAuth2Session",
          "X-Twitter-Active-User": "yes",
          "X-Client-Transaction-Id": transactionId
        },
        body: JSON.stringify(requestBody)
      });
      const mutationText = await mutationResponse.text();
      let mutationJson = null;
      try {
        mutationJson = JSON.parse(mutationText);
      } catch {}

      if (!mutationResponse.ok) {
        return {
          error: "CreateTweet request failed",
          step: "CREATE_TWEET",
          status: mutationResponse.status,
          body: mutationText.slice(0, 1500),
          mediaUpload
        };
      }

      if (Array.isArray(mutationJson?.errors) && mutationJson.errors.length > 0) {
        return {
          error: "CreateTweet GraphQL errors",
          step: "CREATE_TWEET",
          status: 400,
          body: JSON.stringify(mutationJson.errors),
          mediaUpload
        };
      }

      const result = mutationJson?.data?.create_tweet?.tweet_results?.result;
      const restId =
        result?.rest_id ||
        result?.legacy?.id_str ||
        result?.tweet?.rest_id ||
        null;
      const screenName =
        result?.core?.user_results?.result?.legacy?.screen_name ||
        result?.core?.user_results?.result?.core?.screen_name ||
        null;

      return {
        sent: true,
        composeUrl: location.href,
        tweetId: restId,
        tweetUrl: restId && screenName ? `https://x.com/${screenName}/status/${restId}` : null,
        mediaUpload,
        result: mutationJson?.data?.create_tweet || mutationJson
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

async function waitForComposeReady(daemonInfo, tabId) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await sendCommand(daemonInfo, "eval", {
      tabId,
      script: `(() => ({
        href: location.href,
        hasWebpack: !!window.webpackChunk_twitter_responsive_web,
        hasCt0: /(?:^|; )ct0=/.test(document.cookie)
      }))()`
    });

    if (
      typeof result.result === "object" &&
      result.result?.href?.includes("x.com") &&
      result.result?.hasWebpack &&
      result.result?.hasCt0
    ) {
      return;
    }

    await sleep(500);
  }

  fail("Timed out waiting for x.com compose context");
}

async function isReadyComposeTab(daemonInfo, tabId) {
  try {
    const result = await sendCommand(daemonInfo, "eval", {
      tabId,
      script: `(() => ({
        href: location.href,
        hasWebpack: !!window.webpackChunk_twitter_responsive_web,
        hasCt0: (() => {
          try {
            return /(?:^|; )ct0=/.test(document.cookie);
          } catch {
            return false;
          }
        })()
      }))()`
    });

    return Boolean(
      result.result?.href?.startsWith("https://x.com/compose/post") &&
        result.result?.hasWebpack &&
        result.result?.hasCt0
    );
  } catch {
    return false;
  }
}

async function ensureComposeTab(daemonInfo) {
  const existingTabs = await listTabs(daemonInfo);
  const existingComposeTabs = existingTabs.filter((tab) =>
    String(tab.url || "").startsWith("https://x.com/compose/post")
  );

  for (const tab of existingComposeTabs) {
    if (await isReadyComposeTab(daemonInfo, tab.tabId)) {
      return {
        tabId: tab.tabId,
        createdByScript: false
      };
    }
  }

  const knownIds = new Set(existingTabs.map((tab) => tab.tabId));
  runBbBrowser(["open", COMPOSE_URL]);

  for (let attempt = 0; attempt < 30; attempt += 1) {
    const tabs = await listTabs(daemonInfo);
    const composeTabs = tabs.filter((tab) =>
      String(tab.url || "").startsWith("https://x.com/compose/post")
    );

    for (const tab of composeTabs) {
      if (!knownIds.has(tab.tabId) && (await isReadyComposeTab(daemonInfo, tab.tabId))) {
        return {
          tabId: tab.tabId,
          createdByScript: true
        };
      }
    }

    for (const tab of composeTabs) {
      if (await isReadyComposeTab(daemonInfo, tab.tabId)) {
        return {
          tabId: tab.tabId,
          createdByScript: !knownIds.has(tab.tabId)
        };
      }
    }

    await sleep(500);
  }

  fail("Timed out waiting for a usable x.com compose tab");
}

function formatResult(result, jsonOnly) {
  if (jsonOnly) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (result.dryRun) {
    console.log("Dry run succeeded.");
    console.log(`Compose: ${result.composeUrl}`);
    console.log(`CreateTweet queryId: ${result.createTweet.queryId}`);
    if (result.mediaUpload?.mediaId) {
      console.log(`Media ID: ${result.mediaUpload.mediaId}`);
    }
    return;
  }

  if (result.sent) {
    console.log("Post sent.");
    if (result.tweetUrl) {
      console.log(result.tweetUrl);
    } else if (result.tweetId) {
      console.log(`Tweet ID: ${result.tweetId}`);
    }
    return;
  }

  console.log(JSON.stringify(result, null, 2));
}

export async function main(argv = process.argv.slice(2)) {
  return withActionLock(async () => {
    const options = parseArgs(argv);
    const daemonInfo = ensureDaemonReady();
    const composeTab = await ensureComposeTab(daemonInfo);
    const tabId = composeTab.tabId;

    let shouldCloseTab = false;
    try {
      await waitForComposeReady(daemonInfo, tabId);
      const payload = buildExecutionPayload(options);

      const evalData = await sendCommand(daemonInfo, "eval", {
        tabId,
        script: createPageWorkerScript(payload)
      });
      const result = evalData.result;

      if (result?.error) {
        fail(result.error, result);
      }

      shouldCloseTab = composeTab.createdByScript;
      formatResult(result, options.json);
      return result;
    } finally {
      if (shouldCloseTab) {
        try {
          await sendCommand(daemonInfo, "tab_close", { tabId });
        } catch {}
      }
    }
  }, {
    owner: "x-post"
  });
}

const isCliEntryModule = isCliEntry(import.meta.url);

if (isCliEntryModule) {
  main().catch((error) => {
    const details = error?.details;
    const payload = {
      error: error instanceof Error ? error.message : String(error),
      ...(details ? { details } : {})
    };
    console.error(JSON.stringify(payload, null, 2));
    process.exit(1);
  });
}
