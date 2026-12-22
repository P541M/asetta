// Runs inside `firebase emulators:exec` (`npm run test:rules`): runs the Firestore rules suite, then
// stops the emulator. To test against an emulator you started yourself, run Vitest directly
// (`docs/ops.md`, "Firestore rules"): this script would stop it.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
if (!emulatorHost) {
  throw new Error("The Firestore emulator isn't running. Start this with `npm run test:rules`.");
}

// Vitest's `exports` leave out vitest.mjs, so find it from its package.json
const vitestDir = dirname(createRequire(import.meta.url).resolve("vitest/package.json"));
const tests = spawn(
  process.execPath,
  [join(vitestDir, "vitest.mjs"), "run", "--config", "vitest.rules.config.ts"],
  { stdio: "inherit" },
);
// Ctrl+C reaches Vitest too: wait for it, so the emulator is still stopped below
process.on("SIGINT", () => {});
process.on("SIGTERM", () => tests.kill("SIGTERM"));

const [code] = await once(tests, "exit");
// firebase-tools stops only the `java` it started, which can be a launcher (see dev-local.mjs)
await fetch(`http://${emulatorHost}/shutdown`, { method: "POST" }).catch(() => {});
// A run killed by a signal has no code, and must not pass
process.exitCode = code ?? 1;
