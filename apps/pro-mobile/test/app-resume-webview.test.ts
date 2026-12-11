import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { notifyAppResume, subscribeAppResume } from "../src/lib/app-resume";
import { perfLine } from "../src/lib/dev-perf";

let calls = 0;
const stop = subscribeAppResume(() => {
  calls += 1;
});
notifyAppResume();
assert.equal(calls, 1);
stop();
notifyAppResume();
assert.equal(calls, 1);

const line = perfLine("resume");
assert.equal(line.startsWith("HOUZZAT_PERF resume"), true);
assert.equal(line.includes("hits="), true);
assert.equal(line.includes("Bearer"), false);
assert.equal(line.includes("@"), false);

const web = readFileSync("src/screens/WebCrmScreen.tsx", "utf8");
assert.equal(web.includes("!foreground"), true);
assert.equal(web.includes("Unsaved entries on that page are not stored"), true);
assert.equal(web.includes("AsyncStorage"), false);

const shell = readFileSync("src/screens/AgentShell.tsx", "utf8");
assert.equal(shell.includes("invalidateReadCache"), true);
assert.equal(shell.includes("notifyAppResume"), true);

console.log("app-resume-webview-ok");
