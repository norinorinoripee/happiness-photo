# Reverse Engineering Timestamp

## Run Record

- Date: 2026-12-26
- Commit: 080a622f5f193c1ce2536e8dae26a3cd9aacc37d

リポジトリ全体を対象にした記録です。前の記録（9c23881）から変わった9つのファイルの差分と、ページの出し方、QR ページ、荷物とモックの作り方、CloudFront の道分け、光り方の設定を読みました。変わっていないほかのファイルは、差分がないことを確かめて前の記録の文章を使いました。2つの `package-lock.json` は、直接の依存の版だけを確かめました。

## Scope of Analysis

```yaml
scope_version: 1
kind: full
intent: howto-page
fingerprint: ed432bddbfc59ed3d8ffd466fa2dd53c8f043644
analyzed:
  paths:
    - ./
  components:
    - 撮影ページ
    - 中央端末ページ
    - QR ページ
    - お題
    - 履歴
    - ひとこと
    - 送れなかった写真の列
    - 光り方の部品
    - 点数の演出
    - 届いた写真の順番
    - 点数の計算
    - 共通の見た目
    - アプリ本体
    - 手元の置き場
    - AWS の置き場
    - 手元の入口
    - Lambda の入口
    - 設定ファイル
    - モック
    - Lambda の荷物作り
    - AWS の構成
    - 最初の準備
    - GitHub Actions
    - テスト
    - 応答の言語の確かめ
shallow:
  paths:
    - package-lock.json
    - infra/package-lock.json
```
