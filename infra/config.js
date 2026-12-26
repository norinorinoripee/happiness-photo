// 構成の決まった値を1か所にまとめる（FR3、FR4、NFR1.2）
// ドメインやリージョンを変えるときは、ここだけを直す。
// 秘密の値（鍵、メールの宛先）はここに書かない。SSM の名前だけを持つ。

export const config = {
  // GitHub のリポジトリ（OIDC の信頼の条件で使う。infra/bootstrap/github-oidc.yaml と同じ値）
  githubRepo: 'norinorinoripee@70462449/happiness-photo@1498812830',
  // 公開の URL のドメインと、既存の Route 53 のホストゾーン
  domainName: 'photo.ntalab.foo',
  hostedZoneName: 'ntalab.foo',
  // 置き場所：東京。CloudFront の証明書だけ us-east-1（AWS の決まり）
  region: 'ap-northeast-1',
  certRegion: 'us-east-1',
  // スタックの名前
  stackNames: {
    cert: 'HappinessPhotoCert',
    data: 'HappinessPhotoData',
    app: 'HappinessPhotoApp',
  },
  // 最初の準備（setup.sh）で作るもの。CDK は名前だけを参照する
  eventKeyParam: '/happiness-photo/event-key',
  // 予算の宛先。CDK は読まない。配る処理（deploy-aws.yml）が読んで文脈の値 budgetEmail で渡す
  budgetEmailParam: '/happiness-photo/budget-email',
  // CDK の準備（cdk bootstrap）の識別子とスタック名。アカウントに共通の CDKToolkit（hnb659fds）には触れない。
  // 識別子は infra/cdk.json の @aws-cdk/core:bootstrapQualifier と同じ値
  cdkQualifier: 'hpphoto',
  cdkToolkitStackName: 'HappinessPhotoCDKToolkit',
  deployRoleName: 'happiness-photo-github-deploy',
  // 写真のひとことを作る Bedrock のモデル。`jp.` で始まる名前（日本の中だけで動くもの）にする（NFR4、NFR6）。
  // 空文字（''）にすると、ひとことの機能だけが止まる。Haiku 5.5 に替えるなら 'jp.anthropic.claude-haiku-5-5'
  commentModelId: 'jp.amazon.nova-2-lite-v1:0',
  // 費用の目安（月 3 ドル、約 450 円。NFR1.3）
  budgetUsd: 3,
  // すべての資源に付けるタグ
  tags: { Project: 'happiness-photo' },
};
