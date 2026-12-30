# Zhuque Fangsong Webfonts

Chunked woff2 webfonts for Zhuque Fangsong / 朱雀仿宋, generated from TrionesType/zhuque release v0.212.

> **⚠️ Prerelease / 預發布版**：上游 v0.212 為 prerelease（字體內部名稱標註
> "technical preview"），字符覆蓋與字形在後續版本可能變動，正式版發布後本
> package 會跟進更新。

上游樣張預覽（出自 [TrionesType/zhuque](https://github.com/TrionesType/zhuque)）：

![朱雀仿宋樣張 / Zhuque Fangsong specimen](https://raw.githubusercontent.com/TrionesType/zhuque/v0.212/docs/preview.png)

**線上互動樣張：<https://free-fonts.digitalhumanities.dev/specimen?font=zhuque-fangsong>**（type tester + glyph browser）

## 基本資料

朱雀仿宋是[璇玑造字（TrionesType）](https://www.trionestype.com/)的開源仿宋計畫，
以 1932 年百宋鑄字印刷局的民國活字「南宋」（韓佑之設計、鄒根培刻模）為藍本改刻，
定位為正文仿宋。目前僅 Regular 一個字重。

字符覆蓋（v0.212，共 12,882 個 codepoints）：

| 範圍 | 覆蓋 |
| --- | --- |
| GB2312 漢字 | **6,763 / 6,763（全覆蓋）** |
| CJK 統一表意文字（URO） | 11,009 / 20,992 |
| CJK 擴展 A / B | 79 / 37（零星） |
| 日文假名 | 平假名＋片假名全套（181） |
| 希臘字母 / 西里爾字母 | 82 / 180 |
| Basic Latin | 95 / 95（全覆蓋） |

簡體常用字（GB2312 範圍）已完整；繁體與生僻字尚在補充中，這也是上游標註
technical preview 的原因之一。

```html
<link rel="stylesheet" href="./zhuque-fangsong.css">
```

```css
body {
  font-family: 'Zhuque Fangsong', serif;
}
```

The CSS uses 256-codepoint `unicode-range` chunks, so browsers only download the blocks needed by the page.

- 線上樣張 / Live specimen: <https://free-fonts.digitalhumanities.dev/specimen?font=zhuque-fangsong>
- Upstream: https://github.com/TrionesType/zhuque
- Upstream version: `v0.212` (prerelease / technical preview)
- Upstream font license: SIL Open Font License 1.1
- Package scripts and metadata license: MIT
- Generated woff2 files: 187 (12,882 codepoints)
