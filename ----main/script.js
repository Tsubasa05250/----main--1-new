let map;
const OSRM_BASE_MAP = {
    'driving': 'https://router.project-osrm.org/route/v1/driving',
    'cycling': 'https://router.project-osrm.org/route/v1/bike',
    'walking': 'https://router.project-osrm.org/route/v1/foot'
};
const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse';
const NOMINATIM_TIMEOUT_MS = 12000;
const NOMINATIM_RETRY_COUNT = 2;
const markers = {};
const routeLayers = [];

// スポットタイプごとの推奨滞在時間（分）
const SPOT_STAY_TIME = {
    'カフェ': 15,
    '美術館': 25,
    '公園': 20,
    '神社': 15,
    'レストラン': 30,
    'ショッピング': 25
};

const MODE_SPEED_KPH = {
    driving: 40,
    cycling: 20,
    walking: 4
};

function getTransportationMode() {
    const select = document.getElementById('transportationMode');
    return select ? select.value : 'driving';
}

function getOSRMBase() {
    return OSRM_BASE_MAP[getTransportationMode()];
}

function getModeSpeedKph() {
    return MODE_SPEED_KPH[getTransportationMode()] || MODE_SPEED_KPH.driving;
}

function estimateDurationFromDistance(distanceMeters) {
    const speedKph = getModeSpeedKph();
    const hours = (distanceMeters / 1000) / speedKph;
    return Math.max(0, Math.round(hours * 3600));
}

function normalizeDuration(distanceMeters, apiDurationSeconds) {
    // OSRM公開サーバーのプロファイル差が出にくいケース向けに、距離ベースの所要時間推定を優先する
    const estimated = estimateDurationFromDistance(distanceMeters);
    if (!Number.isFinite(apiDurationSeconds) || apiDurationSeconds <= 0) {
        return estimated;
    }
    return estimated;
}

function getRouteMetrics(route) {
    const distance = Number.isFinite(route?.summary?.distance)
        ? route.summary.distance
        : Number.isFinite(route?.distance)
            ? route.distance
            : 0;
    const duration = Number.isFinite(route?.summary?.duration)
        ? route.summary.duration
        : Number.isFinite(route?.duration)
            ? route.duration
            : 0;
    return { distance, duration };
}

function haversineKm(a, b) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const x = Math.sin(dLat / 2) * Math.sin(dLat / 2)
        + Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
    const c = 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
    return 6371 * c;
}

function formatMinutesAsJP(minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h > 0) {
        return `${h}時間${m}分`;
    }
    return `${m}分`;
}

function inferStayTimeFromPlaceName(name) {
    const n = (name || '').toLowerCase();

    const rules = [
        { keys: ['カフェ', 'coffee', 'スターバックス', 'タリーズ', 'ドトール', 'コメダ'], time: SPOT_STAY_TIME['カフェ'] },
        { keys: ['美術館', 'ミュージアム', 'museum'], time: SPOT_STAY_TIME['美術館'] },
        { keys: ['公園', 'park'], time: SPOT_STAY_TIME['公園'] },
        { keys: ['神社', '寺', '神宮', 'shrines', 'temple'], time: SPOT_STAY_TIME['神社'] },
        { keys: ['レストラン', '食堂', 'マクドナルド', 'モス', '吉野家', '松屋', 'すき家'], time: SPOT_STAY_TIME['レストラン'] },
        { keys: ['ショッピング', 'モール', '百貨店', 'イオン', 'ドンキ'], time: SPOT_STAY_TIME['ショッピング'] }
    ];

    for (const rule of rules) {
        if (rule.keys.some((k) => n.includes(k.toLowerCase()))) {
            return rule.time;
        }
    }

    return 20;
}

async function resolveManualWaypoints() {
    const waypoints = getWaypoints();
    if (waypoints.length === 0) {
        return { requestedCount: 0, resolved: [], missing: [] };
    }

    const resolved = [];
    const missing = [];

    for (const wp of waypoints) {
        const geo = await geocode(wp.name);
        if (!geo) {
            missing.push(wp.name);
            continue;
        }

        resolved.push({
            ...geo,
            keyword: '指定スポット',
            stayTime: wp.time > 0 ? wp.time : inferStayTimeFromPlaceName(wp.name),
            originalName: wp.name
        });
    }

    return { requestedCount: waypoints.length, resolved, missing };
}

function initMap() {
    // Leaflet マップ初期化
    map = L.map('map').setView([35.6895, 139.6917], 12);
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
    }).addTo(map);

    const routeBtn = document.getElementById('routeBtn');
    const findPlaceBtn = document.getElementById('findPlaceBtn');
    const chainSelect = document.getElementById('chainSelect');
    const getCurrentLocationBtn = document.getElementById('getCurrentLocationBtn');
    
    routeBtn.addEventListener('click', () => calculateRoute());
    findPlaceBtn.addEventListener('click', findPlaces);
    
    // 現在位置ボタンのイベント
    if (getCurrentLocationBtn) {
        getCurrentLocationBtn.addEventListener('click', getCurrentLocation);
    }
    
    // チェーン店選択時のイベント
    if (chainSelect) {
        chainSelect.addEventListener('change', (e) => {
            if (e.target.value) {
                document.getElementById('placeQuery').value = e.target.value;
                findPlaces();
                e.target.value = ''; // 選択をリセット
            }
        });
    }

    updateWaypointList();
    setStatus('出発地と目的地を入力して「寄り道コースを作成」を押してください。');
}

function addWaypointInput() {
    const panel = document.querySelector('.field-grid');
    const label = document.createElement('label');
    label.className = 'full';
    label.innerHTML = `寄り道スポット ${document.querySelectorAll('.waypoint').length + 1}<div class="waypoint-row"><input class="waypoint" type="text" placeholder="例: 表参道" /><input class="waypoint-time" type="number" placeholder="滞在時間(分)" min="0" max="240" /></div>`;
    panel.appendChild(label);
    renumberWaypointFields();
}

function renumberWaypointFields() {
    const labels = Array.from(document.querySelectorAll('.field-grid label.full'));
    labels.forEach((label, idx) => {
        const input = label.querySelector('.waypoint');
        if (!input) return;
        const value = input.value;
        const timeInput = label.querySelector('.waypoint-time');
        const timeValue = timeInput ? timeInput.value : '';
        const placeholder = input.placeholder || '例: 表参道';
        label.innerHTML = `寄り道スポット ${idx + 1}<div class="waypoint-row"><input class="waypoint" type="text" placeholder="${placeholder}" value="${value}" /><input class="waypoint-time" type="number" placeholder="滞在時間(分)" min="0" max="240" value="${timeValue}" /></div>`;
    });
}

function setStatus(text, error = false) {
    const el = document.getElementById('status');
    el.textContent = text;
    el.style.color = error ? '#f87171' : '#f8fafc';
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function getNominatimErrorMessage(error) {
    const status = Number(error && error.status);
    if (status === 429) {
        return '現在アクセスが集中しています（ジオコーディング制限）。数秒待って再試行してください。';
    }
    if (status >= 500) {
        return '地図サービス側で一時的な問題が発生しています。少し待って再試行してください。';
    }
    return '地図サービスへの接続に失敗しました。ネットワーク状態を確認して再試行してください。';
}

async function fetchNominatimJson(url) {
    let lastError = null;

    for (let attempt = 0; attempt <= NOMINATIM_RETRY_COUNT; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), NOMINATIM_TIMEOUT_MS);

        try {
            const response = await fetch(url, {
                signal: controller.signal,
                headers: {
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                const err = new Error(`Nominatim HTTP ${response.status}`);
                err.status = response.status;
                throw err;
            }

            const data = await response.json();
            clearTimeout(timeoutId);
            return data;
        } catch (error) {
            clearTimeout(timeoutId);
            lastError = error;

            const status = Number(error && error.status);
            const retriable = !status || status === 429 || status >= 500 || error.name === 'AbortError';
            if (attempt < NOMINATIM_RETRY_COUNT && retriable) {
                await sleep(500 * (attempt + 1));
                continue;
            }
            throw error;
        }
    }

    throw lastError || new Error('Nominatim request failed');
}

function getDetourTime() {
    const input = document.getElementById('detourTime');
    return input ? parseInt(input.value) || 30 : 30;
}

function getWaypoints() {
    return Array.from(document.querySelectorAll('.waypoint'))
        .map((input, idx) => {
            const timeInput = input.parentElement.querySelector('.waypoint-time');
            const time = timeInput ? parseInt(timeInput.value) || 0 : 0;
            return {
                name: input.value.trim(),
                time: time
            };
        })
        .filter((v) => v.name.length > 0);
}

async function geocode(query) {
    const normalized = query.trim();
    const candidates = Array.from(new Set([
        normalized,
        normalized.includes('日本') ? normalized : `${normalized} 日本`
    ]));

    const buildUrl = (q, jpOnly) => {
        const params = new URLSearchParams({
            q,
            format: 'jsonv2',
            limit: '3',
            'accept-language': 'ja',
            addressdetails: '1'
        });
        if (jpOnly) {
            params.set('countrycodes', 'jp');
        }

        return `${NOMINATIM_BASE}?${params.toString()}`;
    };

    try {
        for (const q of candidates) {
            const jpData = await fetchNominatimJson(buildUrl(q, true));
            if (Array.isArray(jpData) && jpData.length > 0) {
                return {
                    name: jpData[0].display_name,
                    lat: parseFloat(jpData[0].lat),
                    lon: parseFloat(jpData[0].lon)
                };
            }
        }

        // 日本限定で見つからない場合のみ、国指定なしで最終フォールバック
        for (const q of candidates) {
            const globalData = await fetchNominatimJson(buildUrl(q, false));
            if (Array.isArray(globalData) && globalData.length > 0) {
                return {
                    name: globalData[0].display_name,
                    lat: parseFloat(globalData[0].lat),
                    lon: parseFloat(globalData[0].lon)
                };
            }
        }

        return null;
    } catch (error) {
        console.error('ジオコード失敗:', error);
        throw error;
    }
}

function findPlaces() {
    const query = document.getElementById('placeQuery').value.trim();
    const placesList = document.getElementById('placesList');
    placesList.innerHTML = '<div style="color:#94a3b8;">検索中...</div>';

    if (!query) {
        setStatus('キーワードを入力してください。', true);
        placesList.innerHTML = '<div style="color:#f87171;">キーワードを入力してください。</div>';
        return;
    }

    // Nominatim で検索（日本限定）
    const searchQuery = `${query} 日本`;

    fetchNominatimJson(`${NOMINATIM_BASE}?q=${encodeURIComponent(searchQuery)}&format=jsonv2&limit=7&countrycodes=jp&accept-language=ja`)
        .then(results => {
            if (results && results.length > 0) {
                placesList.innerHTML = '';
                results.forEach((place) => {
                    const item = document.createElement('div');
                    item.className = 'places-item';
                    const label = document.createElement('div');
                    label.innerHTML = `<strong>${place.display_name.split(',')[0]}</strong><br><small>${place.display_name.split(',').slice(1, 3).join(',')}</small>`;
                    const btn = document.createElement('button');
                    btn.textContent = '寄り道に追加';
                    btn.addEventListener('click', () => {
                        addWaypoint(place.display_name.split(',')[0]);
                        setStatus(`${place.display_name.split(',')[0]}を寄り道に追加しました。`);
                    });
                    item.append(label, btn);
                    placesList.appendChild(item);
                });
                setStatus('検索結果を表示しました。1つ選んでルートに追加できます。');
            } else {
                setStatus('検索候補が見つかりませんでした。', true);
                placesList.innerHTML = '<div style="color:#f87171;">候補なし</div>';
            }
        })
        .catch(err => {
            console.error('検索エラー:', err);
            setStatus(getNominatimErrorMessage(err), true);
            placesList.innerHTML = '<div style="color:#f87171;">検索中にエラーが発生しました。時間をおいて再試行してください。</div>';
        });
}

async function getCurrentLocation() {
    const btn = document.getElementById('getCurrentLocationBtn');
    
    if (!navigator.geolocation) {
        setStatus('お使いのブラウザは位置情報取得に対応していません。', true);
        return;
    }
    
    // ボタンをローディング状態に
    btn.classList.add('loading');
    btn.disabled = true;
    setStatus('位置情報を取得中...', false);
    
    navigator.geolocation.getCurrentPosition(
        async (position) => {
            const lat = position.coords.latitude;
            const lon = position.coords.longitude;
            
            try {
                // リバースジオコーディングで住所を取得
                const address = await reverseGeocode(lat, lon);
                document.getElementById('start').value = address;
                setStatus(`📍 現在位置「${address}」を出発地に設定しました。`, false);
            } catch (error) {
                console.error('住所取得失敗:', error);
                setStatus('住所取得に失敗しました。', true);
            } finally {
                btn.classList.remove('loading');
                btn.disabled = false;
            }
        },
        (error) => {
            console.error('位置情報取得失敗:', error);
            let msg = '位置情報の取得に失敗しました。';
            if (error.code === error.PERMISSION_DENIED) {
                msg = 'アプリの位置情報へのアクセスが拒否されています。ブラウザの設定を確認してください。';
            }
            setStatus(msg, true);
            btn.classList.remove('loading');
            btn.disabled = false;
        }
    );
}

async function reverseGeocode(lat, lon) {
    try {
        const response = await fetch(
            `${NOMINATIM_REVERSE}?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1&countrycodes=jp`
        );
        const data = await response.json();
        
        if (data && data.display_name) {
            // 日本の場合、短い住所を返す
            const parts = data.display_name.split(',');
            // 最初の3つの部分（都道府県・市区町村・町名など）を返す
            return parts.slice(0, 3).map(p => p.trim()).join('');
        }
        return `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    } catch (error) {
        console.error('リバースジオコーディング失敗:', error);
        throw error;
    }
}

function addWaypoint(name) {
    const existingEmpty = Array.from(document.querySelectorAll('.waypoint')).find((input) => input.value.trim() === '');
    if (existingEmpty) {
        existingEmpty.value = name;
        updateWaypointList();
        renumberWaypointFields();
        return;
    }

    const container = document.querySelector('.field-grid');
    const label = document.createElement('label');
    label.className = 'full';
    label.innerHTML = `寄り道スポット ${document.querySelectorAll('.waypoint').length + 1}<div class="waypoint-row"><input class="waypoint" type="text" value="${name}" /><input class="waypoint-time" type="number" placeholder="滞在時間(分)" min="0" max="240" /></div>`;
    container.appendChild(label);
    renumberWaypointFields();
    updateWaypointList();
}

function updateWaypointList() {
    const waypoints = getWaypoints();
    const list = document.getElementById('waypointsList');
    list.innerHTML = '';
    waypoints.forEach((loc, idx) => {
        const li = document.createElement('li');
        const span = document.createElement('span');
        const timeText = loc.time > 0 ? ` (滞在: ${loc.time}分)` : '';
        span.textContent = `${idx + 1}. ${loc.name}${timeText}`;
        const btn = document.createElement('button');
        btn.textContent = '削除';
        btn.addEventListener('click', () => {
            const inputs = Array.from(document.querySelectorAll('.waypoint'));
            const field = inputs[idx];
            if (field) {
                const label = field.closest('label');
                if (label) label.remove();
            }
            renumberWaypointFields();
            updateWaypointList();
        });
        li.append(span, btn);
        list.appendChild(li);
    });
    if (waypoints.length === 0) {
        list.innerHTML = '<li style="color:#94a3b8;">寄り道スポットがありません。</li>';
    }
}

function clearMapLayers() {
    routeLayers.forEach(layer => map.removeLayer(layer));
    routeLayers.length = 0;
    Object.values(markers).forEach(marker => map.removeLayer(marker));
    Object.keys(markers).forEach(key => delete markers[key]);
}

function estimateDetourRequiredMinutes(startGeo, place, endGeo, stayTime) {
    const directKm = haversineKm(startGeo, endGeo);
    const viaKm = haversineKm(startGeo, place) + haversineKm(place, endGeo);
    const detourKm = Math.max(0, viaKm - directKm);
    const travelMinutes = Math.round((detourKm / getModeSpeedKph()) * 60);
    return Math.max(0, travelMinutes) + stayTime;
}

function getMaxAutoSpots(detourMinutes) {
    if (detourMinutes >= 90) return 3;
    if (detourMinutes >= 40) return 2;
    if (detourMinutes >= 10) return 1;
    return 0;
}

async function buildAutoDetourSpots(startGeo, endGeo, detourMinutes) {
    if (detourMinutes <= 0) return [];

    const keywords = Object.keys(SPOT_STAY_TIME);
    const midpoint = {
        lat: (startGeo.lat + endGeo.lat) / 2,
        lon: (startGeo.lon + endGeo.lon) / 2
    };
    const maxSpots = getMaxAutoSpots(detourMinutes);
    const candidates = [];

    for (const keyword of keywords) {
        const places = await searchPlacesAuto(keyword, startGeo, endGeo, 2);

        for (const place of places) {
            const stayTime = SPOT_STAY_TIME[keyword] || 0;
            const requiredMinutes = estimateDetourRequiredMinutes(startGeo, place, endGeo, stayTime);
            const midpointKm = haversineKm(midpoint, place);

            // 徒歩/自転車は近場を優先、車はやや広域を許容
            const modePenaltyFactor = getTransportationMode() === 'walking'
                ? 8
                : getTransportationMode() === 'cycling'
                    ? 5
                    : 2.5;

            // 予算を大幅に超える候補は除外して高速化
            if (requiredMinutes > detourMinutes * 2) continue;

            candidates.push({
                ...place,
                keyword,
                stayTime,
                requiredMinutes,
                score: Math.abs(detourMinutes - requiredMinutes) + (midpointKm * modePenaltyFactor)
            });
        }
    }

    if (candidates.length === 0) return [];

    const uniqueCandidates = [];
    const seenByName = new Set();
    candidates
        .sort((a, b) => a.score - b.score)
        .forEach((candidate) => {
            if (seenByName.has(candidate.name)) return;
            seenByName.add(candidate.name);
            uniqueCandidates.push(candidate);
        });

    const selected = [];
    let remaining = detourMinutes;

    while (selected.length < maxSpots) {
        const pick = uniqueCandidates
            .filter(c => !selected.includes(c) && c.requiredMinutes <= Math.max(remaining, 10))
            .sort((a, b) => b.requiredMinutes - a.requiredMinutes)[0];

        if (!pick) break;
        selected.push(pick);
        remaining -= pick.requiredMinutes;
    }

    // 何も選べない場合は最小コスト候補を1件だけ採用
    if (selected.length === 0 && uniqueCandidates[0]) {
        selected.push(uniqueCandidates[0]);
    }

    return selected.slice(0, maxSpots);
}

function displaySummary(coords, route, segments = []) {
    const metrics = getRouteMetrics(route);
    let distance = (metrics.distance / 1000).toFixed(1);
    let duration = Math.round(normalizeDuration(metrics.distance, metrics.duration) / 60);
    
    // NaN・無効値チェック
    if (isNaN(distance) || !distance) distance = 0;
    if (isNaN(duration) || !duration) duration = 0;
    
    let text = `<div style="background: rgba(37, 99, 235, 0.15); padding: 10px; border-radius: 8px; margin-bottom: 12px; border-left: 3px solid #2563eb;">`;
    text += `<div style="font-size: 1rem; font-weight: bold; color: #60a5fa;">`;
    text += `総移動距離: ${distance} km / 推定移動時間: ${formatMinutesAsJP(duration)}`;
    text += `</div></div>`;

    // 各セグメントの詳細
    if (segments && segments.length > 0) {
        text += `<div style="font-size: 0.9rem;">`;
        segments.forEach((seg, i) => {
            let segDistance = (seg.distance / 1000).toFixed(1);
            let segDuration = Math.round(seg.duration / 60);
            
            // NaN・無効値チェック
            if (isNaN(segDistance) || !segDistance) segDistance = 0;
            if (isNaN(segDuration) || !segDuration) segDuration = 0;
            
            const stayTime = seg.stayTime || 0;
            
            text += `<div style="margin-bottom: 8px; padding: 8px; background: #111827; border-radius: 6px; border-left: 2px solid #3b82f6;">`;
            text += `<div style="font-weight: 600; color: #e2e8f0; margin-bottom: 4px;">`;
            text += `${i + 1}. ${seg.from} → ${seg.to}`;
            if (seg.keyword) {
                text += ` 【${seg.keyword}】`;
            }
            text += `</div>`;
            text += `<div style="font-size: 0.85rem; color: #cbd5e1;">`;
            text += `📍 ${segDistance} km &nbsp;|&nbsp; ⏱️ `;
            if (segDuration > 0) {
                text += formatMinutesAsJP(segDuration);
            } else {
                text += `計算中...`;
            }
            if (stayTime > 0) {
                text += ` &nbsp;|&nbsp; 🛑 滞在: ${stayTime}分`;
            }
            text += `</div></div>`;
        });
        text += `</div>`;
    }

    document.getElementById('routeSummary').innerHTML = text;
}

async function calculateRoute() {
    const start = document.getElementById('start').value.trim();
    const end = document.getElementById('end').value.trim();
    const detourMinutes = getDetourTime();
    
    if (!start || !end) {
        setStatus('出発地と目的地は両方必要です。', true);
        return;
    }

    try {
        setStatus('寄り道コースを計算中...', false);

        // ジオコード：出発地
        let startGeo = null;
        try {
            startGeo = await geocode(start);
        } catch (error) {
            setStatus(`出発地の検索に失敗しました。${getNominatimErrorMessage(error)}`, true);
            return;
        }
        if (!startGeo) {
            setStatus('出発地が見つかりません。駅名・市区町村名・都道府県名を含めて入力してください。', true);
            return;
        }

        // ジオコード：目的地
        let endGeo = null;
        try {
            endGeo = await geocode(end);
        } catch (error) {
            setStatus(`目的地の検索に失敗しました。${getNominatimErrorMessage(error)}`, true);
            return;
        }
        if (!endGeo) {
            setStatus('目的地が見つかりません。駅名・市区町村名・都道府県名を含めて入力してください。', true);
            return;
        }

        // 直線ルートを計算して時間を取得
        const directUrl = `${getOSRMBase()}/${startGeo.lon},${startGeo.lat};${endGeo.lon},${endGeo.lat}?overview=full`;
        const directResponse = await fetch(directUrl);
        const directData = await directResponse.json();
        
        if (directData.code !== 'Ok') {
            setStatus('ルート計算に失敗しました。', true);
            return;
        }

        const directDistance = directData.routes[0].distance; // メートル
        const directDuration = normalizeDuration(directDistance, directData.routes[0].duration); // 秒

        // 手動追加の寄り道スポットがある場合は最優先で必ず反映
        const manualResult = await resolveManualWaypoints();
        let selectedSpots = manualResult.resolved;

        if (manualResult.requestedCount > 0 && selectedSpots.length === 0) {
            setStatus(`指定した寄り道スポットを解決できませんでした: ${manualResult.missing.join(' / ')}`, true);
            return;
        }

        if (selectedSpots.length === 0) {
            // 手動指定がない場合のみ自動選定
            selectedSpots = await buildAutoDetourSpots(startGeo, endGeo, detourMinutes);

            if (detourMinutes > 0 && selectedSpots.length === 0) {
                setStatus('指定時間内で立ち寄れる寄り道候補が見つかりませんでした。時間を増やすか、出発地/目的地を変更してください。', true);
                return;
            }
        }

        if (manualResult.missing.length > 0) {
            console.warn('未解決の寄り道スポット:', manualResult.missing);
        }

        // OSRM にリクエスト（寄り道経由）
        const coords = [
            { ...startGeo, type: 'start' },
            ...selectedSpots.map((spot) => ({ ...spot, type: 'waypoint' })),
            { ...endGeo, type: 'end' }
        ];

        const coordsStr = coords.map(c => `${c.lon},${c.lat}`).join(';');
        const osrmUrl = `${getOSRMBase()}/${coordsStr}?overview=full&geometries=geojson`;

        const osrmResponse = await fetch(osrmUrl);
        const osrmData = await osrmResponse.json();

        if (osrmData.code !== 'Ok') {
            setStatus(`ルート取得に失敗しました: ${osrmData.message}`, true);
            return;
        }

        // 地図クリア + 描画
        clearMapLayers();

        const route = osrmData.routes[0];
        const routeCoords = route.geometry.coordinates.map(c => [c[1], c[0]]); // [lat, lon]

        // ルート表示
        const polyline = L.polyline(routeCoords, {
            color: '#2563eb',
            weight: 4,
            opacity: 0.8
        }).addTo(map);
        routeLayers.push(polyline);

        // マーカー表示
        coords.forEach((coord, idx) => {
            const color = coord.type === 'start' ? 'green' : coord.type === 'end' ? 'red' : 'blue';
            const marker = L.circleMarker([coord.lat, coord.lon], {
                radius: 8,
                fillColor: color,
                color: '#fff',
                weight: 2,
                opacity: 1,
                fillOpacity: 0.8
            }).addTo(map);
            
            // ポップアップを作成
            let popupText = coord.originalName || coord.name;
            if (coord.type === 'waypoint' && coord.stayTime) {
                popupText += `<br/>【${coord.keyword}】<br/>滞在: ${coord.stayTime}分`;
            }
            marker.bindPopup(popupText);
            
            routeLayers.push(marker);
            markers[idx] = marker;
        });

        // マップを自動調整
        const group = new L.featureGroup(routeLayers.filter(l => l instanceof L.CircleMarker));
        map.fitBounds(group.getBounds().pad(0.1));

        // 各セグメントの詳細情報を取得
        const segments = [];
        for (let i = 0; i < coords.length - 1; i++) {
            const from = coords[i];
            const to = coords[i + 1];
            const fromName = (from.originalName || from.name).split(',')[0];
            const toName = (to.originalName || to.name).split(',')[0];
            const leg = route.legs && route.legs[i] ? route.legs[i] : null;
            const segDistance = leg && Number.isFinite(leg.distance)
                ? leg.distance
                : Math.max(0, haversineKm(from, to) * 1000);
            const segDuration = normalizeDuration(segDistance, leg && Number.isFinite(leg.duration) ? leg.duration : 0);

            segments.push({
                from: fromName,
                to: toName,
                distance: segDistance,
                duration: segDuration,
                stayTime: to.stayTime || 0,
                keyword: to.keyword || ''
            });
        }

        // 概要表示（滞在時間を含む）
        displaySummary(coords, route, segments);

        const metrics = getRouteMetrics(route);
        const travelMinutes = Math.round(normalizeDuration(metrics.distance, metrics.duration) / 60);
        const totalH = Math.floor(travelMinutes / 60);
        const totalM = travelMinutes % 60;
        const additionalTime = Math.max(0, Math.round((normalizeDuration(metrics.distance, metrics.duration) - directDuration) / 60));
        const stayTimeTotal = selectedSpots.reduce((sum, spot) => sum + spot.stayTime, 0);
        
        if (manualResult.resolved.length > 0) {
            const unresolvedInfo = manualResult.missing.length > 0
                ? ` / 未反映: ${manualResult.missing.join('・')}`
                : '';
            setStatus(`✅ 指定した寄り道スポット(${manualResult.resolved.length}件)を反映してコースを作成しました。総時間: ${totalH}時間${totalM}分 / 滞在: ${stayTimeTotal}分 / 距離: ${(metrics.distance / 1000).toFixed(1)} km${unresolvedInfo}`);
        } else {
            setStatus(`✅ 寄り道コース完成！ 直線: ${Math.round(directDuration / 60)}分 → 総時間: ${totalH}時間${totalM}分 (移動: +${additionalTime}分 / 滞在: ${stayTimeTotal}分) / 距離: ${(metrics.distance / 1000).toFixed(1)} km`);
        }
    } catch (error) {
        console.error('ルート計算エラー:', error);
        const detail = error && error.message ? ` (${error.message})` : '';
        setStatus(`ルート計算中に問題が発生しました。時間をおいて再実行してください。${detail}`, true);
    }
}

async function searchPlacesAuto(query, startGeo, endGeo, limit = 3) {
    try {
        const searchUrl = `${NOMINATIM_BASE}?q=${encodeURIComponent(query)} 日本&format=jsonv2&limit=${limit}&countrycodes=jp&accept-language=ja`;
        const results = await fetchNominatimJson(searchUrl);
        
        if (!results || results.length === 0) return [];

        const midpoint = {
            lat: (startGeo.lat + endGeo.lat) / 2,
            lon: (startGeo.lon + endGeo.lon) / 2
        };

        return results.map(place => ({
            name: place.display_name,
            lat: parseFloat(place.lat),
            lon: parseFloat(place.lon)
        })).sort((a, b) => {
            const da = haversineKm(midpoint, a);
            const db = haversineKm(midpoint, b);
            return da - db;
        });
    } catch (err) {
        console.error('自動検索エラー:', err);
        return [];
    }
}

window.initMap = initMap;
window.addEventListener('load', initMap);

// リアルタイム更新
setInterval(updateWaypointList, 1300);
