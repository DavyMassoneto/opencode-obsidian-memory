import { appendFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

const cache = process.env.npm_config_cache;
const output = process.argv[2];
if (!cache || !isAbsolute(cache)) throw new Error("Run cache discovery through scripts/develop.mjs");
if (!output) throw new Error("The GitHub output file is required");
const content = join(cache, "_cacache");
appendFileSync(output, `npm=${content}\n`);
console.log(JSON.stringify({ npmCache: cache, cachedContent: content }));
