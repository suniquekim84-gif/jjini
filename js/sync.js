/* 찌니 대시보드 — 무료 실시간 동기화 (Supabase)
   ------------------------------------------------------------------
   폰과 태블릿이 같은 기록을 함께 봅니다. Supabase 의 public.jjini_sync
   표에 id = 1 한 줄로 전체 상태를 담아 둡니다.

   · 앱을 열 때 : 서버 기록과 이 기기 기록을 '항목별로 합쳐' 씁니다.
   · 바꿀 때    : 0.3초 쉬었다가(디바운스) updatedAt·deviceId 를 붙여 올립니다.
   · 다른 기기  : Realtime 구독으로 바로, 안 되면 10초마다 확인해서 받아 옵니다.

   v46 — 통째로 덮어쓰던 방식을 항목별 병합으로 바꿨습니다.
   예전에는 서버 기록의 updatedAt 이 더 새로우면(예: 엄마 일정 자동 동기화가
   lectures 만 바꾸고 updatedAt 을 올린 경우) 이 기기의 store·prep·books 를
   통째로 덮어써, 태블릿이 오프라인에서 체크해 둔 기록이 사라졌습니다.
   이제는 마지막으로 서버와 같았던 기록(jjini.sync.base.v1)을 남겨 두고
   base·이 기기·서버 세 가지를 항목별로 비교합니다.
     · 한쪽만 바뀐 항목  → 바뀐 쪽 (오프라인 체크가 지워지지 않음)
     · 양쪽 다 바뀐 항목 → 규칙(최근 것·큰 값·합집합)
   base 가 없는 기기(v45 이하에서 올라온 기기)도 기록을 잃지 않도록
   합집합으로 안전하게 합칩니다.

   v48 — 올리기(push)도 '읽고 → 합치고 → 올리기'로 바꿨습니다.
   v47 까지는 병합 없이 이 기기 기록을 그대로 올려서, 태블릿이 잠깐 다른 기기
   기록을 못 받은 사이(화면 꺼짐·백그라운드)에 그대로 올리면 그 사이 폰에서
   체크한 매일 할 일이 지워졌습니다. 이제는 올리기 전에 서버 기록과 먼저
   합치고, 올린 직후 한 번 더 확인해 그 사이에 덮어쓴 기기가 있으면
   다시 합쳐 되살립니다.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var BASE = 'https://gaqsgvdjbmgfghrttrzf.supabase.co';
  var API_KEY = 'sb_publishable_KS3QMiC54JEt0Z5XhM4i6Q_hivc84M5';
  var TABLE = 'jjini_sync';
  var ROW_ID = 1;

  var META_KEY = 'jjini.sync.v1';        /* { updatedAt, deviceId } */
  var DEVICE_KEY = 'jjini.sync.device';
  var BASE_KEY = 'jjini.sync.base.v1';   /* 마지막으로 서버와 같았던 기록 (병합 기준) */

  /* 함께 맞추는 기록들 — store 안에 💌 엄마·아빠 한마디(parentNotes)도 들어 있어
     한마디를 남기면 다른 기기에도 같은 payload 로 함께 갑니다. */
  var KEYS = {
    store: 'uri-family-dashboard.v3',
    prep: 'jjini.prep.v1',
    books: 'jjini.books.v1',
    lectures: 'jjini.lectures.v1'
  };

  var PUSH_DELAY = 300;      /* 로컬 변경 → 올리기까지 */
  var POLL_MS = 10000;       /* 안전망 확인 주기 */
  var WS_RETRY_MAX = 30000;

  var ready = false;         /* 첫 동기화가 끝났는지 */
  var applying = false;      /* 서버 기록을 쓰는 중 (다시 올리지 않도록) */
  var pushTimer = null;
  var fetchTimer = null;
  var pollTimer = null;
  var ws = null;
  var wsRef = 0;
  var wsRetry = 2000;
  var wsTimer = null;
  var heartbeatTimer = null;
  var statusEl = null;
  var statusTextEl = null;
  var status = 'idle';
  var lastRemoteFp = null;      /* 마지막으로 서버와 맞춘 내용(되돌림 방지) */
  var suppressUntil = 0;        /* 다른 기기 기록을 받은 직후에는 올리지 않습니다 */
  var syncing = null;           /* 동시에 두 번 맞추지 않도록 */
  var syncAgain = false;
  var pushing = null;
  var pushAgain = false;

  /* ---------------- 작은 도우미 ---------------- */
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 용량 초과 등 */ }
  }

  function meta() {
    var m = readJSON(META_KEY, null);
    return (m && typeof m === 'object') ? m : {};
  }

  function setMeta(next) {
    writeJSON(META_KEY, next || {});
  }

  function deviceId() {
    var id = null;
    try { id = localStorage.getItem(DEVICE_KEY); } catch (e) { id = null; }
    if (!id) {
      id = 'dev-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      try { localStorage.setItem(DEVICE_KEY, id); } catch (e) { /* noop */ }
    }
    return id;
  }

  function headers(extra) {
    var h = {
      'apikey': API_KEY,
      'Authorization': 'Bearer ' + API_KEY,
      'Accept': 'application/json'
    };
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  /* ---------------- 병합 도우미 ---------------- */
  /** 키 순서와 상관없이 같은 내용인지 비교할 수 있게 문자열로 만듭니다 */
  function stableStringify(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
    return '{' + Object.keys(v).sort().map(function (k) {
      return JSON.stringify(k) + ':' + stableStringify(v[k]);
    }).join(',') + '}';
  }

  function sameValue(a, b) { return stableStringify(a) === stableStringify(b); }

  function numOf(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  /** 참/거짓 — base 가 없으면 한쪽이라도 참이면 참(체크가 지워지지 않게) */
  function pickBool(bv, lv, rv) {
    var b = bv === true, l = lv === true, r = rv === true;
    if (l === r) return l;
    if (b === l) return r;
    if (b === r) return l;
    return r;
  }

  function pick3(bv, lv, rv) {
    if (sameValue(lv, rv)) return lv;
    if (sameValue(bv, lv)) return rv;
    if (sameValue(bv, rv)) return lv;
    return rv;
  }

  function keyUnion() {
    var keys = {};
    for (var i = 0; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src || typeof src !== 'object') continue;
      Object.keys(src).forEach(function (k) { keys[k] = true; });
    }
    return Object.keys(keys);
  }

  function idMap(list) {
    var map = {};
    (Array.isArray(list) ? list : []).forEach(function (it) {
      if (it && it.id != null) map[it.id] = it;
    });
    return map;
  }

  /** 책·일정처럼 id 가 있는 목록 합치기 */
  function mergeListById(bList, lList, rList) {
    var bl = Array.isArray(bList) ? bList : [];
    var ll = Array.isArray(lList) ? lList : [];
    var rl = Array.isArray(rList) ? rList : [];
    var bMap = idMap(bl), rMap = idMap(rl);
    var used = {};
    var out = [];
    function push(it) {
      if (!it || it.id == null || used[it.id]) return;
      used[it.id] = true;
      out.push(it);
    }
    function mergeOne(b, l, r) {
      var merged = {};
      keyUnion(b, l, r).forEach(function (k) {
        var v = pick3(b ? b[k] : undefined, l[k], r[k]);
        if (v !== undefined) merged[k] = v;
      });
      if (merged.id == null) merged.id = (l.id != null ? l.id : r.id);
      return merged;
    }
    ll.forEach(function (li) {
      if (!li || li.id == null) return;
      var bi = bMap[li.id], ri = rMap[li.id];
      if (ri) { push(mergeOne(bi, li, ri)); return; }
      if (bi && sameValue(bi, li)) return;      /* 이 기기는 그대로 → 서버가 지움 */
      push(Object.assign({}, li));
    });
    rl.forEach(function (ri) {
      if (!ri || ri.id == null || used[ri.id]) return;
      var bi = bMap[ri.id];
      if (bi && sameValue(bi, ri)) return;      /* 서버는 그대로 → 이 기기에서 지움 */
      push(Object.assign({}, ri));
    });
    return out;
  }

  /** 준비 체크 한 칸({ 안경: true }) 합치기 */
  function mergeFlagMap(b, l, r) {
    var out = {};
    keyUnion(b, l, r).forEach(function (k) {
      var v = pickBool(b ? b[k] : undefined, l ? l[k] : undefined, r ? r[k] : undefined);
      if (v) out[k] = true;
    });
    return out;
  }

  /** 학원 준비 — { '15:30': { homework: true } } */
  function mergeAcademy(bd, ld, rd) {
    var out = {};
    var starts = keyUnion(bd && bd.academy, ld && ld.academy, rd && rd.academy);
    starts.forEach(function (s) {
      var map = mergeFlagMap(
        bd && bd.academy && bd.academy[s],
        ld && ld.academy && ld.academy[s],
        rd && rd.academy && rd.academy[s]
      );
      if (Object.keys(map).length) out[s] = map;
    });
    return out;
  }

  /** 준비(등교·학원·취침) 기록 합치기 — { '날짜': { school, academy, bed } } */
  function mergePrep(b, l, r) {
    var out = {};
    var dates = keyUnion(l, r);
    dates.forEach(function (d) {
      var bd = b && b[d];
      var ld = l && l[d];
      var rd = r && r[d];
      out[d] = {
        school: mergeFlagMap(bd && bd.school, ld && ld.school, rd && rd.school),
        academy: mergeAcademy(bd, ld, rd),
        bed: mergeFlagMap(bd && bd.bed, ld && ld.bed, rd && rd.bed)
      };
    });
    return out;
  }

  /* ---------------- 화면 표시 ---------------- */
  var LABEL = {
    idle: '동기화 준비 중',
    syncing: '동기화 중…',
    ok: '동기화됨',
    error: '연결 안 됨 · 다시 시도할게요'
  };

  function setStatus(next) {
    status = next;
    if (!statusEl) return;
    statusEl.hidden = false;
    statusEl.setAttribute('data-status', next);
    if (statusTextEl) statusTextEl.textContent = LABEL[next] || LABEL.idle;
  }

  /* ---------------- 올리기 / 내려받기 ---------------- */
  function snapshot() {
    var store = null;
    if (window.FamilyStore && typeof window.FamilyStore.get === 'function') {
      store = window.FamilyStore.get();
    }
    if (!store) store = readJSON(KEYS.store, null);
    return {
      updatedAt: Date.now(),
      deviceId: deviceId(),
      store: store,
      prep: readJSON(KEYS.prep, null),
      books: readJSON(KEYS.books, null),
      lectures: readJSON(KEYS.lectures, null)
    };
  }

  /* 기록 내용만 비교하는 지문 — 서버와 같으면 다시 올리지 않아요
     (기기끼리 같은 내용을 서로 되돌려 올리는 핑퐁을 막습니다) */
  function fingerprint(p) {
    if (!p) return '';
    try {
      return stableStringify({
        store: p.store || null,
        prep: p.prep || null,
        books: p.books || null,
        lectures: p.lectures || null
      });
    } catch (e) {
      return '';
    }
  }

  /** 마지막으로 서버와 같았던 기록 — 병합 기준 */
  function readBase() {
    var b = readJSON(BASE_KEY, null);
    return (b && typeof b === 'object') ? b : null;
  }

  function setBase(p) {
    if (!p) return;
    writeJSON(BASE_KEY, {
      store: p.store || null,
      prep: p.prep || null,
      books: p.books || null,
      lectures: p.lectures || null
    });
  }

  function fetchRemote() {
    var url = BASE + '/rest/v1/' + TABLE + '?id=eq.' + ROW_ID + '&select=payload';
    return fetch(url, { headers: headers(), cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    }).then(function (rows) {
      var row = Array.isArray(rows) ? rows[0] : rows;
      return (row && row.payload) || null;
    });
  }

  /* 올리기 전에 서버 기록과 먼저 합칩니다 (읽고 → 합치고 → 올리기).
     v47 까지는 이 기기 기록을 그대로 올려서, 잠깐 다른 기기 기록을 못 받은 사이에
     올리면 그 사이에 다른 기기에서 체크한 항목이 지워졌습니다.
     (매일 할 일 체크가 저절로 풀리던 원인) */
  function pushOnce(attempt) {
    setStatus('syncing');
    return fetchRemote().then(function (remote) {
      if (remote && remote.updatedAt) {
        var merged = mergePayload(snapshot(), readBase(), remote);
        applyMerged(merged);
        lastRemoteFp = fingerprint(remote);
        setBase(remote);                 /* 서버가 지금 가진 내용 */
        if (!needsPush(merged, remote)) {
          /* 다른 기기가 이미 같은 내용을 올려 두었습니다 — 그대로 둡니다 */
          setMeta({ updatedAt: remote.updatedAt, deviceId: remote.deviceId });
          setStatus('ok');
          return true;
        }
      }
      var payload = snapshot();
      var fp = fingerprint(payload);
      /* 올린 시각을 이 기기에도 적어 둡니다 */
      setMeta({ updatedAt: payload.updatedAt, deviceId: payload.deviceId });
      return fetch(BASE + '/rest/v1/' + TABLE, {
        method: 'POST',
        headers: headers({
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates,return=minimal'
        }),
        body: JSON.stringify([{ id: ROW_ID, payload: payload }])
      }).then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        lastRemoteFp = fp;
        setBase(payload);          /* 이제 서버는 이 내용과 같습니다 */
        /* 확인 — 올린 사이에 다른 기기가 덮어섰다면 그 기록과 다시 합쳐 되살립니다 */
        if (attempt >= 2) { setStatus('ok'); return true; }
        return fetchRemote().then(function (now) {
          if (now && now.updatedAt && fingerprint(now) !== fp) {
            return pushOnce(attempt + 1);
          }
          setStatus('ok');
          return true;
        });
      });
    }).catch(function () {
      setStatus('error');
      return false;
    });
  }

  function push() {
    if (pushing) { pushAgain = true; return pushing; }
    /* 서버에 이미 같은 내용이 있으면 그대로 둡니다 */
    if (lastRemoteFp && fingerprint(snapshot()) === lastRemoteFp) {
      setStatus('ok');
      return Promise.resolve(true);
    }
    pushing = pushOnce(0).then(function (ok) {
      pushing = null;
      if (pushAgain) {
        pushAgain = false;
        if (ok) push();
      }
      return ok;
    });
    return pushing;
  }

  /* ---------------- 받은 기록 합쳐서 반영 ---------------- */
  function mergePayload(local, base, remote) {
    var b = base || {};
    var storeMerged = local.store || null;
    if (remote.store && window.FamilyStore && typeof window.FamilyStore.mergeState === 'function') {
      storeMerged = window.FamilyStore.mergeState(local.store || null, b.store || null, remote.store);
    } else if (remote.store) {
      storeMerged = remote.store;
    }

    /* 이 기기에 그 칸이 아예 없으면(처음 쓰는 기기) 기준 기록을 쓰고, 그것도 없으면 서버 것을 따릅니다 */
    var lp = local.prep != null ? local.prep : (b.prep != null ? b.prep : null);
    var lb = Array.isArray(local.books) ? local.books : (Array.isArray(b.books) ? b.books : null);
    var ll = Array.isArray(local.lectures) ? local.lectures : (Array.isArray(b.lectures) ? b.lectures : null);

    return {
      store: storeMerged,
      /* 서버 기록에 그 칸이 아예 없으면(예전 버전 payload) 이 기기 기록을 지킵니다 */
      prep: remote.prep == null ? lp : (lp == null ? remote.prep : mergePrep(b.prep || null, lp, remote.prep)),
      books: !Array.isArray(remote.books) ? lb : (lb == null ? remote.books : mergeListById(b.books || null, lb, remote.books)),
      lectures: !Array.isArray(remote.lectures) ? ll : (ll == null ? remote.lectures : mergeListById(b.lectures || null, ll, remote.lectures))
    };
  }

  /** 합친 기록을 이 기기에 씁니다. 돌려주는 값: 화면을 다시 그려야 하는지 */
  function applyMerged(merged) {
    var changed = false;
    var storeChanged = false;
    applying = true;
    try {
      if (!sameValue(readJSON(KEYS.prep, null), merged.prep)) {
        writeJSON(KEYS.prep, merged.prep);
        changed = true;
      }
      if (!sameValue(readJSON(KEYS.books, null), merged.books)) {
        writeJSON(KEYS.books, merged.books);
        changed = true;
      }
      if (!sameValue(readJSON(KEYS.lectures, null), merged.lectures)) {
        writeJSON(KEYS.lectures, merged.lectures);
        changed = true;
      }
      if (merged.store) {
        if (window.FamilyStore && typeof window.FamilyStore.applyMerged === 'function') {
          if (window.FamilyStore.applyMerged(merged.store).changed) { changed = true; storeChanged = true; }
        } else if (!sameValue(readJSON(KEYS.store, null), merged.store)) {
          writeJSON(KEYS.store, merged.store);
          changed = true;
          storeChanged = true;
        }
      }
    } catch (e) {
      /* 한 부분이 깨져도 나머지는 반영합니다 */
    } finally {
      applying = false;
    }
    /* 실제로 바뀐 경우에만 잠깐 올리기를 늦춥니다 (그리기 때문에 생기는 저장이
       서버로 되돌아가지 않도록). 바뀐 것이 없으면 다음 체크를 늦추지 않습니다. */
    if (changed) suppressUntil = Date.now() + 3000;
    /* 준비·독서·일정만 바뀌었으면 store 쪽에서 화면을 다시 그리지 않으니 직접 알립니다 */
    if (changed && !storeChanged && window.FamilyStore && typeof window.FamilyStore.notify === 'function') {
      try { window.FamilyStore.notify(); } catch (e) { /* noop */ }
    }
    return changed;
  }

  /** 기기 기록을 처음 받을 때(새 기기) 서버 기록을 그대로 따릅니다 */
  function applyWhole(remote) {
    applying = true;
    suppressUntil = Date.now() + 3000;
    try {
      if (remote.prep != null) writeJSON(KEYS.prep, remote.prep);
      if (remote.books != null) writeJSON(KEYS.books, remote.books);
      if (remote.lectures != null) writeJSON(KEYS.lectures, remote.lectures);
      if (remote.store) {
        if (window.FamilyStore && typeof window.FamilyStore.applyRemote === 'function') {
          window.FamilyStore.applyRemote(remote.store);
        } else {
          writeJSON(KEYS.store, remote.store);
        }
      }
    } catch (e) {
      /* 한 부분이 깨져도 나머지는 반영합니다 */
    } finally {
      applying = false;
    }
  }

  /** 합친 기록이 서버와 같은지 — 다르면 올려야 합니다 */
  function needsPush(merged, remote) {
    return !sameValue(merged.store || null, remote.store || null) ||
      !sameValue(merged.prep || null, remote.prep || null) ||
      !sameValue(merged.books || null, remote.books || null) ||
      !sameValue(merged.lectures || null, remote.lectures || null);
  }

  /* 한 번 맞추기 — 서버 기록과 이 기기 기록을 항목별로 합칩니다 */
  function runSync(initial) {
    setStatus('syncing');
    return fetchRemote().then(function (remote) {
      var mine = meta();
      var firstTime = !(numOf(mine.updatedAt) > 0);

      /* 서버에 아직 기록이 없으면(처음 한 번) 이 기기 기록을 올립니다 */
      if (!remote || !remote.updatedAt) {
        ready = true;
        return push();
      }

      lastRemoteFp = fingerprint(remote);
      var base = readBase();

      /* 이 기기에서 동기화를 처음 켜는 경우 — 기기 기록이 비어 있거나 옛것이므로
         서버 기록을 먼저 그대로 따릅니다 */
      if (firstTime) {
        applyWhole(remote);
        setBase(remote);
        setMeta({ updatedAt: remote.updatedAt, deviceId: remote.deviceId });
        ready = true;
        setStatus('ok');
        return true;
      }

      /* base 가 없는 기기(예전 버전에서 올라온 기기)도 기록을 잃지 않게 합집합으로 합칩니다 */
      var merged = mergePayload(snapshot(), base, remote);
      applyMerged(merged);
      setBase(remote);                 /* 서버가 지금 가진 내용 */
      ready = true;

      if (needsPush(merged, remote)) {
        return push();
      }
      setMeta({ updatedAt: remote.updatedAt, deviceId: remote.deviceId });
      setStatus('ok');
      return true;
    });
  }

  function syncOnce(initial) {
    if (syncing) { syncAgain = true; return syncing; }
    syncing = runSync(initial).catch(function () {
      setStatus('error');
      if (initial) ready = true;
      return false;
    }).then(function (res) {
      syncing = null;
      if (syncAgain) {
        syncAgain = false;
        syncOnce(false);
      }
      return res;
    });
    return syncing;
  }

  function scheduleFetch(delay) {
    if (fetchTimer) return;
    fetchTimer = setTimeout(function () {
      fetchTimer = null;
      syncOnce(false);
    }, delay || 300);
  }

  /* ---------------- 실시간 (WebSocket) ---------------- */
  function wsSend(msg) {
    if (!ws || ws.readyState !== 1) return;
    try { ws.send(JSON.stringify(msg)); } catch (e) { /* noop */ }
  }

  function stopRealtime() {
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    if (ws) {
      try { ws.onclose = null; ws.close(); } catch (e) { /* noop */ }
      ws = null;
    }
  }

  function scheduleReconnect() {
    if (wsTimer) return;
    wsTimer = setTimeout(function () {
      wsTimer = null;
      connectRealtime();
    }, wsRetry);
    wsRetry = Math.min(WS_RETRY_MAX, wsRetry * 2);
  }

  function connectRealtime() {
    if (!('WebSocket' in window)) return;
    if (document.hidden) return;           /* 화면이 꺼져 있으면 10초 확인에 맡깁니다 */
    stopRealtime();

    var url = BASE.replace('https://', 'wss://') +
      '/realtime/v1/websocket?apikey=' + encodeURIComponent(API_KEY) + '&vsn=1.0.0';
    try { ws = new WebSocket(url); } catch (e) { scheduleReconnect(); return; }

    ws.onopen = function () {
      wsRetry = 2000;
      wsSend({
        topic: 'realtime:public:' + TABLE,
        event: 'phx_join',
        payload: {
          config: {
            broadcast: { self: false },
            presence: { key: '' },
            postgres_changes: [{ event: '*', schema: 'public', table: TABLE }]
          }
        },
        ref: String(++wsRef)
      });
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = setInterval(function () {
        wsSend({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++wsRef) });
      }, 25000);
    };

    ws.onmessage = function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || !msg.event) return;
      if (msg.event === 'postgres_changes') {
        var rec = msg.payload && (msg.payload.record || msg.payload.new);
        if (rec && rec.id != null && Number(rec.id) !== ROW_ID) return;
        scheduleFetch(250);     /* 값은 REST 로 다시 읽어 정확히 맞춥니다 */
      }
    };

    ws.onclose = function () {
      if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
      ws = null;
      scheduleReconnect();
    };

    ws.onerror = function () {
      try { if (ws) ws.close(); } catch (e) { /* noop */ }
    };
  }

  /* ---------------- 안전망 (10초 확인) ---------------- */
  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(function () {
      if (document.hidden) return;
      syncOnce(false);
    }, POLL_MS);
  }

  /* ---------------- 로컬 변경 알림 ---------------- */
  function touch() {
    if (applying) return;
    if (!ready) return;                 /* 첫 동기화가 끝나기 전에는 이 기기 시각을 쓰지 않습니다
                                           (초기화·마이그레이션 중의 저장이 서버 기록을 덮어쓰지 않도록) */
    /* 다른 기기 기록을 막 반영한 직후(화면 다시 그리기로 생기는 저장)에는
       바로 올리지 않고, 그 시간이 지난 뒤에 올립니다.
       (그냥 버리면 사용자가 그 사이에 체크한 것이 다음 확인(10초)까지 미뤄집니다) */
    var wait = 0;
    if (Date.now() < suppressUntil) wait = (suppressUntil - Date.now()) + 20;
    if (!wait) {
      var m = meta();
      m.updatedAt = Date.now();
      m.deviceId = deviceId();
      setMeta(m);
      setStatus('syncing');
    }
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      pushTimer = null;
      push();
    }, wait || PUSH_DELAY);
  }

  /* ---------------- 시작 ---------------- */
  function init() {
    statusEl = document.getElementById('sync-status');
    statusTextEl = document.getElementById('sync-status-text');
    setStatus('syncing');
    deviceId();

    syncOnce(true).then(function () {
      ready = true;
      /* 첫 동기화가 끝난 뒤에야 아킬레스건 벌점을 계산합니다 —
         이 기기에 남아 있던 옛 기록이 아니라 서버와 맞춘 기록 위에서 한 번만 깎이도록 */
      var settled = null;
      if (window.FamilyStore && typeof window.FamilyStore.settlePenalties === 'function') {
        settled = window.FamilyStore.settlePenalties();
      }
      if (settled && settled.length) {
        /* 방금 깎은 기록을 서버에도 바로 올려, 폰·태블릿이 같은 별을 보게 합니다 */
        push();
      }
      connectRealtime();
      startPolling();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopRealtime();
      } else {
        syncOnce(false);
        connectRealtime();
      }
    });

    window.addEventListener('focus', function () { syncOnce(false); });
    window.addEventListener('online', function () {
      syncOnce(false);
      connectRealtime();
    });
    window.addEventListener('offline', function () { setStatus('error'); });
    window.addEventListener('pagehide', function () { stopRealtime(); });
  }

  window.FamilySync = {
    init: init,
    touch: touch,
    syncNow: function () { return syncOnce(false); },
    pushNow: push,
    deviceId: deviceId,
    status: function () { return status; },
    /* 점검용 — 지금 가진 기준 기록과 병합 결과를 들여다봅니다 (쓰기 없음) */
    base: function () { return readBase(); },
    preview: function (local, remote) { return mergePayload(local || snapshot(), readBase(), remote); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 저장소가 준비된 다음에 시작합니다 (앱이 기기 기록을 먼저 읽어요) */
  function boot() {
    var tries = 0;
    (function waitStore() {
      var readyStore = window.FamilyStore && typeof window.FamilyStore.get === 'function' && window.FamilyStore.get();
      if (readyStore || tries >= 40) { init(); return; }
      tries++;
      setTimeout(waitStore, 100);
    })();
  }
})();
