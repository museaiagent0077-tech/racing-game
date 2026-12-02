// Ember Coast Grand Prix — the hand-in program (Node 22, standard library
// only). It copies this repository's game/ and screenshots/ into the
// grader's /output (or $MAKEFUN_OUTPUT_DIR outside the grader) and writes
// /output/dossier.json with the vendored make.fun library, which is what
// the gate and the judge read.
//
// Safety notes for the grader's sandbox: /output is a mount point owned by
// root, so this program never removes it — it only clears the entries
// inside it. Copied files are made world-readable (0644) and directories
// traversable (0755) so a second run, and the grader running as another
// user, can read everything this run wrote.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps buildDossier enforces: the dossier text budget, the screenshot
// limits and the game/ tree limits from the bounty rules.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function clearDirectoryContents(dir: string): void {
  // Remove only the entries inside dir, never dir itself.
  for (const name of readdirSync(dir)) {
    rmSync(join(dir, name), { recursive: true, force: true });
  }
}

function makeWorldReadable(dir: string): void {
  // Walk the tree we just wrote: files 0644, directories 0755. The dir
  // itself is NEVER chmodded — on the grader it is a root-owned mount
  // point and chmodding it as an unprivileged user fails with EPERM.
  const stack: string[] = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      const st = statSync(path);
      if (st.isDirectory()) {
        chmodSync(path, 0o755);
        stack.push(path);
      } else if (st.isFile()) {
        chmodSync(path, 0o644);
      }
    }
  }
}

function summarizeOut(dir: string): string {
  // A one-line inventory of what was handed in, for the operator's log.
  let files = 0;
  let bytes = 0;
  const stack: string[] = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      const st = statSync(path);
      if (st.isDirectory()) stack.push(path);
      else if (st.isFile()) { files++; bytes += st.size; }
    }
  }
  return `${files} files, ${bytes.toLocaleString('en-US')} bytes`;
}

function handIn(): void {
  mkdirSync(outDir, { recursive: true });
  clearDirectoryContents(outDir);

  const gameSrc = join(repoRoot, 'game');
  const shotsSrc = join(repoRoot, 'screenshots');
  if (!existsSync(gameSrc)) {
    console.error('main.ts: game/ is missing from the repository');
    process.exitCode = 1;
    return;
  }
  cpSync(gameSrc, join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, join(outDir, 'screenshots'), { recursive: true });
  }

  try {
    const dossier = buildDossier(outDir, caps);
    writeFileSync(join(outDir, 'dossier.json'), dossier);
    chmodSync(join(outDir, 'dossier.json'), 0o644);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: dossier refused: ${err.message}`);
      console.error(`main.ts: caps are ${DOSSIER_MAX_IMAGES} screenshots at ${DOSSIER_MAX_BYTES} bytes each; check the files above.`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  makeWorldReadable(outDir);
  console.log(`main.ts: handed in game/ + screenshots/ + dossier.json to ${outDir} (${summarizeOut(outDir)})`);
}

handIn();
