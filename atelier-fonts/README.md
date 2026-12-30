# Photo Atelier fonts

These are locally served copies of the existing Photo Atelier web fonts.
The site's Content Security Policy remains unchanged: no runtime requests to
Google Fonts or the Fangsong CDN are required.

The Google Fonts family/weight combinations and original asset URLs are listed
in `sources.json`. WOFF2 assets are derived from the matching complete static
TrueType fonts; for larger fonts, the basic and extra files together cover the
original character map. The basic file contains Latin, kana, and common
punctuation so typical English text need not download the larger CJK font.
Each group is loaded only when Photo Atelier needs it.
The copyright and license notices are under `licenses/`.

The Zhuque Fangsong files are the unchanged webfont assets and license from
`@free-fonts/zhuque-fangsong@1.0.0`, already used as the original Fangsong fallback.
