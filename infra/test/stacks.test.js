// CDK のテンプレートのテスト（AWS に入らずに合成して、中身を確かめる）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { App, Stack } from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { CfnInclude } from 'aws-cdk-lib/cloudformation-include';
import { buildStacks } from '../lib/build.js';
import { config } from '../config.js';

const INFRA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cdkJson = JSON.parse(readFileSync(path.join(INFRA_DIR, 'cdk.json'), 'utf8'));

// 文脈の値はテスト用の値
const ACCOUNT = '123456789012';
const HOSTED_ZONE_ID = 'Z0123456789TESTZONE';
const BUDGET_EMAIL = 'budget@example.com';
const LAMBDA_BUILD_DIR = path.join(INFRA_DIR, 'test', 'fixtures', 'lambda');
const CACHING_DISABLED = '4135ea2d-6df8-44a3-9df3-4b5a84be39ad';
const ALL_VIEWER_EXCEPT_HOST_HEADER = 'b689b0a8-53d0-40ab-baf2-68738e2966ac';

function synth() {
  const app = new App({
    context: { ...cdkJson.context, account: ACCOUNT, hostedZoneId: HOSTED_ZONE_ID, budgetEmail: BUDGET_EMAIL },
  });
  const stacks = buildStacks(app, {
    account: app.node.tryGetContext('account'),
    hostedZoneId: app.node.tryGetContext('hostedZoneId'),
    lambdaBuildDir: LAMBDA_BUILD_DIR,
    budgetEmail: app.node.tryGetContext('budgetEmail'),
  });
  return {
    stacks,
    cert: Template.fromStack(stacks.cert),
    data: Template.fromStack(stacks.data),
    app: Template.fromStack(stacks.app),
  };
}

const t = synth();

function resourcesOf(template, type) {
  return Object.values(template.findResources(type));
}

test('NFR4.2, NFR3.5, NFR1.4: 写真の S3 は非公開・暗号化・バージョニング・古い版を 30日で消す。現在の版を消す決まりはない', () => {
  t.data.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true,
    },
    BucketEncryption: {
      ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }],
    },
    VersioningConfiguration: { Status: 'Enabled' },
    LifecycleConfiguration: {
      Rules: [Match.objectLike({
        Status: 'Enabled',
        NoncurrentVersionExpiration: { NoncurrentDays: 30 },
        AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 },
      })],
    },
  });
  const [bucket] = resourcesOf(t.data, 'AWS::S3::Bucket');
  for (const rule of bucket.Properties.LifecycleConfiguration.Rules) {
    assert.equal(rule.ExpirationInDays, undefined, '現在の版を消す決まりがある');
    assert.equal(rule.ExpirationDate, undefined, '現在の版を消す決まりがある');
  }
  assert.equal(bucket.DeletionPolicy, 'Retain');
});

test('FR2.1, NFR3.6: DynamoDB の表は pk（文字列）・sk（数値）、オンデマンド、削除保護あり、消しても残す', () => {
  t.data.hasResourceProperties('AWS::DynamoDB::Table', {
    KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
    AttributeDefinitions: Match.arrayWith([
      { AttributeName: 'pk', AttributeType: 'S' },
      { AttributeName: 'sk', AttributeType: 'N' },
    ]),
    BillingMode: 'PAY_PER_REQUEST',
    DeletionProtectionEnabled: true,
  });
  const [table] = resourcesOf(t.data, 'AWS::DynamoDB::Table');
  assert.equal(table.DeletionPolicy, 'Retain');
  assert.equal(table.Properties.ProvisionedThroughput, undefined);
});

test('NFR4.5, FR3: CloudFront は自分のドメインで HTTPS だけ（HTTP は転送）、TLSv1.2_2021。証明書は us-east-1', () => {
  t.app.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      Aliases: [config.domainName],
      PriceClass: 'PriceClass_200',
      ViewerCertificate: Match.objectLike({ MinimumProtocolVersion: 'TLSv1.2_2021', SslSupportMethod: 'sni-only' }),
      DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
      CacheBehaviors: Match.arrayWith([
        Match.objectLike({ PathPattern: '/static/*', ViewerProtocolPolicy: 'redirect-to-https' }),
        Match.objectLike({ PathPattern: '/vendor/*', ViewerProtocolPolicy: 'redirect-to-https' }),
      ]),
    }),
  });
  assert.equal(t.stacks.cert.region, 'us-east-1');
  t.cert.hasResourceProperties('AWS::CertificateManager::Certificate', {
    DomainName: config.domainName,
    ValidationMethod: 'DNS',
  });
  // A と AAAA の別名レコード
  for (const type of ['A', 'AAAA']) {
    t.app.hasResourceProperties('AWS::Route53::RecordSet', {
      Name: `${config.domainName}.`, Type: type, HostedZoneId: HOSTED_ZONE_ID,
    });
  }
});

test('NFR4.6: 既定の振り分け（/e/*、/api/*）はキャッシュせず（CachingDisabled）、Host 以外を API Gateway に渡す。部品は S3（OAC）', () => {
  const [dist] = resourcesOf(t.app, 'AWS::CloudFront::Distribution');
  const cfg = dist.Properties.DistributionConfig;
  assert.equal(cfg.DefaultCacheBehavior.CachePolicyId, CACHING_DISABLED);
  assert.equal(cfg.DefaultCacheBehavior.OriginRequestPolicyId, ALL_VIEWER_EXCEPT_HOST_HEADER);
  assert.deepEqual(cfg.DefaultCacheBehavior.AllowedMethods.sort(), ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT']);

  const defaultOrigin = cfg.Origins.find((o) => o.Id === cfg.DefaultCacheBehavior.TargetOriginId);
  assert.equal(defaultOrigin.CustomOriginConfig.OriginProtocolPolicy, 'https-only');
  for (const pattern of ['/static/*', '/vendor/*']) {
    const behavior = cfg.CacheBehaviors.find((b) => b.PathPattern === pattern);
    const origin = cfg.Origins.find((o) => o.Id === behavior.TargetOriginId);
    assert.ok(origin.S3OriginConfig, `${pattern} は S3 から`);
    assert.ok(origin.OriginAccessControlId, `${pattern} は OAC で読む`);
    assert.notEqual(behavior.CachePolicyId, CACHING_DISABLED);
  }
  // 部品の S3 も非公開
  t.app.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true,
    },
  });
});

test('NFR2.6, FR1: Lambda は nodejs22.x・arm64・512MB・15秒。環境変数に鍵の値はなく、パラメータの名前だけ', () => {
  t.app.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs22.x',
    Architectures: ['arm64'],
    MemorySize: 512,
    Timeout: 15,
    Handler: 'server/lambda.handler',
    Environment: {
      Variables: Match.objectLike({
        EVENT_KEY_PARAM: config.eventKeyParam,
        PUBLIC_BASE_URL: `https://${config.domainName}`,
        PHOTOS_BUCKET: Match.anyValue(),
        TABLE_NAME: Match.anyValue(),
        COMMENT_MODEL_ID: config.commentModelId,
      }),
    },
  });
  const [fn] = resourcesOf(t.app, 'AWS::Lambda::Function')
    .filter((r) => r.Properties.Handler === 'server/lambda.handler');
  assert.deepEqual(Object.keys(fn.Properties.Environment.Variables).sort(),
    ['COMMENT_MODEL_ID', 'EVENT_KEY_PARAM', 'PHOTOS_BUCKET', 'PUBLIC_BASE_URL', 'TABLE_NAME']);
});

test('NFR3.2, NFR2.6: HTTP API の流量の上限は 1秒 20 件・一時 40 件、統合の時間の上限は 15秒（ペイロード 2.0）', () => {
  t.app.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
    StageName: '$default',
    AutoDeploy: true,
    DefaultRouteSettings: { ThrottlingRateLimit: 20, ThrottlingBurstLimit: 40 },
  });
  t.app.hasResourceProperties('AWS::ApiGatewayV2::Integration', {
    IntegrationType: 'AWS_PROXY',
    PayloadFormatVersion: '2.0',
    TimeoutInMillis: 15000,
  });
});

test('NFR4.8, R-02: Lambda の S3 の権限は写真の photos/* だけ。SSM は鍵の1パラメータだけ', () => {
  const policies = resourcesOf(t.app, 'AWS::IAM::Policy')
    .filter((p) => p.Properties.Roles?.some((r) => JSON.stringify(r).includes('FnServiceRole')));
  assert.equal(policies.length, 1);
  const statements = policies[0].Properties.PolicyDocument.Statement;
  const s3Statements = statements.filter((s) => [].concat(s.Action).some((a) => a.startsWith('s3:')));
  assert.equal(s3Statements.length, 1);
  const s3 = s3Statements[0];
  assert.deepEqual([].concat(s3.Action).sort(), ['s3:DeleteObject', 's3:GetObject', 's3:PutObject']);
  const resource = JSON.stringify(s3.Resource);
  assert.match(resource, /\/photos\/\*/);
  assert.ok(!Array.isArray(s3.Resource), 'バケット全体への権限が混ざっていない');

  const ssmStatements = statements.filter((s) => [].concat(s.Action).some((a) => a.startsWith('ssm:')));
  assert.equal(ssmStatements.length, 1);
  assert.deepEqual([].concat(ssmStatements[0].Action), ['ssm:GetParameter']);
  assert.match(JSON.stringify(ssmStatements[0].Resource), /parameter\/happiness-photo\/event-key"/);
});

// ひとことのモデルの名前だけを変えて合成する
function synthWithCommentModel(commentModelId) {
  const stacks = buildStacks(new App({ context: cdkJson.context }), {
    account: ACCOUNT, hostedZoneId: HOSTED_ZONE_ID, lambdaBuildDir: LAMBDA_BUILD_DIR, budgetEmail: BUDGET_EMAIL, commentModelId,
  });
  return Template.fromStack(stacks.app);
}

function bedrockStatements(template) {
  return resourcesOf(template, 'AWS::IAM::Policy')
    .flatMap((p) => p.Properties.PolicyDocument.Statement)
    .filter((s) => [].concat(s.Action).some((a) => /^(bedrock|aws-marketplace):/.test(a)));
}

// { 'Fn::Join': ['', [...]] } の ARN を文字列に戻す
function arnText(value) {
  if (typeof value === 'string') return value;
  return value['Fn::Join'][1].map((part) => (typeof part === 'string' ? part : 'aws')).join('');
}

test('ひとこと NFR4, NFR5: 呼べるのは設定の1つのモデルだけ。日本の推論プロファイルを通したときの、東京と大阪のモデルに限る', () => {
  const statements = bedrockStatements(t.app);
  assert.deepEqual(statements.map((s) => [s.Sid, s.Effect, s.Action]), [
    ['CommentProfile', 'Allow', 'bedrock:InvokeModel'],
    ['CommentModel', 'Allow', 'bedrock:InvokeModel'],
  ]);
  const [profile, model] = statements;
  const profileArn = `arn:aws:bedrock:ap-northeast-1:${ACCOUNT}:inference-profile/${config.commentModelId}`;
  assert.equal(arnText(profile.Resource), profileArn);
  const name = config.commentModelId.replace(/^jp\./, '');
  assert.deepEqual(model.Resource.map(arnText), [
    `arn:aws:bedrock:ap-northeast-1::foundation-model/${name}`,
    `arn:aws:bedrock:ap-northeast-3::foundation-model/${name}`,
  ]);
  assert.equal(arnText(model.Condition.StringEquals['bedrock:InferenceProfileArn']), profileArn);
});

test('ひとこと NFR4, NFR6: jp. で始まらないモデルは合成が分かる言葉で止まる。空なら Bedrock の権限がない', () => {
  for (const name of ['global.anthropic.claude-haiku-5-5', 'anthropic.claude-haiku-5-5']) {
    assert.throws(() => synthWithCommentModel(name), /日本の外で処理されうる/);
  }
  const stopped = synthWithCommentModel('');
  assert.deepEqual(bedrockStatements(stopped), []);
  stopped.hasResourceProperties('AWS::Lambda::Function', {
    Environment: { Variables: Match.objectLike({ COMMENT_MODEL_ID: '' }) },
  });
});

test('NFR1.5, NFR6.1, NFR1.3, NFR6.4: ロググループは 30日。予算は月 3 ドル、実額 80% と見込み 100% で知らせる', () => {
  t.app.hasResourceProperties('AWS::Logs::LogGroup', { RetentionInDays: 30 });
  t.app.hasResourceProperties('AWS::Budgets::Budget', {
    Budget: { BudgetType: 'COST', TimeUnit: 'MONTHLY', BudgetLimit: { Amount: 3, Unit: 'USD' } },
    NotificationsWithSubscribers: [
      Match.objectLike({ Notification: Match.objectLike({ NotificationType: 'ACTUAL', Threshold: 80, ThresholdType: 'PERCENTAGE' }) }),
      Match.objectLike({ Notification: Match.objectLike({ NotificationType: 'FORECASTED', Threshold: 100, ThresholdType: 'PERCENTAGE' }) }),
    ],
  });
});

test('R-01, NFR6.4: 予算の宛先は文脈の値 budgetEmail から入る（SSM の型のパラメータは使わない）', () => {
  const [budget] = resourcesOf(t.app, 'AWS::Budgets::Budget');
  const subscribers = budget.Properties.NotificationsWithSubscribers.flatMap((n) => n.Subscribers);
  assert.equal(subscribers.length, 2);
  for (const s of subscribers) {
    assert.deepEqual(s, { SubscriptionType: 'EMAIL', Address: BUDGET_EMAIL });
  }
  // CDK の配る用のロールが読めない SSM の型のパラメータ（予算の宛先）はテンプレートにない
  const params = Object.values(t.app.toJSON().Parameters ?? {});
  assert.ok(!params.some((p) => p.Default === config.budgetEmailParam), '予算の宛先を SSM の型のパラメータで読んでいる');
  // テンプレートに書かれたメールアドレスは、渡した宛先だけ
  const emails = JSON.stringify(t.app.toJSON()).match(/[^\s"@]+@[^\s"@]+\.[a-z]{2,}/gi) ?? [];
  assert.deepEqual([...new Set(emails)], [BUDGET_EMAIL]);
});

test('R-01: 予算の宛先がない、またはメールアドレスの形でないと、合成が分かる言葉で止まる', () => {
  for (const budgetEmail of [undefined, '']) {
    assert.throws(
      () => buildStacks(new App({ context: cdkJson.context }), {
        account: ACCOUNT, hostedZoneId: HOSTED_ZONE_ID, lambdaBuildDir: LAMBDA_BUILD_DIR, budgetEmail,
      }),
      /予算アラートの宛先 budgetEmail がありません/,
    );
  }
  assert.throws(
    () => buildStacks(new App({ context: cdkJson.context }), {
      account: ACCOUNT, hostedZoneId: HOSTED_ZONE_ID, lambdaBuildDir: LAMBDA_BUILD_DIR, budgetEmail: 'not-an-email',
    }),
    /メールアドレスの形ではありません/,
  );
});

test('R-01, NFR4.8: 配る用のロールには、この部品の S3 とこの配信だけを名前で許す（タグの条件は使わない）。出力がある', () => {
  t.app.hasResourceProperties('AWS::IAM::Policy', {
    Roles: [config.deployRoleName],
  });
  const [policy] = resourcesOf(t.app, 'AWS::IAM::Policy')
    .filter((p) => JSON.stringify(p.Properties.Roles) === JSON.stringify([config.deployRoleName]));
  const statements = policy.Properties.PolicyDocument.Statement;
  const text = JSON.stringify(statements);
  assert.ok(!text.includes('aws:ResourceTag'), 'タグの条件を使っていない');
  for (const s of statements) {
    assert.notEqual(s.Resource, '*', `${s.Sid} は全部の資源への許可になっている`);
    assert.equal(s.Condition, undefined);
  }
  assert.match(JSON.stringify(statements.find((s) => s.Sid === 'WriteAssets').Resource), /AssetsBucket/);
  assert.match(JSON.stringify(statements.find((s) => s.Sid === 'InvalidateDistribution').Resource), /distribution\//);

  t.app.hasOutput('AssetsBucketName', {});
  t.app.hasOutput('DistributionId', {});
  // すべての資源にタグ
  t.app.hasResourceProperties('AWS::Lambda::Function', {
    Tags: Match.arrayWith([{ Key: 'Project', Value: 'happiness-photo' }]),
  });
  t.data.hasResourceProperties('AWS::DynamoDB::Table', {
    Tags: Match.arrayWith([{ Key: 'Project', Value: 'happiness-photo' }]),
  });
});

function bootstrapTemplate() {
  const stack = new Stack(new App(), 'BootstrapTemplate');
  new CfnInclude(stack, 'Template', {
    templateFile: path.join(INFRA_DIR, 'bootstrap', 'github-oidc.yaml'),
    parameters: { HostedZoneId: HOSTED_ZONE_ID, GitHubRepo: config.githubRepo },
  });
  return Template.fromStack(stack);
}

test('FR4.1, NFR4.7: 準備のテンプレートの配る用のロールは main への push だけが OIDC で借りられる', () => {
  const tpl = bootstrapTemplate();
  tpl.hasResourceProperties('AWS::IAM::Role', {
    RoleName: config.deployRoleName,
    AssumeRolePolicyDocument: {
      Version: '2012-10-17',
      Statement: [Match.objectLike({
        Action: 'sts:AssumeRoleWithWebIdentity',
        Condition: {
          StringEquals: {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            // パラメータを入れたあとの Fn::Sub（変数の残りはない）
            'token.actions.githubusercontent.com:sub': { 'Fn::Sub': `repo:${config.githubRepo}:ref:refs/heads/main` },
          },
        },
      })],
    },
  });
  // 配る用のロール自身には、部品の S3 と CloudFront の権限を付けない（アプリのスタックが名前で付ける）
  const [role] = Object.values(tpl.findResources('AWS::IAM::Role'));
  const actions = role.Properties.Policies.flatMap((p) => p.PolicyDocument.Statement.flatMap((s) => [].concat(s.Action)));
  assert.deepEqual(actions.sort(), ['cloudformation:DescribeStacks', 'ssm:GetParameter', 'sts:AssumeRole']);
  tpl.hasResourceProperties('AWS::IAM::ManagedPolicy', { ManagedPolicyName: 'happiness-photo-cfn-exec' });
});

test('R-02, R-01, NFR4.8: CDK の準備は識別子 hpphoto。配る用のロールは cdk-hpphoto-* だけを借り、SSM は予算の宛先だけを読む', () => {
  // 合成したスタックは、識別子 hpphoto の準備（版の SSM と配るロール）を使う
  assert.equal(cdkJson.context['@aws-cdk/core:bootstrapQualifier'], config.cdkQualifier);
  assert.equal(cdkJson.toolkitStackName, config.cdkToolkitStackName);
  for (const stack of Object.values(t.stacks)) {
    const json = Template.fromStack(stack).toJSON();
    assert.equal(json.Parameters.BootstrapVersion.Default, '/cdk-bootstrap/hpphoto/version', stack.stackName);
    assert.ok(!JSON.stringify(json).includes('hnb659fds'), `${stack.stackName} に共通の識別子が残っている`);
  }

  const tpl = bootstrapTemplate();
  const [role] = Object.values(tpl.findResources('AWS::IAM::Role'));
  const statements = role.Properties.Policies.flatMap((p) => p.PolicyDocument.Statement);
  const assume = statements.filter((s) => [].concat(s.Action).includes('sts:AssumeRole'));
  assert.equal(assume.length, 1);
  assert.deepEqual(assume[0].Resource, { 'Fn::Sub': 'arn:${AWS::Partition}:iam::${AWS::AccountId}:role/cdk-hpphoto-*' });
  const ssmRead = statements.filter((s) => [].concat(s.Action).some((a) => a.startsWith('ssm:')));
  assert.equal(ssmRead.length, 1);
  assert.deepEqual([].concat(ssmRead[0].Action), ['ssm:GetParameter']);
  assert.deepEqual(ssmRead[0].Resource, {
    'Fn::Sub': 'arn:${AWS::Partition}:ssm:${AWS::Region}:${AWS::AccountId}:parameter/happiness-photo/budget-email',
  });
  // 準備のテンプレート全体に、共通の識別子 hnb659fds は残っていない（CloudFormation の実行の管理ポリシーも）。
  // テスト用に包んだスタック自身の BootstrapVersion は数えないよう、ファイルの中身で確かめる
  const yamlText = readFileSync(path.join(INFRA_DIR, 'bootstrap', 'github-oidc.yaml'), 'utf8');
  assert.ok(!yamlText.includes('hnb659fds'));
  assert.ok(!JSON.stringify(tpl.toJSON().Resources).includes('hnb659fds'));
  const [policy] = Object.values(tpl.findResources('AWS::IAM::ManagedPolicy'));
  const policyText = JSON.stringify(policy.Properties.PolicyDocument);
  assert.match(policyText, /cdk-hpphoto-assets-/);
  assert.match(policyText, /parameter\/cdk-bootstrap\/hpphoto\/\*/);
});
