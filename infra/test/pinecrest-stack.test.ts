import { resolve } from 'node:path'
import { App, Token } from 'aws-cdk-lib'
import { Match, Template } from 'aws-cdk-lib/assertions'
import { CachePolicy, OriginRequestPolicy } from 'aws-cdk-lib/aws-cloudfront'
import { describe, expect, it } from 'vitest'
import { PinecrestStack } from '../lib/pinecrest-stack.ts'

const fixture = resolve(import.meta.dirname, 'fixtures/server')
const publicFixture = resolve(import.meta.dirname, 'fixtures/public')

function synthesize() {
  const stack = new PinecrestStack(new App(), 'TestStack', {
    serverCodePath: fixture,
    publicAssetsPath: publicFixture,
  })
  return { stack, template: Template.fromStack(stack) }
}

type Statement = {
  Effect: string
  Principal?: unknown
  Action?: unknown
  Condition?: unknown
}

/** Every statement of every bucket policy in the template. */
function bucketPolicyStatements(template: Template): Statement[] {
  return Object.values(template.findResources('AWS::S3::BucketPolicy')).flatMap(
    (policy) => policy.Properties.PolicyDocument.Statement as Statement[],
  )
}

/** The distribution's logical id in the template. */
function distributionLogicalId(template: Template): string {
  const ids = Object.keys(
    template.findResources('AWS::CloudFront::Distribution'),
  )
  expect(ids).toHaveLength(1)
  return ids[0]
}

/** How CloudFormation writes "the ARN of this distribution". */
function distributionArn(distributionId: string) {
  return {
    'Fn::Join': [
      '',
      [
        'arn:',
        { Ref: 'AWS::Partition' },
        ':cloudfront::',
        { Ref: 'AWS::AccountId' },
        ':distribution/',
        { Ref: distributionId },
      ],
    ],
  }
}

type Behavior = {
  PathPattern?: string
  TargetOriginId: string
  CachePolicyId: string
  OriginRequestPolicyId?: string
  ViewerProtocolPolicy: string
  AllowedMethods: string[]
}

function distributionConfig(template: Template) {
  const [distribution] = Object.values(
    template.findResources('AWS::CloudFront::Distribution'),
  )
  return distribution.Properties.DistributionConfig as {
    DefaultCacheBehavior: Behavior
    CacheBehaviors: Behavior[]
    Origins: { Id: string; OriginAccessControlId: unknown }[]
    CustomErrorResponses?: unknown
  }
}

describe('PinecrestStack: account neutrality', () => {
  it('is account- and region-neutral', () => {
    // Without `env`, CDK keeps the account and region as unresolved tokens.
    // Resolving them needs an account, which is exactly what we avoid.
    const { stack } = synthesize()
    expect(Token.isUnresolved(stack.account)).toBe(true)
    expect(Token.isUnresolved(stack.region)).toBe(true)
  })

  it('contains no 12-digit account id', () => {
    const { template } = synthesize()
    expect(JSON.stringify(template.toJSON())).not.toMatch(/\b\d{12}\b/)
  })
})

describe('PinecrestStack: assets bucket is private', () => {
  it('creates exactly one bucket', () => {
    const { template } = synthesize()
    template.resourceCountIs('AWS::S3::Bucket', 1)
  })

  it('blocks all four kinds of public access', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    })
  })

  it('turns ACLs off: the bucket owner owns every object', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::S3::Bucket', {
      OwnershipControls: {
        Rules: [{ ObjectOwnership: 'BucketOwnerEnforced' }],
      },
    })
  })

  it('encrypts at rest with S3-managed keys (no KMS key to clean up)', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [
          { ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } },
        ],
      },
    })
    template.resourceCountIs('AWS::KMS::Key', 0)
  })

  it('does not enable versioning', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::S3::Bucket', {
      VersioningConfiguration: Match.absent(),
    })
  })

  it('refuses requests that are not HTTPS', () => {
    const { template } = synthesize()
    const denies = bucketPolicyStatements(template).filter(
      (s) => s.Effect === 'Deny',
    )
    expect(denies).toHaveLength(1)
    expect(denies[0]).toMatchObject({
      Principal: { AWS: '*' },
      Action: 's3:*',
      Condition: { Bool: { 'aws:SecureTransport': 'false' } },
    })
  })

  it('never allows a wildcard principal', () => {
    // The only Allow statement is for the auto-delete helper's role (below).
    // CloudFront's read permission arrives in step 3d and gets its own test.
    const { template } = synthesize()
    const allows = bucketPolicyStatements(template).filter(
      (s) => s.Effect === 'Allow',
    )
    for (const statement of allows) {
      expect(JSON.stringify(statement.Principal)).not.toContain('"*"')
    }
  })

  it('allows exactly two principals: the auto-delete helper and CloudFront', () => {
    const { template } = synthesize()
    const allows = bucketPolicyStatements(template).filter(
      (s) => s.Effect === 'Allow',
    )
    expect(allows).toHaveLength(2)
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Allow',
            Principal: {
              AWS: {
                'Fn::GetAtt': [
                  Match.stringLikeRegexp(
                    '^CustomS3AutoDeleteObjectsCustomResourceProviderRole',
                  ),
                  'Arn',
                ],
              },
            },
          }),
        ]),
      },
    })
  })

  it('lets CloudFront read files, from this distribution only', () => {
    const { template } = synthesize()
    const distributionId = distributionLogicalId(template)
    const cloudFrontAllows = bucketPolicyStatements(template).filter(
      (s) =>
        JSON.stringify(s.Principal) ===
        '{"Service":"cloudfront.amazonaws.com"}',
    )
    expect(cloudFrontAllows).toHaveLength(1)
    const [statement] = cloudFrontAllows
    // Read one object at a time: no listing, no writes, no deletes.
    expect(statement.Effect).toBe('Allow')
    expect(statement.Action).toBe('s3:GetObject')
    // Limited to requests made on behalf of OUR distribution.
    expect(statement.Condition).toEqual({
      StringEquals: { 'AWS:SourceArn': distributionArn(distributionId) },
    })
    // Objects only (".../*"), never the bucket itself.
    expect(JSON.stringify(statement)).toContain('"/*"')
  })
})

/** Matches our server function and not the auto-delete helper function. */
const ourFunction = {
  Description: Match.stringLikeRegexp('^Pinecrest Hollow server'),
}

/** Our server function's logical id in the template. */
function serverFunctionLogicalId(template: Template): string {
  const matches = Object.keys(
    template.findResources('AWS::Lambda::Function', {
      Properties: ourFunction,
    }),
  )
  expect(matches).toHaveLength(1)
  return matches[0]
}

describe('PinecrestStack: server function', () => {
  it('runs the Nitro handler on the intended runtime and size', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::Lambda::Function', {
      ...ourFunction,
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      Handler: 'index.handler',
      MemorySize: 512,
      Timeout: 10,
    })
  })

  it('has no VPC, so no network resources to pay for', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::Lambda::Function', {
      ...ourFunction,
      VpcConfig: Match.absent(),
    })
  })

  it('carries no environment variables (so no secrets)', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::Lambda::Function', {
      ...ourFunction,
      Environment: Match.absent(),
    })
  })

  it('writes logs to a stack-managed log group', () => {
    const { template } = synthesize()
    const logGroupIds = Object.keys(
      template.findResources('AWS::Logs::LogGroup'),
    )
    const [fn] = Object.values(
      template.findResources('AWS::Lambda::Function', {
        Properties: ourFunction,
      }),
    )
    expect(logGroupIds).toContain(fn.Properties.LoggingConfig.LogGroup.Ref)
  })

  it('manages the log group of every function except the auto-delete helper', () => {
    // A log group Lambda creates on its own is not part of the stack, so it can
    // outlive `cdk destroy`. Exactly one function is left that way: the bucket's
    // auto-delete helper, which has no log group setting. It stays on the
    // teardown checklist in docs/deployment-plan.md until a real teardown shows
    // what happens. A new unmanaged function must fail this test.
    const { template } = synthesize()
    const logGroupIds = Object.keys(
      template.findResources('AWS::Logs::LogGroup'),
    )
    const unmanaged = Object.entries(
      template.findResources('AWS::Lambda::Function'),
    )
      .filter(
        ([, fn]) =>
          !logGroupIds.includes(fn.Properties.LoggingConfig?.LogGroup?.Ref),
      )
      .map(([id]) => id)
    expect(unmanaged).toHaveLength(1)
    expect(unmanaged[0]).toMatch(
      /^CustomS3AutoDeleteObjectsCustomResourceProvider/,
    )
  })

  it('keeps every log group one week and deletes it on `cdk destroy`', () => {
    // Two groups: the server's and the upload helper's. None is left for
    // Lambda to create on its own, because those would outlive the stack.
    const { template } = synthesize()
    const groups = Object.values(template.findResources('AWS::Logs::LogGroup'))
    expect(groups).toHaveLength(2)
    for (const group of groups) {
      expect(group.Properties.RetentionInDays).toBe(7)
      expect(group.DeletionPolicy).toBe('Delete')
      expect(group.UpdateReplacePolicy).toBe('Delete')
    }
  })

  it('is assumed only by the Lambda service', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Effect: 'Allow',
            Principal: { Service: 'lambda.amazonaws.com' },
            Action: 'sts:AssumeRole',
          }),
        ],
      },
      ManagedPolicyArns: [
        Match.objectLike({
          'Fn::Join': Match.arrayWith([
            Match.arrayWith([
              Match.stringLikeRegexp('AWSLambdaBasicExecutionRole$'),
            ]),
          ]),
        }),
      ],
    })
  })

  it('gives the function role no extra permissions (it only renders pages)', () => {
    // The function reads nothing from S3: static files reach the browser through
    // CloudFront, not through this function. So no IAM policy may attach to its
    // role. (The upload helper has its own role and policy.)
    const { template } = synthesize()
    const [fn] = Object.values(
      template.findResources('AWS::Lambda::Function', {
        Properties: ourFunction,
      }),
    )
    const roleId = fn.Properties.Role['Fn::GetAtt'][0]
    for (const policy of Object.values(
      template.findResources('AWS::IAM::Policy'),
    )) {
      expect(JSON.stringify(policy.Properties.Roles)).not.toContain(roleId)
    }
  })
})

describe('PinecrestStack: signed function URL', () => {
  it('creates one URL that requires an AWS signature', () => {
    const { template } = synthesize()
    template.resourceCountIs('AWS::Lambda::Url', 1)
    template.hasResourceProperties('AWS::Lambda::Url', {
      AuthType: 'AWS_IAM',
      InvokeMode: 'BUFFERED',
      TargetFunctionArn: {
        'Fn::GetAtt': [serverFunctionLogicalId(template), 'Arn'],
      },
    })
  })

  it('has no public URL anywhere', () => {
    const { template } = synthesize()
    const urls = Object.values(template.findResources('AWS::Lambda::Url'))
    expect(urls.map((url) => url.Properties.AuthType)).toEqual(['AWS_IAM'])
    expect(JSON.stringify(template.toJSON())).not.toContain('"NONE"')
  })

  it('lets only our CloudFront distribution call the function', () => {
    const { template } = synthesize()
    const distributionId = distributionLogicalId(template)
    const permissions = Object.values(
      template.findResources('AWS::Lambda::Permission'),
    ).map((resource) => resource.Properties)

    // CDK writes two statements: one for the URL, one for the function itself
    // when called through the URL.
    expect(permissions.map((p) => p.Action).sort()).toEqual([
      'lambda:InvokeFunction',
      'lambda:InvokeFunctionUrl',
    ])
    for (const permission of permissions) {
      expect(permission.Principal).toBe('cloudfront.amazonaws.com')
      expect(permission.SourceArn).toEqual(distributionArn(distributionId))
      // Never a wildcard, never another account.
      expect(JSON.stringify(permission)).not.toContain('"*"')
    }
  })
})

describe('PinecrestStack: signed origins (origin access control)', () => {
  it('creates one signing identity for Lambda and one for S3', () => {
    const { template } = synthesize()
    template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 2)
    for (const type of ['lambda', 's3']) {
      template.hasResourceProperties('AWS::CloudFront::OriginAccessControl', {
        OriginAccessControlConfig: {
          OriginAccessControlOriginType: type,
          SigningBehavior: 'always',
          SigningProtocol: 'sigv4',
        },
      })
    }
  })

  it('attaches a signing identity to every origin', () => {
    const { template } = synthesize()
    const { Origins } = distributionConfig(template)
    expect(Origins).toHaveLength(2)
    for (const origin of Origins) {
      expect(origin.OriginAccessControlId).toMatchObject({
        'Fn::GetAtt': [expect.stringContaining('OriginAccessControl'), 'Id'],
      })
    }
  })

  it('does not use the legacy origin access identity', () => {
    const { template } = synthesize()
    template.resourceCountIs(
      'AWS::CloudFront::CloudFrontOriginAccessIdentity',
      0,
    )
  })
})

describe('PinecrestStack: routing and caching', () => {
  const CACHING_DISABLED = CachePolicy.CACHING_DISABLED.cachePolicyId
  const CACHING_OPTIMIZED = CachePolicy.CACHING_OPTIMIZED.cachePolicyId
  // Printed in the AWS documentation (managed origin request policies), so this
  // is a second source besides the CDK constant.
  const ALL_VIEWER_EXCEPT_HOST = 'b689b0a8-53d0-40ab-baf2-68738e2966ac'

  it('never caches pages and server functions (the default behavior)', () => {
    const { template } = synthesize()
    const { DefaultCacheBehavior } = distributionConfig(template)
    expect(DefaultCacheBehavior.CachePolicyId).toBe(CACHING_DISABLED)
  })

  it('passes query strings and headers (not Host) to the Lambda', () => {
    const { template } = synthesize()
    const { DefaultCacheBehavior } = distributionConfig(template)
    expect(DefaultCacheBehavior.OriginRequestPolicyId).toBe(
      OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER.originRequestPolicyId,
    )
    expect(DefaultCacheBehavior.OriginRequestPolicyId).toBe(
      ALL_VIEWER_EXCEPT_HOST,
    )
  })

  it('caches only /assets/*, with the long-lived policy', () => {
    const { template } = synthesize()
    const { CacheBehaviors } = distributionConfig(template)
    expect(CacheBehaviors).toHaveLength(1)
    expect(CacheBehaviors[0].PathPattern).toBe('/assets/*')
    expect(CacheBehaviors[0].CachePolicyId).toBe(CACHING_OPTIMIZED)
    // Nothing extra (cookies, headers, query strings) is sent to S3.
    expect(CacheBehaviors[0].OriginRequestPolicyId).toBeUndefined()
  })

  it('uses HTTPS only and allows only GET and HEAD, on both behaviors', () => {
    const { template } = synthesize()
    const config = distributionConfig(template)
    for (const behavior of [
      config.DefaultCacheBehavior,
      ...config.CacheBehaviors,
    ]) {
      expect(behavior.ViewerProtocolPolicy).toBe('redirect-to-https')
      expect([...behavior.AllowedMethods].sort()).toEqual(['GET', 'HEAD'])
    }
  })

  it('has no custom error responses, so real 404s reach the browser', () => {
    const { template } = synthesize()
    expect(distributionConfig(template).CustomErrorResponses).toBeUndefined()
  })

  it('sends /assets/* to the bucket and everything else to the function', () => {
    // A model of CloudFront's rule (the most specific matching path pattern
    // wins, otherwise the default behavior) applied to this template. It shows
    // the intended routing; it does not run CloudFront itself.
    const { template } = synthesize()
    const config = distributionConfig(template)
    const originNamed = (id: string) =>
      JSON.stringify(config.Origins.find((origin) => origin.Id === id))

    const route = (path: string) => {
      const match = config.CacheBehaviors.find(
        (behavior) =>
          behavior.PathPattern?.endsWith('*') &&
          path.startsWith(behavior.PathPattern.slice(0, -1)),
      )
      return originNamed((match ?? config.DefaultCacheBehavior).TargetOriginId)
    }
    const toLambda = (path: string) =>
      expect(route(path), path).toContain('ServerFunctionFunctionUrl')
    const toBucket = (path: string) =>
      expect(route(path), path).toContain('AssetsBucket')

    toLambda('/')
    toLambda('/sites')
    toLambda('/sites/fern-hollow')
    toLambda('/_serverFn/a0236ff3')
    toBucket('/assets/fern-hollow-1200-DmvTFoPz.webp')
    toBucket('/assets/DateRangeForm-BpTD73-x.js')
    toLambda('/assets') // no trailing slash: not a static file
  })

  it('is the only distribution, with no web firewall or access logging', () => {
    const { template } = synthesize()
    template.resourceCountIs('AWS::CloudFront::Distribution', 1)
    template.resourceCountIs('AWS::WAFv2::WebACL', 0)
    expect(
      distributionConfig(template).Origins.map((origin) => origin.Id),
    ).toHaveLength(2)
  })
})

function deploymentLogicalId(template: Template): string {
  const ids = Object.keys(template.findResources('Custom::CDKBucketDeployment'))
  expect(ids).toHaveLength(1)
  return ids[0]
}

describe('PinecrestStack: asset upload', () => {
  it('uploads under the prefix that /assets/* requests ask for', () => {
    const { template } = synthesize()
    const [deployment] = Object.values(
      template.findResources('Custom::CDKBucketDeployment'),
    )
    const prefix = deployment.Properties.DestinationBucketKeyPrefix
    // CloudFront passes the path through as the S3 key: `/assets/x.js` asks for
    // the key `assets/x.js`. So the upload prefix plus "/*" must equal the
    // path pattern of the behavior that reads the bucket.
    const { CacheBehaviors } = distributionConfig(template)
    expect(CacheBehaviors.map((b) => b.PathPattern)).toEqual([`/${prefix}/*`])
  })

  it('uploads into our bucket, and keeps files from earlier builds', () => {
    const { template } = synthesize()
    template.hasResourceProperties('Custom::CDKBucketDeployment', {
      DestinationBucketName: {
        Ref: Object.keys(template.findResources('AWS::S3::Bucket'))[0],
      },
      Prune: false,
    })
  })

  it('removes the uploaded files with the stack (learning stack only)', () => {
    const { template } = synthesize()
    template.hasResourceProperties('Custom::CDKBucketDeployment', {
      RetainOnDelete: false,
    })
  })

  it('marks every file as cacheable for a year and immutable', () => {
    const { template } = synthesize()
    template.hasResourceProperties('Custom::CDKBucketDeployment', {
      SystemMetadata: {
        'cache-control': 'public, max-age=31536000, immutable',
      },
    })
  })

  it('does not ask CloudFront to drop cached copies after a deploy', () => {
    // Fingerprinted names make that unnecessary.
    const { template } = synthesize()
    const [deployment] = Object.values(
      template.findResources('Custom::CDKBucketDeployment'),
    )
    expect(deployment.Properties.DistributionId).toBeUndefined()
    template.resourceCountIs('AWS::CloudFront::Invalidation', 0)
  })

  it('updates the server function only after the upload has finished', () => {
    const { template } = synthesize()
    const [fn] = Object.values(
      template.findResources('AWS::Lambda::Function', {
        Properties: ourFunction,
      }),
    )
    expect(fn.DependsOn).toContain(deploymentLogicalId(template))
  })

  it('has no dependency in the other direction (that would be a cycle)', () => {
    const { template } = synthesize()
    const [deployment] = Object.values(
      template.findResources('Custom::CDKBucketDeployment'),
    )
    expect(JSON.stringify(deployment.DependsOn ?? [])).not.toContain(
      serverFunctionLogicalId(template),
    )
  })

  it("limits the upload helper's write access to our bucket", () => {
    const { template } = synthesize()
    const writes = Object.values(template.findResources('AWS::IAM::Policy'))
      .flatMap(
        (policy) => policy.Properties.PolicyDocument.Statement as Statement[],
      )
      .filter((s) => JSON.stringify(s.Action).match(/PutObject|DeleteObject/))
    expect(writes).toHaveLength(1)
    // Only our bucket: not the CDK staging bucket it reads from, never "*".
    expect(JSON.stringify(writes[0])).toContain('AssetsBucket')
    expect(JSON.stringify(writes[0])).not.toContain('cdk-hnb659fds')
    expect(JSON.stringify(writes[0])).not.toMatch(/"Resource":"\*"/)
  })
})

describe('PinecrestStack: teardown and tags', () => {
  it('deletes the bucket and its files on `cdk destroy`', () => {
    const { template } = synthesize()
    template.hasResource('AWS::S3::Bucket', {
      DeletionPolicy: 'Delete',
      UpdateReplacePolicy: 'Delete',
    })
    template.resourceCountIs('Custom::S3AutoDeleteObjects', 1)
  })

  it('tags the bucket with the project, for leftover searches', () => {
    const { template } = synthesize()
    template.hasResourceProperties('AWS::S3::Bucket', {
      Tags: Match.arrayWith([{ Key: 'project', Value: 'pinecrest-hollow' }]),
    })
  })
})

describe('PinecrestStack: whole-stack guardrails', () => {
  /** Every resource in the template, with its logical id. */
  function resources(template: Template) {
    return Object.entries(template.toJSON().Resources) as [
      string,
      {
        Type: string
        Properties?: Record<string, unknown>
        DeletionPolicy?: string
        DependsOn?: unknown
      },
    ][]
  }

  // The complete list of what this stack may contain. Anything added, removed or
  // duplicated fails this test on purpose: update the list AND the teardown
  // table in docs/deployment-plan.md together. Counts are what the template had
  // at the end of step 3f.
  const EXPECTED_RESOURCES: Record<string, number> = {
    'AWS::CloudFront::Distribution': 1,
    'AWS::CloudFront::OriginAccessControl': 2, // one for Lambda, one for S3
    'AWS::IAM::Policy': 1, // the upload helper's permissions
    'AWS::IAM::Role': 3, // server function, upload helper, auto-delete helper
    'AWS::Lambda::Function': 3, // server, upload helper, auto-delete helper
    'AWS::Lambda::LayerVersion': 1, // AWS CLI, used by the upload helper
    'AWS::Lambda::Permission': 2, // CloudFront may call the function URL
    'AWS::Lambda::Url': 1,
    'AWS::Logs::LogGroup': 2, // server, upload helper
    'AWS::S3::Bucket': 1,
    'AWS::S3::BucketPolicy': 1,
    'Custom::CDKBucketDeployment': 1, // the asset upload
    'Custom::S3AutoDeleteObjects': 1, // empties the bucket on destroy
  }

  it('contains exactly the intended resources, nothing more', () => {
    const { template } = synthesize()
    const counts: Record<string, number> = {}
    for (const [, resource] of resources(template)) {
      counts[resource.Type] = (counts[resource.Type] ?? 0) + 1
    }
    expect(counts).toEqual(EXPECTED_RESOURCES)
  })

  it('has no network, database, container, queue, key or secret resources', () => {
    // Redundant with the list above on purpose: a failure here names the
    // category, which is what we most want to notice.
    const { template } = synthesize()
    const forbidden =
      /^AWS::(EC2|RDS|ECS|ElasticLoadBalancingV2|SecretsManager|KMS|DynamoDB|SQS|SNS|WAFv2|Route53|CertificateManager)::/
    expect(
      resources(template)
        .map(([, r]) => r.Type)
        .filter((type) => forbidden.test(type)),
    ).toEqual([])
  })

  it('uses only the two intended runtimes', () => {
    // Both must be checked as available in the chosen region at the stage gate.
    const { template } = synthesize()
    const runtimes = new Set(
      Object.values(template.findResources('AWS::Lambda::Function')).map(
        (fn) => fn.Properties.Runtime,
      ),
    )
    expect([...runtimes].sort()).toEqual(['nodejs24.x', 'python3.13'])
  })

  it('never grants "*" as a resource or a whole-service action in IAM policies', () => {
    const { template } = synthesize()
    for (const policy of Object.values(
      template.findResources('AWS::IAM::Policy'),
    )) {
      for (const statement of policy.Properties.PolicyDocument
        .Statement as Statement[] & { Resource?: unknown }[]) {
        const actions = [statement.Action].flat() as string[]
        expect(
          JSON.stringify((statement as { Resource?: unknown }).Resource),
        ).not.toBe('"*"')
        for (const action of actions) {
          expect(action).not.toBe('*')
          expect(action).not.toMatch(/^[a-z0-9-]+:\*$/)
        }
      }
    }
  })

  it('has roles that only the Lambda service can assume, with one managed policy', () => {
    const { template } = synthesize()
    const roles = Object.values(template.findResources('AWS::IAM::Role'))
    expect(roles).toHaveLength(3)
    for (const role of roles) {
      expect(
        role.Properties.AssumeRolePolicyDocument.Statement.map((s: Statement) =>
          JSON.stringify(s.Principal),
        ),
      ).toEqual(['{"Service":"lambda.amazonaws.com"}'])
      expect(role.Properties.ManagedPolicyArns).toHaveLength(1)
      expect(JSON.stringify(role.Properties.ManagedPolicyArns)).toContain(
        'AWSLambdaBasicExecutionRole',
      )
    }
  })

  it('has no secret-looking environment variables', () => {
    const { template } = synthesize()
    const names = Object.values(
      template.findResources('AWS::Lambda::Function'),
    ).flatMap((fn) => Object.keys(fn.Properties.Environment?.Variables ?? {}))
    // The upload helper sets one variable, naming a certificate bundle path.
    expect(names).toEqual(['AWS_CA_BUNDLE'])
    expect(names.filter((n) => /KEY|SECRET|TOKEN|PASSWORD/i.test(n))).toEqual(
      [],
    )
  })

  it('tags every taggable resource with the project, except two known helpers', () => {
    // After a teardown we search for leftovers by the tag `project`. CDK's
    // auto-delete helper (role and function) cannot be tagged this way, so a
    // tag search would miss them: they are on the teardown checklist by name.
    const { template } = synthesize()
    const taggable = [
      'AWS::S3::Bucket',
      'AWS::Logs::LogGroup',
      'AWS::IAM::Role',
      'AWS::Lambda::Function',
      'AWS::CloudFront::Distribution',
    ]
    const untagged = resources(template)
      .filter(([, r]) => taggable.includes(r.Type))
      .filter(
        ([, r]) =>
          !JSON.stringify(r.Properties?.Tags ?? []).includes(
            '"Key":"project","Value":"pinecrest-hollow"',
          ),
      )
      .map(([id]) => id)
      .sort()
    expect(untagged).toEqual([
      expect.stringMatching(
        /^CustomS3AutoDeleteObjectsCustomResourceProviderHandler/,
      ),
      expect.stringMatching(
        /^CustomS3AutoDeleteObjectsCustomResourceProviderRole/,
      ),
    ])
  })

  it('destroys everything with the stack: nothing is retained or snapshotted', () => {
    // Right for a disposable learning stack. Real data would need RETAIN.
    const { template } = synthesize()
    const text = JSON.stringify(template.toJSON())
    expect(text).not.toContain('"Retain"')
    expect(text).not.toContain('"RetainExceptOnCreate"')
    expect(text).not.toContain('"Snapshot"')
  })

  it('has no hard-coded region', () => {
    const { template } = synthesize()
    expect(JSON.stringify(template.toJSON())).not.toMatch(
      /\b(us|eu|ap|sa|ca|me|af)-[a-z]+-\d\b/,
    )
  })

  it('has exactly one output, the site address, and exports nothing', () => {
    // The CloudFront address is generated at deploy time, so this output is how
    // we learn it (it is also the origin the CSRF allow-list needs in the
    // two-pass first deploy, docs/cdk-design.md section 2). It is a plain
    // output: no `Export`, so no other stack can depend on it.
    const { template } = synthesize()
    const outputs = template.toJSON().Outputs as Record<
      string,
      { Value: unknown; Export?: unknown; Description?: string }
    >
    expect(Object.keys(outputs)).toEqual(['SiteUrl'])
    expect(outputs.SiteUrl.Export).toBeUndefined()
    expect(outputs.SiteUrl.Value).toEqual({
      'Fn::Join': [
        '',
        [
          'https://',
          { 'Fn::GetAtt': [distributionLogicalId(template), 'DomainName'] },
        ],
      ],
    })
  })
})
