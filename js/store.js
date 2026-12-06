/* 찌니 대시보드 — 데이터 저장소
   ------------------------------------------------------------------
   모든 기록은 localStorage 에 저장됩니다. 화면 코드는 이 파일의 API만
   쓰기 때문에, 나중에 여러 기기에서 함께 쓰고 싶다면 아래 setAdapter()에
   Supabase / Firebase 어댑터를 끼우기만 하면 됩니다.
   (예시: js/sync-supabase.example.js)

   날짜를 미리 보거나 테스트할 때는 주소 뒤에 ?today=2026-11-16 처럼
   날짜를 붙이면 그날로 열립니다. (기록은 그대로 유지)
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var KEY = 'uri-family-dashboard.v3';
  var SCHEMA = 12;
  /* 🐣 파트너 기록 안전망 — 예전 버전(v44 이하) 앱이 store 를 올리면 pet 칸이 없어서
     다른 기기에서 키운 기록이 사라질 수 있어요. 그래서 이 기기에 한 벌 더 적어 두고,
     서버 기록에 pet 칸이 아예 없을 때만 이 사본으로 되살립니다. */
  var PET_KEY = 'jjini.pet.v1';

  /* 매일 독서 루틴 — 기존 기기에도 빠짐없이 들어가도록 마이그레이션에서 확인합니다. */
  var READ_ROUTINE_ID = 'r_jj_read';
  var READ_ROUTINE = { id: READ_ROUTINE_ID, text: '독서 30분', repeat: 'daily', group: 'read' };

  /* 매일 아킬레스건 운동 — 보상 트래커(재능/문제집/독서)와 상관없는 건강 루틴입니다. */
  var ACHILLES_ROUTINE_ID = 'r_jj_achilles';
  var ACHILLES_PENALTY = 2;   /* 안 하면 다음 날 별 2개가 깎이는 규칙 */
  var ACHILLES_ROUTINE = { id: ACHILLES_ROUTINE_ID, text: '아킬레스건 운동하기 (총 3세트)', repeat: 'daily', group: 'health', penalty: ACHILLES_PENALTY };

  /* 아킬레스건 운동 자동 차감 규칙을 적용하는 첫 날. 이 날 이전(11/29까지) 기록은
     절대 소급해서 깎지 않습니다. (규칙을 정한 날 = 2026-11-30, 그날 못 하면 12/1에 깎여요) */
  var PENALTY_START = '2026-11-30';

  /* 2026-11-23(월)·2026-11-24(화) 완료 기록 채우기 (사용자 요청 "월화 모든거 다 채워줘")
     그 두 날에 하던 루틴(재능 국어·수학, 한자어휘, 역사, 독서 30분)을 모두 완료로 채웁니다.
     아킬레스건 운동은 그 뒤(11/25)에 생긴 루틴이라 그 두 날에는 넣지 않습니다.
     새 기기 기본값에도 들어가고, 이미 쓰던 기기는 SCHEMA 9 에서 한 번만 채웁니다.
     (seeds 플래그 + 이미 완료된 항목은 건너뛰는 검사로 별이 두 번 더해지지 않아요) */
  var SEED_MON_TUE = {
    key: 'monTue-2026-11-23',
    dates: ['2026-11-23', '2026-11-24'],
    tasks: [
      { id: 'r_jj_korean', text: '재능학습지 국어 2장 풀기', repeat: 'daily', group: 'jaeneung' },
      { id: 'r_jj_math', text: '재능학습지 수학 2장 풀기', repeat: 'daily', group: 'jaeneung' },
      { id: 'r_jj_hanja', text: '한자어휘문제집 2장씩 풀기', repeat: 'weekday', group: 'workbook' },
      { id: 'r_jj_history', text: '역사문제집 2장씩 풀기', repeat: 'weekday', group: 'workbook' },
      { id: READ_ROUTINE_ID, text: READ_ROUTINE.text, repeat: 'daily', group: 'read' }
    ]
  };

  /* 💌 엄마·아빠 한마디 — 날짜마다 작성자별 한 줄을 쌓아 둡니다.
     오늘 화면에는 오늘 자로 남긴 한마디만 보이고, 지난 한마디는 누적 보기에서 모아 봅니다.
     (SCHEMA 10 까지는 parentNotes 한 벌에 덮어쓰던 기록이라 SCHEMA 11 에서 날짜별로 옮겨 보존합니다) */
  var NOTE_TEXT_MAX = 120;
  var NOTE_AUTHORS = ['mom', 'dad'];
  var NOTE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  function blankNote() { return { text: '', updatedAt: 0 }; }
  function blankNotes() { return { mom: blankNote(), dad: blankNote() }; }
  function normalizeNotes(src) {
    var out = blankNotes();
    NOTE_AUTHORS.forEach(function (who) {
      var n = src && src[who];
      if (!n || typeof n !== 'object') return;
      var text = typeof n.text === 'string' ? n.text.trim().slice(0, NOTE_TEXT_MAX) : '';
      if (!text) return; // 지운 한마디는 빈 값으로 둡니다
      out[who] = { text: text, updatedAt: Number(n.updatedAt) || 0 };
    });
    return out;
  }

  /* 한 사람·하루치 한마디. 지운 한마디는 빈 text 와 지운 시각(updatedAt)만 남겨,
     다른 기기 기록과 합칠 때 "지웠다"는 사실이 옛 글에 밀리지 않게 합니다. */
  function normalizeNoteEntry(n) {
    if (!n || typeof n !== 'object') return null;
    var text = typeof n.text === 'string' ? n.text.trim().slice(0, NOTE_TEXT_MAX) : '';
    var at = Number(n.updatedAt) || 0;
    if (!text && !at) return null;
    return { text: text, updatedAt: at };
  }

  /** { 'YYYY-MM-DD': { mom: {...}, dad: {...} } } 모양을 깔끔하게 다듬습니다. */
  function normalizeNotesByDate(src) {
    var out = {};
    if (!src || typeof src !== 'object') return out;
    Object.keys(src).forEach(function (date) {
      if (!NOTE_DATE_RE.test(date)) return;
      var day = src[date];
      if (!day || typeof day !== 'object') return;
      var entry = {};
      NOTE_AUTHORS.forEach(function (who) {
        var n = normalizeNoteEntry(day[who]);
        if (n) entry[who] = n;
      });
      if (NOTE_AUTHORS.some(function (who) { return entry[who]; })) out[date] = entry;
    });
    return out;
  }

  /** 두 누적 기록을 합칩니다 — 같은 날 같은 사람 글은 더 최근 것(updatedAt)이 이깁니다. */
  function mergeNotesByDate(a, b) {
    var out = {};
    [a, b].forEach(function (src) {
      if (!src) return;
      Object.keys(src).forEach(function (date) {
        var day = src[date] || {};
        if (!out[date]) out[date] = {};
        NOTE_AUTHORS.forEach(function (who) {
          var n = day[who];
          if (!n) return;
          var cur = out[date][who];
          if (!cur || (Number(n.updatedAt) || 0) >= (Number(cur.updatedAt) || 0)) {
            out[date][who] = { text: n.text || '', updatedAt: Number(n.updatedAt) || 0 };
          }
        });
      });
    });
    return out;
  }

  /** 그날의 한마디 한 벌 (없으면 빈 값) */
  function notesOnDate(byDate, dateISO) {
    var out = blankNotes();
    var day = byDate && byDate[dateISO];
    if (!day) return out;
    NOTE_AUTHORS.forEach(function (who) {
      var n = day[who];
      if (n) out[who] = { text: n.text || '', updatedAt: Number(n.updatedAt) || 0 };
    });
    return out;
  }

  /** 날짜 키를 YYYY-MM-DD 로 다듬습니다 (이상한 값이면 오늘) */
  function notesDateKey(dateISO) {
    var s = String(dateISO || '').slice(0, 10);
    return NOTE_DATE_RE.test(s) ? s : todayISO();
  }

  /* ---------------- 🐣 파트너 캐릭터 & 진화 도감 ----------------
     별이 오를 때마다 지금 파트너의 EXP 도 +1 씩 올라요 (별 50개 = 1주일 = 한 마리 완성).
     · progress : 라인별로 쌓인 EXP (0~50). 다른 파트너로 바꿔도 그 라인의 기록은 남아요.
     · activeId : 지금 함께 키우는 라인.
     · completed: 도감에 등록된(50 EXP 를 채운) 라인 목록.
     · cheers   : 쓰다듬기·간식주기 횟수 / bookDates: 독서 기록으로 EXP 를 받은 날.
     별을 쓰거나(보상) 아킬레스건 벌점으로 별이 깎여도 EXP 는 줄이지 않습니다 —
     키운 기록은 되돌리지 않고, 대신 할 일을 풀면 그 +1 은 그대로 돌려 놓아요. */
  var PET_XP_MAX = 50;
  var PET_DEFAULT = 'pichu';
  var PET_ID_RE = /^[a-z0-9_]{2,20}$/;
  var PET_CHEER_KINDS = ['pet', 'snack'];

  function blankPet() {
    return {
      activeId: PET_DEFAULT,
      xp: 0,
      progress: { pichu: 0 },
      completed: [],
      cheers: { pet: 0, snack: 0 },
      bookDates: {}
    };
  }

  /** 저장된 파트너 기록을 깔끔하게 다듬습니다 (없거나 깨져도 기본 피츄로) */
  function normalizePet(src) {
    var out = blankPet();
    if (!src || typeof src !== 'object') return out;

    var progress = {};
    if (src.progress && typeof src.progress === 'object') {
      Object.keys(src.progress).forEach(function (id) {
        if (!PET_ID_RE.test(id)) return;
        var n = Math.floor(Number(src.progress[id]));
        if (!isFinite(n) || n <= 0) return;      /* 0 은 굳이 남기지 않아요 */
        progress[id] = Math.min(PET_XP_MAX, n);
      });
    }

    var active = PET_ID_RE.test(String(src.activeId || '')) ? String(src.activeId) : PET_DEFAULT;
    var xp = Math.min(PET_XP_MAX, Math.max(0, Math.floor(Number(src.xp) || 0)));
    if (progress[active] == null) progress[active] = xp;

    var completed = [];
    (Array.isArray(src.completed) ? src.completed : []).forEach(function (id) {
      if (!PET_ID_RE.test(String(id || '')) || completed.indexOf(id) >= 0) return;
      completed.push(id);
      if (progress[id] == null) progress[id] = PET_XP_MAX;   /* 도감에 있으면 50 EXP 를 채운 것 */
    });

    var cheers = { pet: 0, snack: 0 };
    if (src.cheers && typeof src.cheers === 'object') {
      PET_CHEER_KINDS.forEach(function (k) {
        var n = Math.floor(Number(src.cheers[k]));
        cheers[k] = isFinite(n) && n > 0 ? n : 0;
      });
    }

    var bookDates = {};
    if (src.bookDates && typeof src.bookDates === 'object') {
      Object.keys(src.bookDates).forEach(function (d) {
        if (NOTE_DATE_RE.test(d) && src.bookDates[d]) bookDates[d] = 1;
      });
    }

    out.activeId = active;
    out.progress = progress;
    out.xp = Math.min(PET_XP_MAX, Math.max(0, Math.floor(Number(progress[active]) || 0)));
    out.completed = completed;
    out.cheers = cheers;
    out.bookDates = bookDates;
    return out;
  }

  /** state.pet 을 안전하게 꺼내고, 빠진 칸을 채웁니다 */
  function petOf(st) {
    if (!st.pet || typeof st.pet !== 'object') st.pet = blankPet();
    var pet = st.pet;
    if (!pet.progress || typeof pet.progress !== 'object') pet.progress = {};
    if (!Array.isArray(pet.completed)) pet.completed = [];
    if (!pet.cheers || typeof pet.cheers !== 'object') pet.cheers = { pet: 0, snack: 0 };
    if (!pet.bookDates || typeof pet.bookDates !== 'object') pet.bookDates = {};
    if (!PET_ID_RE.test(String(pet.activeId || ''))) pet.activeId = PET_DEFAULT;
    if (pet.progress[pet.activeId] == null) pet.progress[pet.activeId] = 0;
    return pet;
  }

  /** 지금 파트너의 EXP (0~50) */
  function petXpOf(pet) {
    return Math.min(PET_XP_MAX, Math.max(0, Math.floor(Number(pet.progress[pet.activeId]) || 0)));
  }

  /** 지금 파트너의 EXP 를 delta 만큼 움직입니다 — 화면에서는 진화를 알리는 데 씁니다.
      완성한 라인(50 EXP)은 실수로 할 일을 풀어도 50 그대로 둡니다.
      다시 키우고 싶어 새 파트너로 고르면 progress 가 0 에서 다시 시작해요. */
  function bumpPetXp(st, delta) {
    var pet = petOf(st);
    var id = pet.activeId;
    var before = petXpOf(pet);
    var done = pet.completed.indexOf(id) >= 0;
    var after = before;
    var completedNow = false;
    if (!(done && before >= PET_XP_MAX)) {
      after = Math.min(PET_XP_MAX, Math.max(0, before + (Number(delta) || 0)));
      pet.progress[id] = after;
      /* 50 EXP 를 채우면 그 라인을 도감에 등록합니다 (한 번만) */
      if (after >= PET_XP_MAX && pet.completed.indexOf(id) < 0) {
        pet.completed.push(id);
        completedNow = true;
      }
    }
    pet.xp = after;
    return { id: id, before: before, after: after, max: PET_XP_MAX, completedNow: completedNow };
  }

  /* 예전 앱 버전도 같은 한마디를 보도록 오늘치를 parentNotes 에도 함께 적어 둡니다. */
  function syncNotesMirror() {
    if (!state.parentNotesByDate) state.parentNotesByDate = {};
    state.parentNotes = notesOnDate(state.parentNotesByDate, todayISO());
  }

  /* 이제 쓰지 않는 구성원. 예전에 저장된 기록이 남아 있어도
     불러올 때 깔끔히 지워서 찌니 한 명 구성만 남깁니다. */
  var REMOVED_MEMBERS = { mom: true, dad: true, naeun: true };
  /* 예전 기본 동네의 좌표 — 저장된 값이 이 좌표면 새 기본 동네(동탄2신도시)로 바꿉니다. */
  var LEGACY_PLACE = { lat: '37.380', lon: '126.803' };

  /* ---------------- 날짜 도우미 ---------------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function ymd(str) {
    var p = String(str).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0);
  }
  function addDays(str, n) {
    var d = ymd(str);
    d.setDate(d.getDate() + n);
    return iso(d);
  }
  function isWeekday(str) {
    var day = ymd(str).getDay(); // 0=일, 6=토
    return day >= 1 && day <= 5;
  }
  function startOfWeek(str) {
    var d = ymd(str);
    var day = d.getDay(); // 0=일
    var diff = day === 0 ? -6 : 1 - day; // 월요일로
    d.setDate(d.getDate() + diff);
    return iso(d);
  }
  function parseOverride() {
    try {
      var v = new URLSearchParams(location.search).get('today');
      if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    } catch (e) { /* 아주 오래된 브라우저 */ }
    return null;
  }
  function parseNowOverride() {
    try {
      var v = new URLSearchParams(location.search).get('now');
      var m = v && /^(\d{1,2}):(\d{2})$/.exec(v);
      if (m && Number(m[1]) < 24 && Number(m[2]) < 60) return { h: Number(m[1]), m: Number(m[2]) };
    } catch (e) { /* 아주 오래된 브라우저 */ }
    return null;
  }
  var overrideDate = parseOverride();
  var overrideNow = parseNowOverride();

  function todayISO() { return overrideDate || iso(new Date()); }
  /** 오늘 날짜·시각. ?today=·?now= 로 바꿔 미리 볼 수 있습니다. */
  function nowDate() {
    var real = new Date();
    var h = overrideNow ? overrideNow.h : real.getHours();
    var mi = overrideNow ? overrideNow.m : real.getMinutes();
    var d = overrideDate ? ymd(overrideDate) : new Date();
    d.setHours(h, mi, overrideNow ? 0 : real.getSeconds(), 0);
    return d;
  }

  /* ---------------- 기본값 ---------------- */
  function blankState() {
    return {
      version: SCHEMA,
      createdAt: Date.now(),
      settings: {
        place: { name: '동탄2신도시', lat: 37.2001, lon: 127.0990 }
      },
      members: [
        { id: 'jjini', name: '찌니', sub: '오늘도 피카피카 ⚡', char: 'pikachu', role: 'kid', stars: 3 }
      ],
      /* 반복 루틴 — 매일/평일 구분. group 은 찌니 보상 트래커에서 씁니다. */
      routines: {
        jjini: [
          { id: 'r_jj_korean', text: '재능학습지 국어 2장 풀기', repeat: 'daily', group: 'jaeneung' },
          { id: 'r_jj_math', text: '재능학습지 수학 2장 풀기', repeat: 'daily', group: 'jaeneung' },
          { id: 'r_jj_hanja', text: '한자어휘문제집 2장씩 풀기', repeat: 'weekday', group: 'workbook' },
          { id: 'r_jj_history', text: '역사문제집 2장씩 풀기', repeat: 'weekday', group: 'workbook' },
          { id: 'r_jj_read', text: '독서 30분', repeat: 'daily', group: 'read' },
          { id: 'r_jj_achilles', text: '아킬레스건 운동하기 (총 3세트)', repeat: 'daily', group: 'health', penalty: 2 }
        ]
      },
      days: {},
      stamps: { jjini: {} },
      /* 🎁 받은 보상 기록 (별 200개 → 닌텐도 게임처럼 별을 써서 받은 것) */
      claims: [],
      /* ⚠️ 아킬레스건 운동 미완료 벌점 기록 — { jjini: { '2026-11-30': 2 } }
         날짜마다 "이미 깎았다"는 표시라서 폰·태블릿 어느 기기에서 열어도 한 번만 깎입니다. */
      penalties: {},
      /* 💌 엄마·아빠 한마디 (없으면 빈 값) — 날짜별 누적 기록 + 오늘 화면용 사본 */
      parentNotesByDate: {},
      parentNotes: blankNotes(),
      /* 🐣 파트너 캐릭터 & 진화 도감 — 기본 파트너는 피츄 */
      pet: blankPet(),
      seeds: {}
    };
  }

  /* 월·화 완료 기록을 한 번만 채웁니다. 이미 체크된 항목은 그대로 두고, 새로 완료로
     바뀐 개수만큼 별을 더합니다. (새 기기 기본값에서도 같은 규칙으로 채워져요) */
  function seedMonTueFill(out) {
    if (!out.seeds) out.seeds = {};
    if (out.seeds[SEED_MON_TUE.key]) return 0;
    var filled = 0;
    (out.members || []).forEach(function (m) {
      if (m.role !== 'kid') return;
      var changed = 0;
      SEED_MON_TUE.dates.forEach(function (d) {
        if (!out.days[d]) out.days[d] = { tasks: {} };
        var day = out.days[d];
        if (!day.tasks) day.tasks = {};
        if (!Array.isArray(day.tasks[m.id])) day.tasks[m.id] = [];
        var list = day.tasks[m.id];

        SEED_MON_TUE.tasks.forEach(function (seed) {
          var found = null;
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === seed.id) { found = list[i]; break; }
          }
          if (!found) {
            list.push({ id: seed.id, text: seed.text, repeat: seed.repeat, group: seed.group, done: true });
            changed++;
          } else if (!found.done) {
            found.done = true;
            if (!found.group) found.group = seed.group;
            if (!found.repeat) found.repeat = seed.repeat;
            changed++;
          }
        });

        /* 하나라도 마쳤으니 그날 도장도 찍힙니다. 이미 찍힌 도장은 손대지 않아요. */
        if (!out.stamps[m.id]) out.stamps[m.id] = {};
        if (!out.stamps[m.id][d]) out.stamps[m.id][d] = 'auto';
      });
      if (changed) m.stars = Math.max(0, (m.stars || 0) + changed);
      filled += changed;
    });
    out.seeds[SEED_MON_TUE.key] = true;
    return filled;
  }

  function defaultState() {
    var base = blankState();
    seedMonTueFill(base);
    return base;
  }

  /* ---------------- 아킬레스건 운동 미완료 벌점 ----------------
     규칙: 2026-11-30 ~ 어제 사이의 날 중 아킬레스건 운동을 하지 않은 날은 별 2개가 깎입니다.
       · 11/29 이전 기록은 절대 소급해서 깎지 않습니다.
       · 한 날짜는 한 번만 깎습니다. 깎은 날짜를 state.penalties 에 남기기 때문에
         폰·태블릿을 번갈아 열거나 새로고침해도 두 번 깎이지 않습니다.
       · 나중에 그날 운동을 체크하면 깎였던 별을 돌려주고 기록을 지웁니다.
     (state.penalties[memberId][날짜] = 그날 실제로 깎인 별 개수 — 별이 모자라 덜 깎였을 수 있어요) */
  var penaltyNotices = [];      /* 이번 실행에서 새로 깎은 날 — 화면에서 토스트로 한 번만 알려 줘요 */
  var announcedPenalties = {};  /* 이미 알려 준 날 (앱을 켜 둔 채 다시 계산되어도 두 번 말하지 않아요) */

  /** 깎을 수 있는 날짜인가 (규칙 시작일 이상 · 오늘 이전) */
  function isPenaltyDate(dateISO, today) {
    var t = today || todayISO();
    return dateISO >= PENALTY_START && dateISO < t;
  }

  /** 저장된 벌점 기록을 깔끔하게 다듬습니다 */
  function normalizePenalties(src) {
    var out = {};
    if (!src || typeof src !== 'object') return out;
    Object.keys(src).forEach(function (id) {
      var book = src[id];
      if (!book || typeof book !== 'object') return;
      var clean = {};
      Object.keys(book).forEach(function (date) {
        if (!NOTE_DATE_RE.test(date)) return;
        var n = Number(book[date]);
        if (!isFinite(n) || n < 0) return;
        clean[date] = Math.min(ACHILLES_PENALTY, Math.floor(n));
      });
      if (Object.keys(clean).length) out[id] = clean;
    });
    return out;
  }

  function penaltyBookOf(st, memberId) {
    if (!st.penalties || typeof st.penalties !== 'object') st.penalties = {};
    var book = st.penalties[memberId];
    if (!book || typeof book !== 'object') book = st.penalties[memberId] = {};
    return book;
  }

  /** 그날 할 일 목록에 있는 아킬레스건 운동 줄 (없으면 null) */
  function achillesTaskOf(st, memberId, dateISO) {
    var day = st.days && st.days[dateISO];
    var list = day && day.tasks && day.tasks[memberId];
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === ACHILLES_ROUTINE_ID) return list[i];
    }
    return null;
  }

  /** 미완료로 넘어간 날의 별을 한 번씩 깎습니다. 새로 깎은 날 목록을 돌려줘요. */
  function settleAchilles(st) {
    var applied = [];
    if (!st || !Array.isArray(st.members)) return applied;
    var today = todayISO();
    if (!(PENALTY_START < today)) return applied;   /* 오늘이 규칙 첫날이면 아직 깎을 날이 없어요 */
    var due = Object.keys(st.days || {}).filter(function (d) { return isPenaltyDate(d, today); }).sort();
    if (!due.length) return applied;

    st.members.forEach(function (m) {
      if (!m || !m.id) return;
      var book = penaltyBookOf(st, m.id);
      due.forEach(function (d) {
        var task = achillesTaskOf(st, m.id, d);
        if (!task || task.done === true) return;     /* 그날 그 줄이 없거나 이미 했으면 그대로 */
        /* 이미 깎았는지 — 기록(penalties)과 그날 할 일 줄의 표시를 둘 다 봐요.
           (예전 버전 앱이 깎은 기록을 모르고 지나가도 그날 할 일에 남은 표시로 알아챕니다) */
        var paid = book[d] != null
          ? book[d]
          : (task.penaltyPaid != null
            ? Math.min(ACHILLES_PENALTY, Math.max(0, Math.floor(Number(task.penaltyPaid) || 0)))
            : null);
        if (paid != null) {
          if (book[d] == null) book[d] = paid;
          return;
        }
        var deducted = Math.min(ACHILLES_PENALTY, Math.max(0, Math.floor(m.stars || 0)));
        m.stars = Math.max(0, (m.stars || 0) - ACHILLES_PENALTY);
        book[d] = deducted;
        task.penaltyPaid = deducted;
        applied.push({ member: m.id, date: d, deducted: deducted });
      });
      if (!Object.keys(book).length) delete st.penalties[m.id];
    });

    applied.forEach(function (item) {
      var key = item.member + '|' + item.date;
      if (announcedPenalties[key]) return;
      announcedPenalties[key] = true;
      penaltyNotices.push(item);
    });
    return applied;
  }

  /* ---------------- 상태 로드 ---------------- */
  var state = null;
  var listeners = [];
  var saveTimer = null;

  function readLocal() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function isLegacyPlace(place) {
    if (place.lat == null || place.lon == null) return false;
    return Number(place.lat).toFixed(3) === LEGACY_PLACE.lat &&
      Number(place.lon).toFixed(3) === LEGACY_PLACE.lon;
  }

  function migrate(data) {
    var base = blankState();
    if (!data || !Array.isArray(data.members) || !data.members.length) return defaultState();
    // 빠진 항목은 기본값으로 채워요 (이전 버전 기록도 살아남도록)
    var members = data.members.filter(function (m) {
      return m && m.id && !REMOVED_MEMBERS[m.id];
    }).map(function (m) {
      return Object.assign({ stars: 0, role: 'kid' }, m);
    });
    if (!members.length) return defaultState();

    var settings = Object.assign({}, base.settings, data.settings || {});
    if (!settings.place || !settings.place.name || isLegacyPlace(settings.place)) {
      settings.place = base.settings.place;
    }

    // 지운 구성원의 루틴·별·도장·할 일이 저장본에 남아 있으면 함께 지워요.
    var routines = Object.assign({}, data.routines || {});
    var stamps = Object.assign({}, data.stamps || {});
    var days = {};
    Object.keys(REMOVED_MEMBERS).forEach(function (id) {
      delete routines[id];
      delete stamps[id];
    });
    var penalties = normalizePenalties(data.penalties);
    Object.keys(REMOVED_MEMBERS).forEach(function (id) { delete penalties[id]; });
    Object.keys(data.days || {}).forEach(function (d) {
      var src = data.days[d] || {};
      var tasks = Object.assign({}, src.tasks || {});
      Object.keys(REMOVED_MEMBERS).forEach(function (id) { delete tasks[id]; });
      days[d] = Object.assign({}, src, { tasks: tasks });
    });

    /* SCHEMA 11 — 💌 한마디 누적 기록. 예전(parentNotes 한 벌)에 남아 있던 글은
       updatedAt 이 가리키는 날짜의 기록으로 옮겨 보존합니다.
       · 예전 버전 앱(날짜별 보관이 없는 기록)이 올린 것이면 이 기기의 누적 기록과 합칩니다.
       · 새 버전 기록은 그대로 따라갑니다 (전체 지우기도 반영되도록). */
    var hasByDate = !!data.parentNotesByDate && typeof data.parentNotesByDate === 'object';
    var notesByDate = normalizeNotesByDate(data.parentNotesByDate);
    if (!hasByDate && state && state.parentNotesByDate) {
      notesByDate = mergeNotesByDate(notesByDate, normalizeNotesByDate(state.parentNotesByDate));
    }
    var legacyNotes = normalizeNotes(data.parentNotes);
    NOTE_AUTHORS.forEach(function (who) {
      var n = legacyNotes[who];
      if (!n.text) return;
      var day = n.updatedAt ? iso(new Date(n.updatedAt)) : todayISO();
      if (!notesByDate[day]) notesByDate[day] = {};
      var cur = notesByDate[day][who];
      if (!cur || (Number(n.updatedAt) || 0) >= (Number(cur.updatedAt) || 0)) {
        notesByDate[day][who] = { text: n.text, updatedAt: n.updatedAt };
      }
    });

    /* SCHEMA 12 — 🐣 파트너 기록 사본 (서버 기록에 pet 칸이 없을 때만 씨요) */
    var petSrc = data.pet;
    if (petSrc == null) {
      try { petSrc = JSON.parse(localStorage.getItem(PET_KEY) || 'null'); } catch (e) { petSrc = null; }
    }

    var out = {
      version: SCHEMA,
      createdAt: data.createdAt || Date.now(),
      settings: settings,
      members: members,
      routines: Object.assign({}, base.routines, routines),
      days: days,
      stamps: Object.assign({}, base.stamps, stamps),
      /* 🎁 받은 보상 기록 */
      claims: Array.isArray(data.claims) ? data.claims : [],
      /* ⚠️ 아킬레스건 운동 미완료 벌점 기록 (다른 기기 기록과 함께 옵니다) */
      penalties: penalties,
      /* SCHEMA 11 — 💌 엄마·아빠 한마디를 날짜별로 보관합니다 (아래에서 채웁니다) */
      parentNotesByDate: {},
      parentNotes: blankNotes(),
      /* SCHEMA 12 — 🐣 파트너 & 진화 도감 (없던 기록은 피츄 0 EXP 로 시작) */
      pet: normalizePet(petSrc),
      seeds: Object.assign({}, data.seeds || {})
    };
    out.members.forEach(function (m) { if (!out.stamps[m.id]) out.stamps[m.id] = {}; });
    out.parentNotesByDate = notesByDate;
    out.parentNotes = notesOnDate(notesByDate, todayISO());

    // SCHEMA 6 — '독서 30분' 매일 루틴이 빠진 기기에도 넣고, 이미 있던 루틴·할 일 문구도
    // 같은 이름으로 맞춥니다. (앞으로 생기는 날짜에도 같은 이름으로 채워져요)
    out.members.forEach(function (m) {
      if (!Array.isArray(out.routines[m.id])) out.routines[m.id] = [];
      var found = null;
      out.routines[m.id].forEach(function (r) { if (r && r.id === READ_ROUTINE_ID) found = r; });
      if (!found) {
        out.routines[m.id].push(Object.assign({}, READ_ROUTINE));
      } else {
        found.text = READ_ROUTINE.text;
        found.group = 'read';
        found.repeat = 'daily';
      }
    });
    Object.keys(out.days).forEach(function (d) {
      var tasks = out.days[d] && out.days[d].tasks;
      if (!tasks) return;
      out.members.forEach(function (m) {
        (tasks[m.id] || []).forEach(function (t) {
          if (t && t.id === READ_ROUTINE_ID) {
            t.text = READ_ROUTINE.text;
            t.group = 'read';
            t.repeat = 'daily';
          }
        });
      });
    });

    // SCHEMA 7 — '아킬레스건 운동하기' 매일 루틴. 이미 쓰던 기기의 루틴과
    // 오늘 할 일 목록에 한 번만 넣습니다. (내일부터는 루틴에서 자동으로 채워져요)
    var today = todayISO();
    out.members.forEach(function (m) {
      if (!Array.isArray(out.routines[m.id])) out.routines[m.id] = [];
      var hasRoutine = out.routines[m.id].some(function (r) { return r && r.id === ACHILLES_ROUTINE_ID; });
      if (!hasRoutine) out.routines[m.id].push(Object.assign({}, ACHILLES_ROUTINE));

      var day = out.days[today];
      if (!day || !day.tasks || !Array.isArray(day.tasks[m.id])) return;
      var hasTask = day.tasks[m.id].some(function (t) { return t && t.id === ACHILLES_ROUTINE_ID; });
      if (!hasTask) day.tasks[m.id].push(Object.assign({ done: false }, ACHILLES_ROUTINE));
    });

    /* 아킬레스건 운동 — 문구를 '총 3세트'로, 규칙(안 하면 별 -2개)을 함께 적어 둡니다.
       체크 상태·모은 별 개수는 그대로 두고 문구만 맞춰요. (자동 차감은 하지 않습니다) */
    out.members.forEach(function (m) {
      (out.routines[m.id] || []).forEach(function (r) {
        if (!r || r.id !== ACHILLES_ROUTINE_ID) return;
        r.text = ACHILLES_ROUTINE.text;
        r.penalty = ACHILLES_PENALTY;
        if (!r.group) r.group = 'health';
        if (!r.repeat) r.repeat = 'daily';
      });
    });
    Object.keys(out.days).forEach(function (d) {
      var tasks = out.days[d] && out.days[d].tasks;
      if (!tasks) return;
      out.members.forEach(function (m) {
        (tasks[m.id] || []).forEach(function (t) {
          if (!t || t.id !== ACHILLES_ROUTINE_ID) return;
          t.text = ACHILLES_ROUTINE.text;
          t.penalty = ACHILLES_PENALTY;
        });
      });
    });

    // SCHEMA 8 — 찌니 캐릭터를 피카츄로. 이미 쓰던 기기의 한 줄 소개도 함께 맞춥니다.
    out.members.forEach(function (m) {
      if (!m.sub || m.sub === '햄찌와 함께') m.sub = '오늘도 피카피카 ⚡';
      m.char = 'pikachu';
    });

    // SCHEMA 9 — 2026-11-23(월)·11-24(화) 완료 기록을 한 번만 채웁니다.
    // 이미 쓰던 기기에서 그날 체크해 둔 기록·도장·별은 그대로 두고 빈 곳만 채워요.
    seedMonTueFill(out);
    return out;
  }

  /* ---------------- 저장 ---------------- */
  var adapter = null; // 원격 저장소 (Supabase 등) 가 있으면 여기에
  function persist(silent) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 용량 초과 등 */ }
      try { localStorage.setItem(PET_KEY, JSON.stringify(state.pet || null)); } catch (e) { /* noop */ }
      if (adapter && typeof adapter.save === 'function') {
        try { adapter.save(state); } catch (e) { /* 오프라인 */ }
      }
      if (window.FamilySync && typeof window.FamilySync.touch === 'function') {
        try { window.FamilySync.touch(); } catch (e) { /* noop */ }
      }
      if (!silent) notify();
    }, 120);
  }

  function notify() {
    listeners.forEach(function (fn) { try { fn(state); } catch (e) { console.error(e); } });
  }

  /* ---------------- 날짜별 할 일 ---------------- */
  function ensureDay(dateISO) {
    var seeded = false;
    if (!state.days[dateISO]) { state.days[dateISO] = { tasks: {} }; seeded = true; }
    var day = state.days[dateISO];
    if (!day.tasks) { day.tasks = {}; seeded = true; }
    var weekday = isWeekday(dateISO);
    state.members.forEach(function (m) {
      if (day.tasks[m.id]) return;
      day.tasks[m.id] = (state.routines[m.id] || [])
        .filter(function (r) { return r.repeat === 'daily' || (r.repeat === 'weekday' && weekday); })
        .map(function (r) {
          return {
            id: r.id,
            text: r.text,
            repeat: r.repeat,
            group: r.group || null,
            penalty: r.penalty || 0,
            done: false
          };
        });
      seeded = true;
    });
    if (seeded) pruneDays();
    return day;
  }

  function pruneDays() {
    var keys = Object.keys(state.days).sort();
    if (keys.length <= 120) return;
    keys.slice(0, keys.length - 120).forEach(function (k) { delete state.days[k]; });
  }

  function tasksFor(memberId, dateISO) {
    var day = ensureDay(dateISO || todayISO());
    if (!day.tasks[memberId]) day.tasks[memberId] = [];
    return day.tasks[memberId];
  }

  function findMember(id) {
    for (var i = 0; i < state.members.length; i++) {
      if (state.members[i].id === id) return state.members[i];
    }
    return null;
  }

  function findTask(memberId, taskId, dateISO) {
    var list = tasksFor(memberId, dateISO);
    for (var i = 0; i < list.length; i++) if (list[i].id === taskId) return list[i];
    return null;
  }

  function uid(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /* ---------------- 도장 ---------------- */
  function stampMap(memberId) {
    if (!state.stamps[memberId]) state.stamps[memberId] = {};
    return state.stamps[memberId];
  }
  function stampSource(memberId, dateISO) { return stampMap(memberId)[dateISO] || null; }

  function setStamp(memberId, dateISO, source) {
    var map = stampMap(memberId);
    if (source) map[dateISO] = source;
    else delete map[dateISO];
    persist(false);
  }

  function syncAutoStamp(memberId, dateISO) {
    var m = findMember(memberId);
    if (!m || m.role !== 'kid') return false;
    var list = tasksFor(memberId, dateISO);
    var anyDone = list.some(function (t) { return t.done; });
    var cur = stampSource(memberId, dateISO);
    if (anyDone && !cur) { stampMap(memberId)[dateISO] = 'auto'; return true; }
    if (!anyDone && cur === 'auto') { delete stampMap(memberId)[dateISO]; return true; }
    return false;
  }

  function streak(memberId, baseISO) {
    var ref = baseISO || todayISO();
    var map = stampMap(memberId);
    var cursor = ref;
    var count = 0;
    if (!map[cursor]) cursor = addDays(cursor, -1);
    while (map[cursor]) { count++; cursor = addDays(cursor, -1); }
    return count;
  }

  function monthStampCount(memberId, year, monthIndex) {
    var map = stampMap(memberId);
    var prefix = year + '-' + pad(monthIndex + 1) + '-';
    return Object.keys(map).filter(function (k) { return k.indexOf(prefix) === 0; }).length;
  }

  /* ---------------- 다른 기기 기록 합치기 (v46) ----------------
     폰과 태블릿이 서로 다른 순간에 바꾼 기록을 '통째로 덮어쓰기' 대신 항목별로 합칩니다.
       base   : 마지막으로 서버와 같았던 기록 (js/sync.js 가 이 기기에 보관, 없을 수 있음)
       local  : 지금 이 기기 기록
       remote : 서버에서 받은 기록
     규칙
       · 한쪽만 바뀐 항목 → 바뀐 쪽을 씁니다
         (태블릿이 오프라인에서 체크한 기록이 서버의 옛 기록에 지워지지 않습니다)
       · 양쪽 다 바뀐 항목 → 할 일 완료는 최근 것, 숫자는 큰 값, 목록은 합집합
       · 별(stars)은 합친 뒤 달라진 만큼 다시 계산해 어긋나지 않게 맞춥니다
       · base 가 없는 기기(예전 버전에서 올라온 기기)도 기록을 잃지 않도록 합집합으로 합칩니다
     ------------------------------------------------------------------ */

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

  /** 값 하나를 base·local·remote 로 비교해 고릅니다. 양쪽 다 바뀌면 conflict 규칙. */
  function pick3(bv, lv, rv, conflict) {
    if (sameValue(lv, rv)) return lv;
    if (sameValue(bv, lv)) return rv;      /* 이 기기는 그대로 → 서버 것 */
    if (sameValue(bv, rv)) return lv;      /* 서버는 그대로 → 이 기기 것 */
    if (conflict === 'max') return Math.max(numOf(lv), numOf(rv));
    if (conflict === 'local') return lv;
    return rv;                             /* 기본: 서버(더 최근에 올라온) 것 */
  }

  /** 참/거짓 — base 가 없으면 한쪽이라도 참이면 참(오프라인 체크 보호) */
  function pickBool(bv, lv, rv) {
    var b = bv === true, l = lv === true, r = rv === true;
    if (l === r) return l;
    if (b === l) return r;
    if (b === r) return l;
    return r;
  }

  /**
   * pick3 과 같지만, 서버 기록에 그 칸이 아예 없을 때(예전 버전 payload)는
   * '서버가 지웠다'가 아니라 '서버가 모른다'로 보고 이 기기·기준 기록을 지킵니다.
   */
  function pick3Keep(bv, lv, rv, conflict) {
    if (rv === undefined && bv !== undefined && bv !== null) {
      return lv !== undefined && lv !== null ? lv : bv;
    }
    return pick3(bv, lv, rv, conflict);
  }

  function idMap(list) {
    var map = {};
    (Array.isArray(list) ? list : []).forEach(function (it) {
      if (it && it.id != null) map[it.id] = it;
    });
    return map;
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

  /** 할 일 하나 합치기 — 완료 여부는 한쪽만 바뀌었으면 그쪽, 양쪽이면 서버 */
  function mergeTask(b, l, r) {
    var out = {};
    keyUnion(b, l, r).forEach(function (k) {
      if (k === 'done' || k === 'penaltyPaid') return;
      var v = pick3(b ? b[k] : undefined, l[k], r[k]);
      if (v !== undefined) out[k] = v;
    });
    if (out.id == null) out.id = (l && l.id != null ? l.id : r.id);
    out.done = pickBool(b ? b.done : undefined, l.done, r.done);
    /* 아킬레스건 벌점 표시 — 이미 깎인 기록이 지워지지 않도록 큰 값을 남깁니다.
       단, 서버에서 뒤늦게 체크해 벌점을 돌려준 경우(r.done=true · 표시 없음)는 지웁니다. */
    var bp = b && b.penaltyPaid != null ? numOf(b.penaltyPaid) : null;
    var lp = l && l.penaltyPaid != null ? numOf(l.penaltyPaid) : null;
    var rp = r && r.penaltyPaid != null ? numOf(r.penaltyPaid) : null;
    var pp;
    if (rp == null && lp != null && !(r && r.done === true)) pp = lp;
    else pp = pick3(bp, lp, rp, 'max');
    if (pp != null && pp !== 0) out.penaltyPaid = pp;
    return out;
  }

  /** 그날 그 사람의 할 일 목록 합치기 — 이 기기 순서를 지키고 서버에만 있는 줄은 뒤에 붙입니다 */
  function mergeTaskList(bList, lList, rList) {
    var bl = Array.isArray(bList) ? bList : [];
    var ll = Array.isArray(lList) ? lList : [];
    var rl = Array.isArray(rList) ? rList : [];
    var bMap = idMap(bl), rMap = idMap(rl);
    var used = {};
    var out = [];
    function push(t) {
      if (!t || t.id == null || used[t.id]) return;
      used[t.id] = true;
      out.push(t);
    }
    ll.forEach(function (lt) {
      if (!lt || lt.id == null) return;
      var bt = bMap[lt.id], rt = rMap[lt.id];
      if (rt) { push(mergeTask(bt, lt, rt)); return; }
      /* 서버에 없음 — 서버가 지운 것인지, 이 기기에서만 생긴 것인지 */
      if (bt && sameValue(bt, lt)) return;      /* 이 기기는 그대로 → 서버가 지움 */
      push(Object.assign({}, lt));
    });
    rl.forEach(function (rt) {
      if (!rt || rt.id == null || used[rt.id]) return;
      var bt = bMap[rt.id];
      if (bt && sameValue(bt, rt)) return;      /* 서버는 그대로 → 이 기기에서 지움 */
      push(Object.assign({}, rt));
    });
    return out;
  }

  /** 날짜별 할 일 전체 합치기 */
  function mergeDays(baseSt, localSt, remoteSt) {
    var out = {};
    var dates = {};
    if (!remoteSt || !remoteSt.days) return JSON.parse(JSON.stringify((localSt && localSt.days) || {}));
    [localSt, remoteSt].forEach(function (st) {
      Object.keys((st && st.days) || {}).forEach(function (d) { dates[d] = true; });
    });
    Object.keys(dates).sort().forEach(function (d) {
      var bd = baseSt && baseSt.days && baseSt.days[d];
      var ld = localSt && localSt.days && localSt.days[d];
      var rd = remoteSt && remoteSt.days && remoteSt.days[d];
      var day = {};
      keyUnion(bd, ld, rd).forEach(function (k) {
        if (k === 'tasks') return;
        var v = pick3(bd ? bd[k] : undefined, ld ? ld[k] : undefined, rd ? rd[k] : undefined);
        if (v !== undefined) day[k] = v;
      });
      day.tasks = {};
      var members = keyUnion(bd && bd.tasks, ld && ld.tasks, rd && rd.tasks);
      members.forEach(function (mid) {
        var list = mergeTaskList(
          bd && bd.tasks && bd.tasks[mid],
          ld && ld.tasks && ld.tasks[mid],
          rd && rd.tasks && rd.tasks[mid]
        );
        var localHad = !!(ld && ld.tasks && ld.tasks[mid]);
        if (list.length || localHad) day.tasks[mid] = list;
      });
      out[d] = day;
    });
    return out;
  }

  /** 도장판 합치기 — { jjini: { '날짜': 'auto'|'manual' } } */
  function mergeStamps(baseSt, localSt, remoteSt) {
    var out = {};
    keyUnion(localSt && localSt.stamps, remoteSt && remoteSt.stamps).forEach(function (mid) {
      var b = baseSt && baseSt.stamps && baseSt.stamps[mid];
      var l = localSt && localSt.stamps && localSt.stamps[mid];
      var r = remoteSt && remoteSt.stamps && remoteSt.stamps[mid];
      var map = {};
      keyUnion(b, l, r).forEach(function (d) {
        var v = pick3Keep(b ? b[d] : undefined, l ? l[d] : undefined, r ? r[d] : undefined);
        if (v != null) map[d] = v;
      });
      if (Object.keys(map).length) out[mid] = map;
    });
    return out;
  }

  /** 아킬레스건 벌점 기록 합치기 — 이미 깎은 날짜가 지워지지 않도록 */
  function mergePenalties(baseSt, localSt, remoteSt) {
    var out = {};
    keyUnion(localSt && localSt.penalties, remoteSt && remoteSt.penalties).forEach(function (mid) {
      var b = baseSt && baseSt.penalties && baseSt.penalties[mid];
      var l = localSt && localSt.penalties && localSt.penalties[mid];
      var r = remoteSt && remoteSt.penalties && remoteSt.penalties[mid];
      var map = {};
      keyUnion(b, l, r).forEach(function (d) {
        var v = pick3Keep(b ? b[d] : undefined, l ? l[d] : undefined, r ? r[d] : undefined, 'max');
        if (v != null) map[d] = Math.min(ACHILLES_PENALTY, Math.max(0, numOf(v)));
      });
      if (Object.keys(map).length) out[mid] = map;
    });
    return out;
  }

  /** 보상 받은 기록 — 받은 것은 지우지 않고 합칩니다 */
  function mergeClaims(localSt, remoteSt) {
    var out = [];
    var seen = {};
    [localSt, remoteSt].forEach(function (st) {
      (Array.isArray(st && st.claims) ? st.claims : []).forEach(function (c) {
        if (!c || c.id == null || seen[c.id]) return;
        seen[c.id] = true;
        out.push(Object.assign({}, c));
      });
    });
    out.sort(function (a, b) { return numOf(a.at) - numOf(b.at); });
    return out;
  }

  /** 루틴 목록·책·일정처럼 id 가 있는 목록 합치기 */
  function mergeListById(bList, lList, rList) {
    var bl = Array.isArray(bList) ? bList : [];
    var ll = Array.isArray(lList) ? lList : [];
    if (!Array.isArray(rList)) return JSON.parse(JSON.stringify(ll));  /* 서버에 칸이 없음(예전 기록) */
    var rl = rList;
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
      if (bi && sameValue(bi, li)) return;
      push(Object.assign({}, li));
    });
    rl.forEach(function (ri) {
      if (!ri || ri.id == null || used[ri.id]) return;
      var bi = bMap[ri.id];
      if (bi && sameValue(bi, ri)) return;
      push(Object.assign({}, ri));
    });
    return out;
  }

  function mergeRoutines(baseSt, localSt, remoteSt) {
    var out = {};
    keyUnion(localSt && localSt.routines, remoteSt && remoteSt.routines).forEach(function (mid) {
      out[mid] = mergeListById(
        baseSt && baseSt.routines && baseSt.routines[mid],
        localSt && localSt.routines && localSt.routines[mid],
        remoteSt && remoteSt.routines && remoteSt.routines[mid]
      );
    });
    return out;
  }

  /** 🐣 파트너 — 라인별 EXP 는 한쪽만 바뀌었으면 그쪽, 양쪽이면 큰 값 */
  function mergePet(baseSt, localSt, remoteSt) {
    var lp = normalizePet(localSt && localSt.pet);
    if (!remoteSt || !remoteSt.pet) return lp;   /* 서버에 파트너 칸이 없음(예전 기록) → 이 기기 기록 유지 */
    var rp = normalizePet(remoteSt.pet);
    var bp = (baseSt && baseSt.pet) ? normalizePet(baseSt.pet) : null;
    var out = blankPet();

    keyUnion(bp && bp.progress, lp.progress, rp.progress).forEach(function (id) {
      if (!PET_ID_RE.test(id)) return;
      var v = pick3(bp && bp.progress[id] != null ? bp.progress[id] : undefined,
        lp.progress[id], rp.progress[id], 'max');
      if (v == null) return;
      var n = Math.min(PET_XP_MAX, Math.max(0, Math.floor(numOf(v))));
      if (n > 0) out.progress[id] = n;
    });

    out.completed = [];
    lp.completed.concat(rp.completed).forEach(function (id) {
      if (out.completed.indexOf(id) >= 0) return;
      out.completed.push(id);
    });

    PET_CHEER_KINDS.forEach(function (k) {
      out.cheers[k] = pick3(bp ? bp.cheers[k] : undefined, lp.cheers[k], rp.cheers[k], 'max');
    });

    keyUnion(lp.bookDates, rp.bookDates).forEach(function (d) { out.bookDates[d] = 1; });

    var active = pick3(bp ? bp.activeId : undefined, lp.activeId, rp.activeId);
    out.activeId = PET_ID_RE.test(String(active || '')) ? String(active) : PET_DEFAULT;
    if (out.progress[out.activeId] == null) out.progress[out.activeId] = 0;
    out.xp = petXpOf(out);
    return out;
  }

  function mergeSettings(baseSt, localSt, remoteSt) {
    var b = baseSt && baseSt.settings;
    var l = localSt && localSt.settings;
    var r = remoteSt && remoteSt.settings;
    var out = {};
    keyUnion(b, l, r).forEach(function (k) {
      var v = pick3(b ? b[k] : undefined, l ? l[k] : undefined, r ? r[k] : undefined);
      if (v !== undefined) out[k] = v;
    });
    if (!out.place || !out.place.name) out.place = blankState().settings.place;
    return out;
  }

  function mergeSeeds(baseSt, localSt, remoteSt) {
    var out = {};
    [baseSt, localSt, remoteSt].forEach(function (st) {
      var seeds = st && st.seeds;
      if (!seeds || typeof seeds !== 'object') return;
      Object.keys(seeds).forEach(function (k) { if (seeds[k]) out[k] = true; });
    });
    return out;
  }

  /** 할 일 완료·벌점·보상으로 달라진 별 개수 (기준 기록 → 합친 기록) */
  function starDelta(baseSt, targetSt, memberId) {
    var delta = 0;
    var dates = keyUnion(baseSt && baseSt.days, targetSt && targetSt.days);
    dates.forEach(function (d) {
      var bList = idMap(baseSt && baseSt.days && baseSt.days[d] && baseSt.days[d].tasks && baseSt.days[d].tasks[memberId]);
      var tList = idMap(targetSt && targetSt.days && targetSt.days[d] && targetSt.days[d].tasks && targetSt.days[d].tasks[memberId]);
      keyUnion(bList, tList).forEach(function (id) {
        var bt = bList[id], tt = tList[id];
        delta += (tt && tt.done === true ? 1 : 0) - (bt && bt.done === true ? 1 : 0);
        var bp = bt && bt.penaltyPaid != null ? numOf(bt.penaltyPaid) : 0;
        var tp = tt && tt.penaltyPaid != null ? numOf(tt.penaltyPaid) : 0;
        delta -= (tp - bp);
      });
    });
    var claims = function (st) {
      var sum = 0;
      (Array.isArray(st && st.claims) ? st.claims : []).forEach(function (c) {
        if (c && c.member === memberId) sum += numOf(c.stars);
      });
      return sum;
    };
    delta -= (claims(targetSt) - claims(baseSt));
    return delta;
  }

  function mergeMembers(baseSt, localSt, remoteSt, mergedSt) {
    var out = [];
    var seen = {};
    if (!remoteSt || !Array.isArray(remoteSt.members)) {
      return JSON.parse(JSON.stringify((localSt && localSt.members) || blankState().members));
    }
    function mergedMember(id) {
      var b = null, l = null, r = null;
      (baseSt && baseSt.members || []).forEach(function (m) { if (m && m.id === id) b = m; });
      (localSt && localSt.members || []).forEach(function (m) { if (m && m.id === id) l = m; });
      (remoteSt && remoteSt.members || []).forEach(function (m) { if (m && m.id === id) r = m; });
      if (!l && !r) return null;
      if (!l) return Object.assign({}, r);
      if (!r) return Object.assign({}, l);
      var m = {};
      keyUnion(b, l, r).forEach(function (k) {
        if (k === 'stars') return;
        var v = pick3(b ? b[k] : undefined, l[k], r[k]);
        if (v !== undefined) m[k] = v;
      });
      m.id = id;
      var bs = b ? numOf(b.stars) : null;
      var ls = numOf(l.stars);
      var rs = numOf(r.stars);
      if (bs == null) m.stars = Math.max(ls, rs);            /* 기준이 없을 때는 큰 쪽(별을 잃지 않게) */
      else if (ls === rs) m.stars = ls;
      else if (ls === bs) m.stars = rs;                      /* 이 기기 별 변화 없음 */
      else if (rs === bs) m.stars = ls;                      /* 서버 별 변화 없음 */
      else m.stars = Math.max(0, bs + starDelta(baseSt, mergedSt, id));   /* 둘 다 바뀜 */
      return m;
    }
    (localSt && localSt.members || []).forEach(function (m) {
      if (!m || !m.id || seen[m.id]) return;
      seen[m.id] = true;
      var merged = mergedMember(m.id);
      if (merged) out.push(merged);
    });
    (remoteSt && remoteSt.members || []).forEach(function (m) {
      if (!m || !m.id || seen[m.id]) return;
      seen[m.id] = true;
      var merged = mergedMember(m.id);
      if (merged) out.push(merged);
    });
    return out.length ? out : blankState().members;
  }

  /**
   * 세 기록을 항목별로 합친 새 상태를 돌려줍니다 (이 기기 상태는 건드리지 않습니다).
   * base 가 null 이면 '한쪽이라도 있으면 남기는' 안전한 합집합으로 합칩니다.
   */
  function mergeState(localData, baseData, remoteData) {
    var local = localData || blankState();
    var base = baseData || null;
    var remote = remoteData || null;
    if (!remote) return local;

    var out = {
      version: SCHEMA,
      createdAt: Math.min(
        numOf(local.createdAt) || Infinity,
        numOf(remote.createdAt) || Infinity
      ),
      settings: mergeSettings(base, local, remote),
      members: [],
      routines: {},
      days: {},
      stamps: {},
      claims: [],
      penalties: {},
      parentNotesByDate: {},
      parentNotes: blankNotes(),
      pet: blankPet(),
      seeds: {}
    };
    out.days = mergeDays(base, local, remote);
    out.claims = mergeClaims(local, remote);
    out.penalties = mergePenalties(base, local, remote);
    out.routines = mergeRoutines(base, local, remote);
    out.stamps = mergeStamps(base, local, remote);
    out.seeds = mergeSeeds(base, local, remote);
    out.members = mergeMembers(base, local, remote, out);
    out.pet = mergePet(base, local, remote);
    out.parentNotesByDate = mergeNotesByDate(
      normalizeNotesByDate(local.parentNotesByDate),
      normalizeNotesByDate(remote.parentNotesByDate)
    );
    out.parentNotes = notesOnDate(out.parentNotesByDate, todayISO());
    if (!out.createdAt || !isFinite(out.createdAt)) out.createdAt = Date.now();
    return out;
  }

  /* ---------------- 공개 API ---------------- */
  var api = {
    KEY: KEY,

    init: function () {
      state = migrate(readLocal());
      // 원격 어댑터가 있으면 그쪽 기록을 우선 사용
      if (adapter && typeof adapter.load === 'function') {
        return Promise.resolve()
          .then(function () { return adapter.load(); })
          .then(function (remote) {
            if (remote) { state = migrate(remote); notify(); }
            return state;
          })
          .catch(function () { return state; });
      }
      return Promise.resolve(state);
    },

    /** 원격 저장소의 실시간 변경을 구독합니다 (Supabase Realtime 등) */
    listenRemote: function () {
      if (!adapter || typeof adapter.subscribe !== 'function') return;
      try {
        adapter.subscribe(function (remote) {
          if (!remote || typeof remote !== 'object') return;
          state = migrate(remote);
          persist(true);
          notify();
        });
      } catch (e) { /* 구독 실패는 조용히 넘어감 */ }
    },

    /** Supabase / Firebase 같은 원격 저장소를 붙일 때 사용 */
    setAdapter: function (next) {
      adapter = next || null;
      return api.init();
    },

    get: function () { return state; },
    /* 화면에 다시 그리라고 알립니다 (준비·독서·일정만 바뀌었을 때) */
    notify: function () { notify(); },
    subscribe: function (fn) {
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
    },
    todayISO: todayISO,
    now: nowDate,
    addDays: addDays,
    isWeekday: isWeekday,
    startOfWeek: startOfWeek,
    parseDate: ymd,

    members: function () { return state.members; },
    member: findMember,

    tasks: function (memberId, dateISO) {
      var list = tasksFor(memberId, dateISO);
      persist(true);
      return list;
    },

    /** 📋 지난 할 일 보기 — 날짜별로 저장된 체크 기록을 최신순으로 돌려줍니다.
        읽기 전용이라 새 날짜를 만들지 않고(ensureDay 를 부르지 않음), 오늘 이후 날짜는 뺍니다. */
    taskHistory: function (memberId) {
      var out = [];
      var days = (state && state.days) || {};
      var today = todayISO();
      Object.keys(days).sort().reverse().forEach(function (date) {
        if (!NOTE_DATE_RE.test(date) || date > today) return;
        var day = days[date];
        var list = day && day.tasks && day.tasks[memberId];
        if (!Array.isArray(list)) return;
        out.push({
          date: date,
          done: list.filter(function (t) { return t && t.done === true; }).length,
          total: list.length,
          tasks: list.map(function (t) {
            return {
              id: t && t.id,
              text: String((t && t.text) || ''),
              group: (t && t.group) || null,
              done: !!(t && t.done === true)
            };
          })
        });
      });
      return out;
    },

    toggleTask: function (memberId, taskId, dateISO) {
      var date = dateISO || todayISO();
      var task = findTask(memberId, taskId, date);
      if (!task) return null;
      var m = findMember(memberId);
      task.done = !task.done;
      var refunded = 0;   /* 뒤늦게 체크해서 돌려받은 별 */
      var charged = 0;    /* 다시 해제해서 새로 깎인 별 */
      if (m) m.stars = Math.max(0, (m.stars || 0) + (task.done ? 1 : -1));

      /* 아킬레스건 운동 — 지난날 것을 뒤늦게 체크/해제하면 벌점도 함께 맞춰요 */
      if (task.id === ACHILLES_ROUTINE_ID && m && isPenaltyDate(date)) {
        if (task.done) {
          var paidBook = state.penalties && state.penalties[memberId];
          var paid = paidBook && paidBook[date] != null ? Number(paidBook[date]) || 0
            : (task.penaltyPaid != null ? Number(task.penaltyPaid) || 0 : null);
          if (paid != null && paid > 0) {
            refunded = paid;
            m.stars = Math.max(0, (m.stars || 0) + refunded);
          }
          if (paidBook && paidBook[date] != null) {
            delete paidBook[date];
            if (!Object.keys(paidBook).length) delete state.penalties[memberId];
          }
          delete task.penaltyPaid;
        } else {
          var book = penaltyBookOf(state, memberId);
          charged = Math.min(ACHILLES_PENALTY, Math.max(0, Math.floor(m.stars || 0)));
          m.stars = Math.max(0, (m.stars || 0) - ACHILLES_PENALTY);
          book[date] = charged;
          task.penaltyPaid = charged;
        }
      }

      var stamped = syncAutoStamp(memberId, date);
      /* 🐣 별이 1개 오르거나 내려간 만큼 지금 파트너의 EXP 도 함께 움직입니다 (찌니만) */
      var pet = null;
      if (m && m.role === 'kid') pet = bumpPetXp(state, task.done ? 1 : -1);
      persist(false);
      return { done: task.done, stamped: stamped, refunded: refunded, charged: charged, pet: pet };
    },

    addTask: function (memberId, text, repeat) {
      var clean = String(text || '').trim().slice(0, 40);
      if (!clean) return null;
      var rep = repeat === 'daily' || repeat === 'weekday' ? repeat : 'once';
      var date = todayISO();
      var task = { id: uid('t_'), text: clean, repeat: rep, group: null, done: false };
      // 평일 반복은 주말에 오늘 목록에 넣지 않아요 (월요일부터 자동으로 나타남)
      var addToday = rep !== 'weekday' || isWeekday(date);
      if (addToday) tasksFor(memberId, date).push(task);
      if (rep !== 'once') {
        if (!state.routines[memberId]) state.routines[memberId] = [];
        state.routines[memberId].push({ id: task.id, text: clean, repeat: rep });
      }
      persist(false);
      return Object.assign({}, task, { addedToday: addToday });
    },

    updateTask: function (memberId, taskId, changes) {
      var date = todayISO();
      var task = findTask(memberId, taskId, date);
      if (!task) return null;
      var text = String(changes.text || '').trim().slice(0, 40);
      if (text) task.text = text;
      var nextRepeat = changes.repeat || task.repeat || 'once';
      if (nextRepeat !== 'daily' && nextRepeat !== 'weekday') nextRepeat = 'once';
      task.repeat = nextRepeat;

      var routines = state.routines[memberId] || [];
      var idx = -1;
      for (var i = 0; i < routines.length; i++) if (routines[i].id === task.id) idx = i;
      if (nextRepeat === 'once') {
        if (idx >= 0) routines.splice(idx, 1); // 반복 해제
      } else if (idx >= 0) {
        routines[idx].text = task.text;
        routines[idx].repeat = nextRepeat;
      } else {
        if (!state.routines[memberId]) state.routines[memberId] = routines = [];
        routines.push({ id: task.id, text: task.text, repeat: nextRepeat });
      }
      persist(false);
      return task;
    },

    deleteTask: function (memberId, taskId) {
      var date = todayISO();
      var list = tasksFor(memberId, date);
      var removed = null;
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === taskId) { removed = list.splice(i, 1)[0]; break; }
      }
      if (!removed) return null;
      if (removed.done) {
        var m = findMember(memberId);
        if (m) {
          m.stars = Math.max(0, (m.stars || 0) - 1);
          if (m.role === 'kid') bumpPetXp(state, -1);
        }
      }
      var routines = state.routines[memberId] || [];
      state.routines[memberId] = routines.filter(function (r) { return r.id !== taskId; });
      syncAutoStamp(memberId, date);
      persist(false);
      return removed;
    },

    /** 같은 할 일이 다시 생기지 않게 기본 루틴 목록에 되돌려 넣기 */
    restoreRoutine: function (memberId, task) {
      if (!task || !task.text) return;
      if (!state.routines[memberId]) state.routines[memberId] = [];
      state.routines[memberId].push({
        id: task.id || uid('r_'),
        text: task.text,
        repeat: task.repeat === 'weekday' ? 'weekday' : 'daily',
        group: task.group || null
      });
      persist(false);
    },

    /** 💌 엄마·아빠 한마디 — 날짜별 누적 기록 전체 { 'YYYY-MM-DD': { mom, dad } } */
    parentNotesByDate: function () {
      if (!state.parentNotesByDate) state.parentNotesByDate = {};
      return state.parentNotesByDate;
    },

    /** 그날(기본: 오늘)의 한마디 — { mom: { text, updatedAt }, dad: { ... } } */
    parentNotesOn: function (dateISO) {
      return notesOnDate(api.parentNotesByDate(), notesDateKey(dateISO));
    },

    /** 오늘의 한마디 (오늘 화면) */
    parentNotes: function () {
      return api.parentNotesOn(todayISO());
    },

    /** 글이 남아 있는 날짜 목록 — 최신순 */
    noteDates: function () {
      var byDate = api.parentNotesByDate();
      return Object.keys(byDate).filter(function (date) {
        var day = byDate[date] || {};
        return NOTE_AUTHORS.some(function (who) { return day[who] && day[who].text; });
      }).sort().reverse();
    },

    /** 지금까지 남긴 한마디 개수 (날짜·작성자별 한 줄씩) */
    notesCount: function () {
      var byDate = api.parentNotesByDate();
      var count = 0;
      Object.keys(byDate).forEach(function (date) {
        var day = byDate[date] || {};
        NOTE_AUTHORS.forEach(function (who) { if (day[who] && day[who].text) count++; });
      });
      return count;
    },

    /** 한마디 저장(고치기). dateISO 를 주면 그날 기록으로 남깁니다. 빈 값이면 지우기와 같습니다. */
    setParentNote: function (who, text, dateISO) {
      if (NOTE_AUTHORS.indexOf(who) < 0) return null;
      var date = notesDateKey(dateISO);
      var clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, NOTE_TEXT_MAX);
      if (!clean) return api.clearParentNote(who, date);
      var byDate = api.parentNotesByDate();
      if (!byDate[date]) byDate[date] = {};
      byDate[date][who] = { text: clean, updatedAt: Date.now() };
      syncNotesMirror();
      persist(false);
      return byDate[date][who];
    },

    clearParentNote: function (who, dateISO) {
      if (NOTE_AUTHORS.indexOf(who) < 0) return null;
      var date = notesDateKey(dateISO);
      var byDate = api.parentNotesByDate();
      if (!byDate[date]) byDate[date] = {};
      /* 지운 시각을 남겨 두면 다른 기기의 옛 글과 합칠 때 되살아나지 않습니다 */
      byDate[date][who] = { text: '', updatedAt: Date.now() };
      syncNotesMirror();
      persist(false);
      return byDate[date][who];
    },

    /** ⭐ 모은 별 개수 */
    stars: function (memberId) {
      var m = findMember(memberId);
      return m ? (m.stars || 0) : 0;
    },

    /* ---------------- 🐣 파트너 캐릭터 & 진화 도감 ---------------- */

    /** 지금 파트너 상태 — 화면에 그림·EXP바를 그리는 데 쓰는 읽기용 사본 */
    pet: function () {
      var pet = petOf(state || blankState());
      return {
        activeId: pet.activeId,
        xp: petXpOf(pet),
        max: PET_XP_MAX,
        progress: Object.assign({}, pet.progress),
        completed: pet.completed.slice(),
        cheers: Object.assign({}, pet.cheers),
        bookDates: Object.assign({}, pet.bookDates)
      };
    },

    /** 파트너 바꾸기. 완성한(50 EXP) 라인을 다시 고르면 0 EXP 부터 다시 키워요. */
    setPetPartner: function (routeId) {
      if (!state) return null;
      var id = String(routeId || '');
      if (!PET_ID_RE.test(id)) return null;
      var pet = petOf(state);
      var restart = false;
      if (pet.progress[id] == null) pet.progress[id] = 0;
      else if (pet.progress[id] >= PET_XP_MAX && pet.completed.indexOf(id) >= 0) {
        pet.progress[id] = 0;   /* 도감은 그대로 두고 다시 키우기 */
        restart = true;
      }
      pet.activeId = id;
      pet.xp = petXpOf(pet);
      persist(false);
      return { id: id, xp: pet.xp, restart: restart };
    },

    /** 쓰다듬기·간식주기 횟수 +1 (응원 대사는 화면에서 골라요) */
    petCheer: function (kind) {
      if (!state) return 0;
      var pet = petOf(state);
      var k = PET_CHEER_KINDS.indexOf(kind) >= 0 ? kind : 'pet';
      pet.cheers[k] = Math.max(0, Math.floor(Number(pet.cheers[k]) || 0)) + 1;
      persist(false);
      return pet.cheers[k];
    },

    /** 📚 그날 독서 기록을 남겼을 때 EXP +1 — 하루에 한 번만 (여러 번 남겨도 중복 없음) */
    petBookBonus: function (dateISO) {
      if (!state) return 0;
      var pet = petOf(state);
      var date = notesDateKey(dateISO);
      if (pet.bookDates[date]) return 0;
      pet.bookDates[date] = 1;
      bumpPetXp(state, 1);
      persist(false);
      return 1;
    },

    /** 🎁 별을 써서 보상을 받습니다 (임의 수정이 아니라 정해진 별을 쓰는 한 가지 길).
        별이 모자라면 null. 받은 기록은 state.claims 에 남아 폰·태블릿에 함께 보입니다. */
    redeemStars: function (memberId, cost, label) {
      var m = findMember(memberId);
      var need = Math.max(1, Number(cost) || 0);
      if (!m || (m.stars || 0) < need) return null;
      m.stars = Math.max(0, (m.stars || 0) - need);
      if (!Array.isArray(state.claims)) state.claims = [];
      var claim = {
        id: 'claim-' + Date.now().toString(36),
        member: m.id,
        stars: need,
        label: String(label || '보상'),
        at: Date.now()
      };
      state.claims.push(claim);
      persist(false);
      return claim;
    },

    /** 지금까지 받은 보상 기록 */
    claims: function (memberId) {
      var list = Array.isArray(state.claims) ? state.claims : [];
      if (!memberId) return list.slice();
      return list.filter(function (c) { return c && c.member === memberId; });
    },

    addStar: function (memberId, delta) {
      var m = findMember(memberId);
      if (!m) return 0;
      m.stars = Math.max(0, (m.stars || 0) + delta);
      persist(false);
      return m.stars;
    },

    stamp: stampSource,
    hasStamp: function (memberId, dateISO) { return !!stampMap(memberId)[dateISO]; },
    setStamp: setStamp,
    toggleStamp: function (memberId, dateISO) {
      var cur = stampSource(memberId, dateISO);
      setStamp(memberId, dateISO, cur ? null : 'manual');
      return !cur;
    },
    streak: streak,
    monthStampCount: monthStampCount,

    /** 찌니 보상 트래커: 오늘의 문제집/재능 진행 상황 */
    rewardProgress: function (memberId, dateISO) {
      var date = dateISO || todayISO();
      var list = tasksFor(memberId, date);
      function group(name) {
        var items = list.filter(function (t) { return t.group === name; });
        var done = items.filter(function (t) { return t.done; }).length;
        return { total: items.length, done: done, all: items.length > 0 && done === items.length, items: items };
      }
      return { workbook: group('workbook'), jaeneung: group('jaeneung') };
    },

    /** 이번 주 평일 문제집 완주 일수 (월~금, 오늘까지만) */
    weekWorkbookDays: function (memberId, baseISO) {
      var today = baseISO || todayISO();
      var monday = startOfWeek(today);
      var result = { days: [], count: 0, total: 5, full: false };
      for (var i = 0; i < 5; i++) {
        var d = addDays(monday, i);
        var future = d > today;
        var list = future ? [] : tasksFor(memberId, d);
        var wb = list.filter(function (t) { return t.group === 'workbook'; });
        var doneCount = wb.filter(function (t) { return t.done; }).length;
        var complete = wb.length > 0 && doneCount === wb.length;
        if (complete) result.count++;
        result.days.push({ date: d, complete: complete, done: doneCount, total: wb.length, future: future });
      }
      result.full = result.count >= 5;
      return result;
    },

    setPlace: function (place) {
      state.settings.place = {
        name: place.name,
        lat: Number(place.lat),
        lon: Number(place.lon)
      };
      persist(false);
    },
    setMember: function (id, changes) {
      var m = findMember(id);
      if (!m) return;
      if (typeof changes.name === 'string' && changes.name.trim()) m.name = changes.name.trim().slice(0, 12);
      if (typeof changes.sub === 'string') m.sub = changes.sub.trim().slice(0, 20);
      persist(false);
    },

    /** 다른 기기에서 온 기록을 그대로 반영합니다 (기기 기록을 처음 받을 때). */
    applyRemote: function (data) {
      if (!data || typeof data !== 'object') return state;
      state = migrate(data);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 용량 초과 등 */ }
      try { localStorage.setItem(PET_KEY, JSON.stringify(state.pet || null)); } catch (e) { /* noop */ }
      notify();
      return state;
    },

    /** 합친 기록을 그대로 이 기기 기록으로 씁니다. { state, changed } 를 돌려줍니다. */
    applyMerged: function (data) {
      if (!data || typeof data !== 'object') return { state: state, changed: false };
      var next = migrate(data);
      var changed = !sameValue(next, state);
      if (!changed) return { state: state, changed: false };
      state = next;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 용량 초과 등 */ }
      try { localStorage.setItem(PET_KEY, JSON.stringify(state.pet || null)); } catch (e) { /* noop */ }
      notify();
      return { state: state, changed: true };
    },

    /** base(마지막으로 서버와 같았던 기록) 기준으로 서버 기록을 항목별 병합해 반영합니다. */
    mergeRemote: function (remoteData, baseData) {
      if (!remoteData || typeof remoteData !== 'object') return { state: state, changed: false };
      var merged = mergeState(state, baseData || null, remoteData);
      return api.applyMerged(merged);
    },

    /** 세 기록을 합친 결과만 계산합니다 (저장 없음 — 점검·검사용) */
    mergeState: function (localData, baseData, remoteData) {
      return mergeState(localData, baseData, remoteData);
    },

    /** ⚠️ 아킬레스건 운동 미완료 벌점 정리 — 앱을 열 때·날짜가 바뀔 때·다른 기기 기록을 받을 때 부릅니다.
        새로 깎은 날 목록을 돌려줘요 (화면에서는 토스트로 한 번 알려 줘요). */
    settlePenalties: function () {
      if (!state) return [];
      var applied = settleAchilles(state);
      if (applied.length) { persist(true); notify(); }
      return applied;
    },

    /** 아직 알리지 않은 차감 소식 꺼내기 (토스트용 · 한 번 꺼내면 비워져요) */
    takePenaltyNotices: function () {
      var list = penaltyNotices.slice();
      penaltyNotices.length = 0;
      return list;
    },

    /** 그날 아킬레스건 운동으로 이미 깎인 별 개수 (벌점 기록이 없으면 null) */
    penaltyOn: function (memberId, dateISO) {
      var book = state && state.penalties && state.penalties[memberId];
      if (!book || book[dateISO] == null) return null;
      return Number(book[dateISO]) || 0;
    },

    reset: function () {
      state = defaultState();
      try { localStorage.removeItem(KEY); } catch (e) { /* noop */ }
      persist(true);
      notify();
    }
  };

  window.FamilyStore = api;
})();
