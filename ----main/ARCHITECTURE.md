# アーキテクチャ設計書 - 寄り道マップ

## 1. システムアーキテクチャ概要

### 1.1 全体構成図

```
┌─────────────────────────────────────────────────────────┐
│                  User Browser                           │
│  ┌──────────────────────────────────────────────────┐  │
│  │          Frontend (HTML/CSS/JavaScript)          │  │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐ │  │
│  │  │   HTML UI  │  │  CSS Theme │  │ JS Logic   │ │  │
│  │  └────────────┘  └────────────┘  └────────────┘ │  │
│  │         ▼                                         │  │
│  │  ┌──────────────────────────────────────┐       │  │
│  │  │     Leaflet Map Renderer             │       │  │
│  │  └──────────────────────────────────────┘       │  │
│  └──────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
              ▼           ▼            ▼
        ┌─────────┬─────────┬──────────┐
        │         │         │          │
  [Nominatim]  [OSRM]  [OSM Tiles]
  Geocoding   Routing   (Map Data)
```

### 1.2 技術スタック

| レイヤー | 技術 | 用途 |
|---------|------|------|
| **UI フレームワーク** | HTML5 | ページ構造 |
| | CSS3 | ダークテーマスタイル |
| | Vanilla JavaScript | ロジック・イベント処理 |
| **地図表示** | Leaflet 1.9.4 | インタラクティブ地図 |
| **地図データ** | OpenStreetMap | ベースマップ |
| **ルーティング API** | OSRM | 3つの移動手段対応 |
| **ジオコーディング API** | Nominatim | 住所↔座標変換 |

### 1.3 依存関係

```
index.html
├── Leaflet CSS (CDN)
├── styles.css (ローカル)
├── Leaflet JS (CDN)
└── script.js (ローカル)
    ├── Nominatim API
    ├── OSRM API
    └── OpenStreetMap Tiles
```

---

## 2. ファイル構成と責務

### 2.1 ファイルツリー

```
寄り道マップ/
├── index.html              # ページレイアウト
├── script.js               # メインロジック
├── styles.css              # UI スタイリング
├── README.md               # ユーザーガイド
├── SPECIFICATION.md        # 仕様書
├── ARCHITECTURE.md         # このファイル
├── .gitignore              # Git設定
├── github/
│   ├── copilot-instructions.md  # AI開発ガイド
│   └── SKILLS.md                # AI技術記録
└── .git/                   # Git履歴
```

### 2.2 ファイル責務

#### **index.html** (約80行)
```
責務:
  - ページ全体の HTML 構造構築
  - フォーム要素の配置
  - 地図パネルの定義

含む要素:
  - ヘッダー (hero)
  - 入力フォーム (出発地, 目的地, 移動手段, 寄り道時間)
  - 検索パネル (チェーン店, キーワード)
  - 地図表示エリア
  - 検索結果表示
  - ステータス表示
```

#### **script.js** (約500行)
```
責務:
  - ルート計算のコアロジック
  - API 呼び出しの管理
  - 地図操作（Leaflet）
  - ユーザー入力処理
  - 時間計算

主要関数:
  - initMap()           # 初期化
  - calculateRoute()    # ルート計算
  - searchPlacesAuto()  # スポット検索
  - geocode()           # ジオコーディング
  - findPlaces()        # キーワード検索
  - displaySummary()    # 結果表示
```

#### **styles.css** (約250行)
```
責務:
  - UI のダークテーマスタイリング
  - レスポンシブレイアウト
  - ボタン・フォーム・カードなど部品のスタイル

要素:
  - .app-shell          # レイアウトコンテナ
  - .hero               # ヘッダー
  - .card               # カード部品
  - .field-grid         # フォーム配置
  - .map-card           # 地図パネル
  - .places-list        # 検索結果リスト
```

---

## 3. データフロー

### 3.1 ルート計算フロー

```
[ユーザー入力]
    ▼
出発地・目的地・移動手段・寄り道時間を入力
    ▼
[validateInput()]
    ▼
[geocode(start)]  ──→  Nominatim API  ──→  { lat, lon }
    ▼
[geocode(end)]    ──→  Nominatim API  ──→  { lat, lon }
    ▼
[directRoute]     ──→  OSRM API  ──→  directDuration
    ▼
[searchSpots]
├─ searchPlacesAuto('カフェ')     ──→  Nominatim API
├─ searchPlacesAuto('公園')       ──→  Nominatim API
└─ searchPlacesAuto('神社')       ──→  Nominatim API
    ▼
[buildCoords]
coordsArray = [start, spot1, spot2, ..., end]
    ▼
[calculateRoute]  ──→  OSRM API  ──→  { geometry, duration, distance }
    ▼
[clearMapLayers()]
    ▼
[displayRoute]
├─ L.polyline()      # ルート線表示
├─ L.circleMarker()  # マーカー配置
└─ map.fitBounds()   # 地図自動調整
    ▼
[displaySummary()]
├─ calculateSegments()
└─ updateUI with 詳細情報
    ▼
[setStatus()]  → 成功メッセージ表示
```

### 3.2 検索フロー

#### **チェーン店選択**
```
chainSelect change event
    ▼
get selected value
    ▼
set placeQuery value
    ▼
call findPlaces()
    ▼
Nominatim API: '{query} 日本'
    ▼
display results
```

#### **キーワード検索**
```
findPlaceBtn click event
    ▼
validate placeQuery input
    ▼
Nominatim API: '{keyword} 日本'
    ▼
forEach result:
  create item element
  bind click handler
    ▼
display in placesList
```

---

## 4. 主要な関数設計

### 4.1 グローバル状態

```javascript
let map;                    // Leaflet マップオブジェクト
const markers = {};         // マーカー管理
const routeLayers = [];     // レイヤー管理
```

### 4.2 定数

```javascript
const OSRM_BASE_MAP = {
    'driving': '...',
    'cycling': '...',
    'walking': '...'
};

const SPOT_STAY_TIME = {
    'カフェ': 15,
    '美術館': 25,
    ...
};
```

### 4.3 関数カテゴリ

#### **初期化系**
```javascript
initMap()               # マップ・イベントリスナー初期化
```

#### **入力取得系**
```javascript
getTransportationMode() # 移動手段取得
getDetourTime()        # 寄り道時間取得
getWaypoints()         # 寄り道スポット取得
getOSRMBase()          # OSRM エンドポイント取得
```

#### **API 呼び出し系**
```javascript
geocode(query)         # ジオコーディング
searchPlacesAuto()     # スポット自動検索
calculateRoute()       # ルート計算（メイン）
```

#### **ユーザー操作系**
```javascript
findPlaces()           # キーワード検索実行
addWaypoint()          # スポット追加
updateWaypointList()   # 一覧更新
```

#### **表示系**
```javascript
displaySummary()       # 詳細表示
setStatus()            # ステータスメッセージ表示
clearMapLayers()       # 地図クリア
```

---

## 5. 移動手段の抽象化

### 5.1 プロファイル切替パターン

```javascript
// 移動手段に基づくエンドポイント選択
getTransportationMode()  // "driving" | "cycling" | "walking"
    ▼
getOSRMBase()
    ▼
OSRM_BASE_MAP[mode]
    ▼
API URL 構築
```

**利点**
- 新しい移動手段追加が容易
- 同じロジックで複数プロファイル対応

---

## 6. 時間計算アルゴリズム

### 6.1 式

```
指定寄り道時間 = Σ(移動時間 + 滞在時間)

滞在時間 = SPOT_STAY_TIME[カテゴリ]（定数）

移動時間 = OSRM API の duration（秒）を分換算
```

### 6.2 実装ロジック

```javascript
// Phase 1: スポット選定
selectedSpots = [];
totalDetourTime = 0;

for (const keyword of keywords) {
    stayTime = SPOT_STAY_TIME[keyword];
    place = await searchPlacesAuto(keyword);
    
    if (place && totalDetourTime + stayTime <= detourMinutes) {
        selectedSpots.push({...place, stayTime});
        totalDetourTime += stayTime;
    }
}

// Phase 2: ルート計算で移動時間を追加
coords = [start, ...selectedSpots, end];
route = await calculateRoute(coords);

// Phase 3: 結果表示
totalTime = route.duration (移動\) + totalDetourTime (滞在)
```

---

## 7. エラーハンドリング設計

### 7.1 階層的対応

```
Layer 1: ユーザー入力検証
  if (!start || !end) → setStatus(エラーメッセージ, true)

Layer 2: API エラー
  try {
    const data = await fetch(...);
  } catch (error) {
    console.error(error);
    setStatus(エラーメッセージ, true);
  }

Layer 3: ロジックエラー
  if (!data.length) → setStatus(見つかりません, true)

Layer 4: UI フィードバック
  setStatus(..., error=true) → 赤色表示
```

### 7.2 リトライ戦略

```javascript
// 単純なAPI呼び出しはリトライなし
// 複数API呼び出しは個別に実行し、一部失敗時は続行
```

---

## 8. パフォーマンス最適化

### 8.1 API呼び出しの最適化

```javascript
// Sequential (順序重要):
const startGeo = await geocode(start);
const endGeo = await geocode(end);

// Parallel (順序不問):
// → 将来: Promise.all() で複数キーワード並列検索
```

### 8.2 DOM 操作の最適化

```javascript
// ❌ 非効率: ループ内で HTML 操作
// ✅ 効率: 全更新後に一括反映
updateWaypointList() {
    // 文字列構築
    // 最後に innerHTML 設定
}
```

### 8.3 イベントリスナー

```javascript
// 設定頻度: 初期化時 1 回
routeBtn.addEventListener('click', () => calculateRoute());
chainSelect.addEventListener('change', (e) => { ... });

// 定期実行: ユーザーリスト更新（1.3秒）
setInterval(updateWaypointList, 1300);
```

---

## 9. スケーラビリティ検討

### 9.1 機能拡張ポイント

#### **スポット滞在時間の動的設定**
```javascript
// 現在: SPOT_STAY_TIME = 定数
// 将来: ユーザー入力 or DB から取得
```

#### **複数スポット提案**
```javascript
// 現在: 2～3個固定
// 将来: 寄り道時間に合わせて動的生成
```

#### **マルチプロフィール対応**
```javascript
// 現在: driving / cycling / walking
// 将来: 公共交通、バイク、e-scooter など
```

### 9.2 ユーザー管理への拡張

```javascript
// Phase 2 準備:
localStorage / Backend DB
  - コース履歴
  - お気に入りスポット
  - 履歴検索
```

---

## 10. セキュリティ考慮

### 10.1 入力検証

```javascript
// ユーザー入力は HTML エスケープ
function sanitize(input) {
    return input.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
```

### 10.2 API キー管理

```javascript
// APIキーなし（オープンAPI使用）
// → セキュリティリスク低い
```

### 10.3 CORS 対応

```javascript
// OSM/OSRM: CORS ヘッダ対応
// Nominatim: CORS ヘッダ対応
// → ブラウザから直接呼び出し可能
```

---

## 11. 保守性・拡張性

### 11.1 関数の責任分離

```
単一責任原則に従う:

geocode()
  └─ 1つのタスク: ジオコーディング

calculateRoute()
  └─ 複数タスク（複雑だが必須）:
     - 座標構築
     - API呼び出し
     - 結果処理

displaySummary()
  └─ 1つのタスク: UI 表示
```

### 11.2 定数の一元管理

```javascript
// 値の変更 1 箇所で対応:
const SPOT_STAY_TIME = { ... }
const OSRM_BASE_MAP = { ... }
```

### 11.3 コードコメント

```javascript
// 複雑なロジック: コメント必須
// 関数の先頭: 目的と出入力を記載
```

---

## 12. テスト設計

### 12.1 ユニットテスト対象

```javascript
// 純粋関数:
getTransportationMode()  // 入力 → 出力が確定的
getDetourTime()

// 外部依存あり (モック必要):
geocode()                // API 呼び出し
searchPlacesAuto()       // API 呼び出し
calculateRoute()         // 複数 API 呼び出し
```

### 12.2 統合テスト

```
テストシナリオ:
  1. 出発地 → 目的地のシンプルルート
  2. スポット経由のルート
  3. 移動手段変更時の再計算
  4. エラー時の復帰
```

---

## 13. デプロイ・運用

### 13.1 ホスティング

```
静的ファイル:
  - index.html
  - script.js
  - styles.css

対応ホスティング:
  - GitHub Pages
  - Netlify
  - Vercel
  - AWS S3 + CloudFront
```

### 13.2 監視・ログ

```javascript
// クライアント側:
console.error()  // API エラー
console.log()    // デバッグ情報

// 将来:
- Google Analytics (ユーザー行動)
- Sentry (エラートラッキング)
```

---

## 14. 参照・関連ドキュメント

- [README.md](../README.md) - ユーザーガイド
- [SPECIFICATION.md](../SPECIFICATION.md) - 仕様書
- [github/copilot-instructions.md](../github/copilot-instructions.md) - 開発指示
- [github/SKILLS.md](../github/SKILLS.md) - AI技術記録

---

**このドキュメントは定期的にレビュー・更新されます**
