# Reverse Engineering Timestamp

## Run Record

- Date: 2026-12-25
- Commit: ed864edf446c47d30b4dff1b6b7ff55e03adc1e7

リポジトリ全体を調べ直した記録です。前の記録の文章は、今のコードと突き合わせて、合っているものを使いました。2つの `package-lock.json` は、直接の依存の版だけを確かめました。

## Scope of Analysis

```yaml
scope_version: 1
kind: full
intent: history-topic-reveal
fingerprint: 711453ba2117916325010191c6ce57a827f6062b
analyzed:
  paths:
    - ./
  components:
    - 撮影ページ
    - 中央端末ページ
    - QR ページ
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
