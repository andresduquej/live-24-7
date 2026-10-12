// A16-03: la base local persistente no se borra sin pedirlo explícitamente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const SCRIPT = new URL("../scripts/db-local.sh", import.meta.url).pathname;

test("A16-03: «reset» conserva el volumen y «wipe» exige --yes antes de tocar nada", () => {
  const src = readFileSync(SCRIPT, "utf8");
  const reset = /^\s*reset\)(.*)$/m.exec(src)?.[1] ?? "";
  assert.ok(reset && !reset.includes("wipe"), `reset no debe borrar datos: ${reset}`);
  assert.match(src, /wipe --yes/);
  // Instancia inexistente: aunque fallara la guarda, no tocaría las bases reales.
  const r = spawnSync("bash", [SCRIPT, "wipe"], { env: { ...process.env, DB_NAME: "live247-prueba-inexistente" }, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /--yes/);
});
