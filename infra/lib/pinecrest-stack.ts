import { join } from 'node:path'
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  Tags,
  type StackProps,
} from 'aws-cdk-lib'
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  OriginRequestPolicy,
  PriceClass,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront'
import {
  FunctionUrlOrigin,
  S3BucketOrigin,
} from 'aws-cdk-lib/aws-cloudfront-origins'
import {
  Architecture,
  Code,
  Function as LambdaFunction,
  FunctionUrlAuthType,
  InvokeMode,
  Runtime,
} from 'aws-cdk-lib/aws-lambda'
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs'
import {
  BucketDeployment,
  CacheControl,
  Source,
} from 'aws-cdk-lib/aws-s3-deployment'
import {
  BlockPublicAccess,
  Bucket,
  BucketEncryption,
  ObjectOwnership,
} from 'aws-cdk-lib/aws-s3'
import type { Construct } from 'constructs'

export interface PinecrestStackProps extends StackProps {
  /** Folder holding the Lambda build (`.output/server`, built with
      `npm run build:lambda`). Tests pass a tiny fixture instead. */
  serverCodePath: string
  /** The static build (`.output/public`). Only its `assets/` folder is uploaded. */
  publicAssetsPath: string
}

/**
 * Pinecrest Hollow's infrastructure. Resources are added one reviewed step at a
 * time; see docs/cdk-design.md. Step 3b: the private bucket for static files.
 * Step 3c: the server function, its log group and its signed URL.
 * Step 3d: the CloudFront distribution in front of both.
 * Step 3e: uploading the static files, before the new server code goes live.
 */
export class PinecrestStack extends Stack {
  /** Holds the built static files (`.output/public`). Never public. */
  readonly assetsBucket: Bucket
  /** Renders pages and answers server-function calls. */
  readonly serverFunction: LambdaFunction
  /** The function's address. Only signed requests are accepted. */
  readonly serverUrl: ReturnType<LambdaFunction['addFunctionUrl']>
  /** The public front door: one address that sends each request to S3 or Lambda. */
  readonly distribution: Distribution

  constructor(scope: Construct, id: string, props: PinecrestStackProps) {
    super(scope, id, props)

    // Lets us find every resource of this project in the console, and spot
    // leftovers after a teardown (docs/deployment-plan.md, master checklist).
    Tags.of(this).add('project', 'pinecrest-hollow')

    this.assetsBucket = new Bucket(this, 'AssetsBucket', {
      // No bucket name: S3 names are global, so CDK generates a unique one.

      // Private: all four public-access switches on, and no ACLs at all (the
      // bucket owner owns every object). CloudFront reads through its own
      // permission, added in step 3d.
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      objectOwnership: ObjectOwnership.BUCKET_OWNER_ENFORCED,
      // Refuse any request that is not HTTPS.
      enforceSSL: true,
      // Encrypted at rest with keys S3 manages (no KMS key to pay for or clean up).
      encryption: BucketEncryption.S3_MANAGED,
      // Off: old versions would keep a "deleted" bucket from emptying.
      versioned: false,

      // SUITABLE ONLY FOR THIS DISPOSABLE LEARNING STACK. `cdk destroy` removes
      // the bucket and every file in it, with no way back. CDK keeps buckets by
      // default, and a bucket with files cannot be deleted, so both settings
      // are needed (the second adds a helper function, role and custom
      // resource; its own log group may outlive the stack, see the teardown
      // checklist in docs/deployment-plan.md). Anything holding data we care
      // about would use RemovalPolicy.RETAIN instead.
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    })

    // Managed here, not left for Lambda to create on first run: a group Lambda
    // creates itself is not part of the stack, so `cdk destroy` would leave it
    // (and its stored logs) behind, billing for storage.
    const serverLogs = new LogGroup(this, 'ServerLogs', {
      retention: RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    })

    this.serverFunction = new LambdaFunction(this, 'ServerFunction', {
      description:
        'Pinecrest Hollow server: pages, redirects and server functions',
      // The Nitro build (`aws_lambda` preset) exports `handler` from index.mjs.
      code: Code.fromAsset(props.serverCodePath),
      handler: 'index.handler',
      runtime: Runtime.NODEJS_24_X,
      // Arm64 is usually cheaper per millisecond. This bundle is pure
      // JavaScript (no compiled `.node` files), so it runs on either.
      architecture: Architecture.ARM_64,
      // More memory also means more CPU. 512 MB is a starting guess to be
      // measured after a real deploy, not a tuned value.
      memorySize: 512,
      // Generous for a cold start, far below the 15-minute maximum.
      timeout: Duration.seconds(10),
      logGroup: serverLogs,
    })

    // The function's own web address. AWS_IAM means every request must carry an
    // AWS signature from someone allowed to call it; unsigned requests are
    // refused before our code runs. (The permission for CloudFront to sign is
    // added in step 3d. Until then nobody is allowed, which is the safe state.)
    this.serverUrl = this.serverFunction.addFunctionUrl({
      authType: FunctionUrlAuthType.AWS_IAM,
      // Nitro's non-streaming build (`awsLambda.streaming: false`) returns the
      // whole response at once.
      invokeMode: InvokeMode.BUFFERED,
    })

    // Both origins are "signed": CloudFront proves who it is to S3 and to
    // Lambda with an AWS signature (origin access control), and each one allows
    // only this distribution. Neither the bucket nor the function URL is
    // reachable any other way.
    const serverOrigin = FunctionUrlOrigin.withOriginAccessControl(
      this.serverUrl,
    )
    const assetsOrigin = S3BucketOrigin.withOriginAccessControl(
      this.assetsBucket,
    )

    this.distribution = new Distribution(this, 'Distribution', {
      comment: 'Pinecrest Hollow (learning stack)',
      // Everything that is not a static file: pages, redirects, 404s and
      // `/_serverFn/...` calls. Never cached, because a page depends on its
      // query string (dates, filters) and on data that changes. Query strings,
      // cookies and headers (but not Host: a function URL needs its own) are
      // passed through. Without custom error responses (see docs/cdk-design.md
      // section 4) the app's real 404s reach the browser unchanged.
      defaultBehavior: {
        origin: serverOrigin,
        cachePolicy: CachePolicy.CACHING_DISABLED,
        originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        // The app only reads today. Blocking other methods at the edge also
        // avoids the signed-POST limit in docs/request-flow.md section 7.
        allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
      },
      additionalBehaviors: {
        // Fingerprinted JS, CSS and images from the private bucket. Cached for a
        // long time: a changed file gets a new name.
        '/assets/*': {
          origin: assetsOrigin,
          cachePolicy: CachePolicy.CACHING_OPTIMIZED,
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
          compress: true,
        },
      },
      // The cheapest set of edge locations (North America and Europe): fine
      // for a playground, and a choice to revisit rather than a tuned value.
      priceClass: PriceClass.PRICE_CLASS_100,
    })

    // Uploads `.output/public/assets` to the bucket under the key prefix
    // `assets/`, so the file the page asks for at `/assets/x.js` is the object
    // `assets/x.js` (CloudFront passes the path through as the key).
    const assetsLogs = new LogGroup(this, 'AssetsDeploymentLogs', {
      retention: RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    })
    const assetsDeployment = new BucketDeployment(this, 'DeployAssets', {
      sources: [Source.asset(join(props.publicAssetsPath, 'assets'))],
      destinationBucket: this.assetsBucket,
      // Same prefix as the path pattern above, and it limits what this
      // deployment can ever touch to that one folder.
      destinationKeyPrefix: 'assets',
      // KEEP files from earlier builds. A browser with an old page open, or a
      // cached copy of one, may still ask for last week's file names; deleting
      // them would break those pages. (docs/cdk-design.md section 6)
      prune: false,
      // Learning stack: `cdk destroy` removes the uploaded files too. (Without
      // this CDK would keep them, and the bucket could not be deleted.)
      retainOnDelete: false,
      // Safe only because every file is fingerprinted (lib/check-build.ts): a
      // changed file always has a new name, so a cached copy is never stale.
      cacheControl: [
        CacheControl.setPublic(),
        CacheControl.maxAge(Duration.days(365)),
        CacheControl.immutable(),
      ],
      // No `distribution` on purpose: that would ask CloudFront to drop cached
      // copies after every deploy, which fingerprinted names make unnecessary.
      // The helper's own log group is ours, so it goes away with the stack.
      logGroup: assetsLogs,
    })

    // Order of updates: upload the files first, THEN change the server code. A
    // new page can only be served once the files it names exist in S3.
    // (CloudFormation otherwise updates independent resources in parallel.)
    this.serverFunction.node.addDependency(assetsDeployment)

    // Printed at the end of `cdk deploy` and shown in the CloudFormation console,
    // so we never have to hunt for the generated address. A plain output, not an
    // export: nothing else imports it, and exports make stacks harder to delete.
    new CfnOutput(this, 'SiteUrl', {
      description: 'Address of the site (CloudFront)',
      value: `https://${this.distribution.distributionDomainName}`,
    })
  }
}
