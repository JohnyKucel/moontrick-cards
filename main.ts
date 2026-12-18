// Moontrick hand-in program (Node 22, standard library only).
//
// The playable game lives beside this file as plain static files under
// game/ (index.html plus its ES modules and stylesheet; it opens offline
// in a desktop browser and makes no network request). This program copies
// game/ and screenshots/ into the output directory and writes dossier.json
// there with the vendored make.fun library, so the judge receives exactly
// the table, cards and screens the screenshots show.
//
// Local check, outside the grader container:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with: node serve.ts  (then open http://localhost:8080)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty: four screenshots of at most 256 KiB
// each, a 160 KiB dossier text budget, and the game tree limits that leave
// room for screenshots/ and dossier.json under the platform's own cap.
const moontrickCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryTree(): void {
  if (!existsSync(join(repoRoot, 'game', 'index.html'))) {
    console.error('main.ts: game/index.html is missing — nothing to hand in');
    process.exit(1);
  }
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  if (existsSync(join(repoRoot, 'screenshots'))) {
    cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
  }
}

function writeMoontrickDossier(): void {
  try {
    const dossier = buildDossier(outputDir, moontrickCaps);
    writeFileSync(join(outputDir, 'dossier.json'), dossier);
    console.log(`main.ts: dossier.json written (${Buffer.byteLength(dossier)} bytes) to ${outputDir}`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: dossier refused: ${err.message}`);
    process.exitCode = 1;
  }
}

copyEntryTree();
writeMoontrickDossier();
