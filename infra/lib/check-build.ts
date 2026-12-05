import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** `name-<8 characters>.ext`, the shape Vite gives every built file. */
const FINGERPRINTED = /^.+-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$/

/**
 * Checks the static build (`.output/public`) before it is uploaded with a
 * one-year, "immutable" cache header. That header is only safe if every file
 * sits under `assets/` and has its content hash in the name, so that a changed
 * file always gets a new name. Returns what is wrong; empty means fine.
 */
export function checkPublicBuild(publicDir: string): string[] {
  const problems: string[] = []
  const files: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry)
      if (statSync(path).isDirectory()) walk(path)
      else files.push(relative(publicDir, path).split(sep).join('/'))
    }
  }
  walk(publicDir)

  if (files.length === 0) problems.push('The static build is empty.')
  for (const file of files) {
    if (!file.startsWith('assets/')) {
      problems.push(`${file}: not under assets/, so it would not be uploaded`)
    } else if (!FINGERPRINTED.test(file.slice('assets/'.length))) {
      problems.push(
        `${file}: no content hash in the name, unsafe to cache as immutable`,
      )
    }
  }
  return problems
}
