/* 찌니 대시보드 — ⏰ 준비 시간 정각 알림
   ------------------------------------------------------------------
   화면을 켜 두고 대시보드를 열어 둔 동안, 정해진 시각이 되면
   차임벨(js/sound.js) → 한국어 음성 안내 → 화면 위쪽 알림 배너 순서로 알려 줍니다.

   · 등교 준비 : 평일 기본 08:10
   · 학교 출발 : 평일 기본 08:30 (준비 체크를 다 했는지와 상관없이 출발 시각은 꼭 알려 줍니다)
   · 학원 준비 : 그날 학원 시작 15분 전 (js/schedule.js 의 요일별 시간을 그대로 봅니다)
   · 취침 준비 : 매일 기본 21:00

   같은 알림은 하루에 한 번만 울립니다. 그 기록은 이 기기의
   localStorage('jjini.reminded.v1')에 남기고, 어제 것은 오늘 처음 볼 때 지웁니다.
   지나간 시각(예: 오후 3시에 앱을 열었는데 08:10 등교 알림)은 뒤늦게 울리지 않고,
   그 분(정각~59초) 안에만 울립니다.

   켜고 끄기·시각 설정도 이 기기에만 저장합니다(localStorage 'jjini.reminder.settings.v1').
   폰·태블릿에 함께 맞추는 기록(Supabase)에는 넣지 않으므로, 태블릿에서만 켜 두면
   폰에서는 울리지 않습니다. 처음에는 모든 기기에서 꺼져 있어요.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var KEY = 'jjini.reminded.v1';
  var SET_KEY = 'jjini.reminder.settings.v1';   /* 이 기기에만 저장 (동기화 안 함) */
  var CHECK_MS = 15000;          /* 15초마다 시각 확인 */
  var BANNER_MS = 45000;         /* 배너는 45초 뒤 저절로 사라져요 */

  /* 처음에는 꺼져 있습니다 — 태블릿에서만 켜 두면 폰에서는 울리지 않아요 */
  var DEFAULTS = { on: false, school: '08:10', depart: '08:30', academyLead: 15, bed: '21:00' };

  /* 설정에서 고를 수 있는 값 */
  var SCHOOL_CHOICES = ['07:50', '08:00', '08:10', '08:20', 'off'];
  var DEPART_CHOICES = ['08:25', '08:30', '08:35', 'off'];
  var BED_CHOICES = ['20:30', '21:00', '21:30', 'auto'];
  var LEAD_CHOICES = [20, 15, 10, 0];

  var timer = null;
  var bannerTimer = null;
  var speechTimer = null;
  var started = false;

  function byId(id) { return document.getElementById(id); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function hhmm(min) {
    var m = ((min % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  function minutesOf(text) {
    var p = String(text).split(':');
    return Number(p[0]) * 60 + Number(p[1]);
  }
  function isTime(text) { return /^\d{2}:\d{2}$/.test(String(text || '')); }

  /* 4시 20분처럼 읽기 좋은 말로 바꿉니다 */
  function koTime(text) {
    var p = String(text).split(':');
    var h = Number(p[0]) % 12;
    if (h === 0) h = 12;
    var m = Number(p[1]);
    return h + '시' + (m ? ' ' + m + '분' : '');
  }

  function dowOf(dateISO) {
    var p = String(dateISO).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0).getDay();
  }

  /* ---------------- 설정 ---------------- */
  function normalize(raw) {
    var out = {
      on: DEFAULTS.on,
      school: DEFAULTS.school,
      depart: DEFAULTS.depart,
      academyLead: DEFAULTS.academyLead,
      bed: DEFAULTS.bed
    };
    if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.on === 'boolean') out.on = raw.on;
    if (raw.school === 'off' || isTime(raw.school)) out.school = raw.school;
    /* 예전 설정에 depart 가 없으면 기본 08:30 으로 동작합니다 */
    if (raw.depart === 'off' || isTime(raw.depart)) out.depart = raw.depart;
    var lead = Number(raw.academyLead);
    if (LEAD_CHOICES.indexOf(lead) >= 0 && !isNaN(lead)) out.academyLead = lead;
    if (raw.bed === 'auto' || isTime(raw.bed)) out.bed = raw.bed;
    return out;
  }

  function config() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(SET_KEY) || 'null'); } catch (e) { raw = null; }
    return normalize(raw);
  }

  function save(changes) {
    var cur = config();
    Object.keys(changes || {}).forEach(function (k) { cur[k] = changes[k]; });
    try { localStorage.setItem(SET_KEY, JSON.stringify(cur)); } catch (e) { /* 저장 못 해도 이번에는 그대로 */ }
    return cur;
  }

  /* ---------------- 하루 한 번 기록 ---------------- */
  function readLog(dateISO) {
    var log = null;
    try { log = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { log = null; }
    if (!log || typeof log !== 'object' || log.date !== dateISO || !log.done || typeof log.done !== 'object') {
      log = { date: dateISO, done: {} };
    }
    return log;
  }

  function writeLog(log) {
    try { localStorage.setItem(KEY, JSON.stringify(log)); } catch (e) { /* 저장 못 해도 알림은 그대로 */ }
  }

  function isDone(dateISO, key) {
    return !!readLog(dateISO).done[key];
  }

  function markDone(dateISO, key) {
    var log = readLog(dateISO);
    log.done[key] = 1;
    writeLog(log);
  }

  /* ---------------- 오늘의 알림 시간표 ---------------- */
  /* [ { key, at, kind, item } ] — 설정이 꺼져 있으면 빈 목록 */
  function slotsFor(dateISO, cfg) {
    var out = [];
    if (!cfg || !cfg.on) return out;

    var dow = dowOf(dateISO);
    var weekday = dow >= 1 && dow <= 5;
    var Sched = window.FamilySchedule;
    /* 성탄절 같은 공휴일·휴업일에는 등교 준비·학교 출발 알림을 울리지 않아요 */
    var holiday = (Sched && typeof Sched.schoolHoliday === 'function') ? Sched.schoolHoliday(dateISO) : null;
    var schoolDay = weekday && !holiday;

    if (schoolDay && cfg.school !== 'off') {
      out.push({ key: 'school', at: cfg.school, kind: 'school' });
    }

    /* 학교 출발 — 평일. 준비 체크와 상관없이 출발 시각을 꼭 알려 줍니다 */
    if (schoolDay && cfg.depart !== 'off') {
      out.push({ key: 'depart', at: cfg.depart, kind: 'depart' });
    }

    if (weekday && cfg.academyLead > 0) {
      var kid = Sched && Sched.kids ? Sched.kids.jjini : null;
      var day = kid && kid.days ? kid.days[dow] : null;
      var items = (day && day.items) || [];
      items.forEach(function (it) {
        if (!it || !isTime(it.start)) return;
        out.push({
          key: 'academy:' + it.start,
          at: hhmm(minutesOf(it.start) - cfg.academyLead),
          kind: 'academy',
          item: it
        });
      });
    }

    /* 취침 준비 — 매일. 'auto'는 준비 탭의 요일별 취침 계획(월·수·금 21:00, 화·목 21:30)을 따릅니다 */
    var bedAt = cfg.bed;
    if (bedAt === 'auto') {
      var Prep = window.FamilyPrep;
      var plan = Prep && Prep.bedPlan ? Prep.bedPlan(dateISO) : null;
      bedAt = plan ? plan.shower : '';
    }
    if (isTime(bedAt)) out.push({ key: 'bed', at: bedAt, kind: 'bed' });

    return out;
  }

  /* ---------------- 이미 다 챙긴 경우 ---------------- */
  function allChecked(list) {
    return list.length > 0 && list.every(function (it) { return it.checked; });
  }

  function alreadyReady(slot, dateISO) {
    /* 학교 출발 알림은 준비를 다 챙겼는지와 상관없이 늘 울립니다 */
    if (slot.kind === 'depart') return false;
    var Prep = window.FamilyPrep;
    if (!Prep) return false;
    try {
      if (slot.kind === 'school' && Prep.schoolList) {
        return allChecked(Prep.schoolList(dateISO));
      }
      if (slot.kind === 'academy' && Prep.academyList) {
        return allChecked(Prep.academyList(dateISO, [slot.item]).map(function (a) { return a.check; }));
      }
      if (slot.kind === 'bed' && Prep.bedList) {
        var bed = Prep.bedList(dateISO);
        /* 주말처럼 취침 계획이 없는 날은 빈 목록이라 건너뛰지 않아요 */
        return bed.length > 0 && allChecked(bed);
      }
    } catch (e) { /* 확인이 안 되면 그냥 알려 줍니다 */ }
    return false;
  }

  /* ---------------- 알림 문장 ---------------- */
  /* 설정에서 바꾼 아이 이름. 공개 저장소(deploy)에 실명을 넣지 않으려고
     코드 기본값은 '찌니'이고, 이름을 바꾸면 그 이름으로 불러 줍니다. */
  function childName() {
    var Store = window.FamilyStore;
    try {
      if (Store && typeof Store.members === 'function') {
        var list = Store.members() || [];
        for (var i = 0; i < list.length; i++) {
          var m = list[i];
          if (!m || m.role !== 'kid') continue;
          var nm = String(m.name || '').trim();
          if (nm) return nm;
        }
      }
    } catch (e) { /* 이름을 못 읽으면 기본 호칭으로 */ }
    return '찌니';
  }

  /* 이름 끝소리에 받침이 있으면 '아', 없으면 '야' — '찌니야', '하늘아' */
  function vocative(name) {
    var s = String(name || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    var last = s.charAt(s.length - 1);
    var code = last.charCodeAt(0);
    if (code >= 0xAC00 && code <= 0xD7A3) {
      return s + ((code - 0xAC00) % 28 ? '아' : '야');
    }
    if (last >= '0' && last <= '9') {
      /* 영·일·삼·육·칠·팔은 받침이 있어 '아', 이·사·오·구는 '야' */
      return s + ('013678'.indexOf(last) >= 0 ? '아' : '야');
    }
    return s + (/[aeiouyAEIOUY]/.test(last) ? '야' : '아');
  }

  function message(slot) {
    if (slot.kind === 'school') {
      var who = vocative(childName());
      return {
        speech: who + ', 이제 등교 준비할 시간이야, 화장실에서 씻고 학교 갈 준비하자.',
        banner: who + ', 이제 등교 준비할 시간이야! 화장실에서 씻고 학교 갈 준비하자'
      };
    }
    if (slot.kind === 'depart') {
      var leaving = vocative(childName());
      return {
        speech: leaving + ', 이제 학교에 출발해야 돼. 혹시 아직 준비가 안 됐다면 서둘러 준비하렴.',
        banner: leaving + ', 이제 학교에 출발해야 돼! 아직 준비가 안 됐다면 서둘러 준비하렴'
      };
    }
    if (slot.kind === 'academy') {
      var name = slot.item.name;
      var isClass = name === '재능';
      return {
        speech: '잠시 후 ' + koTime(slot.item.start) + ' ' + name + (isClass ? ' 수업' : ' 학원') +
          ' 시간이에요. ' + (isClass ? '준비할까요?' : '학원 갈 준비할까요?'),
        banner: slot.item.start + ' ' + name + (isClass ? ' 수업이에요' : ' 학원이에요')
      };
    }
    return {
      speech: '자, 이제 씻고 잘 준비할 시간입니다!',
      banner: '자, 이제 씻고 잘 준비할 시간입니다!'
    };
  }

  /* ---------------- 화면 위쪽 배너 ---------------- */
  /* 머리글이 화면에 보이면 그 바로 아래에, 스크롤해서 머리글이 올라갔으면 화면 맨 위에 붙여요.
     (머리글의 설정·음소거 버튼을 가리지 않게) */
  function bannerTop() {
    var header = document.querySelector('.app-header');
    if (header) {
      var r = header.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight * 0.6) return Math.round(r.bottom + 8);
    }
    return null;
  }

  function showBanner(slot, text) {
    var el = byId('reminder-banner');
    if (!el) return;
    var timeEl = byId('reminder-time');
    var msgEl = byId('reminder-msg');
    if (timeEl) timeEl.textContent = slot.at;
    if (msgEl) msgEl.textContent = text;
    var top = bannerTop();
    if (top != null) el.style.top = top + 'px';
    else el.style.top = '';
    el.hidden = false;
    el.classList.remove('is-show');
    /* hidden 을 푼 다음 프레임에 올려야 미끄러지는 느낌이 나요 */
    requestAnimationFrame(function () { el.classList.add('is-show'); });
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, BANNER_MS);
  }

  function hideBanner() {
    var el = byId('reminder-banner');
    clearTimeout(bannerTimer);
    if (!el) return;
    el.classList.remove('is-show');
    setTimeout(function () {
      if (!el.classList.contains('is-show')) el.hidden = true;
    }, 260);
  }

  function buzz() {
    try {
      if (!navigator.vibrate) return;
      /* 앱을 연 뒤 한 번도 누른 적이 없으면 브라우저가 막고 console 에도 남겨요 */
      if (navigator.userActivation && navigator.userActivation.hasBeenActive === false) return;
      navigator.vibrate([120, 90, 160]);
    } catch (e) { /* 진동이 없는 기기도 있어요 */ }
  }

  /* ---------------- 음성 안내 ---------------- */
  function koreanVoice() {
    var SS = window.speechSynthesis;
    if (!SS || typeof SS.getVoices !== 'function') return null;
    var list = SS.getVoices() || [];
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].lang || '').toLowerCase().indexOf('ko') === 0) return list[i];
    }
    return null;
  }

  function speak(text) {
    var SS = window.speechSynthesis;
    if (!SS || typeof window.SpeechSynthesisUtterance !== 'function') return false;
    try {
      var u = new window.SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = 0.95;
      u.pitch = 1.05;
      u.volume = 1;
      var v = koreanVoice();
      if (v) u.voice = v;
      try { SS.cancel(); } catch (e) { /* noop */ }
      SS.speak(u);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* 차임벨이 끝나 갈 때쯤 말을 걸어요 */
  function speakAfter(text, delay) {
    clearTimeout(speechTimer);
    if (!text) return false;
    if (delay > 0) {
      speechTimer = setTimeout(function () { speak(text); }, delay);
      return true;
    }
    return speak(text);
  }

  /* ---------------- 울리기 ---------------- */
  function fire(slot) {
    var Sound = window.FamilySound;
    var soundOn = !!(Sound && Sound.isOn && Sound.isOn());
    var wait = 0;
    if (soundOn && Sound && Sound.playReminder) {
      wait = Sound.playReminder() || 0;
    }
    showBanner(slot, message(slot).banner);
    buzz();
    /* 효과음이 꺼져 있으면 배너만 조용히 보여 줍니다 */
    if (soundOn) speakAfter(message(slot).speech, wait ? Math.max(200, wait - 350) : 0);
  }

  /* ---------------- 시각 확인 ---------------- */
  function visible() {
    if (document.visibilityState === 'hidden') return false;
    var Lock = window.FamilyLock;
    if (Lock && typeof Lock.isUnlocked === 'function' && !Lock.isUnlocked()) return false;
    return true;
  }

  function tick() {
    if (!visible()) return;
    var Store = window.FamilyStore;
    if (!Store || !Store.now || !Store.todayISO) return;
    var cfg = config();
    if (!cfg.on) return;

    var now = Store.now();
    var dateISO = Store.todayISO();
    var at = hhmm(now.getHours() * 60 + now.getMinutes());
    var list = slotsFor(dateISO, cfg);

    for (var i = 0; i < list.length; i++) {
      var slot = list[i];
      if (slot.at !== at) continue;                 /* 정각~59초 안에서만 */
      if (isDone(dateISO, slot.key)) continue;      /* 하루 한 번 */
      markDone(dateISO, slot.key);
      if (alreadyReady(slot, dateISO)) continue;    /* 이미 다 챙겼으면 조용히 지나갑니다 */
      fire(slot);
      return;
    }
  }

  /* ---------------- 설정 화면(⚙️) ---------------- */
  var LABELS = {
    school: function (v) { return v === 'off' ? '끄기' : v; },
    depart: function (v) { return v === 'off' ? '끄기' : v; },
    bed: function (v) {
      if (v === 'auto') return '앱 시간표';
      if (v === '21:00') return '21:00 (기본)';
      if (v === '21:30') return '21:30';
      if (v === '20:30') return '20:30';
      return v;
    },
    academyLead: function (v) { return v === 0 ? '끄기' : v + '분 전'; }
  };

  function chip(field, value, active) {
    return '<button class="chip chip-choice" data-action="reminder-set" data-field="' + field + '" ' +
      'data-value="' + value + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
      LABELS[field](value === '' ? '' : (field === 'academyLead' ? Number(value) : value)) + '</button>';
  }

  function renderSettings() {
    var cfg = config();

    var btn = byId('btn-reminder-setting');
    if (btn) {
      btn.setAttribute('aria-pressed', cfg.on ? 'true' : 'false');
      btn.textContent = cfg.on ? '⏰ 이 기기에서 알림 켜짐' : '🔕 이 기기에서 알림 꺼짐';
    }

    var schoolBox = byId('reminder-school-chips');
    if (schoolBox) {
      schoolBox.innerHTML = SCHOOL_CHOICES.map(function (v) { return chip('school', v, cfg.school === v); }).join('');
    }
    var departBox = byId('reminder-depart-chips');
    if (departBox) {
      departBox.innerHTML = DEPART_CHOICES.map(function (v) { return chip('depart', v, cfg.depart === v); }).join('');
    }
    var leadBox = byId('reminder-academy-chips');
    if (leadBox) {
      leadBox.innerHTML = LEAD_CHOICES.map(function (v) {
        return chip('academyLead', String(v), cfg.academyLead === v);
      }).join('');
    }
    var bedBox = byId('reminder-bed-chips');
    if (bedBox) {
      bedBox.innerHTML = BED_CHOICES.map(function (v) { return chip('bed', v, cfg.bed === v); }).join('');
    }

    var body = byId('reminder-body');
    if (body) body.hidden = false;

    var hint = byId('reminder-next');
    if (hint) {
      if (!cfg.on) {
        hint.textContent = '이 기기에서는 알림이 꺼져 있어요 · 테스트로 소리를 먼저 확인해 보세요';
      } else {
        var list = slotsFor(window.FamilyStore ? window.FamilyStore.todayISO() : '', cfg);
        hint.textContent = list.length
          ? '이 기기 오늘 알림: ' + list.map(function (s) { return s.at; }).join(' · ')
          : '이 기기 오늘 예정된 알림이 없어요';
      }
    }
    renderSoundHint();
  }

  function renderSoundHint() {
    var el = byId('reminder-sound-hint');
    if (!el) return;
    var Sound = window.FamilySound;
    var on = !!(Sound && Sound.isOn && Sound.isOn());
    el.textContent = on
      ? '차임벨과 음성으로 알려 드려요'
      : '효과음이 꺼져 있어 배너로만 알려 드려요 (설정의 효과음을 켜면 소리도 나요)';
  }

  /* ---------------- 바깥에서 쓰는 것들 ---------------- */
  var api = {
    start: function () {
      if (started) return;
      started = true;
      tick();
      timer = setInterval(tick, CHECK_MS);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') tick();
      });
      window.addEventListener('focus', tick);
    },

    tick: tick,
    test: test,
    dismiss: hideBanner,
    renderSettings: renderSettings,
    config: config,

    toggle: function () {
      var cfg = config();
      save({ on: !cfg.on });
      renderSettings();
      return !cfg.on;
    },

    set: function (field, value) {
      var patch = {};
      if (field === 'school' && (value === 'off' || isTime(value))) patch.school = value;
      else if (field === 'depart' && (value === 'off' || isTime(value))) patch.depart = value;
      else if (field === 'bed' && (value === 'auto' || isTime(value))) patch.bed = value;
      else if (field === 'academyLead') {
        var lead = Number(value);
        if (LEAD_CHOICES.indexOf(lead) >= 0) patch.academyLead = lead;
      }
      if (!Object.keys(patch).length) return;
      save(patch);
      renderSettings();
    },

    /** 「🔔 알림 테스트」 — 효과음이 꺼져 있어도 한 번은 들려 줍니다 */
    slots: function (dateISO) { return slotsFor(dateISO || (window.FamilyStore ? window.FamilyStore.todayISO() : ''), config()); }
  };

  /** 테스트 알림 — 차임벨 + 음성 + 배너를 지금 바로 */
  function test() {
    var Sound = window.FamilySound;
    var now = window.FamilyStore ? window.FamilyStore.now() : new Date();
    var slot = {
      key: 'test',
      at: hhmm(now.getHours() * 60 + now.getMinutes()),
      kind: 'test'
    };
    var wait = 0;
    if (Sound && Sound.playReminder) wait = Sound.playReminder(true) || 0;
    showBanner(slot, '자, 이제 씻을 시간입니다!');
    buzz();
    var spoke = speakAfter('자, 이제 씻을 시간입니다!', wait ? Math.max(200, wait - 350) : 0);
    return { sound: !!wait, speech: spoke };
  }

  api.renderSoundHint = renderSoundHint;

  window.FamilyReminder = api;
})();
