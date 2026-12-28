import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// The repo is public: fail if a key or a private file is ever committed.
const KEY =
  /sk-ant-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|eyJ[\w-]{20,}\.eyJ[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const PRIVATE_FILE = /(^|\/)(\.env(?!\.example$)[^/]*|[^/]+\.(pem|db|sqlite)|uploads\/.*)$/;

it("no key or private file is committed", () => {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  expect(files.filter((f) => PRIVATE_FILE.test(f))).toEqual([]);
  const text = files.filter((f) =>
    /\.(tsx?|m?js|json|ya?ml|md|toml|sql|html|css|py|swift|example)$|(^|\/)(Dockerfile|\.[a-z]+)$/.test(
      f,
    ),
  );
  // Only the file name is reported, never the key itself.
  expect(text.filter((f) => KEY.test(readFileSync(f, "utf8")))).toEqual([]);
});
