# L0 step 3: CDK design and teaching steps (proposal, nothing implemented)

Status: **a proposal for your review.** No `infra/` folder exists, no CDK package
is installed, and there is no AWS account or cloud resource. Approved inputs from
your last message: carry the `docs/request-flow.md` design forward; keep
**CachingDisabled** for dynamic pages and server functions; a **private S3
bucket** and a **signed Lambda Function URL** origin.

Evidence labels: **[local]** observed on this Mac; **[docs]** read in AWS/CDK
documentation for this proposal; **[inference]** reasoned, not observed;
**[unverified]** unknown until the step that tests it or a real deploy.

## 1. The stack, in one table

One CDK app, one stack (`PinecrestStack`), no `env` (account-neutral), no lookups.

| Resource                | CDK construct (to confirm against the installed version)            | Notes                                                                                           |
| ----------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Private S3 bucket       | `s3.Bucket` (block all public access, SSL only, encrypted)          | Learning stack: destroyed with the stack (section 7)                                            |
| Lambda function         | `lambda.Function`, Node 24 runtime, code from `.output/server`      | Runtime availability in us-east-1 is **[unverified]**; checked at the stage gate                |
| Log group               | explicit `logs.LogGroup` with short retention and destroy-on-delete | Otherwise it survives teardown (already noted in the plan)                                      |
| Function URL            | `fn.addFunctionUrl({ authType: AWS_IAM })`                          | Never `NONE`                                                                                    |
| CloudFront distribution | `cloudfront.Distribution` with two behaviors                        | Default `*` goes to the Lambda; `/assets/*` goes to S3                                          |
| Lambda origin           | `FunctionUrlOrigin.withOriginAccessControl(url)` [docs: exists]     | Whether it also creates the Lambda permission is **not stated** in the docs; the tests find out |
| S3 origin               | `S3BucketOrigin.withOriginAccessControl(bucket)` [docs: exists]     | Whether it writes the bucket policy is **not stated** in the docs; the tests find out           |
| Asset upload            | `s3deploy.BucketDeployment` of `.output/public`                     | Adds a CDK-managed helper Lambda and role (section 7)                                           |

Deliberately absent: VPC, NAT gateway, database, ECS, load balancer, secrets,
custom domain, WAF. A test enforces this list (section 5).

Proposed layout: `infra/bin/app.ts` (the app), `infra/lib/pinecrest-stack.ts`
(the stack, taking `serverCodePath` and `publicAssetsPath` as props so tests can
pass a tiny fixture folder instead of requiring a real build), and
`infra/test/*.test.ts`.

## 2. Compatibility issue: server-function CSRF check and the Host mismatch

**The problem [local, from `docs/request-flow.md`].** Start checks every
server-function request for same-origin. It looks at `Sec-Fetch-Site`, then
`Origin`, then `Referer`, comparing against the origin the **server** sees. The
Function URL origin needs its own `Host` [docs], so on Lambda the server sees the
Function URL's host while the browser is on the CloudFront host. Everything
depends on `Sec-Fetch-Site: same-origin` reaching the Lambda; without it the
fallbacks compare against the wrong host and return 403.

**What I investigated (all [local], using the real installed middleware code):**

- The check is `createCsrfMiddleware` in `@tanstack/start-client-core`. Its options
  are: `origin` (allowed Origin values; default is the request's own origin),
  `secFetchSite` (default `'same-origin'`), `referer` (fallback on or off,
  default on) and `allowRequestsWithoutOriginCheck` (default `false`).
- With no `src/start.ts` the default middleware applies. **Gotcha:** if we ever
  create `src/start.ts`, Start stops applying the default and uses only the
  middleware we list; leaving the CSRF middleware out would silently remove the
  protection (it only logs a warning) [local, `createStartHandler.js`].
- The Nitro Lambda handler does not enable proxy trust, so an
  `X-Forwarded-Host` header would be ignored by default [local]. That rules out
  "make the server see the public host" without wrapping the handler.

**Options, tested by calling the middleware with fake requests (Function URL host
vs `https://d111.cloudfront.net`):**

| Request headers                                          | A. today (defaults) | B. `origin: [public origin]` |
| -------------------------------------------------------- | ------------------- | ---------------------------- |
| `Sec-Fetch-Site: same-origin`                            | allow               | allow                        |
| `Sec-Fetch-Site: cross-site` or `same-site`              | deny                | deny                         |
| no `Sec-Fetch-Site`, `Referer` = our public page         | **deny**            | **allow**                    |
| no `Sec-Fetch-Site`, `Origin` = our public origin        | **deny**            | **allow**                    |
| no `Sec-Fetch-Site`, `Referer`/`Origin` = other site     | deny                | deny                         |
| look-alikes (`https://d111.cloudfront.net.evil.example`) | deny                | deny                         |
| no `Sec-Fetch-Site`, `Referer` = the Lambda's host       | allow               | deny                         |
| no signals at all                                        | deny                | deny                         |

**Recommendation: option B.** Keep the strict default behaviour and **add one
exact allowed origin: our public site address**. That is not a weakening: a
request without `Sec-Fetch-Site` is accepted only if its `Origin` or `Referer`
matches our public address exactly; other sites, look-alike prefixes and requests
with no signal at all are still refused, and `cross-site` / `same-site` still
fail. Rejected options: a wildcard such as `*.cloudfront.net` (any CloudFront
distribution would match), and `allowRequestsWithoutOriginCheck: true` (accepts
requests with no evidence at all).

**The practical catch: a circular dependency [inference, tested at synth].** The
public address is the distribution's domain, which CloudFront assigns. The
Lambda would need it as configuration, while the distribution needs the Lambda's
URL as its origin; CDK/CloudFormation reject cycles like that. Ways out:

1. **Two-pass first deploy (recommended for learning):** pass 1 deploys with no
   allowed origin configured, so the app runs **exactly as today** (only
   `Sec-Fetch-Site: same-origin` works). Run the real browser test (section 8).
   Pass 2 sets the public origin as a CDK context value and redeploys; then test
   a request without `Sec-Fetch-Site`. Explicit, and it teaches the cycle.
2. A custom domain makes the address known before anything is created. Deferred:
   it adds a Route 53 zone and a registration, which need a cost discussion.
3. Read the origin at runtime from a stored parameter: more IAM and moving parts
   than a playground needs.

**What this needs from the app (a later, separate, reviewed step, not step 3):** a
`src/start.ts` that lists the CSRF middleware with the configured origin **and
keeps** the server-function filter; a unit test that the configuration still
contains the CSRF middleware and that the table above holds; and a check of the
current Start docs for `createStart` before writing it (CLAUDE.md: Start changes
quickly). With no origin configured the middleware must behave exactly as today.

**Retained either way:** the real CloudFront browser test: load `/sites`, click a
card, submit the date form, watch the browser's network panel for the
`/_serverFn/...` request returning 200, and repeat in a browser or setting that
does not send `Sec-Fetch-Site` if I can find one. Template tests can never prove
this; only a real request through CloudFront can.

## 3. Caching design (and what is **not** cached)

| Path                                | Cache policy                                                                  | Origin request policy            | Note                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------- |
| default `*` (pages, `/_serverFn/*`) | **CachingDisabled** [docs: all TTLs 0]                                        | AllViewerExceptHostHeader [docs] | Query strings, cookies and headers except `Host` reach the Lambda |
| `/assets/*`                         | CachingOptimized [docs: default 24 h, max 365 d, no query strings in the key] | none needed                      | The objects carry their own long `Cache-Control` (section 6)      |

Both behaviors: viewer protocol `redirect-to-https`; allowed methods GET, HEAD (and
OPTIONS only if a test shows it is needed). Blocking other methods at the edge
fits the app today (GET only) and the POST-body-hash limit in
`docs/request-flow.md` section 7.

## 4. Error responses are a separate cache from normal pages

Facts [docs]: CloudFront caches some 4xx/5xx responses on their own, separately
from the page's cache policy. The **error caching minimum TTL defaults to 10
seconds**. By default it caches 404, 414, 500, 501, 502, 503 and 504; 400, 403
and 405 only if the origin sends `max-age`/`s-maxage`. **With the
CachingDisabled policy CloudFront does not cache these status codes or custom
error pages at all.**

What that means here:

- **Lambda behavior (CachingDisabled):** an unknown slug's 404, and any 5xx from
  the app or Lambda throttling, are **never cached**. A broken deploy that is
  fixed is visible immediately. Cost: repeated bad URLs run the Lambda each time.
- **S3 behavior (CachingOptimized):** here error caching **does** apply. A
  request for an asset that is not uploaded yet gets a 404 that CloudFront may
  keep for about 10 seconds. Mitigation by design: **upload the new assets before
  the new server code goes live**, by making the Lambda update depend on the
  asset deployment in the stack. Fingerprinted names mean the HTML that
  references a new file only exists after that file is in S3.
- **What S3 returns for a missing key (corrected in step 3e; see section 14).**
  Without `s3:ListBucket` S3 answers **403**, with it **404** [docs: GetObject
  API]. Our bucket policy grants `GetObject` only, so a missing asset should be a
  403 **[inference]**. CloudFront's error-caching rules for that 403 are
  ambiguous in the docs (section 14); plan for up to 10 seconds of caching. The
  first deploy checks it by requesting a nonexistent `/assets/x.js` twice.
- **No custom error responses.** Design decision: do not configure any. Reason:
  overriding 403/404 is how single-page apps hide real errors, and our server
  already renders a real 404 page. A test asserts the distribution has none (or,
  if we ever add one, that it sets an explicit TTL).

## 5. How the CDK tests check permissions and policies

The tests use `aws-cdk-lib/assertions`: build the stack, call
`Template.fromStack`, then assert on the synthesized CloudFormation. This proves
the **configuration**; it does not prove runtime behavior (that is section 8).
Each assertion names the failure it prevents.

**Function URL and origin permissions**

| Assertion on the template                                                                                                                                                                                            | Prevents                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `AWS::Lambda::Url` has `AuthType: AWS_IAM`; no resource has `NONE`                                                                                                                                                   | A public Function URL that skips CloudFront      |
| every `AWS::Lambda::Permission` has `Principal: cloudfront.amazonaws.com`, action `lambda:InvokeFunctionUrl` (and, if CDK adds it, `lambda:InvokeFunction`), and a `SourceArn` that references **this distribution** | A permission for `*` or for another distribution |
| no `AWS::Lambda::Permission` with `Principal: *`                                                                                                                                                                     | Anyone-can-invoke                                |
| number of Lambda permissions equals what the first synth showed (the docs example has two statements; **CDK's exact output is unverified**)                                                                          | Silent extra grants                              |
| `AWS::CloudFront::OriginAccessControl` for the Lambda: origin type `lambda`, signing `always`, protocol `sigv4`                                                                                                      | An origin that CloudFront does not sign          |
| `AWS::CloudFront::OriginAccessControl` for S3: origin type `s3`, signing `always`, protocol `sigv4`                                                                                                                  | Same, for the bucket                             |
| both origins in the distribution reference their OAC id; no S3 origin uses the legacy identity                                                                                                                       | A wiring slip that leaves one origin unsigned    |

**Bucket policy**

| Assertion                                                                                                                                                           | Prevents                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `PublicAccessBlockConfiguration` has all four settings `true`                                                                                                       | A public bucket                            |
| every bucket policy statement allowing access names `cloudfront.amazonaws.com`, only `s3:GetObject`, with a `AWS:SourceArn` condition referencing this distribution | Reads by other principals; broader actions |
| no statement with `Principal: *` except an explicit deny for non-SSL requests (if `enforceSSL`)                                                                     | Public or plaintext access                 |

**Cache and viewer behavior**

| Assertion                                                                                                                                                                                        | Prevents                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| default behavior uses CachingDisabled and AllViewerExceptHostHeader; `/assets/*` uses CachingOptimized                                                                                           | Caching HTML pages for 24 hours              |
| policy ids compared two ways: against the CDK constants (`CachePolicy.CACHING_DISABLED.cachePolicyId`) **and** against the AllViewerExceptHostHeader id printed in the AWS docs (`b689b0a8-...`) | A typo or a changed constant going unnoticed |
| `ViewerProtocolPolicy: redirect-to-https`; allowed methods exclude POST/PUT/DELETE                                                                                                               | Plain-HTTP pages; unplanned write methods    |
| distribution has no `CustomErrorResponses`                                                                                                                                                       | Hidden real errors; surprise error caching   |
| the Lambda update depends on the asset deployment                                                                                                                                                | New HTML before its assets exist (section 4) |

**Whole-stack guards**

| Assertion                                                                                                                                                                                                  | Prevents                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| the set of resource **types** in the template is a fixed allow-list (bucket, bucket policy, function, role, log group, URL, permission, distribution, OACs, and the CDK helper types); anything else fails | NAT gateways, databases, ECS, load balancers, secrets creeping in |
| log group has a retention period; bucket has destroy-on-delete and auto-delete                                                                                                                             | Surviving resources after teardown                                |
| the template text contains no 12-digit account id and no hard-coded region                                                                                                                                 | Account-specific templates                                        |
| runtime is the intended Node runtime; no VPC config; no secret-looking environment values                                                                                                                  | Accidental networking or secrets                                  |

Limits to say plainly: these tests read the template, so they cannot show that
CloudFront really signs requests, that Lambda refuses unsigned calls, how errors
are cached, or that client-side navigation works. Those are the manual checks in
section 8. A test also cannot tell whether the **right** settings were chosen;
that is what this review is for.

## 6. Old fingerprinted assets across an update

The problem: a browser with an open tab, or an old copy of a page, may still ask
for last week's `DateRangeForm-BpTD73-x.js` after a new deploy. If that file was
deleted, it gets a 404 and the page breaks (a failed dynamic import).

- **`BucketDeployment` deletes by default** [docs: `prune` defaults to `true`], so
  our design sets `prune: false`. Old hashed files stay available; the new
  deploy only adds new ones. The unchanged files are not re-uploaded.
- **Set `destinationKeyPrefix`** [docs recommend it], so one deployment can never
  prune another's files.
- **Cache headers on the objects:** upload with
  `Cache-Control: public, max-age=31536000, immutable`. Safe only because every
  file under `.output/public` is fingerprinted and sits under `assets/` [local:
  verified in the current build]. A small build-output check (script or test,
  run after a build) enforces "everything in `public` is under `assets/` with a
  hash in the name" before we upload anything that must not be immutable.
- **HTML is never cached by CloudFront**, so after a deploy it points at the new
  files immediately; open tabs keep working because the old files remain.
- **Cleanup is deliberately not automatic yet.** An S3 lifecycle rule that
  expires objects after N days looks natural but is risky: it ages objects by
  upload date, and files that did not change between builds are not
  re-uploaded **[inference; to be checked]**, so a still-used file could expire.
  Each build adds about 2 MB at most. First version: no expiration, watch the
  size, and write a cleanup script later that keeps files referenced by the last
  few builds.
- **Server functions have the same skew problem [unverified]:** an old tab
  calls `/_serverFn/<old id>`. Ids looked stable per function in this build; if a
  function changes, an old tab's call may fail until reload. Not solved here.

## 7. Cost and teardown notes specific to this design

- The CDK **BucketDeployment** adds a helper Lambda, a role and a Lambda layer
  that CDK manages. They add resources to the template, the allow-list and the
  teardown list. They are not priced here **[unverified]**; the stage gate prices
  the real resource list.
- A learning stack sets the bucket to be destroyed, with automatic object
  deletion (another CDK-managed helper). `BucketDeployment`'s `retainOnDelete`
  defaults to `true` [docs], which would keep the files; we set it to `false`.
- Nothing here changes the "what remains after teardown" table in
  `docs/deployment-plan.md`; step 3 will update it from the real template.

## 8. First-deploy manual test list (for the stage gate, not now)

1. `/` and `/sites?checkIn=...&type=rv` load; assets load from CloudFront.
2. Reload an asset: the second response is a CloudFront cache hit.
3. **Click a card and submit the date form: `/_serverFn/...` returns 200**
   (section 2). Then repeat with a request that lacks `Sec-Fetch-Site`, after
   pass 2.
4. Open the Function URL directly: refused (note the exact response).
5. `/sites/nope` returns 404 and is **not** cached (run it twice).
6. Request a nonexistent `/assets/x.js` twice: record the status and whether the
   second answer is cached.
7. Deploy a changed build: an old fingerprinted file is still reachable; the new
   HTML references the new files.
8. `curl -I` an uploaded `.js`, `.css` and `.webp`: check `Content-Type` and
   `Cache-Control: public, max-age=31536000, immutable`.
9. Request a missing `/assets/x.js` three times over 15 seconds: record the
   status code and whether CloudFront reports a cache hit on the repeats.

## 9. Teaching steps for implementation (each is a reviewed pause)

| Step  | What we do                                                                                                         | What you learn                                               | Needs your OK first                                                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3a    | Create `infra/` with an **empty** stack; install CDK; run `cdk synth` under the no-credentials, no-network sandbox | Apps, stacks, `cdk.json`, what synth does and does not need  | The exact dependency list (`aws-cdk-lib` 2.278.0, `constructs` 10.8.1, `aws-cdk` 2.1149.0, TypeScript, `@types/node`, `vitest`); `node bin/app.ts` experiment vs `tsx` |
| 3b    | Add the private bucket and its tests                                                                               | L2 constructs, defaults, `Template`, `hasResourceProperties` | Bucket settings                                                                                                                                                        |
| 3c    | Add the Lambda, log group, Function URL (`AWS_IAM`) and tests                                                      | Runtime, code assets, Function URLs, resource policies       | Runtime and architecture choice                                                                                                                                        |
| 3d    | Add the distribution, both origins with OAC, behaviors and tests                                                   | OAC, behaviors, cache and origin request policies            | Cache policy choices (section 3)                                                                                                                                       |
| 3e    | Add `BucketDeployment` (`prune: false`, prefix, `Cache-Control`, dependency ordering) and tests                    | Asset deployment, ordering, immutable caching                | Section 6 choices                                                                                                                                                      |
| 3f    | Add the allow-list and negative tests; read the full template and `cdk.out`; update the teardown table             | Reading CloudFormation, guardrails                           | None                                                                                                                                                                   |
| later | The app-side CSRF origin allowlist (section 2): docs check, then `src/start.ts` and tests                          | Request middleware, same-origin policy                       | Its own plan and review                                                                                                                                                |

After 3f nothing is deployed. The stage gate (services available, region, priced
resource list, teardown table) is a separate approval before any account or
resource exists.

## 10. Decisions I need from you

1. **Two-pass CSRF origin** (section 2, option 1) or defer to a custom domain?
2. **Architecture and runtime:** arm64 is the **starting choice, subject to
   testing on AWS** (usually cheaper; this app is pure JS **[inference]**; x86_64
   is a one-line change); Node 24 if available in us-east-1.
3. **Asset upload:** CDK `BucketDeployment` (recommended: no AWS CLI needed, and
   it teaches the construct, at the cost of helper resources) or a script later.
4. **No lifecycle expiration at first** (section 6): agreed?
5. **Skip the optional CloudFront/S3-only demo?** (recommended: skip; the real
   stack is small enough.)
6. **Keep method restrictions** (GET/HEAD only at the edge) now, accepting that
   booking forms will force a redesign later?
7. **Error caching for missing assets** (section 14): keep "no custom error
   responses", or add a TTL-0 rule for 403/404?

## 11. Step 3b results (bucket built; for review)

- **Feature flags:** `infra/cdk.json` now sets every flag CDK recommends for new
  projects (what `cdk init` does). Fine here because nothing is deployed; changing
  flags later on a deployed stack can replace resources. `cdk flags --safe` was
  not used: on an empty stack it would call every flag "safe".
- **Bucket:** private (all four public-access blocks, ACLs off), HTTPS only,
  S3-managed encryption, no versioning, tagged `project=pinecrest-hollow`,
  destroyed with the stack. Tests cover each setting and were shown to fail when
  the setting is weakened.
- **Finding: `autoDeleteObjects` adds a helper.** A Lambda function, an IAM role
  and a custom resource are added to the stack. Its code is a file asset, so
  **even this stack needs `cdk bootstrap` before deploy**. The helper's log group
  is not managed by us, so it likely **survives teardown** **[inference]**; add
  it to the remnants table or manage it explicitly in step 3c.
- **Finding: the helper's runtime is `nodejs24.x`** (CDK's choice); availability
  in us-east-1 remains **[unverified]** until the stage gate.
- **Local cache:** synth now writes `~/.cdk/cache/fingerprints/` (asset
  fingerprints). Local only; no credentials or network.

## 12. Step 3c results (function, log group, signed URL; for review)

- **Added:** `ServerFunction` (Node 24, arm64, 512 MB, 10 s, no VPC, no
  environment variables), `ServerLogs` (explicit log group, 7-day retention,
  destroyed with the stack) and a Function URL with `AWS_IAM` auth and `BUFFERED`
  response mode. The code is the `.output/server` build. `bin/app.ts` refuses to
  synthesize unless that build exists **and** `nitro.json` says `aws-lambda`.
- **How the signed URL works:** the URL is just an address. With `AWS_IAM`, AWS
  checks every request for a signature made by an identity that is allowed to
  call the function; unsigned requests (a browser, `curl`) are refused before our
  code runs. Permission comes from a policy on the function. There is none yet,
  so nobody (outside account administrators) can call it, which is the safe
  starting state. Step 3d adds one statement: CloudFront may call it, and only
  for our distribution.
- **Architecture:** arm64 is a recommendation, not yet your decision (section
  10). The bundle has no compiled `.node` files [local], so either works.
- **Finding: the function's role uses the broad managed policy
  `AWSLambdaBasicExecutionRole`.** It is AWS's standard log-writing policy;
  I believe it covers log groups in general, not only ours **[unverified, from
  general AWS knowledge]**. A later hardening option is a role that can write only
  to `ServerLogs`. The role has no S3 or other permissions (tested).
- **Auto-delete is labeled in code as suitable only for this disposable stack**, and
  its helper's possible leftover log group is a row in the teardown table.
- **Memory (512 MB) and timeout (10 s) are guesses** until measured after a real
  deploy.

## 13. Step 3d results (distribution and signed origins; for review)

- **Added:** one CloudFront distribution with two signed origins (origin access
  control, `sigv4`, signing `always`): the function URL (default behavior) and the
  private bucket (`/assets/*`). PriceClass_100 (cheapest edge set) is my choice,
  open to change. Synth in the no-credentials, no-network sandbox still exits 0.
- **Two paths through the distribution:**
  - `/sites/fern-hollow?checkIn=...`, `/_serverFn/...`, `/`: no path pattern
    matches, so the default behavior applies: **CachingDisabled**, all query
    strings and headers except `Host` forwarded, signed request to the function
    URL, Lambda renders HTML or JSON, nothing stored at the edge.
  - `/assets/fern-hollow-1200-DmvTFoPz.webp`: matches `/assets/*`, so
    **CachingOptimized**, no cookies, headers or query strings sent on, signed
    `GET` for one object from the private bucket, stored at the edge; the next
    request for that file never reaches S3.
  - A test models this rule on the template (the most specific pattern wins,
    otherwise the default behavior). It documents intent; it is not CloudFront.
- **Resolved from section 5:** CDK **does** add both Lambda permissions itself
  (`lambda:InvokeFunctionUrl` and `lambda:InvokeFunction` with
  `InvokedViaFunctionUrl`), each limited to `cloudfront.amazonaws.com` and this
  distribution's ARN. It **does** write the bucket statement: `s3:GetObject` on
  `bucket/*` only, for `cloudfront.amazonaws.com`, conditioned on this
  distribution's ARN. Both are asserted.
- **The three policy ids** in the template match the CDK constants, and the
  origin request policy id also matches the one printed in the AWS docs.
- **Finding:** the bucket allows `GetObject` but not listing. For a missing key S3
  therefore probably answers 403 rather than 404 **[inference; first-deploy check
  6 in section 8]**. How long CloudFront may cache that 403 is corrected in
  section 14.
- **Still open, now on the first-deploy checklist (section 8, item 3):** the
  CSRF/host mismatch. Nothing in this template can show it; only a real click
  through CloudFront can. The app-side origin allowlist is still a later step.
- **Not yet (resolved in step 3e):** the asset upload.

## 14. Step 3e results (asset upload; for review)

**What was added.** `BucketDeployment` uploads `.output/public/assets` to the
bucket under the key prefix `assets`, with `prune: false`, `retainOnDelete:
false` (learning stack), the cache header `public, max-age=31536000, immutable`,
no CloudFront invalidation, and a managed log group for its helper. The server
function now **depends on** the upload. `bin/app.ts` also runs
`checkPublicBuild` and refuses to synthesize unless every built file sits under
`assets/` with a content hash in its name (the condition that makes "immutable"
safe); that check has its own unit tests.

**Prefix check against the real build [local].** I rendered `/`, `/sites` (plain,
filtered, with dates), two detail pages and a 404 through the built Lambda
handler and collected every `/assets/...` URL in the HTML: 31 distinct URLs.
`.output/public` holds exactly 31 files, all under `assets/`, and every URL
matches one. So path `/assets/x` maps to key `assets/x`, which is what the
upload writes. The `/assets/*` behavior and the `assets` prefix are asserted to
agree in a test. This check is a one-off script; the permanent guards are the
build check and that test.

**The ordering dependency, as synthesized.** The server function resource now
lists the upload (`Custom::CDKBucketDeployment`) in `DependsOn`.

- _Does:_ during a stack update CloudFormation finishes the upload, which runs
  `aws s3 sync` inside the helper and succeeds only when it completes, **before**
  it updates the function's code. Without it, independent resources update in
  parallel. If the upload fails, the update rolls back and the new server code is
  never installed (fails closed).
- _Does not:_
  - Keep old files for you: that is `prune: false`.
  - Coordinate anything at runtime. It only orders one stack update.
  - Stop a CloudFront edge from holding a cached **error** for a file name that
    someone requested before it was uploaded (below). New names are not requested
    before the new HTML exists, but a guessed URL could be.
  - Make server-function ids line up between an old open tab and the new server
    (unverified, section 6).
  - Help when the upload content is unchanged (nothing to wait for), or undo files
    already uploaded when a later step fails and rolls back (harmless extras).
  - Prove the files are _correct_, only that the sync finished. S3 reads are
    consistent after a write **[general S3 knowledge; unverified here]**.

**Correction: error caching for the S3 behavior.** You were right that CloudFront
documents a default. What the pages say [docs]:

- Error Caching Minimum TTL defaults to **10 seconds**. A **404** with no
  `Cache-Control` is cached for that long.
- For **403** the table says it is cached only if the origin sends `max-age` or
  `s-maxage`, but another sentence says that with no headers errors are cached
  for the minimum TTL. The two statements are in tension. I cannot tell from the
  docs which wins for a header-less 403, so **plan for up to 10 seconds**.
- Cache policy TTLs (CachingOptimized) are not stated to change this. Only
  CachingDisabled (our Lambda behavior) stops error caching entirely.
- A cached error is not removed by uploading the file; it ends at its TTL, or you
  invalidate that URL.
- S3 returns 403 for a missing key without `s3:ListBucket` (ours); whether S3
  adds `Cache-Control` to that error is not stated.
- **Effect on us:** only a request for a name before it exists can be cached
  (about 10 s at most, if at all). Normal updates are protected by the ordering
  above. First-deploy check 6 measures it. An optional fix, not applied, is a
  distribution-wide custom error response that only sets the TTL to 0; that
  conflicts with the earlier "no custom error responses" rule, so it is your
  decision (section 10, item 7).

**Resources added (6, total 20).** `DeployAssetsCustomResource` (the upload),
its helper Lambda (Python 3.13, 1024 MB, 900 s limit, runs only on deploy and
destroy), its IAM role and policy, an AWS CLI Lambda layer, and
`AssetsDeploymentLogs` (managed log group). The helper's write access is limited
to our bucket (tested); it can also delete objects there, which it needs for
`retainOnDelete: false`.

**Teardown and cost implications** (nothing priced; nothing created):

- Destroy order follows the dependencies: server function, then the upload
  resource (which deletes the uploaded files), then the helper, then its log
  group, then the bucket (emptied by auto-delete). The upload helper's log group is
  now **managed**, so it is **not** a leftover. The auto-delete helper's is still
  possibly one (test `manages the log group of every function except the
auto-delete helper` pins that single exception).
- Synth stages **three new file assets**: the static files (2.7 MB zip), the
  upload helper's code and a **21 MB AWS CLI layer**. A deploy uploads them to
  the **bootstrap** bucket, which survives `cdk destroy`; add them to the
  "old uploaded assets in the staging bucket" row. Their storage cost is not
  priced here.
- `prune: false` means the site bucket grows by roughly the size of changed files
  (up to about 2 MB) per deploy. No expiry yet (section 10, item 4).
- The helper Lambda is invoked on deploy and destroy only; its cost is not priced
  here.

**Not verified until a real deploy:** the `Content-Type` of uploaded `.js`,
`.css` and `.webp` files (the upload tool guesses from the extension; we did not
set it), that the `Cache-Control` metadata lands on the objects, and the missing
asset behavior above. Add to the section 8 checklist (items 8 and 9).

**Decision 7 for section 10:** apply a TTL-0 custom error response for 403/404, or
keep "no custom error responses" and accept up to about 10 seconds of negative
caching for guessed URLs?

## 15. Step 3f results (guardrails and final resource list; for review)

- **Resource inventory test:** the template must contain exactly 20 resources of
  13 types, with named counts. Adding, removing or duplicating one fails the
  test on purpose; the list and the teardown table in
  `docs/deployment-plan.md` are updated together.
- **Other guardrails (tested):** no network, database, container, queue, key,
  secret, firewall or DNS resources; only the two intended runtimes (Node 24 and
  Python 3.13); every IAM policy avoids `Resource: "*"` and whole-service actions;
  every role is assumed only by Lambda and has one managed policy; no
  secret-looking environment variables (the upload helper's one variable names a
  certificate file); nothing retained or snapshotted; no hard-coded region or
  account; exactly one output (`SiteUrl`) and no exports. Each guardrail was shown to fail when broken
  (a queue, a wildcard IAM statement, a wrong tag, a retained log group, an
  `API_KEY` variable, a region in a description, a missing or exported output).
- **Finding: the auto-delete helper's role and function carry no `project`
  tag.** A tag search after teardown would miss them if they remained. A test
  pins this as the only exception, and the teardown table says to search by name.
- **Output added after review:** the stack has one plain output, `SiteUrl`
  (`https://<distribution>.cloudfront.net`), printed at the end of `cdk deploy`.
  It has no `Export`, so no other stack can depend on it. The test asserts exactly
  one output, no export and the `https://` form. It is the address the first-deploy
  tests and the two-pass CSRF step need.
- **Error responses unchanged:** per your decision, no custom error responses;
  the missing-asset behavior is verified during the real deployment (section 8,
  items 6 and 9).
