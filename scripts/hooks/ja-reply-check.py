#!/usr/bin/env python3
"""Stop フック: Claude の最後の応答が日本語でなければ、日本語で書き直させる。

判定:
- コードブロック・インラインコード・URL を除いた本文で、
  英単語が 6 語以上あり日本語文字を 1 つも含まない行が 1 行でもあれば NG
- または本文全体で日本語文字が英字より極端に少なければ NG
NG のときは decision=block を返し、日本語でやり直すよう指示する。
stop_hook_active が真のとき（すでに一度やり直し中）は止めない（無限ループ防止）。
"""
import json
import re
import sys

JA = re.compile(r"[぀-ヿ㐀-鿿ｦ-ﾟ]")
WORD = re.compile(r"[A-Za-z]{2,}")


def last_assistant_text(data):
    msg = data.get("last_assistant_message")
    if isinstance(msg, str) and msg.strip():
        return msg
    path = data.get("transcript_path")
    if not path:
        return ""
    texts = []
    try:
        with open(path, encoding="utf-8") as f:
            for line in f:
                try:
                    ev = json.loads(line)
                except ValueError:
                    continue
                if ev.get("type") == "user" and not ev.get("isMeta"):
                    content = (ev.get("message") or {}).get("content")
                    # 人の新しい発言が来たら、それ以前の応答は対象外
                    if isinstance(content, str) or (
                        isinstance(content, list)
                        and any(c.get("type") == "text" for c in content if isinstance(c, dict))
                    ):
                        texts = []
                if ev.get("type") != "assistant":
                    continue
                for c in (ev.get("message") or {}).get("content") or []:
                    if isinstance(c, dict) and c.get("type") == "text":
                        texts.append(c.get("text", ""))
    except OSError:
        return ""
    return texts[-1] if texts else ""


def is_not_japanese(text):
    body = re.sub(r"```.*?```", " ", text, flags=re.S)
    body = re.sub(r"`[^`\n]*`", " ", body)
    body = re.sub(r"https?://\S+", " ", body)
    for line in body.splitlines():
        if len(WORD.findall(line)) >= 6 and not JA.search(line):
            return True
    ja = len(JA.findall(body))
    en = sum(len(w) for w in WORD.findall(body))
    return en >= 40 and ja < en * 0.2


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return 0
    if data.get("stop_hook_active"):
        return 0
    text = last_assistant_text(data)
    if text.strip() and is_not_japanese(text):
        print(json.dumps({
            "decision": "block",
            "reason": "直前の応答に日本語でない文章が含まれています。"
                      "ユーザーへの応答はすべて日本語で書くルールです。"
                      "同じ内容を日本語で書き直して、もう一度応答してください"
                      "（コード・コマンド・ファイル名・固定トークンはそのままで構いません）。",
        }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
