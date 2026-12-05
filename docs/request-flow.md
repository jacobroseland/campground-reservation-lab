# How a request reaches Pinecrest Hollow on AWS (design, not built)

Documentation only. Nothing here is implemented, installed or deployed; there is
no AWS account. It describes the shape that L0 step 3 (the CDK app) would create.

Evidence labels: **[local]** I observed it on this Mac with the real build;
**[docs]** it comes from AWS documentation read for this document;
**[inference]** reasoned from the above, not observed; **[unverified]** unknown
until a real deploy.

## 1. The picture

```
 Browser
    |   https://<distribution>.cloudfront.net/...
    v
+---------------------------------------------------------------+
| CloudFront distribution  (one public address, HTTPS)          |
|                                                               |
|   Path pattern           Goes to            Caching           |
|   --------------------   ----------------   ----------------- |
|   /assets/*              S3 bucket          cache a long time |
|   everything else (*)    Lambda Function    never cache       |
|                          URL                                  |
+--------------+------------------------------+-----------------+
               |                              |
      signed by CloudFront (OAC)      signed by CloudFront (OAC)
               v                              v
      +----------------+            +--------------------------+
      | S3 bucket      |            | Lambda function          |
      | PRIVATE        |            | .output/server/index.mjs |
      | .output/public |            | pages, redirects, 404s,  |
      | (JS, CSS, WebP |            | /_serverFn/... calls     |
      |  /assets/...)  |            | (Function URL, AWS_IAM)  |
      +----------------+            +--------------------------+

 Anyone who skips CloudFront and calls the Lambda URL or the bucket directly
 is not signed, so AWS refuses them (section 6).
```

Why two origins: the Nitro Lambda build does not serve static files; the handler
answers `/assets/...` with a 404 [local]. The default Node build serves them with
`cache-control: public, max-age=31536000, immutable` [local]. On AWS, S3 does
that job, and CloudFront sits in front of both.

What is in `.output/public`: only an `assets/` folder [local]. That includes the
fingerprinted JS, CSS and the WebP images (for example
`fern-hollow-1200-DmvTFoPz.webp`). The hash in each name changes when the file
changes, which is what makes long caching safe.

## 2. Three requests, step by step

**A. First page load: `/sites?checkIn=2027-07-10&checkOut=2027-07-14&type=rv`**

1. The browser asks CloudFront for the page. It matches no `/assets/*` pattern,
   so it goes to the Lambda origin.
2. CloudFront signs the request and forwards it, **including the whole query
   string**, to the Function URL.
3. The Lambda handler renders the page on the server (the route's loader runs
   the same search code) and returns HTML [local: the handler returns 200 with
   the filtered list for the same URL].
4. The HTML references `/assets/...` files. The browser fetches those from
   CloudFront, which serves them from S3 (or from its own cache after the first
   fetch).

**B. Client-side navigation or search after the page has loaded**

Clicking a campsite card or submitting the date form does not reload the page.
The browser calls a server function [local, observed in the browser pane]:

```
GET /_serverFn/<64-hex id>?payload=<encoded {"data":{"slug":"fern-hollow"}}>
```

That is an ordinary GET on the same host. The path matches no `/assets/*`
pattern, so it goes to the Lambda origin like a page request, and the JSON
result comes back. Date searches carry their dates inside `payload`
(`checkIn`, `checkOut`); the URL in the address bar is updated separately by
the router.

**C. Pages the user can bookmark**

`/sites/fern-hollow?checkIn=...` is a full page request (type A). An unknown
slug is a real HTTP 404 from the Lambda [local]. CloudFront passes the 404
through, as long as no custom error page is configured (design decision for
step 3: do not configure one).

## 3. Dates and filters

- They live in the **URL query string** (`checkIn`, `checkOut`, `type`,
  `guests`, `hookups`) and, for client navigation, inside the server function's
  `payload` query parameter. Both are query strings, so both reach the Lambda if
  CloudFront forwards query strings to that origin.
- CloudFront's managed origin request policy **AllViewerExceptHostHeader**
  forwards all viewer query strings, all cookies and all headers except `Host`
  [docs]. It is documented as intended for Lambda function URL origins [docs].
  Design: use it for the Lambda behavior.
- Validation and canonicalization happen in the app, not at the edge. Blank
  parameters such as `?type=&guests=` get a 307 redirect to `/sites` [local]. The
  `Location` header is a **relative** path (`/sites`), so it does not depend on
  which host the Lambda thinks it has [local].
- Because the same URL can show different availability tomorrow, these pages
  must not be cached long (section 5).

## 4. Server-function GETs and one real risk found

The server-function endpoint has a built-in CSRF check [local, read in the built
code]. For each request it looks, in order, at `Sec-Fetch-Site`, then `Origin`,
then `Referer`, and compares them with the origin the **server** believes it has
(taken from the request URL). With nothing to compare it refuses.

I ran the built Lambda handler with CloudFront-like headers. The Lambda's own
host was a Function URL host; the "browser" was on a CloudFront host:

| Headers the handler received                                | Result |
| ----------------------------------------------------------- | ------ |
| none of the three                                           | 403    |
| `Sec-Fetch-Site: same-origin`                               | 200    |
| `Sec-Fetch-Site: cross-site`                                | 403    |
| `Referer` = CloudFront host only (Host = Function URL host) | 403    |
| `Origin` = CloudFront host only (Host = Function URL host)  | 403    |
| `Referer` + `Host` = CloudFront host (Host forwarded)       | 200    |

What it means [inference from those local results plus the docs]:

- A Function URL expects its **own** domain in `Host`, so CloudFront must not
  forward the viewer's `Host` [docs]. The server will therefore see a different
  origin from the browser's, and the `Referer`/`Origin` comparison will fail.
- The check passes only if the browser's **`Sec-Fetch-Site: same-origin`**
  header reaches the Lambda. Modern browsers send it on same-origin fetches.
  AllViewerExceptHostHeader forwards all viewer headers [docs], so it should
  arrive, but the docs I read do not name `Sec-Fetch-*` explicitly
  **[unverified]**. Older browsers that do not send it would get 403s on
  client-side navigation.
- If this fails after deploy, the symptom is: full page loads work, but clicking
  a card or submitting the date form on a JS-enabled browser errors. Fix options,
  to be chosen then: configure the app's CSRF check with an allowed-origins list
  (an app change), or set the check's origin from configuration. Not decided now.
- Options for handling a missing `Sec-Fetch-Site` without weakening the check
  are tested and compared in `docs/cdk-design.md` section 2.
- This must be the **first manual test after the first Lambda deploy**: load
  `/sites`, then click a card.

## 5. Caching

| Content                 | Who sets freshness                           | Plan                                                                                           |
| ----------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `/assets/*` from S3     | S3 object metadata, set at upload [design]   | Managed **CachingOptimized**; upload with `Cache-Control: public, max-age=31536000, immutable` |
| HTML pages (Lambda)     | the app sends **no** `Cache-Control` [local] | Managed **CachingDisabled** (all TTLs 0 [docs])                                                |
| `/_serverFn/*` (Lambda) | the app sends **no** `Cache-Control` [local] | Same behavior as pages: CachingDisabled                                                        |

Why not cache the pages: when the origin sends no `Cache-Control`, CloudFront
caches for the cache policy's default TTL [docs]. CachingOptimized's default is
24 hours [docs] and its cache key ignores query strings [docs]. Using it for
pages would make `/sites?checkIn=...` return one cached result to everyone, with
the wrong dates and filters, for a day. That is the main caching mistake to
avoid, so the pages get CachingDisabled.

Costs of that choice: every page view and every server-function call runs the
Lambda. For a playground that is fine; Lambda's always-free allowance is 1M
requests a month [docs], to be re-priced at the stage gate. A later option is a
short TTL with a cache key that includes the query strings; it is not needed now.

Assets: the S3 objects must carry the long `Cache-Control` themselves, because S3
does not add it [inference; the Node server adds it today, S3 will not].
Uploading with that metadata is a step 3 item. Deploying a new build uploads new
fingerprinted files; the old ones are not overwritten, so there is no cache
invalidation to manage for assets. The HTML always asks the Lambda, so it always
points at the newest fingerprints.

## 6. Direct access to the Lambda URL (and to the bucket)

- A Function URL has a public address of its own. Left with `AuthType: NONE`,
  anyone could call it and skip CloudFront. So the design uses
  **`AuthType: AWS_IAM`**, which OAC requires anyway [docs].
- With `AWS_IAM`, a request must be signed (SigV4) by an identity allowed to
  invoke the function. CloudFront's origin access control (OAC) signs each
  origin request for you [docs]. The function's resource policy allows only
  `cloudfront.amazonaws.com`, restricted to **this distribution's ARN**, for
  `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction` [docs, the AWS CLI
  example on the OAC page]. CDK would generate this when the origin is wired up.
- A browser or `curl` hitting the Function URL directly sends no signature, so
  Lambda refuses it before the app code runs. The exact response text and code
  are **[unverified]** until a deploy (I expect a 403).
- The URL itself is not a secret. What protects the function is the signature
  requirement and the resource policy. Do not rely on hiding the URL.
- Do not enable the "don't override viewer `Authorization` header" setting: the
  app does not use `Authorization` and the default "always sign" is what we want
  [docs].
- The S3 bucket follows the same idea: block all public access; its bucket
  policy allows reads only from this distribution through OAC [design].
- `Host`: OAC with Function URLs works by CloudFront replacing `Host` with the
  origin's domain [docs]. The consequence for the app is in section 4; the
  consequence for later features is that code which builds absolute URLs
  (canonical tags, sitemap, social cards) must use a configured site URL and
  must not read the request's host, which on Lambda is the Function URL host.

## 7. Limits and things that will bite later

- **POST and PUT (booking forms):** with `AWS_IAM` and OAC, the client must send
  the SHA-256 of the body in `x-amz-content-sha256`, and Lambda does not accept
  unsigned payloads [docs]. The app is GET-only today [local: the date form is a
  GET form, server functions are GET]. A booking flow will need a plan (client
  hashing, or a different front door such as an ALB or API Gateway). This is a
  reason booking should be designed together with the AWS design.
- **Streaming:** the build is non-streaming (`awsLambda.streaming: false`)
  [local, in `nitro.json`]. Responses are buffered, which is fine for pages of
  about 10 to 15 KB [local]. Lambda's response size limit for buffered
  responses and any CloudFront limit on URL length for large `payload` values
  are **[unverified]** here; our payloads are a few hundred bytes.
- **Cold starts and memory:** the handler imports in about 17 ms locally
  [local]; real cold starts on Lambda are **[unverified]**.
- **Missing asset URLs** go to S3, not the Lambda. What a private bucket returns
  for a missing key (it can be a 403 rather than a 404) is general AWS behavior
  I have not checked here **[unverified]**.
- Headers I assumed stay unchanged: CloudFront also adds its own headers (for
  example viewer country and protocol) with this origin request policy [docs];
  the app ignores them.

## 8. What step 3 must do because of this document

1. Two behaviors: `/assets/*` to S3, default to the Lambda Function URL.
2. Lambda behavior: CachingDisabled, AllViewerExceptHostHeader, `AWS_IAM` +
   OAC, no custom error pages.
3. S3: private, OAC, assets uploaded with the long `Cache-Control`.
4. Assertions in the CDK tests for each of the above (the template can prove
   the configuration, not the runtime behavior).
5. A written manual test list for the first deploy: page loads, assets load and
   are cached, direct Lambda URL is refused, **client-side navigation returns
   200 (section 4)**, unknown slug returns 404.
