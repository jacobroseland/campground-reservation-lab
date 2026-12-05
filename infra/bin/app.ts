import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { App } from 'aws-cdk-lib'
import { checkPublicBuild } from '../lib/check-build.ts'
import { PinecrestStack } from '../lib/pinecrest-stack.ts'

// The Lambda build the stack packages. Build it first: `npm run build:lambda`
// in the repository root.
const serverCodePath = resolve(import.meta.dirname, '../../.output/server')
const publicAssetsPath = resolve(import.meta.dirname, '../../.output/public')
const buildInfoPath = resolve(import.meta.dirname, '../../.output/nitro.json')

if (!existsSync(buildInfoPath) || !existsSync(serverCodePath)) {
  throw new Error(
    'No build found. Run `npm run build:lambda` in the repository root first.',
  )
}
// A default `npm run build` makes a Node server, which cannot run on Lambda.
const { preset } = JSON.parse(readFileSync(buildInfoPath, 'utf8')) as {
  preset?: string
}
if (preset !== 'aws-lambda') {
  throw new Error(
    `.output was built for "${preset}", not "aws-lambda". Run \`npm run build:lambda\`.`,
  )
}

const publicProblems = checkPublicBuild(publicAssetsPath)
if (publicProblems.length > 0) {
  throw new Error(
    `The static build cannot be uploaded:\n${publicProblems.join('\n')}`,
  )
}

const app = new App()

// No `env` (account and region) on purpose: the stack stays account-neutral, so
// synthesizing it needs no AWS account or credentials. A real deploy supplies
// them later, after the stage gate in docs/deployment-plan.md.
new PinecrestStack(app, 'PinecrestHollow', {
  serverCodePath,
  publicAssetsPath,
})
