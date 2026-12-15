import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openDatabase, closeDatabase } from "./src/resources/extensions/gsd/gsd-db.ts";
import { removeProjectionTreeSync } from "./src/resources/extensions/gsd/atomic-write.ts";

const base = mkdtempSync(join(tmpdir(), "gsd-t13-dbg-"));
const rootPath = join(base, ".gsd");
mkdirSync(join(rootPath, "migration"), { recursive: true });
openDatabase(join(rootPath, "gsd.db"));
const migratingPath = join(rootPath, "milestones.migrating");
mkdirSync(join(migratingPath, "M001"), { recursive: true });
writeFileSync(join(migratingPath, "M001", "ROADMAP.md"), "# M001 roadmap\n");
const EVIDENCE_NODE = ".gsd-projection-exchange-5f0bf3c4-11aa-4a2b-9c3d-7e0bf3c41111";
mkdirSync(join(rootPath, EVIDENCE_NODE), { recursive: true });
writeFileSync(join(rootPath, EVIDENCE_NODE, "staged.bin"), "quarantined bytes\n");
writeFileSync(join(rootPath, "migration", "unbound-projection-evidence.json"), JSON.stringify([{
  evidencePath: EVIDENCE_NODE, logicalPath: "milestones.migrating", kind: "quarantine", scope: "tree", transition: "retained",
}]));
try {
  removeProjectionTreeSync(migratingPath);
  console.log("CONVERGED");
} catch (err) {
  let cur = err;
  const seen = new Set();
  while (cur && typeof cur === "object" && !seen.has(cur)) {
    seen.add(cur);
    console.log("ERR:", cur.message, "| code:", cur.code ?? "-");
    cur = cur.cause;
  }
}
console.log("tree gone:", !existsSync(migratingPath));
closeDatabase();
rmSync(base, { recursive: true, force: true });