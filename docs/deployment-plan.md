# Hosting and AWS learning plan (revised draft for review)

Status: **proposal only.** Nothing here has been installed, created, pushed or
deployed, and there is no AWS account. Researched 2026-12-04 from official
pages. The AWS pages show no "last updated" dates, so re-check prices before
spending anything. Claims are tagged: **[local]** verified on this machine,
**[docs]** read on an official page, **[unverified]** not confirmed.

## Why the plan changed

Learning AWS well enough to discuss it is a core goal of this project,
specifically the services in the target role's stack: **CDK, ECS Fargate,
Lambda, CloudFront, S3 and PostgreSQL**. So AWS becomes the main path and Vercel
becomes an optional comparison, not the first step.

## AWS first or Vercel first

|                      | Vercel first                                                  | AWS first (recommended)                                                                               |
| -------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Shareable URL        | About an hour or two after the local Nitro step (my estimate) | A trivial CDK-deployed page in the first AWS session; the real app after a few sessions (my estimate) |
| AWS concepts learned | None                                                          | CDK, CloudFormation, S3, CloudFront, Lambda, IAM from the first exercise                              |
| Cost                 | $0 on Hobby                                                   | $0 to a few dollars while credits last, then depends on what is kept (see costs)                      |
| Time pressure        | None                                                          | A new account's Free plan runs **6 months from creation** (see "The clock")                           |
| Reversibility        | Delete the project                                            | `cdk destroy`, with some leftovers listed in the teardown section                                     |
| Main risk            | Hobby limits apply per team                                   | Forgotten billable resources; unverified service availability on the Free plan                        |

**Recommendation:** AWS first, with Vercel kept as a later optional comparison.
Doing both at once would double the hosting work for little extra learning. A
live site is slower to reach on AWS, and that cost is accepted because the
learning is the point.

## Evidence register

**Verified locally** (a throwaway copy of the committed app outside the repo,
with `nitro` added and only `vite.config.ts` edited; deleted afterwards; the
repo was never touched):

- The app builds from unchanged code for Nitro's `node_server`, `aws_lambda`,
  `aws_amplify` and `vercel` presets.
- The Node server output serves the list, filters, invalid filters, detail page
  and a real 404; images get `immutable` cache headers.
- The `aws_lambda` handler, called with a Function URL style event, returns
  correct filter, date and 404 results. It does not serve static files (404), so
  assets must come from S3 and CloudFront.
- The handler is exported as `handler` from `.output/server/index.mjs`; the
  server bundle is about 1 MB.

**Verified in documentation:**

- `nodejs24.x` is a supported Lambda runtime; the CDK CLI and `aws-cdk-lib`
  support Node 24 (and 22), per the CDK supported-versions table.
- AWS App Runner is closed to new customers (since 2026-04-30).
- CloudFront can reach a Lambda Function URL privately using origin access
  control with `AWS_IAM` auth.
- CloudFront's **flat-rate Free plan is not available to accounts on the AWS Free
  Tier plan**, so we do not plan around it.
- CDK's default VPC puts a NAT gateway in each availability zone and "you will be
  charged"; `natGateways: 0` avoids it.
- Stateful resources (S3 buckets, databases, ECR repositories) are kept by default
  when a CDK stack is destroyed unless a removal policy says otherwise.
- `cdk bootstrap` creates an S3 bucket, an ECR repository, IAM roles and an SSM
  parameter in the account, in a stack named `CDKToolkit`.

**Not verified (each must be settled before it is relied on):**

- Whether **CloudFront, Lambda, ECS/Fargate, ECR, load balancers, NAT, Secrets
  Manager and CloudFormation** are usable on the Free plan. The pages name only
  EC2, S3, Aurora, RDS and DynamoDB as available and do not publish the full
  excluded list. The console must show this before we depend on it.
- That `cdk synth` runs with no AWS credentials and no network. The CDK docs
  are silent on this. It is tested in Stage L0 (see the test plan there).
- That Lambda Function URLs work in CloudFront OAC with response streaming (not
  addressed in the docs; our local test was not streaming).
- Function URL pricing, S3 storage and request prices, the RDS price from AWS's
  own page (the `db.t4g.micro` figure below is from third-party trackers).
- Cold-start time, real latency and anything about our app on real AWS.
- A container image of the app. The Dockerfile is deferred to the Fargate stage by
  decision.
- Whether CDK's bootstrap resources can be removed cleanly (the procedure was not
  found).

## The progressive path

Each stage ends with a review. Nothing is installed, created or paid for until
you approve that stage and its cost.

### Stage L0: local preparation (no AWS account, no cloud, no spending)

**Goal:** get the real app building for AWS and the CDK code written, tested and
synthesized before the account (and its 6-month clock) exists. L0 is split into
three small steps, each shown to you for review before the next starts.

**What you learn:** how a Nitro build splits into server code and static files,
how a request travels through CloudFront, S3 and Lambda, how CDK describes
infrastructure (apps, stacks, constructs, the synthesized CloudFormation
template), and how to test infrastructure with assertions.

#### L0 step 1: Nitro locally (DONE, awaiting your review of the diff)

- `nitro` `3.0.261103-rc` added as an exact-pinned dev dependency (the only
  release; needs Node 22.22+). `vite.config.ts` lists `nitro()` between
  `tanstackStart()` and `viteReact()`. Scripts: `build:lambda`
  (`NITRO_PRESET=aws_lambda vite build`); `start` now runs
  `node .output/server/index.mjs` (`vite preview` was not verified with Nitro).
- Verified [local]: typecheck, lint, format check and 235 tests pass; the default
  build serves pages, filters, 404s and immutable-cached assets from the Node
  server; the browser hydrates and uses `/_serverFn/<hash>?payload=...` GET
  requests; the `aws_lambda` build's handler answers Function URL v2 events with
  the same status codes, imports in about 17 ms, is 1.1 MB, and returns 404 for
  `/assets/*` (so S3 and CloudFront must serve static files); `vite dev` still
  works. Not verified: real Lambda cold starts, memory, streaming through
  CloudFront.

#### L0 step 2: request-flow diagram and explanation (WRITTEN, awaiting your review: `docs/request-flow.md`)

A simple diagram of a browser request reaching CloudFront, static assets in S3
and the Lambda server, plus explanations of: how dates and filters (query
strings) reach the app; how server-function GET requests flow; which paths are
cached and for how long; and how direct access to the Lambda Function URL is
handled (`AWS_IAM` auth with origin access control). Documentation only. One
finding to review: server-function calls are CSRF-checked, and behind CloudFront
they pass only if `Sec-Fetch-Site: same-origin` reaches the Lambda (tested
locally with the built handler; unverified on AWS).

#### L0 step 3: the smallest CDK app and its tests (DESIGN WRITTEN, awaiting your review: `docs/cdk-design.md`; nothing implemented)

Proposed first, then built only after you approve. Dependencies (each needs your
OK before I install it; versions read from the npm registry without installing):

| Where                                   | Package                               | Version    | Why                                    |
| --------------------------------------- | ------------------------------------- | ---------- | -------------------------------------- |
| `infra/package.json` (dependency)       | `aws-cdk-lib`                         | `2.278.0`  | The constructs (about 144 MB unpacked) |
| `infra/package.json` (dependency)       | `constructs`                          | `10.8.1`   | Required by `aws-cdk-lib`              |
| `infra/package.json` (dev dependency)   | `aws-cdk`                             | `2.1149.0` | The `cdk` command line tool            |
| `infra/package.json` (dev dependencies) | `typescript`, `@types/node`, `vitest` | match app  | Type checking and tests                |

The infrastructure lives in its own `infra/` package so that `aws-cdk-lib`'s size
and TypeScript compatibility cannot disturb the app's pinned TypeScript and ESLint
versions. Whether these CDK versions work together is unverified until installed.
Other local changes: `.gitignore` and `eslint.config.js` for `infra/cdk.out/`,
`infra/` treated like `scripts/`, a `noindex` robots tag in the root route until
the SEO pass, `npm run typecheck` also covering `infra/`, and a CLAUDE.md command
update for you to review. The stack describes a private S3 bucket, CloudFront with
origin access control, and the Lambda function with a Function URL, no lookups.

**How the CDK app is run:** `cdk.json` would set the app command to
`node bin/app.ts` (Node 24 strips types). The CDK docs describe `ts-node` and do
not endorse other runners, so this is an experiment, with `tsx` (4.23.15) as the
fallback.

**Does synthesis need credentials or an account?** The CDK docs do not say, so we
verify instead of assuming. Design: no `env`, no lookups, asset paths only. Test:
run `cdk synth --lookups=false --no-notices --no-version-reporting` with no AWS
environment variables, an empty home directory (no `~/.aws`) and macOS
`sandbox-exec` denying all network access. `cdk diff` and `cdk deploy` need an
account and are not part of L0.

**Infrastructure tests:** assertions on the synthesized template (bucket not
public, CloudFront uses OAC, Lambda runtime `nodejs24.x`, removal policies set for
a learning stack, no NAT gateways, no databases), then reading the template and
`cdk.out` for account IDs, stray resources and asset sizes.

**Optional, short CloudFront/S3 demo:** a tiny placeholder-page stack is only
worth doing if it teaches something the real stack will not; it is optional and
must not grow. It is not required for L0 and nothing is deployed in L0.

**Cost and eligibility:** $0; no account or card. **Teardown:** delete `infra/`
and revert the config changes; nothing exists in any cloud.

### Stage A0: account and safety (you do this; I do not create accounts)

- A new **standalone personal** account, not under an organization (joining one
  upgrades a Free plan to Paid automatically). Never a work account or work
  credentials.
- Check what the sign-up shows before continuing: the Free plan and its credit
  amounts. If it does not, stop and re-read "AWS Free plan".
- MFA on, no root access keys, a budget alert set before anything is created. An
  IAM Identity Center or IAM user for daily work, not the root user.
- **Cost:** $0. **Teardown:** closing the account is possible; AWS's closure terms
  are not yet read and must be before we rely on it.

### Stage A1: optional one-hour dress rehearsal (the first version of the A2 stack)

- **Not a separate project, and skippable.** It deploys only the S3 bucket and
  CloudFront part of the A2 stack with a placeholder page. Its main job is to
  check whether your account can use CloudFormation, S3, IAM and
  CloudFront (the Free plan's service list is unpublished), and to practise
  bootstrap, deploy and destroy once. If you skip it, the stage gate below runs
  on A2 itself.
- **You learn:** `cdk bootstrap` and `cdk deploy`, S3 with origin access control,
  CloudFront, and what `cdk destroy` leaves behind.
- **Cost and eligibility:** CloudFront's always-free pay-as-you-go allowance is
  1 TB and 10M requests a month [docs]; S3 cost is unverified and must be priced at the stage gate; the flat-rate
  Free plan is **not** available to Free Tier accounts. Bootstrap adds a small
  steady cost (an S3 bucket and an empty ECR repository).
- **Teardown:** see the remnants table below.

### Stage A2: the real app on Lambda, CloudFront and S3

- **What:** Nitro's `aws_lambda` build deployed as a Lambda function with a
  Function URL, behind the same CloudFront distribution; static files from S3 under
  `/assets/*`. This is the first shareable version of the actual site.
- **You learn:** Lambda packaging and runtimes, Function URLs, CloudFront
  behaviours and caching, IAM permissions between them, the server-versus-static
  split in an SSR app, and logs in CloudWatch.
- **Verified / uncertain:** the handler works locally with a Function URL event
  [local]; OAC for Function URLs is [docs]. Uncertain: real cold starts, streaming
  through CloudFront, and the free-plan question above.
- **A design point to decide here:** with `AWS_IAM` auth and OAC, **POST requests
  need the body's SHA-256 sent in a header** [docs]. Today the app uses GET only,
  so it works; when booking forms arrive this needs a plan (or a different
  front door, such as an ALB or API Gateway).
- **Cost and eligibility:** Lambda is always free to 1M requests and 400,000
  GB-seconds a month [docs]; CloudFront as in A1; CloudWatch logs 5 GB free.
  A low-traffic playground may cost little, but this is my arithmetic and is
  re-priced at the stage gate. Function URL pricing was not found.
- **Teardown:** `cdk destroy`; the Lambda's log group is created when it first
  runs and may survive, so manage it in the stack with a retention period and a
  destroy policy, or delete it by hand. [unverified for the exact behaviour]

### Stage A3: Fargate (the container exercise, time-boxed)

- **What:** run the same app as a container on ECS Fargate behind a load balancer,
  built in CDK, then compare it with the Lambda version. Two ways in: CDK's
  `ApplicationLoadBalancedFargateService` pattern, or ECS Express Mode (AWS's
  App Runner successor, no extra charge beyond the underlying resources).
- **You learn:** images and ECR, ECS clusters, services and task definitions,
  load balancers, target groups and health checks, VPCs, subnets and security
  groups, and when containers beat functions.
- **Verified / uncertain:** Express Mode and the pricing figures are [docs]. The Dockerfile is written and tested in this stage, not before. The CDK pattern's default VPC
  creates NAT gateways; set `natGateways: 0` and use public subnets for a
  learning stack. Fargate and ELB availability on the Free plan is unverified.
- **Cost:** no Fargate free tier was found. One 0.25 vCPU task behind an ALB with
  its public IPv4 addresses is about **$1 a day or about $30 a month** [docs
  prices, my arithmetic]. A stopped service still pays for its load balancer.
  **Run it for a session, then destroy it.**
- **Teardown:** delete the service, cluster, load balancer, target group, image
  repository (ECR storage is billed per GB) and log group. Desired count 0 is not
  teardown. CDK keeps ECR repositories by default, so set it to be deleted.

### Stage A4: AWS-hosted PostgreSQL (RDS), after the local database work

- **Order:** only after Phase 2 steps 3 to 5 and the booking-race test are done
  locally.
- **You learn:** VPCs and subnet design, security groups, RDS parameters, backups
  and snapshots, Secrets Manager or IAM database authentication, and how an app
  in Lambda or Fargate reaches a private database.
- **Verified / uncertain:** RDS for PostgreSQL on `db.t3.micro` and
  `db.t4g.micro` is covered by the Free plan [docs]. Unverified: our
  `btree_gist` and exclusion constraint on RDS (very likely, to be checked),
  how migrations run against a private database (options: a one-off task inside
  the VPC, or a tunnel), and Lambda reaching Secrets Manager without a NAT
  gateway (IAM authentication may avoid the need).
- **Constraints from our own work:** the migration runner holds a session
  advisory lock, so it must use a direct connection, not a pooled one. The
  destructive-command guard allows only localhost today; a hosted database needs
  a separately designed guard, never a loosened one.
- **Cost and eligibility:** covered by credits on a new account for up to 6
  months; afterwards about **$12 a month** for one always-on `db.t4g.micro`
  (third-party price trackers, not AWS's page) plus storage and backups (rate not
  found), plus $0.40 a month per secret [docs]. A stopped instance still bills
  for storage.
- **Teardown:** delete the instance, its manual snapshots and retained automated
  backups; remove the secret, subnet group, security groups and any NAT gateway,
  public IPv4 address or proxy created for it. CDK keeps databases by default, so
  set a destroy policy and turn off deletion protection for learning stacks.
  Dump the database first; migrations and the seed data rebuild it anyway.

### Stage A5: decide what stays

Before month 5 of the Free plan: keep nothing, or upgrade to a Paid plan with a
spend limit and keep only the cheap Lambda stack (A2). Destroy A3 and A4 either
way unless their cost is accepted. Also choose the long-term hosted database
here: RDS, Neon, Supabase or another option, against cost after any free period,
`btree_gist` support, connection limits, network exposure, backups and ease of
leaving. **No database is predetermined.**

### Optional stage V: Vercel as a comparison

- **What:** `nitro()` with no preset (Vercel auto-detects), import the repo, check
  the Node 24.x setting, no environment variables.
- **You learn:** how a managed platform compares with the AWS build; little AWS.
- **Verified / uncertain:** the `vercel` preset builds locally [local]; nothing on
  Vercel itself is verified.
- **Cost and eligibility:** Hobby is free for non-commercial personal use: 1M
  function invocations, 4 hours of active CPU, 100 GB transfer, 100 deployments a
  day [docs]. Exceeding a limit pauses the feature for up to 30 days and can
  pause the team; Hobby limits apply per team.
- **Teardown:** delete the Vercel project; remove the GitHub app's access.

## Region and the first cost estimate

Proposed region for every stage: **us-east-1 (N. Virginia)**. All the prices
gathered in this plan are us-east-1 prices, CloudFront is global, and a
custom-domain certificate for CloudFront would have to live there. Latency to
visitors is not a concern for a playground. Confirm or change this before
Stage A0, because every estimate depends on it.

Estimate for the A1 and A2 stacks in us-east-1, assuming about 10,000 requests a
month (my assumption, not a measurement): Lambda and CloudFront stay inside their
always-free allowances, S3 holds about 2 MB of assets, and logs stay under the
5 GB free allowance, so **possibly around $0 to $0.10 a month**. This is an unverified starting
figure, not a promise.
The stage gate below replaces it with an AWS Pricing Calculator estimate built
from the resource list that `cdk synth` actually produces.

## Stage gate: required before every cloud stage

No cloud stage starts until all of these are shown to you and approved:

1. **Services available to your account.** In the console (Billing and Cost
   Management, Free Tier, and the Free plan page) confirm the plan type, the
   remaining credits and the end date, and whether the stage's services are
   usable. The Free plan's list of available and excluded services is not
   published for CloudFront, Lambda, ECS, load balancers, NAT or Secrets Manager,
   so availability, pricing and account settings must be checked **before** any
   resource is created. I do not assume the first deploy is cheap, and I do not
   assume a blocked or unavailable service cannot incur charges elsewhere (for
   example through resources it already created, logs, bootstrap resources or
   other regions); the budget alert and a resource search cover that.
2. **Region fixed** (us-east-1 unless you change it).
3. **A cost estimate** for the exact resources in the synthesized template, using
   the AWS Pricing Calculator, with the always-free and credit effects stated
   separately from the full price.
4. **The resource list and a "what remains after teardown" table** for the stage
   (the A1/A2 version is below), with the exact teardown commands.
5. **A budget alert** already set, and MFA on.
6. **Your explicit approval** of that stage.

After the deploy: verify the live behaviour. After teardown: verify the account
is clean (see the master checklist).

## What the app stack creates, and what remains after teardown (A1 and A2)

Rewritten at the end of CDK step 3f from the real synthesized template
(`PinecrestHollow`, 20 resources, nothing deployed). Sources: **[local]** the
template and its tests; **[docs]** AWS or CDK documentation; **[unverified]**
only a real deploy and teardown can show. **No prices are stated here**: the
stage gate prices the real list. "Deleted" means `cdk destroy` removes it.

### The 20 resources, in plain language

| What it is (resources)                                                                                    | What it does                                                                   | At `cdk destroy`                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Private S3 bucket + its policy (2)                                                                        | Holds the static files; only CloudFront may read them                          | **Deleted, with every file in it**, by design for this learning stack                                                                                 |
| The asset upload (custom resource, helper function, helper role and policy, AWS CLI layer, log group) (6) | Copies `.output/public/assets` into the bucket during a deploy                 | Deleted. The upload also deletes the files it put there. The helper's log group is managed, so deleted too                                            |
| The auto-delete helper (custom resource, function, role) (3)                                              | Empties the bucket first, because CloudFormation cannot delete a non-empty one | Deleted. **Its log group is not managed by us**: see the table below                                                                                  |
| The server function, its role, its log group and its web address (4)                                      | Renders pages and answers server-function calls                                | Deleted (log group managed, 7-day retention)                                                                                                          |
| The CloudFront distribution, two signing identities, two Lambda permissions (5)                           | The one public address; signs requests to the bucket and the function          | Deleted. CloudFront disables a distribution before deleting it, which takes minutes [general behaviour; unverified]. The public address stops working |

### What may remain after the stack is gone, and what may cost money

| Item                                                                                                                                                 | Remains after `cdk destroy`?                                                               | Cost note (**unpriced**)                                                                                                                                                                                                 | What to do                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **`CDKToolkit` bootstrap stack**: staging S3 bucket, ECR repository (empty until A3), 5 IAM roles, one SSM parameter                                 | **Yes**, a separate stack by design [docs]                                                 | Storage for what is in the staging bucket; the empty repository and the roles are not expected to cost [unverified]                                                                                                      | Keep while we use CDK. Removal is not documented; read the bootstrap template first. Deleting it is a separate, deliberate step                 |
| **Everything a deploy uploaded to the staging bucket**: server code zip, static-files zip, upload helper code, the 21 MB AWS CLI layer, the template | **Yes**, even after the app stack is deleted                                               | The **21 MB layer is the same file every deploy, so it is stored once**; each changed build adds a server bundle and a static-files zip, each a few MB at most (directories of 1.2 MB and 2.7 MB before zipping) [local] | `cdk gc --unstable=gc` [docs], or empty the staging bucket by hand when finished                                                                |
| **The auto-delete helper's log group** (`/aws/lambda/<name containing CustomS3AutoDeleteObjects>`)                                                   | **Possibly** [unverified]. Lambda creates it when the helper first runs, outside the stack | Stored log lines only, a few KB                                                                                                                                                                                          | After destroy, search log groups for `AutoDeleteObjects` and delete by hand. **Keep on the checklist until a real teardown shows what happens** |
| **The auto-delete helper's role and function** carry **no `project` tag** [local, test-pinned]                                                       | No: the stack deletes them                                                                 | None                                                                                                                                                                                                                     | A tag search for `project=pinecrest-hollow` would not find them if deletion failed; search by name instead                                      |
| **A failed or stuck deletion**: CloudFormation can end in `DELETE_FAILED`, leaving resources and charges                                             | Only if it fails                                                                           | Whatever the left-over resources cost until removed                                                                                                                                                                      | Read the stack events, fix the cause (usually a non-empty bucket or a blocked helper) and delete again; never assume it succeeded               |
| **Files someone added to the site bucket by hand**                                                                                                   | No: auto-delete removes them too                                                           | None                                                                                                                                                                                                                     | Nothing important may ever live in this bucket                                                                                                  |
| **CloudFront and Lambda usage charges while the stack exists**                                                                                       | Stops when the stack is deleted                                                            | The always-free allowances are [docs] (CloudFront 1 TB and 10M requests a month; Lambda 1M requests and 400k GB-seconds); not yet priced for this stack                                                                  | Priced at the stage gate with the Pricing Calculator; a budget alert exists before anything is created                                          |
| **The budget alert** and **the account itself**                                                                                                      | Yes, on purpose                                                                            | The budget alert is free [unverified]; the account clock and credit rules are above                                                                                                                                      | Closing the account is a separate decision                                                                                                      |
| **Logs of the two managed groups**                                                                                                                   | No: deleted with the stack                                                                 | None after deletion                                                                                                                                                                                                      | None                                                                                                                                            |

**After every teardown:** CloudFormation lists only `CDKToolkit`; searching
resources by the tag `project=pinecrest-hollow` shows nothing; log groups, roles
and functions named `*AutoDeleteObjects*` are also gone; Billing shows no new
charges one day later and a week later. The tag search alone is not enough,
because of the untagged helper.

"What remains" for later stages (ECR images, load balancers, RDS snapshots and
secrets) is added at their own gates.

## AWS Free plan: eligibility, the clock, and what happens at the end

- **Eligibility:** the sign-up credits are for **new customers**; existing or
  previously held accounts do not get them. Existing accounts are not locked out
  of free usage: always-free allowances (Lambda, DynamoDB, Aurora DSQL and about 30
  other services) apply on both plans, and accounts opened before 2025-07-15 keep
  the older 12-month free-tier terms. AWS decides eligibility at sign-up; I cannot
  check it from here. Your earlier AWS experience was through work, so a personal
  account is likely new.
- **Credits:** $100 at sign-up plus up to $100 more ($20 per activity such as
  launching an RDS database or a Lambda web app), activities within 6 months.
- **The clock:** the Free plan lasts 6 months from account creation or until
  credits run out. Do not create the account until Stage L0 is finished.
- **At the end:** the account closes. AWS keeps the data for 90 days; upgrading to
  a Paid plan in that window reopens it, and after 90 days everything is erased.
  Remaining credits carry over after an upgrade. The pages word this slightly
  differently, so read the console's own account page.
- **Cost protection:** Budgets send alerts but are not a hard cap. A Paid plan can
  set a monthly spend limit (from $20) that pauses resources.
- **Services:** the Free plan excludes things that could deplete credits (Savings
  Plans, Reserved Instances, some Marketplace items); the full list was not found.

## Keeping Jakebox separate

- AWS: a new standalone account used only for this project; nothing is shared
  with Jakebox, work accounts or any existing credentials. Tag every resource
  `project=pinecrest-hollow`.
- Databases: its own instance, role and password, never reused or pointed at a
  Jakebox database; credentials only in the service's secret store, never in chat
  or the repo.
- Vercel (stage V): a separate project, with the GitHub app limited to this repo.
- Jakebox's current hosting is unknown to me; if it already uses AWS, Vercel or
  Neon, that account stays untouched.

## Cost summary

| Stage         | Expected cost                                               | What could push it higher                                      |
| ------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| L0, A0        | $0                                                          | Nothing                                                        |
| A1 skeleton   | Unverified; to be priced at the gate                        | Bootstrap bucket and repository; forgotten stacks              |
| A2 Lambda app | About $0 to $1 a month                                      | Log storage, forgotten resources                               |
| A3 Fargate    | About $1 a day, $30 a month if left running                 | The ALB and its IPv4 addresses; NAT gateways from CDK defaults |
| A4 RDS        | Credits while the Free plan lasts; about $12+ a month after | Storage, backups, secret, NAT gateway, proxy, public IPv4      |
| V Vercel      | $0                                                          | Per-team limits                                                |

## Master teardown checklist

Every stage starts with a written list of what it will create and ends with
deleting it. After each teardown: CloudFormation shows no stacks except the
bootstrap one; the console resource and tag search shows nothing tagged
`project=pinecrest-hollow` in any region used; Billing shows no new charges one
day later and again a week later. Specific order, from the stage sections above:
database first, then compute, then load balancers and distributions, then
buckets and repositories, then log groups and secrets. The outline is partly from
general AWS knowledge and is confirmed per service when each stage is planned.

## Decisions needed from you

1. Confirm us-east-1 as the region (or name another).
2. Review L0 step 1 (Nitro), then step 2 (diagram), then approve the step 3
   CDK proposal, including the separate `infra/` package and dependency list.
3. Keep Stage A1 (the one-hour dress rehearsal) or skip straight to A2?
4. Does Jakebox already use AWS, Vercel or Neon (so we keep them clearly apart)?
5. Custom domain: not now (it adds a Route 53 hosted zone at $0.50 a month plus a
   yearly registration)?
