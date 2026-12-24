# Reverse Engineering Timestamp

## Run Record

- Date: 2026-12-24
- Commit: b2f9e72e07a469239f377b1a7f24e7bdf21462ac

リポジトリ全体を初めて調べた記録です。2つの `package-lock.json` は、直接の依存の版だけを確かめました。

## Scope of Analysis

```yaml
scope_version: 1
kind: full
intent: glow-animation
fingerprint: e9d0dd040b3c7454c4e4554227e6004442abcfa4
analyzed:
  paths:
    - ./
  components:
    - 撮影ページ
    - 中央端末ページ
    - QR ページ
    - 光り方の部品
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
