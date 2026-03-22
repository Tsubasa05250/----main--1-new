# GitHub Copilot 指示書 - 寄り道マップ

## プロジェクト概要

**寄り道マップ** は、出発地から目的地への移動中に、ユーザーが指定した時間内に立ち寄れるスポットを自動提案し、効率的でバランスの取れた寄り道コースを作成するWebアプリケーションです。

## AIを活用した開発方針

### 1. 使用対象範囲
- **対象**: フロントエンド実装、API統合、ルーティングロジック
- **範囲**: JavaScript フルスタック（HTML/CSS/JS）
- **外部依存**: Leaflet, OSRM, Nominatim（オープンソース・無料API）

### 2. コーディング標準

#### JavaScript
```javascript
// コンベンション
- function: camelCase
- const/let: camelCase
- 非同期処理: async/await 推奨
- エラーハンドリング: try/catch 必須
- コメント: 日本語で日本語のコンテキストを明確に
```

#### 関数設計
```javascript
// 純粋関数を推奨（副作用は最小化）
// グローバル変数の使用は最小限に
// 単一責任原則を遵守
```

#### DOM操作
```javascript
// query/querySelectorAll の使用
// addEventListener で イベント登録
// 動的生成時は innerHTML ではなく textContent + createElement 推奨
```

### 3. 非同期処理の扱い

すべての外部API呼び出しは async/await で実装：

```javascript
async function calculateRoute() {
    try {
        const startGeo = await geocode(start);
        // ... 処理
    } catch (error) {
        console.error('Error:', error);
        setStatus('エラーが発生しました。', true);
    }
}
```

### 4. エラーハンドリング

- **ユーザー入力検証**: 空値チェック必須
- **API呼び出し**: 必ず try/catch でラップ
- **ステータス表示**: エラーは赤色で表示
- **コンソール出力**: console.error で詳細ログ出力

### 5. パフォーマンス最適化

```javascript
// 推奨
- setInterval の使用は最小限（1300ms以上推奨）
- 大量DOM更新は requestAnimationFrame 検討
- API呼び出しはキャッシング活用
```

### 6. 地図操作（Leaflet）

```javascript
// マップオブジェクト
map = L.map('map').setView([lat, lng], zoom);

// レイヤー管理
const polyline = L.polyline(coords, {...});
routeLayers.push(polyline);
```

## ドメイン知識

### スポット滞在時間（定数）
```javascript
const SPOT_STAY_TIME = {
    'カフェ': 15,
    '美術館': 25,
    '公園': 20,
    '神社': 15,
    'レストラン': 30,
    'ショッピング': 25
};
```

### ルーティングエンジン選択

```javascript
const OSRM_BASE_MAP = {
    'driving': 'https://router.project-osrm.org/route/v1/driving',
    'cycling': 'https://router.project-osrm.org/route/v1/bike',
    'walking': 'https://router.project-osrm.org/route/v1/foot'
};
```

移動手段に応じた自動選択。

## 実装のポイント

### 1. ルート計算フロー

1. 出発地・目的地をジオコーディング
2. 直線ルートの時間計算
3. 寄り道スポット自動検索（カテゴリ別）
4. 滞在時間を考慮したスポット選択
5. 経由地を含むルート再計算
6. マップ表示 + 詳細情報生成

### 2. 滞在時間の考慮

指定寄り道時間（例: 30分）= 移動時間 + 滞在時間の合計

- スポットが見つからない場合はユーザーに案内
- 推奨滞在時間を超える場合は警告

### 3. 検索結果の表示

```javascript
// チェーン店選択 → 自動検索実行
chainSelect.addEventListener('change', (e) => {
    document.getElementById('placeQuery').value = e.target.value;
    findPlaces(); // 自動で検索
});
```

## テスト項目（実装時に確認）

- [ ] 出発地・目的地が空の場合のバリデーション
- [ ] 無効な住所の入力時の挙動
- [ ] 移動手段変更時のルート再計算
- [ ] 寄り道時間の極端な値（5分/240分）での処理
- [ ] API呼び出しの遅延・失敗時の処理
- [ ] ブラウザのキャッシュクリア後の挙動
- [ ] モバイルデバイスでのタッチ操作

## デバッグ方法

### ブラウザコンソール

```javascript
// ルート計算の確認
console.log('Start Geo:', startGeo);
console.log('Route Duration:', route.summary.duration);

// API応答の確認
console.log('OSRM Response:', osrmData);
```

### ネットワークタブ

- OSRM APIコール確認
- Nominatim APIコール確認
- タイムアウト·失敗時の挙動確認

## 保守性・再利用性

### 関数の命名規則

```javascript
// API呼び出し: fetch...
// 計算: calculate...
// UI更新: update...
// 値取得: get...
// 設定: set...
```

### コード再利用

本プロジェクトで開発した以下の機能は他のプロジェクトで再利用可能：

- ジオコーディング関数（`geocode()`）
- OSRM統合ロジック（`calculateRoute()`）
- Leafletマップ初期化（`initMap()`）

## AIプロンプトのテンプレート

### パターン1: バグ修正

```
【問題】
[具体的なバグ説明]

【期待】
[期待される動作]

【実装】script.js の XX関数を修正してください

【確認】
- 出発地: 新宿駅
- 目的地: 東京タワー
- 移動手段: 車
でテストしてください
```

### パターン2: 機能追加

```
【要件】
[新機能の詳細説明]

【対象ファイル】
[修正するファイル]

【実装方針】
[実装上の制約・優先事項]

【注意】
[既存機能への影響範囲]
```

## 品質チェックリスト

AIが生成したコードを確認する項目：

- [ ] 構文エラーがないか
- [ ] 非同期処理が正しくawaitされているか
- [ ] グローバル変数が適切に管理されているか
- [ ] エラーハンドリングがあるか
- [ ] ユーザー入力検証があるか
- [ ] コメント・ログが日本語で明確か
- [ ] 既存コードとの互換性があるか
- [ ] パフォーマンス上の問題がないか

---

**このドキュメントはプロジェクト進行中に更新されます。**
