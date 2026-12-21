// Run every available offline source fixture before a staged release.
// A green result does not replace Firebase emulator, Next build or manual UAT.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
const folder = join(process.cwd(), "scripts/qa");
const fixtures = readdirSync(folder).filter((name) => name.endsWith("-fixture.mjs")).sort();
let passed = 0;
for (const fixture of fixtures) {
  const run = spawnSync(process.execPath, ["--no-warnings", "--experimental-vm-modules", join(folder, fixture)], {
    cwd: process.cwd(), encoding: "utf8", timeout: 20000, env: process.env
  });
  if (run.status === 0 && !run.error) {
    passed++;
    console.log(`PASS ${fixture}`);
  } else {
    console.error(`FAIL ${fixture}`);
    console.error((run.stdout || "").slice(-5000));
    console.error((run.stderr || "").slice(-5000));
    if (run.error) console.error(run.error.message);
  }
}
console.log(`\nOffline regression suites: ${passed}/${fixtures.length} passed`);
if (passed !== fixtures.length) process.exitCode = 1;
