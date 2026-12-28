# Changelog

## [0.16.4](https://github.com/sushichan044/kg/compare/kg-core-v0.16.3...kg-core-v0.16.4) (2026-12-28)


### Features

* **viewer:** 書き出しダイアログと題名・著者名の欄を足し、kg アプリで使う ([2953b72](https://github.com/sushichan044/kg/commit/2953b72edf25c18407ce710f993b1d1a8be6e8b5))
* **viewer:** 書き出しダイアログと題名・著者名の欄を足し、kg アプリで使う ([b11e10f](https://github.com/sushichan044/kg/commit/b11e10fd29f49169b4bad5e69f72836e23d24195))

## [0.16.3](https://github.com/sushichan044/kg/compare/kg-core-v0.16.2...kg-core-v0.16.3) (2026-12-27)


### Features

* **viewer:** まとめて直す処理と校正ルールの欄を kg-viewer に移す ([a94815d](https://github.com/sushichan044/kg/commit/a94815de86a59da4a6bf516be64788429ac172d4))
* **viewer:** まとめて直す処理と校正ルールの欄を kg-viewer に移す ([7b4ff81](https://github.com/sushichan044/kg/commit/7b4ff81fa72ba7ba0bae3c842b1605541c3ad713))

## [0.16.2](https://github.com/sushichan044/kg/compare/kg-core-v0.16.1...kg-core-v0.16.2) (2026-12-26)


### Features

* 先頭ページに文字の枠を置けるようにする ([dbfaf18](https://github.com/sushichan044/kg/commit/dbfaf1800bdcdcef6a70fb3e0310c93d78a90363))
* 先頭ページに置く文字の枠を、組版結果に持たせる ([12b3710](https://github.com/sushichan044/kg/commit/12b3710b64813599f3fa79b4cb45cb7778aee204))

## [0.16.1](https://github.com/sushichan044/kg/compare/kg-core-v0.16.0...kg-core-v0.16.1) (2026-12-26)


### Features

* choose the page margins and add a bleed to exported images ([823910d](https://github.com/sushichan044/kg/commit/823910d0a8f9959a2822b3f651d8bf4e1598224b))
* keep the characters and lines when the margins change ([bd731ae](https://github.com/sushichan044/kg/commit/bd731ae1c129c558d705d13c6967738fccdbbd81))
* set the line pitch in Q instead of the line gap ([6074bb0](https://github.com/sushichan044/kg/commit/6074bb02e5fcc6db95141742cabbf72d69d93f2b))
* 余白を指定できるようにし、画像の書き出しに塗り足しを付ける ([77f0581](https://github.com/sushichan044/kg/commit/77f058165d59b206e4d49ac2e2447918630bc16e))

## [0.16.0](https://github.com/sushichan044/kg/compare/kg-core-v0.15.2...kg-core-v0.16.0) (2026-12-26)


### ⚠ BREAKING CHANGES

* **core:** proofreadManuscript は { rules: { "kg/dash": "error" } } の形の設定を受け取る。createDefaultProofreadingRules() は recommended に、consistentKanjiOpeningRule() などは設定での指定に置き換える。kg/fullwidth-japanese-punctuation の警告は kg/no-halfwidth-near-japanese に分けた。

### Features

* **core:** 校正をリンターの形の設定で行い、指摘を自動で直せるようにする ([75c82bb](https://github.com/sushichan044/kg/commit/75c82bb047f0453af7d9ed60a9ef3eef626e8e2a))

## [0.15.2](https://github.com/sushichan044/kg/compare/kg-core-v0.15.1...kg-core-v0.15.2) (2026-12-22)


### Miscellaneous Chores

* **kg-core:** Synchronize kg versions

## [0.15.1](https://github.com/sushichan044/kg/compare/kg-core-v0.15.0...kg-core-v0.15.1) (2026-12-22)


### Bug Fixes

* **core:** bundle hyphen so Vite development servers start ([f783c82](https://github.com/sushichan044/kg/commit/f783c82dd665c947fe319b157b9305217d05ed6a))

## [0.15.0](https://github.com/sushichan044/kg/compare/kg-core-v0.14.0...kg-core-v0.15.0) (2026-12-22)


### Features

* **core:** hyphenate English words at line ends ([06025d6](https://github.com/sushichan044/kg/commit/06025d67f4d1d0c853ec5ae5a82a50cc33a3e68e))
* **core:** keep symbols with half-width numbers and names ([91c3a18](https://github.com/sushichan044/kg/commit/91c3a180afd70a6fb231b50a618234b36f2062a4))
* **core:** set a half-width number with separators as one unit ([937893e](https://github.com/sushichan044/kg/commit/937893eac8975da6ed1007061797c182a915a5b1))
* **core:** set numeral punctuation solid and break oversized units ([edfccec](https://github.com/sushichan044/kg/commit/edfccec0edd1d88786876f888bd50c2686531f28))
* **core:** set quotes and full-width numbers for vertical text ([52b14a3](https://github.com/sushichan044/kg/commit/52b14a32224944fc21fe238b6c1bfc122e577306))
* **typesetting:** avoid leaving one character on the last line of a paragraph ([017cbb0](https://github.com/sushichan044/kg/commit/017cbb04587e854be1e1497d20c6a94853e9f592))
* **typesetting:** choose line breaks by the total strain across a paragraph ([2b999a3](https://github.com/sushichan044/kg/commit/2b999a3d0c2845b5b8df9eb8707fb38cbf509a0e))


### Bug Fixes

* **typesetting:** align character classes with JLReq appendix A ([d53b79c](https://github.com/sushichan044/kg/commit/d53b79c8d5cfcbf90d5f64b6e25462ebb6567e6d))
* **viewer:** 全角の「！？」の縦中横を半角の字形で描く ([c93aaba](https://github.com/sushichan044/kg/commit/c93aabae82f2c0f6e2be158a98362e123567ba63))


### Performance Improvements

* **core:** recompose only the paragraphs that changed ([6862746](https://github.com/sushichan044/kg/commit/6862746f218042a58f1e53e2136bd2ce298c43bb))
* **core:** release line candidates once their line start is done ([71459ce](https://github.com/sushichan044/kg/commit/71459ce5c6bd30f6a173630c14052f3c01fce51d))

## [0.14.0](https://github.com/sushichan044/kg/compare/kg-core-v0.13.0...kg-core-v0.14.0) (2026-11-17)


### ⚠ BREAKING CHANGES

* FontPresetId no longer accepts "gothic", and FontPreset no longer has a measurement field.

### Features

* **core:** add Shaper port and shaped run measurer ([f8a5169](https://github.com/sushichan044/kg/commit/f8a516910f82a7c32ba79f163a1c4c2bf60f5e87))
* **core:** report the horizontal advance of tate-chu-yoko units ([dd9f86d](https://github.com/sushichan044/kg/commit/dd9f86d2d5993d5c4877682e91d4048ca0ae9478)), closes [#210](https://github.com/sushichan044/kg/issues/210)
* **core:** resolve glyph orientation for mixed vertical text ([7a6fbb3](https://github.com/sushichan044/kg/commit/7a6fbb389f47b8252b8bce7b131254081b1cd496)), closes [#191](https://github.com/sushichan044/kg/issues/191)
* **core:** resolve glyph orientation for mixed vertical text ([30f1449](https://github.com/sushichan044/kg/commit/30f14495a94bf191dec4af67c58453e904ad8838)), closes [#191](https://github.com/sushichan044/kg/issues/191)
* measure runs from font files with a Shaper port ([4f9e1ee](https://github.com/sushichan044/kg/commit/4f9e1eebef1dd720093cd69cf3a1a17161ba3b97))


### Bug Fixes

* **core:** give uncovered ruby graphemes a full-width advance ([2d8b9c3](https://github.com/sushichan044/kg/commit/2d8b9c3f8e6668584b00c0a36e522feeec5368f7))
* **core:** keep shaped clusters on grapheme boundaries ([a3d840d](https://github.com/sushichan044/kg/commit/a3d840db434f7efa9d9583499c85eec82798428a))
* **core:** reject empty graphemes for every presentation ([d4279b0](https://github.com/sushichan044/kg/commit/d4279b00437fc64df1a38ae3ff7cdcd330591aa8))
* **core:** reject empty graphemes for every presentation ([3d576e3](https://github.com/sushichan044/kg/commit/3d576e3040d9c2454128a084bec8d56823a43bdc))
* **core:** ルビの収録外の字を全角幅で組む ([4b96e2a](https://github.com/sushichan044/kg/commit/4b96e2a5f24ff6f3e810e1de5ebbb3cba938b96e))
* remove the Gothic font preset ([1dc2ed9](https://github.com/sushichan044/kg/commit/1dc2ed967b369a4f72bc1d6f37b4a81ad4492fef))
* **viewer:** draw logically measured Western glyphs at half width ([d27f7cf](https://github.com/sushichan044/kg/commit/d27f7cfd60960fd4227509021085221a38c216f8))
* **viewer:** draw upright half-width forms at their composed advance ([89a072e](https://github.com/sushichan044/kg/commit/89a072e90d474284549fa868ee6b543de17a0d15))
* **viewer:** keep a half-width mark in the one-em cell of its base ([527f9ac](https://github.com/sushichan044/kg/commit/527f9acca106f32e3a31af9af8cedfbb6ff724a5))
* **viewer:** keep paragraph newlines when copying shrunk paragraph ends ([2efdb6e](https://github.com/sushichan044/kg/commit/2efdb6ec6e8ae422cb068ec19d84e259a156d450))
* **viewer:** make selected and copied text match the manuscript ([9efee98](https://github.com/sushichan044/kg/commit/9efee98ad0a1beb5b8bcc0db04a6f44f6fa19474))
* **viewer:** 収録外の正立字を代替フォントだけで描いてこまの中央に置く ([8024568](https://github.com/sushichan044/kg/commit/8024568cac7b14b5d3d1f6e6cacd64c2ab0c4bed)), closes [#219](https://github.com/sushichan044/kg/issues/219)
* **viewer:** 縦中横を text-combine-upright を使わずに描く ([cff0916](https://github.com/sushichan044/kg/commit/cff0916a29a55b6df4f386840ffa64b58068c59a))
* **viewer:** 縦書きで正立させた収録外の欧字を字幅の中央に置く ([ce7483b](https://github.com/sushichan044/kg/commit/ce7483b7fcda6edf5f058514e154c197d47ecc44))


### Performance Improvements

* **core:** look up grapheme ends once per run ([48bff7a](https://github.com/sushichan044/kg/commit/48bff7a308bc198b5a05de86a3279fe6dfed9a89))


### Reverts

* **viewer:** drop the half-width workaround for logically measured glyphs ([24c0f16](https://github.com/sushichan044/kg/commit/24c0f1699db502369236c539364cc96fe9fc83f1))

## [0.13.0](https://github.com/sushichan044/kg/compare/kg-core-v0.12.2...kg-core-v0.13.0) (2026-11-11)


### Bug Fixes

* **core:** detect halfwidth punctuation beside astral kanji ([401d92c](https://github.com/sushichan044/kg/commit/401d92c53516479ce151bcbdfc2d9beefd76266b))
* harden the local server and clean up audit findings ([a36c90e](https://github.com/sushichan044/kg/commit/a36c90e8bdffb42f95262a0c290497daab58451d))

## [0.12.2](https://github.com/sushichan044/kg/compare/kg-core-v0.12.1...kg-core-v0.12.2) (2026-11-03)


### Features

* **viewer:** add folios and print-ready PNG export ([73ae4bc](https://github.com/sushichan044/kg/commit/73ae4bcb225d05d8d2785057d5ab61598ee19f6d))
* **viewer:** add folios and print-ready PNG export ([90a3d75](https://github.com/sushichan044/kg/commit/90a3d755eceeadf321e281ca16940a3aae98ac18))

## [0.12.1](https://github.com/sushichan044/kg/compare/kg-core-v0.12.0...kg-core-v0.12.1) (2026-11-03)


### Bug Fixes

* **core:** avoid excessive spacing in paragraph composition ([1c48557](https://github.com/sushichan044/kg/commit/1c4855702b4147936a3c6c2f945310a35787b849))
* **core:** compare expansion badness with an em-scale tolerance ([2c2775f](https://github.com/sushichan044/kg/commit/2c2775fe4b89f3bf90773f75354e1d64ebd20a44))
* **core:** penalize excessive paragraph spacing before line counts ([968e5b4](https://github.com/sushichan044/kg/commit/968e5b420852567ffa4e5343fc69825b98367179))
* **core:** sum final expansion badness across all gaps ([e785c2e](https://github.com/sushichan044/kg/commit/e785c2e83e14fa921149011a2c8d04c68d7a3144))

## [0.12.0](https://github.com/sushichan044/kg/compare/kg-core-v0.11.3...kg-core-v0.12.0) (2026-11-03)


### Miscellaneous Chores

* **kg-core:** Synchronize kg versions

## [0.11.3](https://github.com/sushichan044/kg/compare/kg-core-v0.11.2...kg-core-v0.11.3) (2026-11-02)


### Features

* **typography:** share font preparation and add Rin Mincho ([2013524](https://github.com/sushichan044/kg/commit/20135242245e0390afc388c376e637e50eb8dfbf))
* **typography:** share font preparation and measured composition ([e7c1f7d](https://github.com/sushichan044/kg/commit/e7c1f7def156eff4f85d84279b427d1fe1cc495c))

## [0.11.2](https://github.com/sushichan044/kg/compare/kg-core-v0.11.1...kg-core-v0.11.2) (2026-10-29)


### Features

* **composition:** add fixed A6 41-character format ([a88ad23](https://github.com/sushichan044/kg/commit/a88ad2344ea5867ca73dfe64628bd6bec63c77c6))
* **composition:** add fixed A6 41-character format ([1f4ef58](https://github.com/sushichan044/kg/commit/1f4ef586b068da6c45cb25452f78e12e29e94507))
* **core:** support configurable sentence-ending symbols ([52b358b](https://github.com/sushichan044/kg/commit/52b358b3ab4a65fe453aed0a84fafb0c4d38c71c))
* **core:** support configurable sentence-ending symbols ([f92a796](https://github.com/sushichan044/kg/commit/f92a796c4dcf805f2449bc077f8290c25086d772))


### Bug Fixes

* **composition:** set A6 line gaps to 7H ([f79eaf0](https://github.com/sushichan044/kg/commit/f79eaf0eb6b1c2aa6e0c6fc5a024fc47bb904183))
* **composition:** use 16mm inner and 10mm outer A6 margins ([fc6f033](https://github.com/sushichan044/kg/commit/fc6f033ed79e78aebfcfebbb960e9bd4ab952a6e))
* **core:** handle configured sentence-ending graphemes consistently ([749a104](https://github.com/sushichan044/kg/commit/749a1044de99db974a05c35535094e65b0a6c936))

## [0.11.1](https://github.com/sushichan044/kg/compare/kg-core-v0.11.0...kg-core-v0.11.1) (2026-10-14)


### Miscellaneous Chores

* **kg-core:** Synchronize kg versions

## [0.11.0](https://github.com/sushichan044/kg/compare/kg-core-v0.10.2...kg-core-v0.11.0) (2026-10-13)


### ⚠ BREAKING CHANGES

* **typesetting:** Replace fontSizePt with fontSizeQ in settings and measurement requests, require page dimensions in millimetres, and ignore previous saved preferences without migration.

### Features

* **typesetting:** use Q and mm with a fixed A5 format ([fab83d7](https://github.com/sushichan044/kg/commit/fab83d723ccc5d63cbf7305040b88ef7ac53a0d9))

## [0.10.2](https://github.com/sushichan044/kg/compare/kg-core-v0.10.1...kg-core-v0.10.2) (2026-10-12)


### Bug Fixes

* **core:** keep ASCII sentences consistently sideways ([55f6f2d](https://github.com/sushichan044/kg/commit/55f6f2dbce86c36496aaa3b9d2d1574385d51276))
* **core:** keep ASCII sentences consistently sideways ([a32700c](https://github.com/sushichan044/kg/commit/a32700ca3854d45a9f8591fc9ceeaaed5bbde8c4))
* **core:** preserve standalone dotted abbreviations ([c622877](https://github.com/sushichan044/kg/commit/c62287706d1b0216790437393596d541b5955664))

## [0.10.1](https://github.com/sushichan044/kg/compare/kg-core-v0.10.0...kg-core-v0.10.1) (2026-10-11)


### Features

* **core:** combine runs of two or three exclamation or question marks as tate-chu-yoko ([5fe082e](https://github.com/sushichan044/kg/commit/5fe082e3532db2c68836b6b352f1595de1ec4d7d))
* **core:** combine runs of two or three exclamation or question marks as tate-chu-yoko ([31c56fc](https://github.com/sushichan044/kg/commit/31c56fcceca5ea25c80cdbf977f73915cd7f96d0))


### Bug Fixes

* **core:** keep combined exclamation runs out of the line head ([5c02f16](https://github.com/sushichan044/kg/commit/5c02f1653c301fb134836c21a755374e88123909))

## [0.10.0](https://github.com/sushichan044/kg/compare/kg-core-v0.9.5...kg-core-v0.10.0) (2026-10-09)


### ⚠ BREAKING CHANGES

* **core:** NovelLine uses explicit single/combined units, exact/shared source placements, and positioned ruby/emphasis. Plugin measurers now accept run requests and return advance or clustered results; the old glyph, presentation-group, and inline-measurement contracts are removed.

### Features

* **core:** allocate group readings through paragraph continuation states ([b1d953a](https://github.com/sushichan044/kg/commit/b1d953a7257fd0a97f844b7d4252fdb835e09fe9))
* **core:** apply proportional jukugo ruby spacing ([5352e45](https://github.com/sushichan044/kg/commit/5352e45a3fe67a6ca64b5a05cf0693a78b2c5020))
* **core:** check ruby and emphasis clearance before scoring ([47bddbf](https://github.com/sushichan044/kg/commit/47bddbfbcc6ea539e92bc81b40c53ddfe4aa4576))
* **core:** enforce fixed-pitch ruby and emphasis clearance before scoring ([82b5492](https://github.com/sushichan044/kg/commit/82b5492158b8e684b98e083301ef49e53684c849))
* **core:** jointly arrange jukugo readings within candidate lines ([090b19f](https://github.com/sushichan044/kg/commit/090b19fda19a2608c12607f4adfb6753c91ae765))
* **core:** refine jukugo ruby placement and spacing ([e04cd0d](https://github.com/sushichan044/kg/commit/e04cd0d9ea7462c07be10be7c678ba82e69d9b9e))
* **core:** resolve contextual mono and group ruby before line scoring ([719d28c](https://github.com/sushichan044/kg/commit/719d28cf30d40ba5e03670a3441fccd756e93069))
* **core:** resolve contextual mono and group ruby before scoring ([13d5c65](https://github.com/sushichan044/kg/commit/13d5c657f5738e84ed1395cb42dd0f7b5bac5eb0))
* **core:** resolve contextual ruby and binding boundaries ([3a89326](https://github.com/sushichan044/kg/commit/3a89326c98fec14fa32d04ac79843f5e2a43810c))
* **core:** resolve contextual ruby and binding boundaries ([d6b23da](https://github.com/sushichan044/kg/commit/d6b23daa987782e8312b5616b8a4ac3eec662abd))


### Performance Improvements

* **core:** index ruby fragments during source validation ([45d2588](https://github.com/sushichan044/kg/commit/45d2588b70b4ac2af7e46600f0b7d27f54a532b2))
* **core:** reuse candidate lines across fitness states ([6650c82](https://github.com/sushichan044/kg/commit/6650c82c3ea3e604c1df1d78a5a7bb59251cc349))


### Code Refactoring

* **core:** publish ADR 0006 layout and measurement contracts ([e09dc85](https://github.com/sushichan044/kg/commit/e09dc85a0e8d997b43b2718f7bceb2c840c1fd21))

## [0.9.5](https://github.com/sushichan044/kg/compare/kg-core-v0.9.4...kg-core-v0.9.5) (2026-10-08)


### Bug Fixes

* **core:** measure compound punctuation on a full em ([a99554b](https://github.com/sushichan044/kg/commit/a99554b6f8d000372e3397a8a4411166162c2d04))
* **core:** prevent compound punctuation from overlapping closing brackets ([fb6cc61](https://github.com/sushichan044/kg/commit/fb6cc61f670f2783dc936d609ce146796d22baff))

## [0.9.4](https://github.com/sushichan044/kg/compare/kg-core-v0.9.3...kg-core-v0.9.4) (2026-09-10)


### Miscellaneous Chores

* **kg-core:** Synchronize kg versions

## [0.9.3](https://github.com/sushichan044/kg/compare/kg-core-v0.9.2...kg-core-v0.9.3) (2026-09-10)


### Bug Fixes

* **core:** set upright Latin against kana solid, per JLReq 3.2.4 ([9e9fce1](https://github.com/sushichan044/kg/commit/9e9fce10b0d1e159ed2beb03239d05b79607837e))
* **core:** set upright Latin against kana solid, per JLReq 3.2.4 ([6029441](https://github.com/sushichan044/kg/commit/6029441a46aed9e24aad789d5467fc10bb741e90))

## [0.9.2](https://github.com/sushichan044/kg/compare/kg-core-v0.9.1...kg-core-v0.9.2) (2026-09-10)


### Features

* **core:** apply JLReq final spacing expansion ([a374bb5](https://github.com/sushichan044/kg/commit/a374bb55f09767a0f93f5e1170c99c5aa47e3d35))
* **core:** implement JLReq final spacing expansion ([227b08c](https://github.com/sushichan044/kg/commit/227b08cd953f328dc6383c47a097b1994f39c061))


### Bug Fixes

* **core:** preserve finite spacing limits ([5663421](https://github.com/sushichan044/kg/commit/56634212917295cccf0befdce41a0265108bb302))


### Performance Improvements

* **core:** speed up paragraph line-break optimizer's hot path ([263abc9](https://github.com/sushichan044/kg/commit/263abc92665e6c9f04b4ee08e4511c916e54836d))

## [0.9.1](https://github.com/sushichan044/kg/compare/kg-core-v0.9.0...kg-core-v0.9.1) (2026-09-10)


### Miscellaneous Chores

* **kg-core:** Synchronize kg versions

## [0.9.0](https://github.com/sushichan044/kg/compare/kg-core-v0.8.0...kg-core-v0.9.0) (2026-09-05)


### ⚠ BREAKING CHANGES

* **core:** a western word space is a third em instead of a half, nothing at a line head or line end, and resized before any other space. It also leaves the composer as a `kind: "glue"` item with `origin: "source"` rather than as a `kind: "glyph"`, so a manuscript containing Latin text wraps differently and consumers reading `NovelLine.items` see the space on the glue arm.
* **core:** a line whose overflow is smaller than the アキ at its line end no longer takes part of it. Such lines now squeeze visible space instead, or break elsewhere, so both the widths and the line breaks change.
* **core:** a line that falls short or overflows spreads the difference over every space of the stage that pays for it, so glue widths inside such a line change even though the line breaks in the same place.
* **core:** a turned-over line beginning with an opening bracket is set flush against the line head instead of a half em in, so the same manuscript breaks differently wherever such a line occurs.

### Features

* **core:** give a turned-over line head its own opening-bracket space ([fffec2a](https://github.com/sushichan044/kg/commit/fffec2ab94feea78e3b5fa34e2e9b4251f654f8a))
* **core:** set the western word space as a third em the line adjustment resizes ([5a8c5d2](https://github.com/sushichan044/kg/commit/5a8c5d208474433e7c0d8d47c55276f7e86f5b64))
* **core:** spend one stage of line adjustment across all its spaces at once ([df4c96a](https://github.com/sushichan044/kg/commit/df4c96a239d3a217f480ae58304c725148418f8d))
* **core:** take a line-end アキ whole or leave it, never a width in between ([0958b57](https://github.com/sushichan044/kg/commit/0958b5741bcee1aff471649af17e08e024f561e0))


### Bug Fixes

* **core:** keep a character's own アキ to glue, and say the stages right ([905f741](https://github.com/sushichan044/kg/commit/905f741043bf2529de3f0a510f0c6b90c2f0df8d))


### Performance Improvements

* **core:** build the adjustment units of one direction only ([e3d85d3](https://github.com/sushichan044/kg/commit/e3d85d318ac9c21ee3d5014a6b0cc4b01347e373))

## [0.8.0](https://github.com/sushichan044/kg/compare/kg-core-v0.7.0...kg-core-v0.8.0) (2026-09-03)


### ⚠ BREAKING CHANGES

* **core:** 括弧・句読点・中点類・ハイフン類・和字間隔のまわりのアキが伸びなくなり、 和文と欧文/連数字/単位記号の間は二分アキまで伸びるようになったため、行が不足するときの glue の分配と、それに伴う行分割が変わる。

### Features

* **core:** expand inter-character space only where JLReq 表6 admits it ([ee59eb3](https://github.com/sushichan044/kg/commit/ee59eb399a6bd0e98b642dce6fd45a4c477fc388))

## [0.7.0](https://github.com/sushichan044/kg/compare/kg-core-v0.6.5...kg-core-v0.7.0) (2026-09-02)


### ⚠ BREAKING CHANGES

* **core:** 中点類の前後・和文と欧文/連数字/単位記号の間に四分アキが入り、句読点や 括弧が連続する箇所の余分な二分アキが消えるため、同じ原稿でも行分割と glue の幅が変わる。 行中の句点類の後ろのアキと行頭の始め括弧類のアキは詰められなくなった。
* **core:** the proofreading API moved from `@sushichan044/kg-core` to `@sushichan044/kg-core/lint`: proofreadManuscript, ProofreadError, ProofreadOptions, ProofreadingReport, ProofreadingRule, ProofreadingRuleMeta, ProofreadingRuleMessages, ProofreadingRuleContext, ParsedProofreadingRule, ComposedProofreadingRule, InvalidRuleOptions, createDefaultProofreadingRules, and every built-in rule with its option types.

### Features

* **core:** set inter-character space from the JLReq spacing tables ([ed6e9de](https://github.com/sushichan044/kg/commit/ed6e9deacc895f1f598d8b1a84e36b898fa463b5))


### Bug Fixes

* **core:** centre a base character in the box a longer ruby widens ([1767226](https://github.com/sushichan044/kg/commit/1767226d0e192bee5edb63f7aeb27141d927d95c))
* place a ruby reading longer than its base over the character it annotates ([5f529eb](https://github.com/sushichan044/kg/commit/5f529eb3fe1caa7f5bc81b43c3b1dc182a546311))


### Miscellaneous Chores

* **core:** split by audience into ., /lint and /plugin ([#99](https://github.com/sushichan044/kg/issues/99)) ([4a562a0](https://github.com/sushichan044/kg/commit/4a562a0d80c16fb031cbd52173dab0b32cc8eb48))

## [0.6.5](https://github.com/sushichan044/kg/compare/kg-core-v0.6.4...kg-core-v0.6.5) (2026-09-01)


### Bug Fixes

* **core:** spend the invisible line-end half-em before visible space ([#95](https://github.com/sushichan044/kg/issues/95)) ([277d627](https://github.com/sushichan044/kg/commit/277d627287e12e118a0778cf5be5346d9071c5f5))

## [0.6.4](https://github.com/sushichan044/kg/compare/kg-core-v0.6.3...kg-core-v0.6.4) (2026-09-01)


### Features

* implement JLReq paragraph composition with box-glue adjustment ([#92](https://github.com/sushichan044/kg/issues/92)) ([33fff2c](https://github.com/sushichan044/kg/commit/33fff2cd91916dd52cdf07205da2e3fa53e3e6f2))

## [0.6.3](https://github.com/sushichan044/kg/compare/kg-core-v0.6.2...kg-core-v0.6.3) (2026-08-30)


### Features

* **composer:** model vertical novel typesetting ([#82](https://github.com/sushichan044/kg/issues/82)) ([1c69c7a](https://github.com/sushichan044/kg/commit/1c69c7aadd3e9c67dc60e7942eb3ffaa421c3e63))


### Bug Fixes

* **composer:** preserve ruby readings across line fragments ([#83](https://github.com/sushichan044/kg/issues/83)) ([e3e1e07](https://github.com/sushichan044/kg/commit/e3e1e07f7e26136f632f4170a29c50b5cdf5110d))

## [0.6.2](https://github.com/sushichan044/kg/compare/kg-core-v0.6.1...kg-core-v0.6.2) (2026-08-23)


### Features

* **composer:** hang punctuation gaps at wrap boundaries ([#74](https://github.com/sushichan044/kg/issues/74)) ([ab45fff](https://github.com/sushichan044/kg/commit/ab45fff41a98ef4b55ba3cbec1872ed0c70ca87f))

## [0.6.1](https://github.com/sushichan044/kg/compare/kg-core-v0.6.0...kg-core-v0.6.1) (2026-08-05)


### Bug Fixes

* **proofreading:** suggest a plain form for variant-character findings ([#67](https://github.com/sushichan044/kg/issues/67)) ([6f2135b](https://github.com/sushichan044/kg/commit/6f2135b9b5fcddb55d06b2a9c2377726c39c5bbc))

## [0.6.0](https://github.com/sushichan044/kg/compare/kg-core-v0.5.0...kg-core-v0.6.0) (2026-08-04)


### ⚠ BREAKING CHANGES

* **core:** make the preferred dash configurable ([#62](https://github.com/sushichan044/kg/issues/62))

### Features

* **core:** make the preferred dash configurable ([#62](https://github.com/sushichan044/kg/issues/62)) ([52626d2](https://github.com/sushichan044/kg/commit/52626d2e8c7f893da947b602ec6136d79e5e4938))

## [0.5.0](https://github.com/sushichan044/kg/compare/kg-core-v0.4.1...kg-core-v0.5.0) (2026-08-04)


### ⚠ BREAKING CHANGES

* kg/paragraph-leading-character is replaced by kg/paragraph-opening, and ParagraphLeadingCharacterOptions.allowedCharacters becomes ParagraphOpeningOptions.openingBrackets.

### Features

* expand the built-in proofreading rules to cover Japanese novel style ([#56](https://github.com/sushichan044/kg/issues/56)) ([9e74604](https://github.com/sushichan044/kg/commit/9e74604503a84aa848398d518bb20c88d7d30ae6))

## [0.4.1](https://github.com/sushichan044/kg/compare/kg-core-v0.4.0...kg-core-v0.4.1) (2026-08-04)


### Features

* add Kakuyomu notation support ([#51](https://github.com/sushichan044/kg/issues/51)) ([acd3384](https://github.com/sushichan044/kg/commit/acd33841454b5d4634a56d13b380761c98801897))

## [0.4.0](https://github.com/sushichan044/kg/compare/kg-core-v0.3.0...kg-core-v0.4.0) (2026-08-04)


### ⚠ BREAKING CHANGES

* **viewer:** styles.css no longer carries the only stylesheet export, IframeIsolation replaces styleOverrides with a styles injection, and the kgv-annotation-{bold,italic,ruby,emphasis} modifier classes are gone.
* separate manuscript processing stages behind typed contracts ([#43](https://github.com/sushichan044/kg/issues/43))
* **core:** `ManuscriptAppearanceSettings.marginMm` (and `MARGIN_OPTIONS`/`MarginMm`/`isMarginMm`) removed in favor of `fontSizePt`; `ManuscriptGeometry` gains `gridWidthMm`/`gridHeightMm`/`marginInlineMm`/`marginBlockMm`/`fitsPaper`. `paginateManuscript` gains an optional `ManuscriptOffsets` third parameter for document/page/stage line reservations. localStorage schema bumped to v3.

### Features

* **core:** replace minimum-margin appearance with point-based font size and line offsets ([#29](https://github.com/sushichan044/kg/issues/29)) ([21000cb](https://github.com/sushichan044/kg/commit/21000cbd448cbe6c72ce0ff02be223d148354bc0))
* extract reusable manuscript viewer packages ([#24](https://github.com/sushichan044/kg/issues/24)) ([af4647e](https://github.com/sushichan044/kg/commit/af4647e87fb42e618c1ef80a7d22f893cb89a99e))
* improve manuscript preview fidelity and sharing ([#39](https://github.com/sushichan044/kg/issues/39)) ([2822c3d](https://github.com/sushichan044/kg/commit/2822c3d33599d37da3cceaf71ddeb8942e60b069))
* **viewer:** make styling and zoom consumer-controlled ([#44](https://github.com/sushichan044/kg/issues/44)) ([38f3492](https://github.com/sushichan044/kg/commit/38f3492ff414bb8cfb527bf0072e7e3052464e29))
* **viewer:** share manuscript state via a context provider ([#31](https://github.com/sushichan044/kg/issues/31)) ([5bfefdb](https://github.com/sushichan044/kg/commit/5bfefdb2fde53578a25f8e4f4ba64d2f08e8fee2))


### Code Refactoring

* separate manuscript processing stages behind typed contracts ([#43](https://github.com/sushichan044/kg/issues/43)) ([4ca2eda](https://github.com/sushichan044/kg/commit/4ca2eda5eaac323c591995dc98f57a1d4b620f5c))

## [0.3.0](https://github.com/sushichan044/kg/compare/kg-core-v0.2.0...kg-core-v0.3.0) (2026-08-04)


### ⚠ BREAKING CHANGES

* **viewer:** styles.css no longer carries the only stylesheet export, IframeIsolation replaces styleOverrides with a styles injection, and the kgv-annotation-{bold,italic,ruby,emphasis} modifier classes are gone.
* separate manuscript processing stages behind typed contracts ([#43](https://github.com/sushichan044/kg/issues/43))
* **core:** `ManuscriptAppearanceSettings.marginMm` (and `MARGIN_OPTIONS`/`MarginMm`/`isMarginMm`) removed in favor of `fontSizePt`; `ManuscriptGeometry` gains `gridWidthMm`/`gridHeightMm`/`marginInlineMm`/`marginBlockMm`/`fitsPaper`. `paginateManuscript` gains an optional `ManuscriptOffsets` third parameter for document/page/stage line reservations. localStorage schema bumped to v3.

### Features

* **core:** replace minimum-margin appearance with point-based font size and line offsets ([#29](https://github.com/sushichan044/kg/issues/29)) ([21000cb](https://github.com/sushichan044/kg/commit/21000cbd448cbe6c72ce0ff02be223d148354bc0))
* extract reusable manuscript viewer packages ([#24](https://github.com/sushichan044/kg/issues/24)) ([af4647e](https://github.com/sushichan044/kg/commit/af4647e87fb42e618c1ef80a7d22f893cb89a99e))
* improve manuscript preview fidelity and sharing ([#39](https://github.com/sushichan044/kg/issues/39)) ([2822c3d](https://github.com/sushichan044/kg/commit/2822c3d33599d37da3cceaf71ddeb8942e60b069))
* **viewer:** make styling and zoom consumer-controlled ([#44](https://github.com/sushichan044/kg/issues/44)) ([38f3492](https://github.com/sushichan044/kg/commit/38f3492ff414bb8cfb527bf0072e7e3052464e29))
* **viewer:** share manuscript state via a context provider ([#31](https://github.com/sushichan044/kg/issues/31)) ([5bfefdb](https://github.com/sushichan044/kg/commit/5bfefdb2fde53578a25f8e4f4ba64d2f08e8fee2))


### Code Refactoring

* separate manuscript processing stages behind typed contracts ([#43](https://github.com/sushichan044/kg/issues/43)) ([4ca2eda](https://github.com/sushichan044/kg/commit/4ca2eda5eaac323c591995dc98f57a1d4b620f5c))

## [0.2.0](https://github.com/sushichan044/kg/compare/kg-core-v0.1.0...kg-core-v0.2.0) (2026-08-03)


### ⚠ BREAKING CHANGES

* **core:** `ManuscriptAppearanceSettings.marginMm` (and `MARGIN_OPTIONS`/`MarginMm`/`isMarginMm`) removed in favor of `fontSizePt`; `ManuscriptGeometry` gains `gridWidthMm`/`gridHeightMm`/`marginInlineMm`/`marginBlockMm`/`fitsPaper`. `paginateManuscript` gains an optional `ManuscriptOffsets` third parameter for document/page/stage line reservations. localStorage schema bumped to v3.

### Features

* **core:** replace minimum-margin appearance with point-based font size and line offsets ([#29](https://github.com/sushichan044/kg/issues/29)) ([21000cb](https://github.com/sushichan044/kg/commit/21000cbd448cbe6c72ce0ff02be223d148354bc0))
* extract reusable manuscript viewer packages ([#24](https://github.com/sushichan044/kg/issues/24)) ([af4647e](https://github.com/sushichan044/kg/commit/af4647e87fb42e618c1ef80a7d22f893cb89a99e))
* improve manuscript preview fidelity and sharing ([#39](https://github.com/sushichan044/kg/issues/39)) ([2822c3d](https://github.com/sushichan044/kg/commit/2822c3d33599d37da3cceaf71ddeb8942e60b069))
* **viewer:** share manuscript state via a context provider ([#31](https://github.com/sushichan044/kg/issues/31)) ([5bfefdb](https://github.com/sushichan044/kg/commit/5bfefdb2fde53578a25f8e4f4ba64d2f08e8fee2))

## [0.1.0](https://github.com/sushichan044/kg/compare/kg-core-v0.0.5...kg-core-v0.1.0) (2026-08-01)


### ⚠ BREAKING CHANGES

* **core:** `ManuscriptAppearanceSettings.marginMm` (and `MARGIN_OPTIONS`/`MarginMm`/`isMarginMm`) removed in favor of `fontSizePt`; `ManuscriptGeometry` gains `gridWidthMm`/`gridHeightMm`/`marginInlineMm`/`marginBlockMm`/`fitsPaper`. `paginateManuscript` gains an optional `ManuscriptOffsets` third parameter for document/page/stage line reservations. localStorage schema bumped to v3.

### Features

* **core:** replace minimum-margin appearance with point-based font size and line offsets ([#29](https://github.com/sushichan044/kg/issues/29)) ([21000cb](https://github.com/sushichan044/kg/commit/21000cbd448cbe6c72ce0ff02be223d148354bc0))
* extract reusable manuscript viewer packages ([#24](https://github.com/sushichan044/kg/issues/24)) ([af4647e](https://github.com/sushichan044/kg/commit/af4647e87fb42e618c1ef80a7d22f893cb89a99e))
* **viewer:** share manuscript state via a context provider ([#31](https://github.com/sushichan044/kg/issues/31)) ([5bfefdb](https://github.com/sushichan044/kg/commit/5bfefdb2fde53578a25f8e4f4ba64d2f08e8fee2))
