#!/usr/bin/env node
/* Naz Voice Studio — UI test matrix (mocked provider APIs).
 *
 * Serves the repo with the real server.py, drives the real Chromium with
 * Playwright, and intercepts every provider call so no real key or
 * network is needed. For each provider: connect -> voices -> select ->
 * settings -> generate (mocked) -> download a combined WAV.
 *
 * Usage: node test-ui.mjs
 * Screenshots: tests/ui/shots/<name>-desktop.png / -mobile.png
 * Exit 0 = all checks pass.
 */
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const SHOTS = join(HERE, "shots");
mkdirSync(SHOTS, { recursive: true });
const SERVER_PORT = 18098;
const BASE = `http://127.0.0.1:${SERVER_PORT}/`;
const CHROME = join(process.env.HOME, ".cache/ms-playwright/chromium-1248/chrome-linux64/chrome");

let failures = [];
function check(name, cond, detail = "") {
  console.log((cond ? "PASS " : "FAIL ") + name + (cond || !detail ? "" : " — " + detail));
  if (!cond) failures.push(name);
}

/* 0.5s of 440 Hz sine, s16le mono, as base64 (24 kHz) or raw bytes. */
function pcm(rate = 24000, seconds = 0.5) {
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.floor(12000 * Math.sin((2 * Math.PI * 440 * i) / rate)), i * 2);
  }
  return buf;
}
const PCM24 = pcm(24000);
const PCM24_B64 = PCM24.toString("base64");
const PCM44 = pcm(44100);

const MOCK_VOICES = {
  elevenlabs: { voices: [
    { voice_id: "mock-el-1", name: "MockGeorge", category: "premade", labels: { accent: "british", gender: "male" } },
    { voice_id: "mock-el-2", name: "MockSarah", category: "premade", labels: { accent: "american", gender: "female" } },
  ]},
  murf: [
    { voiceId: "MockDebarati", displayName: "Mock Debarati", gender: "Female", locale: "bn-IN" },
    { voiceId: "MockSubhankar", displayName: "Mock Subhankar", gender: "Male", locale: "bn-IN" },
  ],
  speechify: { voices: [
    { id: "mock-sp-1", display_name: "Mock Ritwik", gender: "male", locale: "bn-IN" },
    { id: "mock-sp-2", display_name: "Mock Tiyasha", gender: "female", locale: "bn-IN" },
  ]},
  azure: [
    { ShortName: "bn-BD-MockNabanita", DisplayName: "Mock Nabanita", Gender: "Female", Locale: "bn-BD", StyleList: ["newscast", "chat"], VoiceType: "Neural", Status: "GA" },
  ],
  fish: [
    { _id: "mock-fish-1", title: "Mock Rafi", languages: ["bn"] },
    { _id: "mock-fish-2", title: "Mock Tanvir", languages: ["bn"] },
  ],
};

function geminiAudioJson() {
  return { steps: [{ type: "model_output", content: [{ type: "audio", data: PCM24_B64 }] }] };
}

/* Install route mocks on a page. opts.badKey makes the connect test 401. */
async function installMocks(page, opts = {}) {
  // Fonts: block (offline VM, keeps tests fast).
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.route("**/fonts.gstatic.com/**", (r) => r.abort());

  // Gemini (direct).
  await page.route("**/generativelanguage.googleapis.com/v1beta/models**", (r) =>
    r.fulfill({ status: opts.badKey ? 401 : 200, contentType: "application/json",
      body: opts.badKey ? JSON.stringify({ error: { message: "API key not valid" } }) : JSON.stringify({ models: [{ name: "models/gemini-3.8-flash-tts" }] }) }));
  await page.route("**/generativelanguage.googleapis.com/v1beta/interactions**", (r) =>
    r.fulfill({ status: opts.badKey ? 401 : 200, contentType: "application/json",
      body: opts.badKey ? JSON.stringify({ error: { message: "API key not valid" } }) : JSON.stringify(geminiAudioJson()) }));

  // ElevenLabs (direct).
  await page.route("**/api.elevenlabs.io/v2/voices**", (r) => {
    if (opts.voicesFail) return r.fulfill({ status: 500, contentType: "application/json", body: "{}" });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(MOCK_VOICES.elevenlabs) });
  });
  await page.route("**/api.elevenlabs.io/v1/text-to-speech/**", (r) =>
    r.fulfill({ status: 200, contentType: "application/octet-stream", body: PCM24 }));

  // Murf (direct).
  await page.route("**/api.murf.ai/v1/speech/voices**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(MOCK_VOICES.murf) }));
  await page.route("**/api.murf.ai/v1/speech/generate", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ encodedAudio: PCM24_B64 }) }));

  // Speechify (direct).
  await page.route("**/api.speechify.ai/v1/voices**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(MOCK_VOICES.speechify) }));
  await page.route("**/api.speechify.ai/v1/audio/speech", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ audio_data: PCM24_B64 }) }));

  // Proxy-only providers: intercept the local /api/proxy call itself.
  await page.route("**/api/proxy", async (r) => {
    const payload = JSON.parse(r.request().postData() || "{}");
    if (payload.provider === "fish") {
      if (payload.path === "/apikey/self") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "mock" }) });
      if (payload.path.startsWith("/model")) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(MOCK_VOICES.fish) });
      if (payload.path === "/v1/tts") return r.fulfill({ status: 200, contentType: "application/octet-stream", body: PCM44 });
    }
    if (payload.provider === "azure") {
      if (payload.path === "/cognitiveservices/voices/list") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(MOCK_VOICES.azure) });
      if (payload.path === "/cognitiveservices/v1") return r.fulfill({ status: 200, contentType: "application/octet-stream", body: PCM24 });
    }
    return r.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}

async function connectProvider(page, providerName) {
  // Click the provider card by its visible name.
  await page.getByRole("radio", { name: new RegExp(providerName, "i") }).first().click();
  await page.fill("#api-key", "mock-key-123");
  await page.click("#connect");
  // Wait until the voice area appears (connected) or an error shows.
  await page.waitForFunction(
    () => !document.querySelector("#voice-area").hidden || /rejected|failed|not running/i.test(document.querySelector("#key-status").textContent),
    { timeout: 10000 }
  );
}

async function voiceOptionCount(page) {
  return page.evaluate(() => document.querySelectorAll("#voice option").length);
}
async function voiceOptionTexts(page) {
  return page.evaluate(() => [...document.querySelectorAll("#voice option")].map((o) => o.textContent));
}
async function settingFieldIds(page) {
  return page.evaluate(() => [...document.querySelectorAll("#dynamic-settings [id^='setting-']")].map((el) => el.id.replace("setting-", "")));
}
async function keyStatus(page) {
  return page.textContent("#key-status");
}
async function generateAndDownload(page) {
  await page.fill("#narration-text", "ঢাকায় রাত আটটা। বাংলাদেশ ব্যাংকের অফিস বন্ধ।");
  await page.click("#generate");
  await page.waitForSelector("#download-row:not([hidden])", { timeout: 20000 });
  const dl = page.waitForEvent("download", { timeout: 10000 });
  await page.click("#download-combined");
  const download = await dl;
  const path = join(HERE, "dl-" + download.suggestedFilename());
  await download.saveAs(path);
  const buf = readFileSync(path);
  return { path, size: buf.length, riff: buf.slice(0, 4).toString() === "RIFF" };
}

async function main() {
  // Real server.py (serves the UI + /api/ping + /api/proxy).
  const server = spawn("python3", ["server.py", "--port", String(SERVER_PORT)], { cwd: ROOT, stdio: "ignore" });
  try {
    // Wait for the server.
    for (let i = 0; i < 25; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${SERVER_PORT}/api/ping`);
        if (res.ok) break;
      } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 200));
    }
    const browser = await chromium.launch({
      executablePath: CHROME,
      args: ["--no-sandbox"],
    });
    try {
      // ---------- Gemini ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        await page.waitForSelector(".provider-card");
        check("UI loads 6 provider cards", (await page.locator(".provider-card").count()) === 6);
        await connectProvider(page, "Google Gemini");
        check("Gemini connect: voice area opens", await page.isVisible("#voice-area"));
        check("Gemini voices: 31 bundled + custom", (await voiceOptionCount(page)) === 32, String(await voiceOptionCount(page)));
        const fields = await settingFieldIds(page);
        check("Gemini settings fields (style/pace/tone)", fields.includes("style") && fields.includes("pace") && fields.includes("tone"), fields.join(","));
        check("Gemini style preset shown", await page.isVisible("#style-preset-field"));
        // Change a setting, switch voice, come back: setting must persist per voice.
        await page.fill("#setting-tone", "warm, for a test");
        await page.selectOption("#voice", { index: 1 });
        await page.selectOption("#voice", { index: 0 });
        check("Gemini per-voice setting persists after switching",
          (await page.inputValue("#setting-tone")) === "warm, for a test");
        const dl = await generateAndDownload(page);
        check("Gemini generate + WAV download", dl.riff && dl.size > 1000, `${dl.size} bytes`);
        await page.screenshot({ path: join(SHOTS, "gemini-desktop.png") });
        await ctx.close();
      }

      // ---------- Our Voice presets: Ludo Now (long) + Short Now ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        await page.waitForSelector("#use-our-voice");
        const LONG_STYLE = "natural human documentary narration, middle-aged male voice, deep and resonant, draw out the important and emotional words slightly, gentle elongation, speak the rest at a natural pace, varied rhythm, expressive intonation, a slight weight in the voice";
        const SHORT_STYLE = "Brisk, fast-paced documentary narration — speak noticeably quicker than a slow documentary pace, energetic and clear, short pauses only";
        const cardText = await page.textContent("#our-voice-card");
        check("Our Voice card shows both style texts", cardText.includes(LONG_STYLE) && cardText.includes(SHORT_STYLE));
        check("Our Voice card has both preset buttons",
          (await page.locator("#use-our-voice").count()) === 1 && (await page.locator("#use-short-voice").count()) === 1);
        await page.click("#use-short-voice");
        await page.waitForSelector("#voice-area:not([hidden])", { timeout: 10000 });
        check("Short Now: Ludo selected, voice list shown",
          (await page.inputValue("#voice")) === "Ludo" && (await page.isVisible("#voice-area")));
        check("Short Now: fast style applied", (await page.inputValue("#setting-style")) === SHORT_STYLE,
          await page.inputValue("#setting-style"));
        check("Short Now: settings preview is exactly the fast style",
          (await page.inputValue("#settings-preview")) === SHORT_STYLE);
        await page.click("#use-our-voice");
        await page.waitForFunction(() => document.querySelector("#setting-style") &&
          document.querySelector("#setting-style").value.startsWith("natural human documentary"), { timeout: 10000 });
        check("Ludo Now after Short: v9 style restored", (await page.inputValue("#setting-style")) === LONG_STYLE,
          await page.inputValue("#setting-style"));
        check("Ludo Now: settings preview is exactly the v9 style",
          (await page.inputValue("#settings-preview")) === LONG_STYLE);
        await page.screenshot({ path: join(SHOTS, "presets-desktop.png") });
        await ctx.close();
      }

      // ---------- ElevenLabs ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        await connectProvider(page, "ElevenLabs");
        check("ElevenLabs connect: live voices (2 + custom)", (await voiceOptionCount(page)) === 3, String(await voiceOptionCount(page)));
        check("ElevenLabs voice names from live list", (await voiceOptionTexts(page)).join(" ").includes("MockGeorge"));
        let fields = await settingFieldIds(page);
        check("ElevenLabs v4 settings: no style/speed (v4)", !fields.includes("style") && !fields.includes("speed") && fields.includes("stability"), fields.join(","));
        // Switch to v3: style + speed must appear.
        await page.selectOption("#model", "eleven_v3");
        await new Promise((r) => setTimeout(r, 300));
        fields = await settingFieldIds(page);
        check("ElevenLabs v3 settings: style + speed appear", fields.includes("style") && fields.includes("speed"), fields.join(","));
        await page.selectOption("#model", "eleven_v4");
        await new Promise((r) => setTimeout(r, 300));
        const dl = await generateAndDownload(page);
        check("ElevenLabs generate + WAV download", dl.riff && dl.size > 1000, `${dl.size} bytes`);
        await page.screenshot({ path: join(SHOTS, "elevenlabs-desktop.png") });
        await ctx.close();
      }

      // ---------- Fish (proxy) ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        await connectProvider(page, "Fish Audio");
        check("Fish connect: live voices (2 + custom)", (await voiceOptionCount(page)) === 3, String(await voiceOptionCount(page)));
        const fields = await settingFieldIds(page);
        check("Fish settings fields (speed/temperature/latency/normalize)",
          fields.includes("speed") && fields.includes("temperature") && fields.includes("latency") && fields.includes("normalize"), fields.join(","));
        const dl = await generateAndDownload(page);
        check("Fish generate + WAV download (44.1kHz)", dl.riff && dl.size > 1000, `${dl.size} bytes`);
        await ctx.close();
      }

      // ---------- Murf ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        await connectProvider(page, "Murf");
        check("Murf connect: live voices (2 + custom)", (await voiceOptionCount(page)) === 3, String(await voiceOptionCount(page)));
        const fields = await settingFieldIds(page);
        check("Murf settings fields (rate/pitch/volume/style)",
          fields.includes("rate") && fields.includes("pitch") && fields.includes("volume") && fields.includes("style"), fields.join(","));
        const dl = await generateAndDownload(page);
        check("Murf generate + WAV download", dl.riff && dl.size > 1000, `${dl.size} bytes`);
        await ctx.close();
      }

      // ---------- Speechify ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        await connectProvider(page, "Speechify");
        check("Speechify connect: live voices (2 + custom)", (await voiceOptionCount(page)) === 3, String(await voiceOptionCount(page)));
        const fields = await settingFieldIds(page);
        check("Speechify settings fields (rate/pitch/language)",
          fields.includes("rate") && fields.includes("pitch") && fields.includes("language"), fields.join(","));
        const dl = await generateAndDownload(page);
        check("Speechify generate + WAV download", dl.riff && dl.size > 1000, `${dl.size} bytes`);
        await ctx.close();
      }

      // ---------- Azure (proxy) ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        await connectProvider(page, "Azure");
        check("Azure connect: live voices (1 + custom)", (await voiceOptionCount(page)) === 2, String(await voiceOptionCount(page)));
        const fields = await settingFieldIds(page);
        check("Azure settings fields (rate/pitch/style from live StyleList)",
          fields.includes("rate") && fields.includes("pitch") && fields.includes("style"), fields.join(","));
        const dl = await generateAndDownload(page);
        check("Azure generate + WAV download", dl.riff && dl.size > 1000, `${dl.size} bytes`);
        await ctx.close();
      }

      // ---------- Error state: bad key (401) ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page, { badKey: true });
        await page.goto(BASE);
        await page.getByRole("radio", { name: /Google Gemini/i }).first().click();
        await page.fill("#api-key", "bad-key");
        await page.click("#connect");
        await page.waitForFunction(() => /rejected/i.test(document.querySelector("#key-status").textContent), { timeout: 10000 });
        check("Bad key shows a clear rejection message", (await keyStatus(page)).includes("rejected"), await keyStatus(page));
        check("Bad key keeps the voice area closed", await page.isHidden("#voice-area"));
        await ctx.close();
      }

      // ---------- Fallback: live voice list fails -> bundled list ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page, { voicesFail: true });
        await page.goto(BASE);
        await connectProvider(page, "ElevenLabs");
        check("Voices-list failure falls back to bundled (3 + custom)", (await voiceOptionCount(page)) === 4, String(await voiceOptionCount(page)));
        check("Fallback note shown", (await page.textContent("#voice-source")).includes("Bundled list"));
        await ctx.close();
      }

      // ---------- Responsive screenshots (mobile) ----------
      {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        await page.waitForSelector(".provider-card");
        await page.screenshot({ path: join(SHOTS, "providers-mobile.png") });
        await connectProvider(page, "Google Gemini");
        await page.screenshot({ path: join(SHOTS, "gemini-mobile.png") });
        // Horizontal overflow check at mobile width.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        check("Mobile (390px): no horizontal overflow", !overflow);
        await ctx.close();
      }
      {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto(BASE);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        check("Desktop (1280px): no horizontal overflow", !overflow);
        await ctx.close();
      }

      // ---------- Proxy banner without a server (file://) ----------
      {
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        await installMocks(page);
        await page.goto("file://" + join(ROOT, "index.html"));
        await page.getByRole("radio", { name: /Fish Audio/i }).first().click();
        await page.waitForFunction(() => !document.querySelector("#proxy-banner").hidden, { timeout: 10000 });
        check("file:// + proxy provider shows the local-server banner", true);
        check("Banner names the server command", (await page.textContent("#proxy-banner")).includes("python3 server.py"));
        check("Banner reports the server is not running", (await page.textContent("#proxy-status")).includes("not running"));
        await page.screenshot({ path: join(SHOTS, "proxy-banner-file.png") });
        await ctx.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
  }

  console.log();
  if (failures.length) {
    console.log(`${failures.length} FAILURES: ${failures.join(" | ")}`);
    process.exit(1);
  }
  console.log("ALL UI TESTS PASSED");
}

main().catch((e) => { console.error(e); process.exit(1); });
