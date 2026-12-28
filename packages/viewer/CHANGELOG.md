# Changelog

## [0.16.4](https://github.com/sushichan044/kg/compare/kg-viewer-v0.16.3...kg-viewer-v0.16.4) (2026-12-28)


### Features

* **viewer:** 書き出しダイアログと題名・著者名の欄を足し、kg アプリで使う ([2953b72](https://github.com/sushichan044/kg/commit/2953b72edf25c18407ce710f993b1d1a8be6e8b5))
* **viewer:** 書き出しダイアログと題名・著者名の欄を足し、kg アプリで使う ([b11e10f](https://github.com/sushichan044/kg/commit/b11e10fd29f49169b4bad5e69f72836e23d24195))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.16.4

## [0.16.3](https://github.com/sushichan044/kg/compare/kg-viewer-v0.16.2...kg-viewer-v0.16.3) (2026-12-27)


### Features

* remove UI that writers do not need to act ([00d7ea2](https://github.com/sushichan044/kg/commit/00d7ea219b0ad5377d431c67e9356b1bd52a8c5f))
* **viewer:** まとめて直す処理と校正ルールの欄を kg-viewer に移す ([a94815d](https://github.com/sushichan044/kg/commit/a94815de86a59da4a6bf516be64788429ac172d4))
* **viewer:** まとめて直す処理と校正ルールの欄を kg-viewer に移す ([7b4ff81](https://github.com/sushichan044/kg/commit/7b4ff81fa72ba7ba0bae3c842b1605541c3ad713))
* 画面から、書くのに要らない UI を削る ([7cf36e7](https://github.com/sushichan044/kg/commit/7cf36e708ad3851e0990cac2f2b00a748b4f37a2))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.16.3

## [0.16.2](https://github.com/sushichan044/kg/compare/kg-viewer-v0.16.1...kg-viewer-v0.16.2) (2026-12-26)


### Features

* **viewer:** PDF の先頭ページに題名や著者名を描けるようにする ([c32adc2](https://github.com/sushichan044/kg/commit/c32adc2f4f50c7574fc32f7fa4e43a4afac9dcba))
* 先頭ページに文字の枠を置けるようにする ([dbfaf18](https://github.com/sushichan044/kg/commit/dbfaf1800bdcdcef6a70fb3e0310c93d78a90363))
* 先頭ページに置く文字の枠を、組版結果に持たせる ([12b3710](https://github.com/sushichan044/kg/commit/12b3710b64813599f3fa79b4cb45cb7778aee204))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.16.2

## [0.16.1](https://github.com/sushichan044/kg/compare/kg-viewer-v0.16.0...kg-viewer-v0.16.1) (2026-12-26)


### Features

* choose the page margins and add a bleed to exported images ([823910d](https://github.com/sushichan044/kg/commit/823910d0a8f9959a2822b3f651d8bf4e1598224b))
* keep the characters and lines when the margins change ([bd731ae](https://github.com/sushichan044/kg/commit/bd731ae1c129c558d705d13c6967738fccdbbd81))
* 余白を指定できるようにし、画像の書き出しに塗り足しを付ける ([77f0581](https://github.com/sushichan044/kg/commit/77f058165d59b206e4d49ac2e2447918630bc16e))


### Bug Fixes

* start custom margins without an overflow, and tell why filling fails ([bf31c34](https://github.com/sushichan044/kg/commit/bf31c349cf9bed90800e446b89952d7fd9eceaf3))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.16.1

## [0.16.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.15.2...kg-viewer-v0.16.0) (2026-12-26)


### Features

* **viewer:** ノンブルの有無と開始番号、BMP での書き出しを選べるようにする ([4788d63](https://github.com/sushichan044/kg/commit/4788d6382bdc48dd45c2cb02e66fd54a0fe1a22f))
* **viewer:** ノンブルの有無と開始番号、BMP での書き出しを選べるようにする ([875b6e9](https://github.com/sushichan044/kg/commit/875b6e9a58fcb2b9c288469c79070fc02ab68bb7))
* **viewer:** ページを PNG にする exportPageImages を追加する ([eb429ce](https://github.com/sushichan044/kg/commit/eb429cef9f30a21d96067c4261a675d52a384855))
* **viewer:** ページを PNG にする exportPageImages を追加する ([e1c1b25](https://github.com/sushichan044/kg/commit/e1c1b25b8423d5c7c88ae4c07c72f2e4e62c6f78))
* **viewer:** 原稿を書くための拡張をまとめた ManuscriptKit を追加する ([6098073](https://github.com/sushichan044/kg/commit/609807335a41fe8e396c682d9ff5a903109a7586))
* **viewer:** 原稿を書くための拡張をまとめた ManuscriptKit を追加する ([d32e40c](https://github.com/sushichan044/kg/commit/d32e40c05bbeebe331a8d31bcc49c01a05358be7))
* **viewer:** 校正のルールを選べるようにし、指摘をその場で直せるようにする ([464719a](https://github.com/sushichan044/kg/commit/464719af7da42180d572c2a4d80fd18ee692320e))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.16.0

## [0.15.2](https://github.com/sushichan044/kg/compare/kg-viewer-v0.15.1...kg-viewer-v0.15.2) (2026-12-22)


### Features

* **frontend:** よく使う設定を手前に出し、紙をプレビューの大きさに合わせる ([ebcc399](https://github.com/sushichan044/kg/commit/ebcc399bea7142c5b224aa25ab86b36c929f0dfb))
* **viewer:** 1 ページだけを描く ManuscriptPage を加える ([31f8036](https://github.com/sushichan044/kg/commit/31f80365d659d82b49f279634e306e009e1fdff5))
* **viewer:** ManuscriptPage を加え、診断の位置へ移動しない不具合を直す ([2328579](https://github.com/sushichan044/kg/commit/2328579f4b4393a777df3019e1db35282ca2aa1e))
* **viewer:** 編集画面のカーソルに合わせてプレビューを動かす ([f7d1543](https://github.com/sushichan044/kg/commit/f7d15433960dab3ccf409e53946338c079a55d93))
* **viewer:** 編集画面のカーソルに合わせてプレビューを動かす ([2bde3cb](https://github.com/sushichan044/kg/commit/2bde3cbaf1c8fa1c1a0b04d592aea3699a0b4d9b))


### Bug Fixes

* **viewer:** 拡大率が変わっても、読んでいた位置を保つ ([f514c95](https://github.com/sushichan044/kg/commit/f514c95c3c5fbca1e9696a8d68fd3b00a74d0ab8))
* **viewer:** 描き直しを待つページがあっても、診断の位置へ移動する ([2b68b57](https://github.com/sushichan044/kg/commit/2b68b571e81dff0b9bf3ea5d4f0d4c94ad71d351))
* **viewer:** 本体の型定義が TipTap を必要としないよう、SourcePosition を分ける ([c31733d](https://github.com/sushichan044/kg/commit/c31733d01c364857559a1d88ac941b22fbf6c326))
* **viewer:** 紙の大きさが変わったとき、前の拡大率のページが一瞬見えないようにする ([311c8b2](https://github.com/sushichan044/kg/commit/311c8b273f215d37d20e9a39e028b77a7daa45a1))
* **viewer:** 紙の大きさが変わったとき、前の拡大率のページが一瞬見えないようにする ([d8c6565](https://github.com/sushichan044/kg/commit/d8c656557e524a504e682beaeb3beb228360c46e))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.15.2

## [0.15.1](https://github.com/sushichan044/kg/compare/kg-viewer-v0.15.0...kg-viewer-v0.15.1) (2026-12-22)


### Features

* **viewer:** dim notation markers in TipTap editors ([3f3ebc9](https://github.com/sushichan044/kg/commit/3f3ebc98e22bf1c3c0aec3cd31525a02efa4842d))
* **viewer:** 最初の組版が終わるまで白いページを表示できるようにする ([291f63c](https://github.com/sushichan044/kg/commit/291f63c7a686f6690b48141e0500e07f286aeb1a))


### Bug Fixes

* **core:** bundle hyphen so Vite development servers start ([f783c82](https://github.com/sushichan044/kg/commit/f783c82dd665c947fe319b157b9305217d05ed6a))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.15.1

## [0.15.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.14.0...kg-viewer-v0.15.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* **viewer:** --kgv-marker is now --kgv-diagnostic, --kgv-controls-surface is now --kgv-panel, and --kgv-rule-width is now --kgv-grid-width. --kgv-accent and --kgv-text-muted are removed. Popovers and buttons take their text color from --kgv-panel-text instead of --kgv-text.

### Features

* **core:** hyphenate English words at line ends ([06025d6](https://github.com/sushichan044/kg/commit/06025d67f4d1d0c853ec5ae5a82a50cc33a3e68e))
* **core:** set quotes and full-width numbers for vertical text ([52b14a3](https://github.com/sushichan044/kg/commit/52b14a32224944fc21fe238b6c1bfc122e577306))
* **viewer:** add a TipTap manuscript editor ([8d84e76](https://github.com/sushichan044/kg/commit/8d84e767b08bac62eec621cb6bdccdeb2984973f))
* **viewer:** add useManuscriptDiagnostics for TipTap editors ([c72f77e](https://github.com/sushichan044/kg/commit/c72f77e73f808f4bfddd7a1318802dab6dd1fa15))
* **viewer:** make CSS customization consistent and document it ([cc43d76](https://github.com/sushichan044/kg/commit/cc43d765cfc09018b4f3c1b22d79690412058467))
* **viewer:** offer TipTap extensions instead of an editor component ([63c8434](https://github.com/sushichan044/kg/commit/63c8434a14baf0ee6803b0fd6d908b8a1e7dccd4))
* **viewer:** treat editor content as plain text in one extension ([28a7607](https://github.com/sushichan044/kg/commit/28a76073039101f859b6811bb8e0ac4e84f9b7fa))


### Bug Fixes

* **viewer:** settle drops, waiting diagnostics, and the point marker ([8ea9234](https://github.com/sushichan044/kg/commit/8ea9234ff61deb9885495fe31bb496a7b0a8f523))
* **viewer:** withhold the source by the composition events themselves ([d7b99a7](https://github.com/sushichan044/kg/commit/d7b99a7aac7444144f8116c31529257edbc12b06))
* **viewer:** 全角の「！？」の縦中横を半角の字形で描く ([c93aaba](https://github.com/sushichan044/kg/commit/c93aabae82f2c0f6e2be158a98362e123567ba63))
* **viewer:** 縦中横の「！？」をドラッグで選んだとき字が漏れないようにする ([e59fb9c](https://github.com/sushichan044/kg/commit/e59fb9cc245c99fa7279a13dad00704d2ff84185))


### Performance Improvements

* **viewer:** transfer changed paragraphs and draw visible pages first ([0be529a](https://github.com/sushichan044/kg/commit/0be529a454da064295133234c32dc64e0359269c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.15.0

## [0.14.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.13.0...kg-viewer-v0.14.0) (2026-11-17)


### ⚠ BREAKING CHANGES

* FontPresetId no longer accepts "gothic", and FontPreset no longer has a measurement field.

### Features

* **frontend:** use the viewer's worker-backed manuscript hook ([a493c75](https://github.com/sushichan044/kg/commit/a493c75a34f6b83e1a68e5c5d2515f21db3551f7))
* **viewer:** add DOM-free harfbuzzjs Shaper adapter ([0a2a288](https://github.com/sushichan044/kg/commit/0a2a288118f35210f8581d58688b3d5166936da0))
* **viewer:** compose and proofread manuscripts in a Web Worker ([81d33e5](https://github.com/sushichan044/kg/commit/81d33e5cc1f3b1b977c17ffca04ff4d9d85e7cb5))
* **viewer:** measure with the harfbuzz shaper and pin mixed glyph orientation ([b4c7b41](https://github.com/sushichan044/kg/commit/b4c7b41a9ebf4a7671cea4c7b004cbe0b7e747fe))
* **viewer:** run the manuscript pipeline in a Web Worker ([ad2cc01](https://github.com/sushichan044/kg/commit/ad2cc01048f9461328e1a5017500e3f0febcf282))
* **viewer:** switch measurement to the font-file shaper ([85312be](https://github.com/sushichan044/kg/commit/85312be653432991dcdbbdc12fa82826ade95c12))


### Bug Fixes

* remove the Gothic font preset ([1dc2ed9](https://github.com/sushichan044/kg/commit/1dc2ed967b369a4f72bc1d6f37b4a81ad4492fef))
* **viewer:** center fallback glyphs in a horizontal box independent of font vertical metrics ([c6b4273](https://github.com/sushichan044/kg/commit/c6b4273425ee8cf9c9987f3e0a8220038e38fa52))
* **viewer:** draw logically measured Western glyphs at half width ([d27f7cf](https://github.com/sushichan044/kg/commit/d27f7cfd60960fd4227509021085221a38c216f8))
* **viewer:** draw tate-chu-yoko as compressed horizontal text ([fd8d8b8](https://github.com/sushichan044/kg/commit/fd8d8b853b1b4f792186c2540bb86afdd38cdce7)), closes [#210](https://github.com/sushichan044/kg/issues/210)
* **viewer:** draw upright half-width forms at their composed advance ([89a072e](https://github.com/sushichan044/kg/commit/89a072e90d474284549fa868ee6b543de17a0d15))
* **viewer:** draw upright half-width forms at their composed advance ([6199d1f](https://github.com/sushichan044/kg/commit/6199d1f12a1a5f7d84c3afe4f0cb3d99361e468f))
* **viewer:** keep a half-width mark in the one-em cell of its base ([527f9ac](https://github.com/sushichan044/kg/commit/527f9acca106f32e3a31af9af8cedfbb6ff724a5))
* **viewer:** keep a new connection's font load when an old one fails ([9a5d2b9](https://github.com/sushichan044/kg/commit/9a5d2b9346489fb111033993328eadab0fb68505))
* **viewer:** keep blank manuscript lines when copying ([a18ee7e](https://github.com/sushichan044/kg/commit/a18ee7e1105227257a641e278b10400a2f724ad9))
* **viewer:** keep paragraph newlines when copying shrunk paragraph ends ([2efdb6e](https://github.com/sushichan044/kg/commit/2efdb6ec6e8ae422cb068ec19d84e259a156d450))
* **viewer:** keep the displayed typography alive across reconnection ([4a4c146](https://github.com/sushichan044/kg/commit/4a4c1461f0db55be137221149c7b1d5c54b7715e))
* **viewer:** keep upright half-width ruby at its advance as generated content ([2210c39](https://github.com/sushichan044/kg/commit/2210c397063f9f739ff2d18bbe0b46060d1ce2dd))
* **viewer:** make selected and copied text match the manuscript ([9efee98](https://github.com/sushichan044/kg/commit/9efee98ad0a1beb5b8bcc0db04a6f44f6fa19474))
* **viewer:** make selected and copied text match the manuscript ([65e4061](https://github.com/sushichan044/kg/commit/65e4061fd6c21a7932c70a70a0074e50738d7b5e)), closes [#206](https://github.com/sushichan044/kg/issues/206)
* **viewer:** reprocess the latest input when reconnecting an engine ([bfd4b34](https://github.com/sushichan044/kg/commit/bfd4b346aa727ce15c8c2cd2a3c383d689d9cf23))
* **viewer:** treat a worker stopped by messageerror as dead ([ee876aa](https://github.com/sushichan044/kg/commit/ee876aa680e4a135f3e4aeed5429208ff11588dc))
* **viewer:** 収録外の正立字を代替フォントだけで描いてこまの中央に置く ([8024568](https://github.com/sushichan044/kg/commit/8024568cac7b14b5d3d1f6e6cacd64c2ab0c4bed)), closes [#219](https://github.com/sushichan044/kg/issues/219)
* **viewer:** 縦中横を text-combine-upright を使わずに描く ([cff0916](https://github.com/sushichan044/kg/commit/cff0916a29a55b6df4f386840ffa64b58068c59a))
* **viewer:** 縦書きで正立させた収録外の欧字を字幅の中央に置く ([ce7483b](https://github.com/sushichan044/kg/commit/ce7483b7fcda6edf5f058514e154c197d47ecc44))


### Reverts

* **viewer:** drop the half-width workaround for logically measured glyphs ([24c0f16](https://github.com/sushichan044/kg/commit/24c0f1699db502369236c539364cc96fe9fc83f1))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.14.0

## [0.13.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.12.2...kg-viewer-v0.13.0) (2026-11-11)


### ⚠ BREAKING CHANGES

* **viewer:** useTypography requires a TypographyProvider and a Suspense boundary above it. TypographyState no longer has a "loading" kind, and retry exists only on the failed state. TypographyStatus is no longer exported; render the Suspense fallback and the retry control in the consumer.
* **viewer:** @sushichan044/kg-viewer now requires react and react-dom ^19.2.0.

### Features

* **viewer:** require React 19.2 or later ([80affd2](https://github.com/sushichan044/kg/commit/80affd2472611b2bfb5068f92214c6ba7408f232))
* **viewer:** suspend in useTypography while the font loads ([ae9900e](https://github.com/sushichan044/kg/commit/ae9900e6b82a4a91d626fb35384662bd3b2fd3da))


### Bug Fixes

* harden the local server and clean up audit findings ([a36c90e](https://github.com/sushichan044/kg/commit/a36c90e8bdffb42f95262a0c290497daab58451d))
* **viewer:** let any consumer of a shared font cache retry a failed load ([f893bc5](https://github.com/sushichan044/kg/commit/f893bc58750e91022937474156b25de530f3488c))
* **viewer:** type the font asset exports and correct the DOM contract docs ([f0aea46](https://github.com/sushichan044/kg/commit/f0aea4606b067e0936369aae66ae9eab996817a4))


### Performance Improvements

* **viewer:** load the shaper while fonts download ([95b952c](https://github.com/sushichan044/kg/commit/95b952c42f15114887d0da3801019866e3d3aaa0))
* **viewer:** stop rebuilding every page on zoom and diagnostic selection ([af1be4c](https://github.com/sushichan044/kg/commit/af1be4c056e9fc85f865f5cec2b3ce26894ad452))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.13.0

## [0.12.2](https://github.com/sushichan044/kg/compare/kg-viewer-v0.12.1...kg-viewer-v0.12.2) (2026-11-03)


### Features

* **viewer:** add folios and print-ready PNG export ([73ae4bc](https://github.com/sushichan044/kg/commit/73ae4bcb225d05d8d2785057d5ab61598ee19f6d))
* **viewer:** add folios and print-ready PNG export ([90a3d75](https://github.com/sushichan044/kg/commit/90a3d755eceeadf321e281ca16940a3aae98ac18))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.12.2

## [0.12.1](https://github.com/sushichan044/kg/compare/kg-viewer-v0.12.0...kg-viewer-v0.12.1) (2026-11-03)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.12.1

## [0.12.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.11.3...kg-viewer-v0.12.0) (2026-11-03)


### ⚠ BREAKING CHANGES

* **frontend:** Diagnostic bands are decorative spans. Custom themes must target .kgv-diagnostic-trigger, .kgv-diagnostic-message, and .kgv-diagnostic-jump for controls and messages. Named manuscript presets have been removed.

### Features

* **frontend:** refine writing controls and diagnostic overlays ([ac826ff](https://github.com/sushichan044/kg/commit/ac826ffccc60f1a574742378973e6e84186acefd))
* **frontend:** streamline the writing workspace ([929b5d5](https://github.com/sushichan044/kg/commit/929b5d5f810beae4f61acec7d4af8a932a637118))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.12.0

## [0.11.3](https://github.com/sushichan044/kg/compare/kg-viewer-v0.11.2...kg-viewer-v0.11.3) (2026-11-02)


### Features

* **typography:** share font preparation and add Rin Mincho ([2013524](https://github.com/sushichan044/kg/commit/20135242245e0390afc388c376e637e50eb8dfbf))
* **typography:** share font preparation and measured composition ([e7c1f7d](https://github.com/sushichan044/kg/commit/e7c1f7def156eff4f85d84279b427d1fe1cc495c))
* **viewer:** add optional spreads with configurable starting side ([15415e8](https://github.com/sushichan044/kg/commit/15415e86f000ac6599239434f4df270681cf0b88))
* **viewer:** add optional spreads with configurable starting side ([72f3dac](https://github.com/sushichan044/kg/commit/72f3dac7373bf680d7151c6db6c3b3b77610a642))


### Bug Fixes

* **viewer:** persist spread preferences and strengthen fit coverage ([99ed671](https://github.com/sushichan044/kg/commit/99ed6713baecb5fc8cf0a5e4135b474ba013bc26))
* **viewer:** recover from rejected typography setup ([b53828f](https://github.com/sushichan044/kg/commit/b53828f380312ef2c2ab884ec26d99ae3c1b6ff9))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.11.3

## [0.11.2](https://github.com/sushichan044/kg/compare/kg-viewer-v0.11.1...kg-viewer-v0.11.2) (2026-10-29)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.11.2

## [0.11.1](https://github.com/sushichan044/kg/compare/kg-viewer-v0.11.0...kg-viewer-v0.11.1) (2026-10-14)


### Features

* **viewer:** use white paper and black text with cyan ruling ([038455a](https://github.com/sushichan044/kg/commit/038455a0a4eb0327741f90af3b57d3fd2344186e))
* **viewer:** use white paper and black text with cyan ruling ([5112ca2](https://github.com/sushichan044/kg/commit/5112ca2dda996e2c823d3386b1c66bdc41734722))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.11.1

## [0.11.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.10.2...kg-viewer-v0.11.0) (2026-10-13)


### ⚠ BREAKING CHANGES

* **typesetting:** Replace fontSizePt with fontSizeQ in settings and measurement requests, require page dimensions in millimetres, and ignore previous saved preferences without migration.

### Features

* **typesetting:** use Q and mm with a fixed A5 format ([fab83d7](https://github.com/sushichan044/kg/commit/fab83d723ccc5d63cbf7305040b88ef7ac53a0d9))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.11.0

## [0.10.2](https://github.com/sushichan044/kg/compare/kg-viewer-v0.10.1...kg-viewer-v0.10.2) (2026-10-12)


### Bug Fixes

* **core:** keep ASCII sentences consistently sideways ([55f6f2d](https://github.com/sushichan044/kg/commit/55f6f2dbce86c36496aaa3b9d2d1574385d51276))
* **core:** keep ASCII sentences consistently sideways ([a32700c](https://github.com/sushichan044/kg/commit/a32700ca3854d45a9f8591fc9ceeaaed5bbde8c4))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.10.2

## [0.10.1](https://github.com/sushichan044/kg/compare/kg-viewer-v0.10.0...kg-viewer-v0.10.1) (2026-10-11)


### Features

* **core:** combine runs of two or three exclamation or question marks as tate-chu-yoko ([5fe082e](https://github.com/sushichan044/kg/commit/5fe082e3532db2c68836b6b352f1595de1ec4d7d))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.10.1

## [0.10.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.9.5...kg-viewer-v0.10.0) (2026-10-09)


### ⚠ BREAKING CHANGES

* **viewer:** The viewer requires ADR 0006 phase 3 core snapshots. Upgrade core and viewer together; legacy per-grapheme combination has no adapter.

### Features

* **core:** check ruby and emphasis clearance before scoring ([47bddbf](https://github.com/sushichan044/kg/commit/47bddbfbcc6ea539e92bc81b40c53ddfe4aa4576))
* **core:** enforce fixed-pitch ruby and emphasis clearance before scoring ([82b5492](https://github.com/sushichan044/kg/commit/82b5492158b8e684b98e083301ef49e53684c849))


### Code Refactoring

* **viewer:** consume composer-owned render units and decorations ([2fedd3c](https://github.com/sushichan044/kg/commit/2fedd3c2f3eef958e3c12b4d296e63b3471da4b7))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.10.0

## [0.9.5](https://github.com/sushichan044/kg/compare/kg-viewer-v0.9.4...kg-viewer-v0.9.5) (2026-10-08)


### Bug Fixes

* **core:** measure compound punctuation on a full em ([a99554b](https://github.com/sushichan044/kg/commit/a99554b6f8d000372e3397a8a4411166162c2d04))
* **core:** prevent compound punctuation from overlapping closing brackets ([fb6cc61](https://github.com/sushichan044/kg/commit/fb6cc61f670f2783dc936d609ce146796d22baff))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.9.5

## [0.9.4](https://github.com/sushichan044/kg/compare/kg-viewer-v0.9.3...kg-viewer-v0.9.4) (2026-09-10)


### Features

* compile viewer and internal frontend with React Compiler ([6bda522](https://github.com/sushichan044/kg/commit/6bda52229d4b505adb3facd02b6e735457447ba0))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.9.4

## [0.9.3](https://github.com/sushichan044/kg/compare/kg-viewer-v0.9.2...kg-viewer-v0.9.3) (2026-09-10)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.9.3

## [0.9.2](https://github.com/sushichan044/kg/compare/kg-viewer-v0.9.1...kg-viewer-v0.9.2) (2026-09-10)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.9.2

## [0.9.1](https://github.com/sushichan044/kg/compare/kg-viewer-v0.9.0...kg-viewer-v0.9.1) (2026-09-10)


### Bug Fixes

* **viewer:** remove masu-me-era glyph shrink, render glyphs at full cell size ([1c2b423](https://github.com/sushichan044/kg/commit/1c2b423209d68548c64c68bc3ff4eb2dd0e0df2e))
* **viewer:** remove masu-me-era glyph shrink, render glyphs at full cell size ([bc80398](https://github.com/sushichan044/kg/commit/bc803987445abb4c4b81415648fb2706bc8d2f6b))
* **viewer:** widen upright glyph bounds tolerance for font-metric variance ([d48dc42](https://github.com/sushichan044/kg/commit/d48dc424ef4fa7c054f0363ea92bddb3f894ab9c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.9.1

## [0.9.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.8.0...kg-viewer-v0.9.0) (2026-09-05)


### ⚠ BREAKING CHANGES

* **core:** a western word space is a third em instead of a half, nothing at a line head or line end, and resized before any other space. It also leaves the composer as a `kind: "glue"` item with `origin: "source"` rather than as a `kind: "glyph"`, so a manuscript containing Latin text wraps differently and consumers reading `NovelLine.items` see the space on the glue arm.

### Features

* **core:** set the western word space as a third em the line adjustment resizes ([5a8c5d2](https://github.com/sushichan044/kg/commit/5a8c5d208474433e7c0d8d47c55276f7e86f5b64))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.9.0

## [0.8.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.7.0...kg-viewer-v0.8.0) (2026-09-03)


### Bug Fixes

* **viewer:** put a ruby reading and an emphasis mark beside the line, not on it ([bc157b1](https://github.com/sushichan044/kg/commit/bc157b1722ab7ea5aa2d9e594c4cfed7a4c41376))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.8.0

## [0.7.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.6.5...kg-viewer-v0.7.0) (2026-09-02)


### ⚠ BREAKING CHANGES

* **core:** the proofreading API moved from `@sushichan044/kg-core` to `@sushichan044/kg-core/lint`: proofreadManuscript, ProofreadError, ProofreadOptions, ProofreadingReport, ProofreadingRule, ProofreadingRuleMeta, ProofreadingRuleMessages, ProofreadingRuleContext, ParsedProofreadingRule, ComposedProofreadingRule, InvalidRuleOptions, createDefaultProofreadingRules, and every built-in rule with its option types.

### Bug Fixes

* place a ruby reading longer than its base over the character it annotates ([5f529eb](https://github.com/sushichan044/kg/commit/5f529eb3fe1caa7f5bc81b43c3b1dc182a546311))
* **viewer:** run a ruby reading down its line instead of across the page ([ab07be5](https://github.com/sushichan044/kg/commit/ab07be58f4da7778eda950ffcbb902ecf89f429e))


### Miscellaneous Chores

* **core:** split by audience into ., /lint and /plugin ([#99](https://github.com/sushichan044/kg/issues/99)) ([4a562a0](https://github.com/sushichan044/kg/commit/4a562a0d80c16fb031cbd52173dab0b32cc8eb48))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.7.0

## [0.6.5](https://github.com/sushichan044/kg/compare/kg-viewer-v0.6.4...kg-viewer-v0.6.5) (2026-09-01)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.6.5

## [0.6.4](https://github.com/sushichan044/kg/compare/kg-viewer-v0.6.3...kg-viewer-v0.6.4) (2026-09-01)


### Features

* implement JLReq paragraph composition with box-glue adjustment ([#92](https://github.com/sushichan044/kg/issues/92)) ([33fff2c](https://github.com/sushichan044/kg/commit/33fff2cd91916dd52cdf07205da2e3fa53e3e6f2))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.6.4

## [0.6.3](https://github.com/sushichan044/kg/compare/kg-viewer-v0.6.2...kg-viewer-v0.6.3) (2026-08-30)


### Features

* **composer:** model vertical novel typesetting ([#82](https://github.com/sushichan044/kg/issues/82)) ([1c69c7a](https://github.com/sushichan044/kg/commit/1c69c7aadd3e9c67dc60e7942eb3ffaa421c3e63))


### Bug Fixes

* **composer:** preserve ruby readings across line fragments ([#83](https://github.com/sushichan044/kg/issues/83)) ([e3e1e07](https://github.com/sushichan044/kg/commit/e3e1e07f7e26136f632f4170a29c50b5cdf5110d))
* **viewer:** split line-spanning ruby readings ([#77](https://github.com/sushichan044/kg/issues/77)) ([543e0ac](https://github.com/sushichan044/kg/commit/543e0ac2629c4581a4227bd7cf9c2461737fa32e))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.6.3

## [0.6.2](https://github.com/sushichan044/kg/compare/kg-viewer-v0.6.1...kg-viewer-v0.6.2) (2026-08-23)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.6.2

## [0.6.1](https://github.com/sushichan044/kg/compare/kg-viewer-v0.6.0...kg-viewer-v0.6.1) (2026-08-05)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.6.1

## [0.6.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.5.0...kg-viewer-v0.6.0) (2026-08-04)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.6.0

## [0.5.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.4.1...kg-viewer-v0.5.0) (2026-08-04)


### ⚠ BREAKING CHANGES

* **viewer:** draw the ruling, the text, and the diagnostics as layers ([#59](https://github.com/sushichan044/kg/issues/59))

### Features

* **viewer:** draw the ruling, the text, and the diagnostics as layers ([#59](https://github.com/sushichan044/kg/issues/59)) ([a03440d](https://github.com/sushichan044/kg/commit/a03440da2e9315744cc2cdf610772536466a9e4c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.5.0

## [0.4.1](https://github.com/sushichan044/kg/compare/kg-viewer-v0.4.0...kg-viewer-v0.4.1) (2026-08-04)


### Miscellaneous Chores

* **kg-viewer:** Synchronize kg versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.4.1

## [0.4.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.3.0...kg-viewer-v0.4.0) (2026-08-04)


### ⚠ BREAKING CHANGES

* **viewer:** styles.css no longer carries the only stylesheet export, IframeIsolation replaces styleOverrides with a styles injection, and the kgv-annotation-{bold,italic,ruby,emphasis} modifier classes are gone.
* separate manuscript processing stages behind typed contracts ([#43](https://github.com/sushichan044/kg/issues/43))
* **core:** `ManuscriptAppearanceSettings.marginMm` (and `MARGIN_OPTIONS`/`MarginMm`/`isMarginMm`) removed in favor of `fontSizePt`; `ManuscriptGeometry` gains `gridWidthMm`/`gridHeightMm`/`marginInlineMm`/`marginBlockMm`/`fitsPaper`. `paginateManuscript` gains an optional `ManuscriptOffsets` third parameter for document/page/stage line reservations. localStorage schema bumped to v3.

### Features

* **core:** replace minimum-margin appearance with point-based font size and line offsets ([#29](https://github.com/sushichan044/kg/issues/29)) ([21000cb](https://github.com/sushichan044/kg/commit/21000cbd448cbe6c72ce0ff02be223d148354bc0))
* extract reusable manuscript viewer packages ([#24](https://github.com/sushichan044/kg/issues/24)) ([af4647e](https://github.com/sushichan044/kg/commit/af4647e87fb42e618c1ef80a7d22f893cb89a99e))
* improve manuscript preview fidelity and sharing ([#39](https://github.com/sushichan044/kg/issues/39)) ([2822c3d](https://github.com/sushichan044/kg/commit/2822c3d33599d37da3cceaf71ddeb8942e60b069))
* **viewer:** isolate viewer styles in iframe via React portal ([#34](https://github.com/sushichan044/kg/issues/34)) ([5585998](https://github.com/sushichan044/kg/commit/5585998d5020ffc092d66928c4d55edac86159ff))
* **viewer:** make styling and zoom consumer-controlled ([#44](https://github.com/sushichan044/kg/issues/44)) ([38f3492](https://github.com/sushichan044/kg/commit/38f3492ff414bb8cfb527bf0072e7e3052464e29))
* **viewer:** share manuscript state via a context provider ([#31](https://github.com/sushichan044/kg/issues/31)) ([5bfefdb](https://github.com/sushichan044/kg/commit/5bfefdb2fde53578a25f8e4f4ba64d2f08e8fee2))


### Code Refactoring

* separate manuscript processing stages behind typed contracts ([#43](https://github.com/sushichan044/kg/issues/43)) ([4ca2eda](https://github.com/sushichan044/kg/commit/4ca2eda5eaac323c591995dc98f57a1d4b620f5c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.4.0

## [0.3.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.2.0...kg-viewer-v0.3.0) (2026-08-04)


### ⚠ BREAKING CHANGES

* **viewer:** styles.css no longer carries the only stylesheet export, IframeIsolation replaces styleOverrides with a styles injection, and the kgv-annotation-{bold,italic,ruby,emphasis} modifier classes are gone.
* separate manuscript processing stages behind typed contracts ([#43](https://github.com/sushichan044/kg/issues/43))
* **core:** `ManuscriptAppearanceSettings.marginMm` (and `MARGIN_OPTIONS`/`MarginMm`/`isMarginMm`) removed in favor of `fontSizePt`; `ManuscriptGeometry` gains `gridWidthMm`/`gridHeightMm`/`marginInlineMm`/`marginBlockMm`/`fitsPaper`. `paginateManuscript` gains an optional `ManuscriptOffsets` third parameter for document/page/stage line reservations. localStorage schema bumped to v3.

### Features

* **core:** replace minimum-margin appearance with point-based font size and line offsets ([#29](https://github.com/sushichan044/kg/issues/29)) ([21000cb](https://github.com/sushichan044/kg/commit/21000cbd448cbe6c72ce0ff02be223d148354bc0))
* extract reusable manuscript viewer packages ([#24](https://github.com/sushichan044/kg/issues/24)) ([af4647e](https://github.com/sushichan044/kg/commit/af4647e87fb42e618c1ef80a7d22f893cb89a99e))
* improve manuscript preview fidelity and sharing ([#39](https://github.com/sushichan044/kg/issues/39)) ([2822c3d](https://github.com/sushichan044/kg/commit/2822c3d33599d37da3cceaf71ddeb8942e60b069))
* **viewer:** isolate viewer styles in iframe via React portal ([#34](https://github.com/sushichan044/kg/issues/34)) ([5585998](https://github.com/sushichan044/kg/commit/5585998d5020ffc092d66928c4d55edac86159ff))
* **viewer:** make styling and zoom consumer-controlled ([#44](https://github.com/sushichan044/kg/issues/44)) ([38f3492](https://github.com/sushichan044/kg/commit/38f3492ff414bb8cfb527bf0072e7e3052464e29))
* **viewer:** share manuscript state via a context provider ([#31](https://github.com/sushichan044/kg/issues/31)) ([5bfefdb](https://github.com/sushichan044/kg/commit/5bfefdb2fde53578a25f8e4f4ba64d2f08e8fee2))


### Code Refactoring

* separate manuscript processing stages behind typed contracts ([#43](https://github.com/sushichan044/kg/issues/43)) ([4ca2eda](https://github.com/sushichan044/kg/commit/4ca2eda5eaac323c591995dc98f57a1d4b620f5c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.3.0

## [0.2.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.1.0...kg-viewer-v0.2.0) (2026-08-03)


### ⚠ BREAKING CHANGES

* **core:** `ManuscriptAppearanceSettings.marginMm` (and `MARGIN_OPTIONS`/`MarginMm`/`isMarginMm`) removed in favor of `fontSizePt`; `ManuscriptGeometry` gains `gridWidthMm`/`gridHeightMm`/`marginInlineMm`/`marginBlockMm`/`fitsPaper`. `paginateManuscript` gains an optional `ManuscriptOffsets` third parameter for document/page/stage line reservations. localStorage schema bumped to v3.

### Features

* **core:** replace minimum-margin appearance with point-based font size and line offsets ([#29](https://github.com/sushichan044/kg/issues/29)) ([21000cb](https://github.com/sushichan044/kg/commit/21000cbd448cbe6c72ce0ff02be223d148354bc0))
* extract reusable manuscript viewer packages ([#24](https://github.com/sushichan044/kg/issues/24)) ([af4647e](https://github.com/sushichan044/kg/commit/af4647e87fb42e618c1ef80a7d22f893cb89a99e))
* improve manuscript preview fidelity and sharing ([#39](https://github.com/sushichan044/kg/issues/39)) ([2822c3d](https://github.com/sushichan044/kg/commit/2822c3d33599d37da3cceaf71ddeb8942e60b069))
* **viewer:** isolate viewer styles in iframe via React portal ([#34](https://github.com/sushichan044/kg/issues/34)) ([5585998](https://github.com/sushichan044/kg/commit/5585998d5020ffc092d66928c4d55edac86159ff))
* **viewer:** share manuscript state via a context provider ([#31](https://github.com/sushichan044/kg/issues/31)) ([5bfefdb](https://github.com/sushichan044/kg/commit/5bfefdb2fde53578a25f8e4f4ba64d2f08e8fee2))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.2.0

## [0.1.0](https://github.com/sushichan044/kg/compare/kg-viewer-v0.0.5...kg-viewer-v0.1.0) (2026-08-01)


### ⚠ BREAKING CHANGES

* **core:** `ManuscriptAppearanceSettings.marginMm` (and `MARGIN_OPTIONS`/`MarginMm`/`isMarginMm`) removed in favor of `fontSizePt`; `ManuscriptGeometry` gains `gridWidthMm`/`gridHeightMm`/`marginInlineMm`/`marginBlockMm`/`fitsPaper`. `paginateManuscript` gains an optional `ManuscriptOffsets` third parameter for document/page/stage line reservations. localStorage schema bumped to v3.

### Features

* **core:** replace minimum-margin appearance with point-based font size and line offsets ([#29](https://github.com/sushichan044/kg/issues/29)) ([21000cb](https://github.com/sushichan044/kg/commit/21000cbd448cbe6c72ce0ff02be223d148354bc0))
* extract reusable manuscript viewer packages ([#24](https://github.com/sushichan044/kg/issues/24)) ([af4647e](https://github.com/sushichan044/kg/commit/af4647e87fb42e618c1ef80a7d22f893cb89a99e))
* **viewer:** isolate viewer styles in iframe via React portal ([#34](https://github.com/sushichan044/kg/issues/34)) ([5585998](https://github.com/sushichan044/kg/commit/5585998d5020ffc092d66928c4d55edac86159ff))
* **viewer:** share manuscript state via a context provider ([#31](https://github.com/sushichan044/kg/issues/31)) ([5bfefdb](https://github.com/sushichan044/kg/commit/5bfefdb2fde53578a25f8e4f4ba64d2f08e8fee2))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @sushichan044/kg-core bumped to 0.1.0
