// Fails the build when the page, without its still pictures, gets too heavy.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const LIMIT = 300_000;
const dist = join(import.meta.dirname, "../dist");

const total = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile())
  .map((file) => join(file.parentPath, file.name))
  .filter((path) => !path.startsWith(join(dist, "stills")))
  .reduce((sum, path) => sum + gzipSync(readFileSync(path)).length, 0);

console.log(`page: ${(total / 1000).toFixed(1)} kB compressed, limit ${LIMIT / 1000} kB`);
if (total >= LIMIT) process.exit(1);
