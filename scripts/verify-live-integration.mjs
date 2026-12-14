#!/usr/bin/env node
/**
 * verify-live-integration.mjs — probe di integrazione viva (S03/T03, R006).
 *
 * Prove end-to-end che il fix M001 è vivo nell'engine che l'utente esegue:
 *  1. il symlink globale C:/nvm4w/nodejs/node_modules/@opengsd/gsd-pi
 *     risolve (case-insensitive) al root di questo fork;
 *  2. il loader nativo compilato (packages/native/dist/native.js) carica
 *     l'addon ricostruito, emette la riga di identità S02 su stderr con
 *     expected exports ok e NESSUN advisory stale;
 *  3. il dist compilato espone scanProjectionJournalWedges (S01/S02).
 *
 * Read-only e idempotente: nessuna scrittura fuori dai log in stdout.
 * Exit 1 con il nome del check fallito su ogni errore — mai skip silenziosi.
 * Nessuna dipendenza esterna.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const forkRoot = path.resolve(scriptDir, "..");

const GLOBAL_LINK = "C:/nvm4w/nodejs/node_modules/@opengsd/gsd-pi";

function fail(check, message) {
  console.error(`[verify-live-integration] FAIL (${check}): ${message}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Check 1: symlink globale → root del fork corrente
// (il symlink è gestito da npm/pnpm — MEM001: solo lettura, mai modificarlo)
// ---------------------------------------------------------------------------
function checkGlobalSymlink() {
  const check = "global-symlink";
  let linkTarget;
  try {
    linkTarget = fs.readlinkSync(GLOBAL_LINK);
  } catch (err) {
    fail(check, `symlink ${GLOBAL_LINK} non leggibile: ${err.message}`);
  }
  let resolved;
  try {
    resolved = fs.realpathSync(GLOBAL_LINK);
  } catch (err) {
    fail(check, `symlink ${GLOBAL_LINK} → ${linkTarget} non risolve: ${err.message}`);
  }
  const norm = (p) => path.resolve(p).replace(/\\/g, "/").toLowerCase();
  if (norm(resolved) !== norm(forkRoot)) {
    fail(check, `symlink risolve a ${resolved}, atteso ${forkRoot}`);
  }
  console.log(`[verify-live-integration] 1/3 OK: symlink globale risolve al fork (${linkTarget} → ${resolved})`);
}

// ---------------------------------------------------------------------------
// Check 2: loader nativo compilato + addon fresco + riga di identità S02
// ---------------------------------------------------------------------------
function checkNativeAddon() {
  const check = "native-addon";
  const nativeLoader = path.join(forkRoot, "packages", "native", "dist", "native.js");
  if (!fs.existsSync(nativeLoader)) {
    fail(check, `loader compilato mancante: ${nativeLoader}`);
  }

  // Cattura stderr attorno al require: native.js esegue loadNative() al module
  // load e scrive identità/advisory via process.stderr.write.
  const originalWrite = process.stderr.write.bind(process.stderr);
  const captured = [];
  process.stderr.write = (chunk, ...rest) => {
    captured.push(typeof chunk === "string" ? chunk : String(chunk));
    return true;
  };

  let nativeModule;
  try {
    nativeModule = require(nativeLoader);
  } catch (err) {
    process.stderr.write = originalWrite;
    fail(check, `require del loader nativo fallito: ${err.message}`);
  } finally {
    process.stderr.write = originalWrite;
  }

  const stderrText = captured.join("");

  if (!stderrText.includes("[gsd] Native addon loaded from")) {
    fail(check, `riga di identità "[gsd] Native addon loaded from" assente da stderr`);
  }
  if (!stderrText.includes("expected exports: ok")) {
    fail(check, `riga di identità senza "expected exports: ok": ${stderrText.trim()}`);
  }
  if (/is stale/.test(stderrText)) {
    fail(check, `advisory "is stale" presente su stderr: ${stderrText.trim()}`);
  }
  if (/newer than the local addon build/.test(stderrText)) {
    fail(check, `advisory di freschezza (pinned più nuovo) presente: ${stderrText.trim()}`);
  }

  const loaded = nativeModule.native;
  if (!loaded || typeof loaded !== "object") {
    fail(check, "nativeModule.native non è un oggetto (addon non caricato)");
  }
  for (const name of ["SqliteFileIdentityLock", "ProjectionRootIdentityLock"]) {
    if (typeof loaded[name] !== "function") {
      fail(check, `export atteso mancante sul binario caricato: ${name}`);
    }
  }
  if (typeof nativeModule.isNativeAddonLoaded !== "function" || !nativeModule.isNativeAddonLoaded()) {
    fail(check, "isNativeAddonLoaded() false: addon non risulta caricato");
  }

  console.log(`[verify-live-integration] 2/3 OK: addon caricato, identità loggata (exports ok, nessun advisory stale)`);
}

// ---------------------------------------------------------------------------
// Check 3: dist compilato espone scanProjectionJournalWedges
// ---------------------------------------------------------------------------
function checkCompiledExtension() {
  const check = "compiled-extension";
  const extPath = path.join(forkRoot, "dist", "resources", "extensions", "gsd", "managed-projection-history.js");
  if (!fs.existsSync(extPath)) {
    fail(check, `modulo compilato mancante: ${extPath}`);
  }
  let mod;
  try {
    mod = require(extPath);
  } catch (err) {
    fail(check, `require del modulo compilato fallito: ${err.message}`);
  }
  if (typeof mod.scanProjectionJournalWedges !== "function") {
    fail(check, "scanProjectionJournalWedges non è una function nel dist compilato");
  }
  console.log(`[verify-live-integration] 3/3 OK: scanProjectionJournalWedges function nel dist compilato`);
}

checkGlobalSymlink();
checkNativeAddon();
checkCompiledExtension();
console.log("[verify-live-integration] OK: symlink globale → fork, addon post-#2648 vivo con identità loggata, doctor compilato espone il check journal-wedge");
process.exit(0);