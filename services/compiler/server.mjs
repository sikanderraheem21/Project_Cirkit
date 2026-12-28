// Cirkit compile service: Arduino sketch in, Intel HEX out.
//
//   POST /compile  { "source": "<sketch>" }
//     200 { ok: true, hex, cached }
//     200 { ok: false, reason: "compile-error" | "timeout", output }
//     400 { ok: false, reason: "invalid", output }
//     503 { ok: false, reason: "busy", output }
//   GET  /health
//
// Runs locally with Homebrew arduino-cli (`node services/compiler/server.mjs`) or in the
// Dockerfile next to this file. Plain Node, no dependencies, so it needs no build step.
//
// Limits: 64 KB source, 20 s per compile, one compile at a time with a short queue,
// library headers by name only. In Docker it also runs as a non-root user with no network.
// If COMPILER_TOKEN is set, requests must send it as "Authorization: Bearer <token>".

import { spawn } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.PORT ?? 3300);
const HOST = process.env.HOST ?? "127.0.0.1";
const TOKEN = process.env.COMPILER_TOKEN ?? "";
const ARDUINO_CLI = process.env.ARDUINO_CLI ?? "arduino-cli";
const FQBN = "arduino:avr:uno";
const MAX_SOURCE_BYTES = 64 * 1024;
const MAX_BODY_BYTES = MAX_SOURCE_BYTES * 2; // JSON escaping can double the size
const TIMEOUT_MS = 20_000;
const MAX_QUEUE = 8;
const CACHE_ENTRIES = 200;
const MAX_OUTPUT_CHARS = 20_000;

/** Must match lib/compile/hash.ts. */
function normaliseSource(source) {
  return (
    source
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+$/gm, "")
      .trimEnd() + "\n"
  );
}
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/** Same rules as lib/compile/includes.ts, which explains them (kept here too: never trust the caller). */
const DIRECTIVES = new Set(
  "define undef if ifdef ifndef else elif endif error warning pragma include".split(" "),
);
const DIRECTIVE_RE = /^(?:[^\n]*\*\/)?\s*(?:#|%:)\s*([^\n]*)$/;
const FORBIDDEN_RE =
  /\b(?:asm|__asm|__asm__|__attribute|__attribute__|gnu|__gnu__|__has_include|__has_include_next)\b/;
/** "##" matters only in a macro; the "*" + "/" case is a macro continued after a comment. */
const MACRO_RE = /\bdefine\b|\*\//;

function unsafeHeader(rest) {
  const m = /^\s*(?:<([^<>"]*)>|"([^"]*)")/.exec(rest);
  const h = (m?.[1] ?? m?.[2] ?? "").trim();
  return (
    h === "" ||
    h.startsWith("/") ||
    h.startsWith("~") ||
    h.includes("\\") ||
    h.includes(":") ||
    h.split("/").includes("..")
  );
}

function hasUnsafeInclude(source) {
  // A backslash at the end of a line joins the next line on, as the compiler does.
  const lines = source
    .replace(/\r\n?/g, "\n")
    .replace(/\\[^\S\n]*\n/g, "")
    .split("\n");
  return lines.some((line) => {
    if (line.includes("\0") || FORBIDDEN_RE.test(line)) return true;
    const macro = line.search(MACRO_RE);
    if (macro >= 0 && /##|%:%:/.test(line.slice(macro))) return true;
    const directive = DIRECTIVE_RE.exec(line)?.[1];
    if (!directive) return false;
    const name = /^[A-Za-z_]+/.exec(directive)?.[0] ?? "";
    if (!DIRECTIVES.has(name)) return true;
    return name === "include" && unsafeHeader(directive.slice(name.length));
  });
}

// ---- cache (in memory, least recently used) -------------------------------------------

/** @type {Map<string, string>} */
const cache = new Map();
function cacheGet(key) {
  const hex = cache.get(key);
  if (hex !== undefined) {
    cache.delete(key);
    cache.set(key, hex);
  }
  return hex;
}
function cachePut(key, hex) {
  cache.set(key, hex);
  while (cache.size > CACHE_ENTRIES) cache.delete(cache.keys().next().value);
}

// ---- one compile at a time ----------------------------------------------------------------

let running = Promise.resolve();
let waiting = 0;

function enqueue(job) {
  waiting++;
  const result = running.then(job).finally(() => waiting--);
  running = result.catch(() => {});
  return result;
}

/** @returns {Promise<{ ok: true, hex: string } | { ok: false, reason: string, output: string }>} */
async function compile(source) {
  // realpath: on macOS the temp dir is a symlink into /private, and compiler output uses the real path.
  const work = await realpath(await mkdtemp(join(tmpdir(), "cirkit-compile-")));
  try {
    // arduino-cli wants <dir>/<dir>.ino. "sketch" is also what the diagnostics parser expects.
    const sketchDir = join(work, "sketch");
    const buildDir = join(work, "build");
    await mkdir(sketchDir);
    await writeFile(join(sketchDir, "sketch.ino"), source);

    const { code, output, timedOut } = await run(
      ARDUINO_CLI,
      // --build-path keeps intermediate files in `work` (deleted below) instead of a global cache.
      ["compile", "--fqbn", FQBN, "--build-path", buildDir, "--no-color", sketchDir],
      work,
    );
    if (timedOut) return { ok: false, reason: "timeout", output: "Compile took too long." };
    if (code !== 0) return { ok: false, reason: "compile-error", output: tidy(output, work) };
    return { ok: true, hex: await readFile(join(buildDir, "sketch.ino.hex"), "utf8") };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

function run(cmd, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      // Only what arduino-cli needs; nothing from our environment leaks into the build.
      env: {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? "",
        // Without TMPDIR, arduino-cli on macOS fails while building its core cache.
        TMPDIR: tmpdir(),
        ...(process.env.ARDUINO_DIRECTORIES_DATA
          ? { ARDUINO_DIRECTORIES_DATA: process.env.ARDUINO_DIRECTORIES_DATA }
          : {}),
        ...(process.env.ARDUINO_DIRECTORIES_USER
          ? { ARDUINO_DIRECTORIES_USER: process.env.ARDUINO_DIRECTORIES_USER }
          : {}),
      },
    });
    let output = "";
    const collect = (chunk) => {
      if (output.length < MAX_OUTPUT_CHARS) output += chunk.toString("utf8");
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, TIMEOUT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, output, timedOut });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, output: `Could not start arduino-cli: ${err.message}`, timedOut });
    });
  });
}

/** Hide server paths from the student: "/tmp/cirkit-compile-x/sketch/sketch.ino" → "sketch.ino". */
function tidy(output, work) {
  return output
    .split(work + "/sketch/")
    .join("")
    .split(work)
    .join("")
    .slice(0, MAX_OUTPUT_CHARS);
}

// ---- HTTP ---------------------------------------------------------------------------------

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(json),
    "cache-control": "no-store",
  });
  res.end(json);
}

function authorised(req) {
  if (!TOKEN) return true;
  const given = Buffer.from(String(req.headers.authorization ?? ""));
  const expected = Buffer.from(`Bearer ${TOKEN}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("too-large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const invalid = (res, output) => send(res, 400, { ok: false, reason: "invalid", output });

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });
    if (req.method !== "POST" || req.url !== "/compile") return send(res, 404, { ok: false });
    if (!authorised(req)) return send(res, 401, { ok: false });

    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return invalid(res, "Request must be JSON under 128 KB.");
    }
    const source = body?.source;
    if (typeof source !== "string" || source.length === 0) return invalid(res, "No code sent.");
    if (Buffer.byteLength(source) > MAX_SOURCE_BYTES) return invalid(res, "Code is too long.");
    if (hasUnsafeInclude(source)) return invalid(res, "This code could read files on the server.");

    const normalised = normaliseSource(source);
    const key = sha256(normalised);
    const hit = cacheGet(key);
    if (hit) return send(res, 200, { ok: true, hex: hit, cached: true });

    if (waiting >= MAX_QUEUE) {
      return send(res, 503, { ok: false, reason: "busy", output: "Compiler is busy." });
    }
    const result = await enqueue(() => compile(normalised));
    if (result.ok) cachePut(key, result.hex);
    return send(res, 200, result.ok ? { ...result, cached: false } : result);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) send(res, 500, { ok: false });
  }
});

server.requestTimeout = 60_000;
server.listen(PORT, HOST, () => {
  if (!TOKEN && HOST !== "127.0.0.1") {
    console.warn("COMPILER_TOKEN is not set: anyone who can reach this port can compile.");
  }
  console.log(`cirkit compiler listening on http://${HOST}:${PORT}`);
});
