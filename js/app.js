/* 찌니 대시보드 — 화면 동작
   데이터는 모두 FamilyStore 를 통해서만 읽고 씁니다. */
(function () {
  'use strict';

  var Store = window.FamilyStore;
  var Chars = window.FamilyChars;
  var Sched = window.FamilySchedule;
  var Prep = window.FamilyPrep;
  var Lectures = window.FamilyLectures;
  var Books = window.FamilyBooks;
  var Weather = window.FamilyWeather;
  var Sound = window.FamilySound;
  var Reminder = window.FamilyReminder;
  var Pets = window.FamilyPets;   /* 🐣 파트너 캐릭터 & 진화 도감 */
  var DailyStudy = window.FamilyDailyStudy;   /* 📖 오늘의 영단어 & 사자성어 */

  var DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var TINTS = { jjini: '' };
  var SHEETS = ['sheet-settings', 'sheet-calendar', 'sheet-timetable', 'sheet-school-week', 'sheet-task', 'sheet-lecture', 'sheet-book', 'sheet-note', 'sheet-book-archive', 'sheet-note-archive', 'sheet-task-archive', 'sheet-pet'];
  var TABS = ['today', 'prep', 'todo', 'lecture'];
  var currentTab = 'today';

  /* ⭐ 별을 모아 받는 보상 이름 (받은 기록을 세는 데 씨요) */
  var STAR_REWARD_LABEL = '닌텐도 게임 1개';
  var STAR_REWARD_COST = 200;

  /* 💌 엄마·아빠 한마디 — 보여 주는 순서와 이름 */
  var NOTE_AUTHORS = [
    { who: 'mom', emoji: '👩', name: '엄마' },
    { who: 'dad', emoji: '👨', name: '아빠' }
  ];
  var noteCtx = { who: 'mom', saved: '', date: null, fromArchive: false };

  var state = null;
  var weather = null;
  var weatherFailed = false;
  var stampKid = 'jjini';
  var timetableKid = 'jjini';
  var calCursor = null;
  var taskCtx = { mode: 'add', memberId: 'jjini', taskId: null, repeat: 'once' };
  var lectureCtx = { mode: 'add', id: null, manual: false, lecture: false };
  var lectureExpanded = false;
  var bookCtx = { mode: 'add', id: null, fromArchive: false };
  var taskArchiveLimit = 14;   /* 📋 지난 할 일 — 처음에 보여 줄 날짜 수 */
  var lastToday = null;
  var toastTimer = null;
  var weatherTimer = null;

  /* ---------------- 작은 도우미 ---------------- */
  function byId(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function minutesOf(hhmm) {
    var p = String(hhmm).split(':');
    return Number(p[0]) * 60 + Number(p[1]);
  }
  function nowMinutes() {
    var d = Store.now();
    return d.getHours() * 60 + d.getMinutes();
  }
  function tone(name) { return (Sched.colors && Sched.colors[name]) || 'blue'; }

  /* 알록달록 일러스트 아이콘 (js/characters.js) */
  function ric(key) {
    return (Chars && Chars.icon) ? Chars.icon(key) : '';
  }

  /* 할 일마다 어울리는 그림을 골라요 */
  function taskIcon(t) {
    var text = String((t && t.text) || '');
    if (t && t.group === 'jaeneung') return /수학/.test(text) ? 'math' : 'korean';
    if (t && t.group === 'workbook') return /역사/.test(text) ? 'history' : 'hanja';
    if (t && t.group === 'read') return 'read';
    if (t && t.group === 'health') return 'move';
    if (/독서|책 읽|읽기/.test(text)) return 'read';
    if (/운동|스트레칭|줄넘기/.test(text)) return 'move';
    if (/수학/.test(text)) return 'math';
    if (/한자/.test(text)) return 'hanja';
    if (/역사/.test(text)) return 'history';
    if (/코딩|엔트리/.test(text)) return 'coding';
    return 'korean';
  }
  function shortDate(dateISO, withWeekday) {
    var d = Store.parseDate(dateISO);
    var s = (d.getMonth() + 1) + '/' + d.getDate();
    return withWeekday === false ? s : s + ' ' + DAYS[d.getDay()];
  }

  /* ---------------- 헤더 ---------------- */
  function renderHeader() {
    var d = Store.now();
    byId('brand-mark').innerHTML = Chars.svg('pikachu');
    byId('header-date').textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAYS[d.getDay()] + '요일';
    renderSoundUI();
  }

  /* ---------------- 효과음 켜기/끄기 ---------------- */
  function renderSoundUI() {
    if (!Sound) return;
    var on = Sound.isOn();
    var btn = byId('btn-sound');
    if (btn) {
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? '효과음 끄기' : '효과음 켜기');
      btn.title = on ? '효과음 켜짐 · 눌러서 끄기' : '효과음 꺼짐 · 눌러서 켜기';
    }
    var icon = byId('btn-sound-icon');
    if (icon) icon.textContent = on ? '🔊' : '🔇';
    var setting = byId('btn-sound-setting');
    if (setting) {
      setting.setAttribute('aria-pressed', on ? 'true' : 'false');
      setting.textContent = on ? '🔊 효과음 켜짐' : '🔇 효과음 꺼짐';
    }
  }

  /* ---------------- 날씨 ---------------- */
  function airText(label, value, labelName) {
    if (value == null) return label + ' –';
    return label + ' ' + (labelName || '');
  }

  function renderWeather() {
    var place = state.settings.place;
    byId('wx-city').textContent = place.name;
    var tip;

    if (!weather) {
      byId('wx-icon').textContent = '🌤️';
      byId('wx-temp').textContent = '–°';
      byId('wx-cond').textContent = weatherFailed ? '날씨 정보 없음' : '불러오는 중';
      byId('wx-range').textContent = '최저 –° · 최고 –°';
      setAir('wx-pm10', '미세먼지', null, null, null);
      setAir('wx-pm25', '초미세먼지', null, null, null);
      byId('wx-tip').textContent = weatherFailed ? '🌿 잠시 뒤 다시 확인해요' : '🌿 오늘 공기 확인 중';
      return;
    }

    byId('wx-icon').textContent = weather.icon;
    byId('wx-temp').textContent = weather.temp + '°';
    byId('wx-cond').textContent = weather.cond;
    byId('wx-range').textContent = '최저 ' + weather.min + '° · 최고 ' + weather.max + '°';
    setAir('wx-pm10', '미세먼지', weather.pm10, weather.pm10Label, weather.pm10Level);
    setAir('wx-pm25', '초미세먼지', weather.pm25, weather.pm25Label, weather.pm25Level);

    tip = Weather.tip(weather);
    byId('wx-tip').textContent = tip.emoji + ' ' + tip.text;
  }

  function setAir(id, label, value, labelName, level) {
    var node = byId(id);
    node.className = 'badge badge-air' + (level != null ? ' level-' + level : '');
    node.textContent = airText(label, value, labelName);
    node.title = value != null ? label + ' ' + value + '㎍/㎥ · ' + (labelName || '') : label + ' 정보 없음';
  }

  function loadWeather(force) {
    if (!state) return;
    weatherFailed = false;
    Weather.get(state.settings.place, { force: !!force })
      .then(function (data) {
        weather = data;
        renderWeather();
      })
      .catch(function () {
        weatherFailed = true;
        renderWeather();
      });
  }

  /* ---------------- 오늘의 학교·학원 일정 ---------------- */
  /* opts.holiday(공휴일·휴업일 이름)가 있으면 그날은 학교 수업이 없고,
     opts.school(그날만 다른 하교 시각)이 있으면 요일 기본 시간 대신 그 시각을 씁니다. */
  function kidStatus(day, now, opts) {
    opts = opts || {};
    if (!opts.holiday) {
      var schoolEnd = minutesOf(opts.school || day.school);
      var schoolStart = Prep ? Prep.minutesOf(Prep.SCHOOL_DEPART) : 8 * 60 + 30;
      if (now < schoolStart) return { text: '일정 시작 전', now: false };
      if (now < schoolEnd) return { text: '학교 다니는 중', now: true };
    }
    var i, cur;
    for (i = 0; i < day.items.length; i++) {
      cur = day.items[i];
      if (now >= minutesOf(cur.start) && now <= minutesOf(cur.end)) {
        return { text: '지금 ' + cur.name + ' 중', now: true };
      }
    }
    var next = null;
    for (i = 0; i < day.items.length; i++) {
      if (minutesOf(day.items[i].start) > now) { next = day.items[i]; break; }
    }
    if (next) return { text: '다음 ' + next.name + ' ' + next.start, now: false };
    if (opts.holiday && !day.items.length) return { text: '오늘은 학교 쉬는 날 🎉', now: false };
    return { text: '오늘 일정 끝! 🎉', now: false };
  }

  function scheduleRow(key) {
    var kid = Sched.kids[key];
    if (!kid) return '';
    var today = Store.todayISO();
    var dow = Store.parseDate(today).getDay();
    var day = kid.days[dow];
    if (!day) return '';
    var now = nowMinutes();
    var holiday = (Sched.schoolHoliday && Sched.schoolHoliday(today)) || null;
    var schoolEnd = (Sched.schoolEndOf ? Sched.schoolEndOf(today) : null) || day.school;
    var st = kidStatus(day, now, { holiday: holiday, school: schoolEnd });

    var chips = holiday
      ? '<span class="chip-subject chip-school is-holiday">🏫 ' + esc(holiday) + ' · 학교 휴업</span>'
      : '<span class="chip-subject chip-school">🏫 하교 <b>' + schoolEnd + '</b></span>';
    chips += day.items.map(function (it) {
      var isNow = now >= minutesOf(it.start) && now <= minutesOf(it.end);
      return '<span class="chip-subject tone-' + tone(it.name) + (isNow ? ' is-now' : '') + '">' +
        esc(it.name) + ' <b>' + it.start + '~' + it.end + '</b></span>';
    }).join('');
    if (!day.items.length) chips += '<span class="chip-subject">방과후 일정 없음</span>';

    return '<div class="schedule-row">' +
      '<div class="schedule-kid">' +
        '<span class="schedule-avatar">' + Chars.svg(kid.char) + '</span>' +
        '<span class="schedule-name">' + esc(kid.name) + '</span>' +
        '<span class="schedule-status' + (st.now ? ' is-now' : '') + '">' +
          (st.now ? '<span class="now-dot"></span>' : '') + esc(st.text) + '</span>' +
      '</div>' +
      '<div class="schedule-items">' + chips + '</div>' +
    '</div>';
  }

  function renderSchedule() {
    if (!state) return;
    var d = Store.parseDate(Store.todayISO());
    var dow = d.getDay();
    byId('schedule-day').textContent = DAYS[dow] + '요일';

    if (dow === 0 || dow === 6) {
      byId('schedule-sub').textContent = '주말은 온 가족이 느긋하게';
      byId('schedule-body').innerHTML =
        '<div class="schedule-free">' +
          '<div class="free-emoji">🎉</div>' +
          '<p class="free-title">주말엔 학교·학원 쉬는 날!</p>' +
          '<p class="free-sub">오늘은 푹 쉬고, 내일 시간표를 미리 확인해 볼까요?</p>' +
        '</div>';
      byId('btn-timetable').textContent = '🗓️ 평일 시간표 미리 보기';
      return;
    }

    var rows = ['jjini'].map(scheduleRow).join('');
    byId('schedule-sub').textContent = '오늘 찌니의 하루 시간표예요';
    byId('schedule-body').innerHTML = rows;
    byId('btn-timetable').textContent = '🗓️ 주간 시간표 보기';
  }

  /* ---------------- 오늘 학교 시간표 (그날그날) ---------------- */
  /* 오늘이 schoolWeek 기간 밖이면(주말·방학 등) 미리 보는 날짜를 담아 둡니다. */
  var schoolPreviewDate = null;

  function isSchoolHoliday(dateISO) {
    return !!(Sched.schoolHoliday && Sched.schoolHoliday(dateISO));
  }

  function schoolTarget() {
    var today = Store.todayISO();
    if (Sched.schoolDay(today) && !isSchoolHoliday(today)) return { date: today, preview: false };
    if (schoolPreviewDate && Sched.schoolDay(schoolPreviewDate) && !isSchoolHoliday(schoolPreviewDate)) {
      return { date: schoolPreviewDate, preview: true };
    }
    return null;
  }

  function schoolMorningHtml(entry) {
    var list = entry.morning || [];
    if (!list.length) return '';
    return '<div class="school-line">' +
      '<span class="school-tag">아침활동</span>' +
      list.map(function (m) {
        return '<span class="school-morning-chip' + (m.strong ? ' is-strong' : '') + '">' +
          esc(m.text) + '</span>';
      }).join('') +
    '</div>';
  }

  function schoolPeriodsHtml(entry) {
    var list = entry.periods || [];
    if (!list.length) return '';
    /* 교시 수만큼 같은 폭으로 한 줄에 — 5·6교시가 둘째 줄로 떨어지지 않게 */
    var cols = 'grid-template-columns: repeat(' + list.length + ', minmax(0, 1fr))';
    return '<div class="school-periods" style="' + cols + '">' + list.map(function (p, i) {
      return '<div class="school-period' + (p.test ? ' is-test' : '') + '">' +
        '<span class="school-num">' + (i + 1) + '교시</span>' +
        '<span class="school-subject">' + esc(p.subject) + '</span>' +
      '</div>';
    }).join('') + '</div>';
  }

  /* 수행평가와 수업 메모는 교시 칸 아래에 한 줄씩 또렷하게 */
  function schoolAlertsHtml(entry) {
    var list = entry.periods || [];
    var rows = [];
    list.forEach(function (p, i) {
      var when = (i + 1) + '교시 ' + p.subject;
      if (p.test) {
        rows.push('<div class="school-alert is-test">' +
          '<span class="school-alert-when">' + esc(when) + '</span>' +
          '<span class="school-test"><b>수행평가</b> ' + esc(p.test) + '</span>' +
        '</div>');
      } else if (p.note) {
        rows.push('<div class="school-alert">' +
          '<span class="school-alert-when">' + esc(when) + '</span>' +
          '<span class="school-alert-note">' + esc(p.note) + '</span>' +
        '</div>');
      }
    });
    return rows.length ? '<div class="school-alerts">' + rows.join('') + '</div>' : '';
  }

  function schoolPrepHtml(entry) {
    var list = entry.prep || [];
    if (!list.length) return '';
    return '<div class="school-line school-prep-line">' +
      '<span class="school-tag">준비물</span>' +
      list.map(function (it) {
        return '<span class="school-prep-chip">' + esc(it.emoji || '🎒') + ' ' + esc(it.label) + '</span>';
      }).join('') +
    '</div>';
  }

  function schoolButtonLabel(dateISO) {
    var d = Store.parseDate(dateISO);
    var nextWeek = Store.startOfWeek(dateISO) !== Store.startOfWeek(Store.todayISO());
    return (nextWeek ? '다음 주 ' : '') + DAYS[d.getDay()] + '요일(' +
      (d.getMonth() + 1) + '/' + d.getDate() + ') 시간표 미리보기';
  }

  function renderSchool() {
    if (!state) return;
    var today = Store.todayISO();
    var d = Store.parseDate(today);
    var target = schoolTarget();
    var pill = byId('school-day');
    var sub = byId('school-sub');
    var body = byId('school-body');
    var btn = byId('btn-school-preview');
    if (!body) return;

    if (!target) {
      /* 오늘 시간표가 없는 날 — 지난 주 시간표를 오늘 것처럼 보여 주지 않습니다. */
      var upcoming = Sched.nextSchoolDay(today);
      var isWeekend = d.getDay() === 0 || d.getDay() === 6;
      var holiday = isSchoolHoliday(today) ? Sched.schoolHoliday(today) : null;
      pill.textContent = DAYS[d.getDay()] + '요일';
      pill.className = 'pill pill-day';
      btn.hidden = !upcoming;
      if (upcoming) btn.textContent = schoolButtonLabel(upcoming);
      if (holiday) {
        sub.textContent = '오늘은 ' + holiday + '이에요';
        body.innerHTML =
          '<div class="school-empty is-holiday">' +
            '<div class="school-empty-emoji">🎄</div>' +
            '<p class="school-empty-title">' + esc(holiday) + ' · 학교 휴업이에요</p>' +
            '<p class="school-empty-sub">오늘은 학교에 가지 않아요. 따뜻하고 즐거운 하루 보내요!</p>' +
          '</div>';
        return;
      }
      if (upcoming) {
        sub.textContent = '오늘은 학교 시간표가 없어요';
        body.innerHTML =
          '<div class="school-empty">' +
            '<div class="school-empty-emoji">🗓️</div>' +
            '<p class="school-empty-title">' + esc(schoolButtonLabel(upcoming).replace(' 미리보기', '')) + '부터 새 시간표가 시작돼요</p>' +
            '<p class="school-empty-sub">아래 버튼을 누르면 그날 배우는 과목과 준비물을 미리 볼 수 있어요</p>' +
          '</div>';
      } else {
        sub.textContent = isWeekend ? '주말엔 학교에 가지 않아요' : '새 주간학습안내가 나오면 여기에 나와요';
        body.innerHTML =
          '<div class="school-empty">' +
            '<div class="school-empty-emoji">🌈</div>' +
            '<p class="school-empty-title">' + (isWeekend ? '주말엔 학교에 가지 않아요' : '이번 주 학교 시간표는 아직 없어요') + '</p>' +
            '<p class="school-empty-sub">새 시간표를 받으면 대시보드에 그날그날 나와요</p>' +
          '</div>';
      }
      return;
    }

    var entry = Sched.schoolDay(target.date);
    var td = Store.parseDate(target.date);
    pill.textContent = DAYS[td.getDay()] + '요일' + (target.preview ? ' · 미리보기' : '');
    pill.className = 'pill pill-day' + (target.preview ? ' is-preview' : '');
    sub.textContent = target.preview
      ? (td.getMonth() + 1) + '/' + td.getDate() + ' ' + DAYS[td.getDay()] + '요일 시간표를 미리 봐요'
      : '오늘 배우는 과목과 준비물이에요';

    var periods = entry.periods || [];
    var tests = periods.filter(function (p) { return p.test; }).length;
    body.innerHTML = schoolMorningHtml(entry) + schoolPeriodsHtml(entry) + schoolAlertsHtml(entry) +
      schoolPrepHtml(entry) +
      '<p class="school-hint">' +
        (target.preview ? '아직 오지 않은 날의 시간표예요 · ' : '') +
        '수업 ' + periods.length + '교시' + (tests ? ' · 수행평가 ' + tests + '개' : '') +
        ' · 준비물은 <b>준비</b> 탭에서 체크해요' +
      '</p>';

    btn.hidden = !target.preview;
    btn.textContent = '오늘로 돌아가기';
  }

  /* ---------------- 이번 주 학교 시간표 (월~금 한눈에) ---------------- */
  /* 주간학습안내는 주마다 한 덩어리(schoolWeeks)입니다. 오늘이 속한 주를 골라 보여 주고,
     오늘이 주말·방학처럼 그 주에 없으면 다가오는 주(없으면 마지막 주)를 보여 줍니다. */
  function schoolWeekList() {
    var week = (typeof Sched.schoolWeekFor === 'function')
      ? Sched.schoolWeekFor(Store.todayISO())
      : Sched.schoolWeek;
    if (!week || !week.days) return [];
    return Object.keys(week.days).sort().map(function (date) {
      return { date: date, entry: week.days[date] || {} };
    });
  }

  function renderSchoolWeek() {
    var body = byId('school-week-body');
    if (!body) return;
    var days = schoolWeekList();
    var today = Store.todayISO();

    function md(date) {
      var dd = Store.parseDate(date);
      return (dd.getMonth() + 1) + '/' + dd.getDate();
    }

    var hint = byId('school-week-hint');
    var first = days[0];
    var last = days[days.length - 1];
    var range = first && last
      ? md(first.date) + '(' + DAYS[Store.parseDate(first.date).getDay()] + ')~' +
        md(last.date) + '(' + DAYS[Store.parseDate(last.date).getDay()] + ')'
      : '';
    if (hint) {
      hint.textContent = Sched.semester + (range ? ' · ' + range + ' 주간학습안내' : ' · 주간학습안내');
    }

    if (!days.length) {
      body.innerHTML =
        '<div class="school-empty">' +
          '<div class="school-empty-emoji">🗓️</div>' +
          '<p class="school-empty-title">이번 주 학교 시간표가 아직 없어요</p>' +
          '<p class="school-empty-sub">주간학습안내를 받으면 여기에 나와요</p>' +
        '</div>';
      return;
    }

    body.innerHTML = days.map(function (item) {
      var entry = item.entry;
      var d = Store.parseDate(item.date);
      var isToday = item.date === today;
      var periods = entry.periods || [];
      var tests = periods.filter(function (p) { return p.test; }).length;
      if (entry.holiday) {
        return '<article class="sw-day is-holiday' + (isToday ? ' is-today' : '') + '"' +
            (isToday ? ' aria-current="date"' : '') + '>' +
          '<header class="sw-day-head">' +
            '<span class="sw-day-name">' + DAYS[d.getDay()] + '</span>' +
            '<span class="sw-day-date">' + (d.getMonth() + 1) + '/' + d.getDate() + '</span>' +
            (isToday ? '<span class="sw-today">오늘</span>' : '') +
            '<span class="sw-day-meta">휴업</span>' +
          '</header>' +
          '<div class="school-holiday"><span class="school-holiday-emoji" aria-hidden="true">🎄</span>' +
            '<span><b>' + esc(entry.holiday) + '</b> · 학교 휴업이에요</span></div>' +
        '</article>';
      }
      return '<article class="sw-day' + (isToday ? ' is-today' : '') + '"' +
          (isToday ? ' aria-current="date"' : '') + '>' +
        '<header class="sw-day-head">' +
          '<span class="sw-day-name">' + DAYS[d.getDay()] + '</span>' +
          '<span class="sw-day-date">' + (d.getMonth() + 1) + '/' + d.getDate() + '</span>' +
          (isToday ? '<span class="sw-today">오늘</span>' : '') +
          '<span class="sw-day-meta">' + periods.length + '교시' +
            (tests ? ' · 수행평가 ' + tests : '') + '</span>' +
        '</header>' +
        schoolMorningHtml(entry) + schoolPeriodsHtml(entry) +
        schoolAlertsHtml(entry) + schoolPrepHtml(entry) +
      '</article>';
    }).join('');
  }

  /* ---------------- 가족 카드 (🐣 파트너 키우기) ---------------- */

  /** 받침에 따라 '으로/로' 를 고릅니다 (피카츄로 · 망나뇽으로) */
  function josa(word, withJong, noJong) {
    var s = String(word || '');
    if (!s) return noJong;
    var code = s.charCodeAt(s.length - 1);
    if (code < 0xAC00 || code > 0xD7A3) return noJong;
    return ((code - 0xAC00) % 28) ? withJong : noJong;
  }

  function renderMembers() {
    var pet = Store.pet();
    var route = Pets ? Pets.route(pet.activeId) : null;
    var stage = Pets && route ? Pets.stageIndex(route, pet.xp) : 0;
    var done = pet.completed.indexOf(pet.activeId) >= 0 && pet.xp >= pet.max;
    var next = Pets && route ? Pets.nextAt(route, pet.xp) : null;
    var nextIsFinal = next != null && next >= pet.max;
    var nextName = Pets && route ? Pets.stageName(pet.activeId, Math.min(route.stages.length - 1, stage + 1)) : '';
    var nextText = done
      ? '🏆 도감 완성! 새 파트너를 골라 볼까요?'
      : (nextIsFinal
        ? '⭐ ' + Math.max(0, next - pet.xp) + '개 더 모으면 도감 완성!'
        : '⭐ ' + Math.max(0, (next == null ? 0 : next) - pet.xp) + '개 더 모으면 ' + nextName + josa(nextName, '으로', '로'));
    var pct = Math.max(0, Math.min(100, Math.round((pet.xp / pet.max) * 100)));
    var badge = done ? '완성 🏆' : (stage + 1) + '단계';

    byId('member-list').innerHTML = state.members.map(function (m) {
      /* 아이가 아니거나 캐릭터 그림을 못 그리는 상황이면 예전 카드 그대로 */
      if (m.role !== 'kid' || !route) {
        return '<article class="member-card">' +
          '<div class="member-avatar">' + Chars.svg(m.char) + '</div>' +
          '<div class="member-info">' +
            '<p class="member-name">' + esc(m.name) + '</p>' +
            '<p class="member-sub">' + esc(m.sub || '') + '</p>' +
          '</div>' +
          '<div class="member-stars" aria-label="' + esc(m.name) + ' 별 ' + (m.stars || 0) + '개">' +
            '<span class="star-big"><span class="star-emoji">⭐️</span><b>' + (m.stars || 0) + '</b></span>' +
            '<span class="piggy">모은 별</span>' +
          '</div>' +
        '</article>';
      }

      return '<article class="member-card pet-card" data-stage="' + (stage + 1) + '">' +
        '<div class="member-top">' +
          '<div class="member-avatar pet-avatar">' + Pets.figure(pet.activeId, stage) + '</div>' +
          '<div class="member-info">' +
            '<p class="member-name">' + esc(m.name) +
              ' <span class="pet-badge" data-stage="' + (stage + 1) + '">' + badge + '</span></p>' +
            '<p class="member-sub">🐣 파트너 ' + esc(Pets.stageName(pet.activeId, stage)) + '</p>' +
            '<p class="pet-line">' + esc(Pets.lineText(route)) + '</p>' +
          '</div>' +
          '<div class="member-stars" aria-label="' + esc(m.name) + ' 별 ' + (m.stars || 0) + '개">' +
            '<span class="star-big"><span class="star-emoji">⭐️</span><b>' + (m.stars || 0) + '</b></span>' +
            '<span class="piggy">모은 별</span>' +
          '</div>' +
        '</div>' +
        '<button class="pet-strip" type="button" data-action="open-pet" aria-label="파트너와 도감 열기">' +
          '<span class="pet-strip-row">' +
            '<span class="pet-exp">EXP <b>' + pet.xp + '</b>/' + pet.max + '</span>' +
            '<span class="pet-bar"><i style="width:' + pct + '%"></i></span>' +
            '<span class="pet-open">도감·바꾸기</span>' +
          '</span>' +
          '<span class="pet-next">' + nextText + '</span>' +
        '</button>' +
      '</article>';
    }).join('');

    celebratePet();
  }

  /* ---------------- 🐣 파트너 & 도감 시트 ---------------- */
  var petView = 'evolve';          /* evolve | cheer | dex */
  var petCheerText = '';
  var petSeen = null;              /* 진화·완성을 한 번만 알리려고 직전 모습을 기억해요 */

  function petMoment() {
    var pet = Store.pet();
    var route = Pets ? Pets.route(pet.activeId) : null;
    return {
      id: pet.activeId,
      xp: pet.xp,
      max: pet.max,
      stage: route ? Pets.stageIndex(route, pet.xp) : 0,
      complete: pet.completed.indexOf(pet.activeId) >= 0 && pet.xp >= pet.max
    };
  }

  /** EXP 가 올라 진화하거나 도감을 완성한 순간을 축하해요 (다른 기기 기록도 포함) */
  function celebratePet() {
    var now = petMoment();
    var prev = petSeen;
    petSeen = now;
    if (!prev || prev.id !== now.id) return;
    var route = Pets.route(now.id);
    if (!route) return;

    if (now.complete && !prev.complete) {
      if (Sound) Sound.playSuccess();
      confetti();
      /* 방금 누른 체크의 안내 토스트를 덮어쓰지 않도록 살짝 뒤에 알려 줍니다 */
      setTimeout(function () {
        toast('🏆 ' + route.name + ' 라인 도감 완성! 새 파트너를 골라 볼까요?', {
          duration: 6000,
          label: '파트너 고르기',
          onAction: function () { openPetSheet('dex'); }
        });
      }, 90);
      return;
    }
    if (now.stage > prev.stage) {
      var name = Pets.stageName(now.id, now.stage);
      if (Sound) Sound.playSuccess();
      confetti();
      setTimeout(function () {
        toast('✨ ' + name + josa(name, '으로', '로') + ' 진화했어요!', { duration: 4200 });
      }, 90);
    }
  }

  function openPetSheet(tab) {
    petView = tab || 'evolve';
    petCheerText = '';
    renderPetSheet();
    openSheet('sheet-pet');
  }

  function renderPetSheet() {
    if (!Pets) return;
    var pet = Store.pet();
    var route = Pets.route(pet.activeId);
    if (!route) return;
    var stage = Pets.stageIndex(route, pet.xp);
    var done = pet.completed.indexOf(pet.activeId) >= 0 && pet.xp >= pet.max;

    var hero = byId('pet-sheet-hero');
    if (hero) {
      var next = Pets.nextAt(route, pet.xp);
      var nextName = Pets.stageName(pet.activeId, Math.min(route.stages.length - 1, stage + 1));
      var heroNext = done ? '🏆 도감 완성' : (next >= pet.max
        ? '다음은 도감 완성! ⭐ ' + Math.max(0, next - pet.xp) + '개'
        : '다음 진화까지 ⭐ ' + Math.max(0, next - pet.xp) + '개 · ' + nextName);
      hero.innerHTML =
        '<div class="pet-hero-figure">' + Pets.figure(pet.activeId, stage) + '</div>' +
        '<div class="pet-hero-info">' +
          '<p class="pet-hero-name">' + esc(Pets.stageName(pet.activeId, stage)) +
            ' <span class="pet-badge" data-stage="' + (stage + 1) + '">' + (done ? '완성 🏆' : (stage + 1) + '단계') + '</span></p>' +
          '<p class="pet-hero-line">' + esc(Pets.lineText(route)) + '</p>' +
          '<div class="pet-bar is-big"><i style="width:' + Math.round((pet.xp / pet.max) * 100) + '%"></i></div>' +
          '<p class="pet-hero-exp"><b>EXP ' + pet.xp + ' / ' + pet.max + '</b> · ' + heroNext + '</p>' +
        '</div>';
    }

    Array.prototype.forEach.call(document.querySelectorAll('#pet-tabs [data-tab]'), function (b) {
      b.setAttribute('aria-pressed', b.dataset.tab === petView ? 'true' : 'false');
    });

    var views = { evolve: 'pet-view-evolve', cheer: 'pet-view-cheer', dex: 'pet-view-dex' };
    Object.keys(views).forEach(function (k) {
      var box = byId(views[k]);
      if (box) box.hidden = (k !== petView);
    });

    /* ① 진화 미리보기 */
    var evolveBox = byId('pet-view-evolve');
    if (evolveBox) {
      var steps = Pets.thresholds(route);
      var slots = route.stages.map(function (st, i) {
        var need = i === 0 ? 0 : steps[i - 1];
        var isNow = i === stage;
        var reached = i <= stage;
        return (i ? '<span class="pet-arrow" aria-hidden="true">→</span>' : '') +
          '<div class="pet-slot' + (isNow ? ' is-now' : '') + (reached ? ' is-reached' : ' is-locked') + '">' +
            '<div class="pet-slot-figure">' + Pets.figure(pet.activeId, i) + '</div>' +
            '<p class="pet-slot-name">' + esc(st.name) + '</p>' +
            '<p class="pet-slot-need">' + (isNow ? '지금' : (i === 0 ? '시작' : 'EXP ' + need)) + '</p>' +
          '</div>';
      }).join('');
      var finalSlot = '<span class="pet-arrow" aria-hidden="true">→</span>' +
        '<div class="pet-slot is-final' + (done ? ' is-reached' : ' is-locked') + '">' +
          '<div class="pet-slot-crown" aria-hidden="true">🏆</div>' +
          '<p class="pet-slot-name">도감 완성</p>' +
          '<p class="pet-slot-need">EXP ' + pet.max + '</p>' +
        '</div>';
      evolveBox.innerHTML =
        '<p class="pet-view-title">진화 미리보기</p>' +
        '<div class="pet-evolve-row">' + slots + finalSlot + '</div>' +
        '<p class="pet-view-note">별을 1개 모을 때마다 EXP 가 1씩 올라요.<br>' +
          (done ? '이 라인은 도감에 등록됐어요! 아래에서 새 파트너를 골라 보세요.' : '50 EXP 를 채우면 도감 완성!') + '</p>' +
        (done ? '<button class="btn btn-mint btn-wide" type="button" data-action="pet-tab" data-tab="dex">새 파트너 고르기</button>' : '');
    }

    /* ② 응원하기 */
    var cheerBox = byId('pet-view-cheer');
    if (cheerBox) {
      cheerBox.innerHTML =
        '<p class="pet-view-title">' + esc(Pets.stageName(pet.activeId, stage)) + '와 놀아 주기</p>' +
        '<div class="pet-cheer-stage">' +
          '<div class="pet-hearts" id="pet-hearts" aria-hidden="true"></div>' +
          '<p class="pet-cheer-bubble" id="pet-cheer-bubble"></p>' +
          '<div class="pet-cheer-figure" id="pet-cheer-figure">' + Pets.figure(pet.activeId, stage) + '</div>' +
        '</div>' +
        '<div class="pet-cheer-btns">' +
          '<button class="pet-cheer-btn" type="button" data-action="pet-cheer" data-kind="pet"><span aria-hidden="true">🤚</span>쓰다듬기</button>' +
          '<button class="pet-cheer-btn" type="button" data-action="pet-cheer" data-kind="snack"><span aria-hidden="true">🍪</span>간식주기</button>' +
        '</div>' +
        '<p class="pet-view-note" id="pet-cheer-count"></p>';
    }

    /* ③ 전체 캐릭터 & 완성 도감 */
    var dexBox = byId('pet-view-dex');
    if (dexBox) {
      var all = Pets.routes();
      var doneCount = pet.completed.length;
      var badges = all.filter(function (r) { return pet.completed.indexOf(r.id) >= 0; });
      var badgeHtml = badges.length
        ? '<div class="pet-badge-row">' + badges.map(function (r) {
            return '<span class="pet-medal"><span class="pet-medal-fig">' + Pets.figure(r.id, r.stages.length - 1) + '</span>' +
              '<b>' + esc(r.name) + '</b><small>🏅 완성</small></span>';
          }).join('') + '</div>'
        : '<p class="pet-view-note">아직 완성한 캐릭터가 없어요. 별을 모아 첫 도감을 채워 보세요!</p>';

      var grid = all.map(function (r) {
        var xp = Math.max(0, Math.min(pet.max, Math.floor(Number(pet.progress[r.id]) || 0)));
        var isDone = pet.completed.indexOf(r.id) >= 0 && xp >= pet.max;
        var isNow = r.id === pet.activeId;
        var state = isNow ? '지금 파트너' : (isDone ? '완성 🏅' : (xp > 0 ? 'EXP ' + xp + '/' + pet.max : '새로 시작'));
        var stage = Pets.stageIndex(r, xp);
        return '<button class="pet-dex-card' + (isNow ? ' is-now' : '') + (isDone ? ' is-done' : '') + '" ' +
          'type="button" data-action="pet-pick" data-route="' + r.id + '" aria-label="' + esc(r.name) + ' 파트너로 고르기">' +
          '<span class="pet-dex-fig">' + Pets.figure(r.id, stage) + '</span>' +
          '<span class="pet-dex-name">' + esc(Pets.stageName(r.id, stage)) + '</span>' +
          '<span class="pet-dex-state">' + state + '</span>' +
        '</button>';
      }).join('');

      dexBox.innerHTML =
        '<p class="pet-view-title">🏅 완성 도감 <span>' + doneCount + ' / ' + all.length + '</span></p>' +
        badgeHtml +
        '<p class="pet-view-title">파트너 고르기</p>' +
        '<p class="pet-view-note">다른 캐릭터를 골라도 지금까지 키운 EXP 는 그대로 남아요. 완성한 캐릭터를 다시 고르면 0 EXP부터 다시 키울 수 있어요.</p>' +
        '<div class="pet-dex-grid">' + grid + '</div>';
    }

    if (petView === 'cheer') renderPetCheer();
  }

  function renderPetCheer() {
    var pet = Store.pet();
    var route = Pets.route(pet.activeId);
    if (!route) return;
    var stage = Pets.stageIndex(route, pet.xp);
    var bubble = byId('pet-cheer-bubble');
    if (bubble) {
      bubble.textContent = petCheerText || ('안녕! 나는 ' + Pets.stageName(pet.activeId, stage) + '야. 쓰다듬어 줄래? 🐣');
      bubble.classList.remove('is-pop');
      void bubble.offsetWidth;
      bubble.classList.add('is-pop');
    }
    var count = byId('pet-cheer-count');
    if (count) count.textContent = '지금까지 쓰다듬기 ' + pet.cheers.pet + '번 · 간식 ' + pet.cheers.snack + '번';
    var fig = byId('pet-cheer-figure');
    if (fig) {
      fig.classList.remove('is-cheering');
      void fig.offsetWidth;
      fig.classList.add('is-cheering');
    }
  }

  /** 쓰다듬기·간식주기 때 올라가는 하트/별 */
  function spawnCheerHearts(kind) {
    var box = byId('pet-hearts');
    if (!box) return;
    var icons = kind === 'snack' ? ['🍪', '✨', '🍖'] : ['💛', '✨', '💗'];
    for (var i = 0; i < 5; i++) {
      (function (n) {
        var s = document.createElement('span');
        s.className = 'pet-heart';
        s.textContent = icons[n % icons.length];
        s.style.left = (30 + Math.random() * 40) + '%';
        s.style.animationDelay = (n * 90) + 'ms';
        box.appendChild(s);
        setTimeout(function () { s.remove(); }, 1600);
      })(i);
    }
  }

  /* ---------------- 오늘 할 일 ---------------- */
  function taskRow(m, t) {
    var tag = '';
    if (t.repeat === 'daily') tag = '<span class="task-tag" data-repeat="daily">매일</span>';
    else if (t.repeat === 'weekday') tag = '<span class="task-tag" data-repeat="weekday">평일</span>';

    /* 아킬레스건 운동은 안 하면 다음 날 별이 깎이는 규칙이 있어요 */
    var rule = (t.penalty || 0) > 0
      ? ' <em class="task-rule">안 하면 다음 날 ⭐ -' + t.penalty + '개</em>'
      : '';

    return '<li class="task' + (t.done ? ' is-done' : '') + '" data-icon="' + taskIcon(t) + '">' +
      '<button class="task-check" data-action="toggle-task" data-member="' + m.id + '" data-task="' + t.id + '" ' +
        'role="checkbox" aria-checked="' + (t.done ? 'true' : 'false') + '" aria-label="' + esc(t.text) + '">✓</button>' +
      '<span class="task-ic" aria-hidden="true">' + ric(taskIcon(t)) + '</span>' +
      '<span class="task-text">' + esc(t.text) + rule + '</span>' + tag +
      '<span class="task-actions">' +
        (t.group === 'read'
          ? '<button class="mini-btn" data-action="add-book" aria-label="오늘 읽은 책 기록하기" title="독서 기록 남기기">📚</button>'
          : '') +
        '<button class="mini-btn" data-action="edit-task" data-member="' + m.id + '" data-task="' + t.id + '" aria-label="' + esc(t.text) + ' 고치기">✏️</button>' +
        '<button class="mini-btn del" data-action="delete-task" data-member="' + m.id + '" data-task="' + t.id + '" aria-label="' + esc(t.text) + ' 지우기">✕</button>' +
      '</span>' +
    '</li>';
  }

  function renderTodos() {
    var today = Store.todayISO();
    byId('todo-list').innerHTML = state.members.map(function (m) {
      var tasks = Store.tasks(m.id, today);
      var done = tasks.filter(function (t) { return t.done; }).length;
      var rows = tasks.length
        ? tasks.map(function (t) { return taskRow(m, t); }).join('')
        : '<li class="task-empty">아직 할 일이 없어요. 아래에서 추가해 보세요</li>';

      return '<div class="todo-card" data-tint="' + (TINTS[m.id] || '') + '">' +
        '<div class="todo-head">' +
          '<span class="todo-avatar">' + Chars.svg(m.char) + '</span>' +
          '<div><p class="todo-name">' + esc(m.name) + '</p>' +
          '<p class="todo-progress">' + done + '/' + tasks.length + '개 완료</p></div>' +
        '</div>' +
        '<ul class="task-list">' + rows + '</ul>' +
        '<button class="task-add" data-action="add-task" data-member="' + m.id + '">+ ' + esc(m.name) + ' 할 일 추가</button>' +
      '</div>';
    }).join('');

    byId('todo-sub').textContent = '오늘 할 일을 하나씩 체크해요';
    renderTaskArchiveBtn();
  }

  /* ---------------- 📋 지난 할 일 (날짜별 체크 기록 · 보기 전용) ---------------- */
  function taskArchiveKids() {
    var all = (state && state.members) || [];
    var kids = all.filter(function (m) { return m && m.role === 'kid'; });
    return kids.length ? kids : all.slice(0, 1);
  }

  /** 날짜별 → { date, members: [{ member, day }] } 최신순 */
  function taskArchiveDays() {
    var byDate = {};
    var order = [];
    taskArchiveKids().forEach(function (m) {
      var list = Store.taskHistory ? Store.taskHistory(m.id) : [];
      list.forEach(function (d) {
        if (!byDate[d.date]) { byDate[d.date] = []; order.push(d.date); }
        byDate[d.date].push({ member: m, day: d });
      });
    });
    order.sort();
    order.reverse();
    return order.map(function (date) { return { date: date, members: byDate[date] }; });
  }

  function renderTaskArchiveBtn() {
    var btn = byId('btn-task-archive');
    if (!btn) return;
    var today = Store.todayISO();
    var past = taskArchiveDays().filter(function (d) { return d.date !== today; }).length;
    btn.hidden = past <= 0;
    btn.textContent = '📋 지난 할 일 보기 · ' + past + '일';
  }

  function taskArchiveRow(t) {
    return '<li class="archive-task' + (t.done ? ' is-done' : '') + '">' +
      '<span class="archive-task-mark" aria-hidden="true">' + (t.done ? '✅' : '⬜') + '</span>' +
      '<span class="archive-task-text">' + esc(t.text) + '</span>' +
      '<span class="archive-task-state">' + (t.done ? '완료' : '안 함') + '</span>' +
    '</li>';
  }

  function renderTaskArchive() {
    var box = byId('task-archive-list');
    if (!box) return;
    var days = taskArchiveDays();
    var today = Store.todayISO();
    var count = byId('task-archive-count');
    if (count) count.textContent = days.length ? '기록이 있는 날 ' + days.length + '일' : '아직 지난 기록이 없어요';

    if (!days.length) {
      box.innerHTML = '<div class="archive-empty">' +
        '<span class="archive-empty-emoji" aria-hidden="true">📋</span>' +
        '<p class="archive-empty-text">아직 지난 할 일 기록이 없어요.<br />오늘 할 일을 체크하면 여기에 쌓여요.</p>' +
        '</div>';
      return;
    }

    var shown = days.slice(0, taskArchiveLimit);
    var hidden = days.length - shown.length;

    function summaryOf(d) {
      if (!d.total) return '<span class="archive-task-count is-empty">기록 없음</span>';
      var allDone = d.done === d.total;
      return '<span class="archive-task-count' + (allDone ? ' is-all' : '') + '">' +
        (allDone ? '모두 완료 🎉' : d.done + '/' + d.total + ' 완료') + '</span>';
    }

    box.innerHTML = shown.map(function (entry) {
      var single = entry.members.length === 1;
      var rows = entry.members.map(function (x) {
        var d = x.day;
        if (!d.total) {
          /* 남겨진 할 일이 없는 날 — 여러 아이면 이름 옆에 '기록 없음' 만 */
          return single ? ''
            : '<div class="archive-task-member"><div class="archive-task-sum">' +
                '<span class="archive-task-name">' + esc(x.member.name) + '</span>' + summaryOf(d) +
              '</div></div>';
        }
        var head = single ? ''
          : '<div class="archive-task-sum">' +
              '<span class="archive-task-name">' + esc(x.member.name) + '</span>' + summaryOf(d) +
            '</div>';
        return '<div class="archive-task-member">' + head +
          '<ul class="archive-task-list">' + d.tasks.map(taskArchiveRow).join('') + '</ul></div>';
      }).join('');

      return '<section class="archive-day">' +
        '<h3 class="archive-day-title"><span>' + esc(archiveDayLabel(entry.date)) + '</span>' +
          (entry.date === today ? '<span class="archive-today">오늘</span>' : '') +
          (single ? summaryOf(entry.members[0].day) : '') +
        '</h3>' +
        rows +
      '</section>';
    }).join('') +
    (hidden > 0
      ? '<button class="archive-more" type="button" data-action="task-archive-more">지난 기록 더 보기 · ' + hidden + '일 더</button>'
      : '');
  }

  /* ---------------- 찌니 보상 트래커 ---------------- */
  function rewardKid() {
    var found = null;
    state.members.forEach(function (m) { if (m.id === 'jjini') found = m; });
    return found || state.members[0];
  }

  function renderRewards() {
    var kid = rewardKid();
    if (!kid) return;
    byId('reward-name').textContent = kid.name;

    var today = Store.todayISO();
    var todayDow = Store.parseDate(today).getDay();
    byId('reward-today').textContent = DAYS[todayDow] + '요일';

    var prog = Store.rewardProgress(kid.id, today);
    var bookCount = Books && Books.countOn ? Books.countOn(today) : 0;
    var bookBonus = bookCount > 0;
    var baseOn = !!prog.jaeneung.all;
    var codingMin = (baseOn ? 30 : 0) + (bookBonus ? 10 : 0);

    function pips(g) {
      return g.total
        ? '<span class="reward-pips">' + g.items.map(function (t) {
            return '<i class="' + (t.done ? 'on' : '') + '"></i>';
          }).join('') + '</span>'
        : '';
    }

    /* 1) 영상 30분 — 평일 문제집 */
    var wb = prog.workbook;
    var videoState;
    var videoCond;
    if (wb.total === 0) {
      videoState = '쉬는 날';
      videoCond = '오늘은 문제집 없는 날이에요';
    } else if (wb.all) {
      videoState = '해금! 🎉';
      videoCond = '문제집 ' + wb.total + '개 모두 완료!';
    } else {
      videoState = '잠금';
      videoCond = '문제집 ' + wb.done + '/' + wb.total + ' 완료';
    }

    var videoRow = '<div class="reward-row' + (wb.all ? ' is-unlocked' : '') + '" data-reward="video">' +
      '<span class="reward-icon">' + ric('video') + '</span>' +
      '<div class="reward-info">' +
        '<p class="reward-name">영상 30분 보기</p>' +
        '<p class="reward-cond">' + videoCond + pips(wb) + '</p>' +
      '</div>' +
      '<span class="reward-state">' + videoState + '</span>' +
    '</div>';

    /* 2) 노트북(엔트리코딩) — 재능 30분 + 오늘 독서 +10분 */
    var j = prog.jaeneung;
    var codingCond = j.total === 0
      ? '오늘은 재능학습지 없는 날'
      : '재능학습지 ' + j.done + '/' + j.total + ' 완료';
    var codingState;
    var codingStateCls = '';
    if (codingMin >= 40) {
      codingState = '40분 해금 🎉';
    } else if (codingMin === 30) {
      codingState = '30분 해금!';
    } else if (codingMin === 10) {
      codingState = '책 10분 🎁';
      codingStateCls = ' is-bonus';
    } else {
      codingState = '잠금';
    }

    var codingRow = '<div class="reward-row' + (codingMin > 0 ? ' is-unlocked' : '') + '" data-reward="coding">' +
      '<span class="reward-icon">' + ric('coding') + '</span>' +
      '<div class="reward-info">' +
        '<p class="reward-name">노트북(엔트리코딩)</p>' +
        '<p class="reward-cond">' + codingCond + pips(j) + '</p>' +
        '<p class="reward-math">' +
          '<span class="reward-term' + (baseOn ? ' is-on' : '') + '">재능 30분</span>' +
          '<span class="reward-op">+</span>' +
          '<span class="reward-term reward-term-book' + (bookBonus ? ' is-on' : '') + '">책 10분</span>' +
          '<span class="reward-op">=</span>' +
          '<b class="reward-total' + (codingMin > 0 ? ' is-on' : '') + '">' + (codingMin > 0 ? codingMin + '분' : '아직 0분') + '</b>' +
        '</p>' +
      '</div>' +
      '<span class="reward-state' + codingStateCls + '">' + codingState + '</span>' +
    '</div>';

    /* 3) 냥코 20분 — 오늘 독서 기록을 남기면 함께 해금 */
    var catRow = '<div class="reward-row reward-row-cat' + (bookBonus ? ' is-unlocked' : '') + '" data-reward="cat">' +
      '<span class="reward-icon">' + ric('cat') + '</span>' +
      '<div class="reward-info">' +
        '<p class="reward-name">🐱 냥코 20분 하기</p>' +
        '<p class="reward-cond">' +
          (bookBonus ? '오늘 책 ' + bookCount + '권 기록 완료! 🎉' : '오늘 독서 기록 남기면 해금!') +
        '</p>' +
      '</div>' +
      '<span class="reward-state' + (bookBonus ? ' is-cat' : '') + '">' +
        (bookBonus ? '20분 해금 🎉' : '잠금') +
      '</span>' +
    '</div>';

    byId('reward-list').innerHTML = videoRow + codingRow + catRow;

    var noteEl = byId('reward-book-note');
    if (noteEl) {
      noteEl.className = 'reward-book-note' + (bookBonus ? ' is-on' : '');
      noteEl.textContent = bookBonus
        ? '📚 오늘 책 ' + bookCount + '권 기록! 엔트리코딩 +10분 · 냥코 20분이 열렸어요'
        : '📚 오늘 책을 기록하면 엔트리코딩 +10분 · 냥코 20분!';
    }

    /* ⭐ 별 200개 → 🎮 닌텐도 게임 1개 — 모은 별로만 받을 수 있어요 (임의로 더하고 줄이는 버튼은 없어요) */
    var stars = kid.stars || 0;
    var starGoal = 200;
    var starPct = Math.min(100, Math.round((stars / starGoal) * 100));
    var starReady = stars >= starGoal;
    var claimed = (Store.claims ? Store.claims(kid.id) : []).filter(function (c) {
      return c && c.label === STAR_REWARD_LABEL;
    }).length;
    var starBox = byId('reward-stars');
    if (starBox) {
      starBox.className = 'reward-goal' + (starReady ? ' is-ready' : '');
      starBox.innerHTML =
        '<div class="goal-head">' +
          '<span class="goal-title"><span class="goal-emoji" aria-hidden="true">🎮</span> 닌텐도 게임 1개</span>' +
          '<b class="goal-count">' + stars + ' / ' + starGoal + '개</b>' +
        '</div>' +
        '<div class="reward-bar"><i style="width:' + starPct + '%"></i></div>' +
        '<p class="goal-cond">' +
          (starReady
            ? '⭐ 별 ' + starGoal + '개를 모았어요! 받으면 별 ' + starGoal + '개를 사용해요'
            : '⭐ 별 ' + starGoal + '개를 모으면 🎮 닌텐도 게임 1개! ' + (starGoal - stars) + '개 남았어요') +
        '</p>' +
        (starReady
          ? '<button class="btn btn-mint btn-wide goal-claim" data-action="claim-nintendo" id="btn-claim-nintendo">' +
            '🎮 닌텐도 게임 받기 (별 ' + starGoal + '개 사용)</button>'
          : '') +
        (claimed ? '<p class="goal-claimed">지금까지 ' + claimed + '번 받았어요</p>' : '');
    }

    var wk = Store.weekWorkbookDays(kid.id, today);
    var dots = wk.days.map(function (day, i) {
      return '<div class="week-dot' + (day.complete ? ' on' : '') + (day.date === today ? ' today' : '') + '">' +
        '<span></span><em>' + DAYS[i + 1] + '</em></div>';
    }).join('');
    var pct = Math.round((wk.count / wk.total) * 100);

    var week = byId('reward-week');
    week.className = 'reward-week' + (wk.full ? ' is-full' : '');
    week.innerHTML =
      '<div class="reward-week-head"><span class="rw-head">' +
        '<span class="rw-ic" aria-hidden="true">' + ric('nintendo') + '</span>' +
        '<span>주5일 문제집 완주</span>' +
      '</span><b>' + wk.count + '/' + wk.total + '일</b></div>' +
      '<div class="week-dots">' + dots + '</div>' +
      '<div class="reward-bar"><i style="width:' + pct + '%"></i></div>' +
      '<div class="reward-week-foot">' +
        '<span>이번 주말 닌텐도 <b>토·일 각 ' + (wk.full ? '4시간 30분' : '4시간') + '</b></span>' +
        '<span>' + (wk.full ? '+30분 받았어요 🎮' : '5일 완주하면 +30분') + '</span>' +
      '</div>';

    byId('reward-note').textContent = wk.full
      ? '5일 완주 성공! 이번 주말은 닌텐도 4시간 30분이에요 🎮'
      : '평일 문제집 5일 완주 → 주말 닌텐도 +30분 (기본 4시간 → 4시간 30분)';
  }

  /* ---------------- 도장판 ---------------- */
  function kids() {
    return state.members.filter(function (m) { return m.role === 'kid'; });
  }

  function renderStamps() {
    var kidList = kids();
    if (!kidList.length) return;
    if (!kidList.some(function (k) { return k.id === stampKid; })) stampKid = kidList[0].id;

    var kid = Store.member(stampKid) || kidList[0];
    byId('stamp-tabs').setAttribute('role', 'tablist');
    byId('stamp-tabs').hidden = kidList.length < 2; // 혼자면 탭 없이 바로 보여요
    byId('stamp-tabs').innerHTML = kidList.map(function (k) {
      var active = k.id === stampKid;
      return '<button class="stamp-tab' + (active ? ' is-active' : '') + '" data-action="stamp-kid" data-kid="' + k.id + '" ' +
        'role="tab" aria-selected="' + (active ? 'true' : 'false') + '">' +
        '<span class="tab-avatar">' + Chars.svg(k.char) + '</span>' + esc(k.name) + '</button>';
    }).join('');

    byId('stamp-title').textContent = kid.name;
    byId('stamp-desc').textContent = kid.name + '가 그날 공부나 루틴을 하나라도 마치면 도장이 찍혀요';

    var today = Store.todayISO();
    var monday = Store.startOfWeek(today);
    var html = '';
    for (var i = 0; i < 7; i++) {
      var d = Store.addDays(monday, i);
      var dow = Store.parseDate(d).getDay();
      var stamped = Store.hasStamp(kid.id, d);
      var cls = 'stamp-circle' + (stamped ? ' is-stamped' : '') + (d === today ? ' is-today' : '');
      var inner = stamped
        ? '<span class="stamp-char">' + Chars.svg(kid.char) + '</span>'
        : '<span class="stamp-empty-dot"></span>';
      html += '<div class="stamp-day' + (d === today ? ' is-today' : '') + '">' +
        '<span class="stamp-day-label">' + DAYS[dow] + '</span>' +
        '<button class="' + cls + '" data-action="stamp-day" data-date="' + d + '" ' +
          'aria-label="' + (d.slice(5).replace('-', '월 ')) + '일 도장 ' + (stamped ? '지우기' : '찍기') + '">' +
          inner + '</button></div>';
    }
    byId('stamp-week').innerHTML = html;

    byId('stamp-streak').textContent = '🔥 ' + Store.streak(kid.id, today) + '일 연속';

    var now = Store.now();
    var monthCount = Store.monthStampCount(kid.id, now.getFullYear(), now.getMonth());
    var todayNote = Store.hasStamp(kid.id, today)
      ? '오늘 찍음'
      : (Store.isWeekday(today) ? '오늘 아직' : '오늘은 주말');
    byId('stamp-summary').textContent = '이번 달 도장 ' + monthCount + '개 · ' + todayNote;

    /* 💮 한 달 도장을 가득 채우면 📚 책 1권 */
    var monthDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    var monthPct = Math.min(100, Math.round((monthCount / monthDays) * 100));
    var monthFull = monthCount >= monthDays;
    var monthGoal = byId('stamp-goal');
    if (monthGoal) {
      monthGoal.className = 'stamp-goal' + (monthFull ? ' is-full' : '');
      monthGoal.innerHTML =
        '<div class="goal-head">' +
          '<span class="goal-title"><span class="goal-emoji" aria-hidden="true">📚</span> 한 달 도장 채우면 책 1권</span>' +
          '<b class="goal-count">' + monthCount + ' / ' + monthDays + '일</b>' +
        '</div>' +
        '<div class="reward-bar"><i style="width:' + monthPct + '%"></i></div>' +
        '<p class="goal-cond">' +
          (monthFull
            ? '💮 한 달 가득 채웠어요! 📚 책 1권 받을 수 있어요 🎉'
            : '💮 ' + (now.getMonth() + 1) + '월 도장을 다 채우면 📚 책 1권! ' + (monthDays - monthCount) + '일 남았어요') +
        '</p>';
    }
  }

  /* ---------------- 등교·학원 준비 ---------------- */
  function prepBlockState(name) {
    return name ? ' data-state="' + name + '"' : '';
  }

  function prepCheckButton(opts) {
    var icon = (Chars && Chars.iconOf) ? Chars.iconOf(opts.emoji) : '';
    return '<button class="prep-check' + (opts.checked ? ' is-on' : '') + '" type="button" ' +
      'data-action="' + opts.action + '" data-item="' + opts.id + '"' +
      (opts.start ? ' data-start="' + opts.start + '"' : '') +
      ' aria-pressed="' + (opts.checked ? 'true' : 'false') + '">' +
      '<span class="prep-box" aria-hidden="true">✓</span>' +
      (icon ? '<span class="prep-ic" aria-hidden="true">' + icon + '</span>' : '') +
      '<span class="prep-check-label">' + esc(opts.label) + '</span>' +
    '</button>';
  }

  function renderPrep() {
    if (!state || !Prep) return;
    var dateISO = Store.todayISO();
    var d = Store.parseDate(dateISO);
    var dow = d.getDay();
    byId('prep-day').textContent = DAYS[dow] + '요일';

    var kid = Sched.kids.jjini;
    var day = kid && kid.days[dow];
    var now = nowMinutes();
    var schoolHtml = '';
    var academyHtml = '';
    var freeHtml = '';

    if (!day) {
      byId('prep-sub').textContent = '주말은 등교·학원 준비가 없어요';
      freeHtml +=
        '<div class="prep-free">' +
          '<div class="prep-free-emoji">🌈</div>' +
          '<p class="prep-free-title">주말엔 등교·학원 준비가 없어요</p>' +
          '<p class="prep-free-sub">내일 준비물은 주간 시간표를 보고 미리 챙겨 둬요</p>' +
        '</div>';
    } else {
      var holiday = (Sched.schoolHoliday && Sched.schoolHoliday(dateISO)) || null;
      byId('prep-sub').textContent = holiday ? '오늘은 ' + holiday + '이에요' : '오늘 준비물과 취침 시간을 확인해요';

      if (holiday) {
        /* 공휴일·휴업일에는 등교 준비 대신 휴업 안내만 보여 줍니다 */
        schoolHtml += '<div class="prep-block prep-block-school is-holiday">' +
          '<div class="prep-head">' +
            '<span class="prep-title"><span class="prep-title-ic" aria-hidden="true">' + ric('school') + '</span>등교 준비</span>' +
            '<span class="prep-left">휴업</span>' +
          '</div>' +
          '<p class="prep-holiday"><span aria-hidden="true">🎄</span> ' + esc(holiday) + ' · 학교 휴업이에요</p>' +
          '<p class="prep-note">오늘은 등교 준비가 없어요</p>' +
        '</div>';
      } else {
      var schoolDep = Prep.minutesOf(Prep.SCHOOL_DEPART);
      var sState = Prep.status(schoolDep, null, now);
      var items = Prep.schoolList(dateISO);
      var baseItems = items.filter(function (it) { return it.group !== 'school'; });
      var schoolItems = items.filter(function (it) { return it.group === 'school'; });
      var doneCount = items.filter(function (it) { return it.checked; }).length;
      var allDone = doneCount === items.length;

      schoolHtml += '<div class="prep-block prep-block-school" data-prep-dep="' + schoolDep + '"' +
          prepBlockState(sState.state) + '>' +
        '<div class="prep-head">' +
          '<span class="prep-title"><span class="prep-title-ic" aria-hidden="true">' + ric('school') + '</span>등교 준비</span>' +
          '<span class="prep-left" data-prep-left>' + esc(sState.text) + '</span>' +
        '</div>' +
        '<div class="prep-depart-row">' +
          '<span class="prep-depart">' + Prep.SCHOOL_DEPART + '</span>' +
          '<span class="prep-depart-label">출발</span>' +
          '<span class="prep-check-count' + (allDone ? ' is-done' : '') + '">' + doneCount + '/' + items.length + '</span>' +
        '</div>' +
        '<div class="prep-checks">' + baseItems.map(function (it) {
          return prepCheckButton({
            action: 'prep-school-toggle',
            id: it.id,
            label: it.label,
            emoji: it.emoji,
            checked: it.checked
          });
        }).join('') + '</div>' +
        (schoolItems.length
          ? '<p class="prep-group-label"><span aria-hidden="true">🏫</span> 오늘 학교 준비물</p>' +
            '<div class="prep-checks prep-checks-school">' + schoolItems.map(function (it) {
              return prepCheckButton({
                action: 'prep-school-toggle',
                id: it.id,
                label: it.label,
                emoji: it.emoji,
                checked: it.checked
              });
            }).join('') + '</div>'
          : '') +
        '<p class="prep-note' + (allDone ? ' is-done' : '') + '">' +
          (allDone ? '다 챙겼어요! 등교 준비 완료 🎉'
            : (schoolItems.length ? '학교 준비물까지 하나씩 체크해요' : '안경·외투·핸드폰을 하나씩 체크해요')) +
        '</p>' +
      '</div>';
      }

      var list = Prep.academyList(dateISO, day.items);
      academyHtml += '<div class="prep-block prep-block-academy">' +
        '<div class="prep-head">' +
          '<span class="prep-title"><span class="prep-title-ic" aria-hidden="true">' + ric('academy') + '</span>학원 준비</span>' +
          '<span class="prep-count-sub">' + (list.length ? '수업 ' + list.length + '개 · 10분 전 출발' : '오늘은 없음') + '</span>' +
        '</div>';

      if (!list.length) {
        academyHtml += '<p class="prep-empty">오늘은 학원 일정이 없어요 😌</p>';
      } else {
        academyHtml += list.map(function (it) {
          var st = Prep.status(it.departMin, it.endMin, now);
          return '<div class="prep-academy-row" data-prep-dep="' + it.departMin + '" data-prep-end="' + it.endMin + '"' +
              prepBlockState(st.state) + '>' +
            '<div class="prep-head">' +
              '<span class="chip-subject tone-' + tone(it.name) + '">' + esc(it.name) + ' <b>' + it.start + '~' + it.end + '</b></span>' +
              '<span class="prep-left" data-prep-left>' + esc(st.text) + '</span>' +
            '</div>' +
            '<div class="prep-depart-row">' +
              '<span class="prep-depart">' + it.depart + '</span>' +
              '<span class="prep-depart-label">출발</span>' +
            '</div>' +
            '<div class="prep-checks">' + prepCheckButton({
              action: 'prep-academy-toggle',
              id: it.check.id,
              start: it.start,
              label: it.check.label,
              emoji: it.check.emoji,
              checked: it.check.checked
            }) + '</div>' +
          '</div>';
        }).join('');
      }

      academyHtml += '</div>';
    }

    /* 등교·학원 준비를 왼쪽, 학원 준비를 오른쪽 열에 놓고
       취침 준비는 왼쪽 열에서 등교 준비 아래에 붙입니다. */
    var bedHtml = bedBlockHtml(dateISO, now);
    var html = day
      ? '<div class="prep-col">' + schoolHtml + bedHtml + '</div>' +
        '<div class="prep-col">' + academyHtml + '</div>'
      : '<div class="prep-col prep-col-wide">' + freeHtml + bedHtml + '</div>';
    byId('prep-body').innerHTML = html;
  }

  /* ---------------- 취침 준비 ---------------- */
  function bedRowHtml(it, now) {
    var icon = (Chars && Chars.iconOf) ? Chars.iconOf(it.emoji) : '';
    var st = Prep.bedStatus(it.atMin, now);
    return '<div class="bed-row' + (it.checked ? ' is-on' : '') + '" data-bed-at="' + it.atMin + '"' +
        ' data-state="' + (it.checked ? 'done' : st.state) + '">' +
      (icon ? '<span class="bed-ic" aria-hidden="true">' + icon + '</span>' : '') +
      '<div class="bed-main">' +
        '<span class="bed-time">' + it.at + '</span>' +
        '<span class="bed-name">' + esc(it.label) + '</span>' +
      '</div>' +
      '<span class="bed-left" data-bed-left>' + esc(it.checked ? '완료 ✓' : st.text) + '</span>' +
      '<button class="bed-check" type="button" data-action="prep-bed-toggle" data-item="' + it.id + '" ' +
        'aria-pressed="' + (it.checked ? 'true' : 'false') + '" ' +
        'aria-label="' + esc(it.label) + (it.checked ? ' 체크 풀기' : ' 체크하기') + '">' +
        '<span aria-hidden="true">✓</span>' +
      '</button>' +
    '</div>';
  }

  function bedBlockHtml(dateISO, now) {
    var plan = Prep.bedPlan(dateISO);
    var head = '<div class="prep-head">' +
      '<span class="prep-title"><span class="prep-title-ic" aria-hidden="true">' + ric('bed') + '</span>취침 준비</span>' +
      '<span class="prep-count-sub">' + (plan ? plan.tag : '주말은 정해진 시간 없음') + '</span>' +
    '</div>';

    if (!plan) {
      return '<div class="prep-block prep-block-bed prep-block-bed-rest">' + head +
        '<p class="prep-empty">주말엔 정해진 취침 시간이 없어요 😴 평일 시간은 이래요</p>' +
        '<div class="bed-ref">' + Prep.BED_REF.map(function (r) {
          return '<div class="bed-ref-row"><b>' + r.label + '</b>' +
            '<span>🚿 ' + r.shower + '</span>' +
            '<span>😴 ' + r.sleep + '</span></div>';
        }).join('') + '</div>' +
      '</div>';
    }

    var list = Prep.bedList(dateISO);
    var doneCount = list.filter(function (it) { return it.checked; }).length;
    var allDone = doneCount > 0 && doneCount === list.length;

    return '<div class="prep-block prep-block-bed">' + head +
      '<div class="bed-rows">' + list.map(function (it) { return bedRowHtml(it, now); }).join('') + '</div>' +
      '<p class="prep-note' + (allDone ? ' is-done' : '') + '">' +
        (allDone ? '취침 준비 끝! 잘 자요 🌙' : '샤워하고 이를 닦은 뒤 눕기까지 하나씩 체크해요') +
      '</p>' +
    '</div>';
  }

  function refreshPrepTimers() {
    if (!Prep) return;
    var now = nowMinutes();
    var nodes = document.querySelectorAll('[data-prep-dep]');
    Array.prototype.forEach.call(nodes, function (node) {
      var dep = Number(node.getAttribute('data-prep-dep'));
      var endAttr = node.getAttribute('data-prep-end');
      var st = Prep.status(dep, endAttr ? Number(endAttr) : null, now);
      node.setAttribute('data-state', st.state);
      var label = node.querySelector('[data-prep-left]');
      if (label) label.textContent = st.text;
    });

    /* 취침 준비 남은 시간 */
    var beds = document.querySelectorAll('[data-bed-at]');
    Array.prototype.forEach.call(beds, function (node) {
      var at = Number(node.getAttribute('data-bed-at'));
      var on = node.classList.contains('is-on');
      var st2 = Prep.bedStatus(at, now);
      node.setAttribute('data-state', on ? 'done' : st2.state);
      var label2 = node.querySelector('[data-bed-left]');
      if (label2) label2.textContent = on ? '완료 ✓' : st2.text;
    });
  }

  /* ---------------- 엄마 일정 ---------------- */
  /* 강의·수업 성격의 낱말 — 제목이나 메모에 있으면 🎤로 보여 줍니다 */
  var LECTURE_WORDS = /(디지털안전지도사|지도사|강의|특강|교육|강사|수업|비대면|초등|중등|고등|학교|초\s|초$|중\s|중$|고\s|고$)/;
  function looksLikeLecture(title, note) {
    return LECTURE_WORDS.test(String(title || '') + ' ' + String(note || ''));
  }
  /* 저장된 표시(lecture)가 있으면 그걸 따르고, 없으면 낱말로 알아봅니다 */
  function isLecture(it) {
    if (!it) return false;
    if (typeof it.lecture === 'boolean') return it.lecture;
    return looksLikeLecture(it.title, it.note);
  }
  function lectureIcon(it) {
    return isLecture(it) ? '🎤' : '📅';
  }

  function lectureRow(it, withDate, noActions) {
    return '<div class="lecture-row">' +
      '<div class="lecture-top">' +
        '<span class="lecture-ic' + (isLecture(it) ? ' is-lecture' : '') + '" aria-hidden="true">' + lectureIcon(it) + '</span>' +
        '<span class="lecture-time' + (it.time ? '' : ' is-empty') + '">' +
          (it.time ? esc(it.time) : '시간 미정') + '</span>' +
        '<span class="lecture-title">' + esc(it.title) + '</span>' +
      '</div>' +
      '<div class="lecture-meta">' +
        (withDate ? '<span class="lecture-date">' + esc(shortDate(it.date)) + '</span>' : '') +
        (it.note ? '<span class="lecture-note">' + esc(it.note) + '</span>' : '') +
        (noActions ? '' :
          '<span class="lecture-actions">' +
            '<button class="mini-btn" data-action="edit-lecture" data-id="' + it.id + '" ' +
              'aria-label="' + esc(it.title) + ' 고치기">✏️</button>' +
            '<button class="mini-btn del" data-action="delete-lecture" data-id="' + it.id + '" ' +
              'aria-label="' + esc(it.title) + ' 지우기">✕</button>' +
          '</span>') +
      '</div>' +
    '</div>';
  }

  function renderLectures() {
    if (!Lectures) return;
    var today = Store.todayISO();
    var all = Lectures.list();
    var monday = Store.startOfWeek(today);
    var sunday = Store.addDays(monday, 6);
    /* 다가오는 일정은 다음 주 일요일까지만 보여 줍니다(그 뒤 일정은 저장만 하고 화면에는 안 냅니다) */
    var nextSunday = Store.addDays(monday, 13);
    var todayList = all.filter(function (it) { return it.date === today; });
    var weekList = all.filter(function (it) { return it.date > today && it.date <= sunday; });
    var upcomingAll = all.filter(function (it) { return it.date > sunday && it.date <= nextSunday; });
    var upcoming = lectureExpanded ? upcomingAll : upcomingAll.slice(0, 6);

    /* 오늘 탭 — 오늘 날짜의 일정만 짧게 */
    byId('lecture-mini-sub').textContent = todayList.length
      ? '오늘 ' + todayList.length + '개 일정이 있어요'
      : '오늘은 일정이 없어요';
    byId('lecture-mini').innerHTML = todayList.length
      ? '<div class="lecture-list">' + todayList.map(function (it) { return lectureRow(it, false, true); }).join('') + '</div>'
      : '<p class="lecture-mini-empty">오늘은 일정이 없어요 ☕</p>';

    /* 일정 탭 — 이번 주 + 다가오는 일정 */
    byId('lecture-sub').textContent = (weekList.length + upcomingAll.length)
      ? '이번 주 ' + weekList.length + '개 · 다가오는 일정 ' + upcomingAll.length + '개'
      : '이번 주와 다가오는 일정을 모아 봐요';

    var html = '<div class="lecture-head">' +
        '<span class="lecture-head-title">오늘 · ' + esc(shortDate(today)) + '</span>' +
        '<span class="pill pill-soft">' + (todayList.length ? todayList.length + '개' : '없음') + '</span>' +
      '</div>';
    html += todayList.length
      ? '<div class="lecture-list">' + todayList.map(function (it) { return lectureRow(it, false); }).join('') + '</div>'
      : '<p class="lecture-empty">오늘은 일정이 없어요 ☕</p>';
    byId('lecture-today').innerHTML = html;

    var wk = '<div class="lecture-head">' +
        '<span class="lecture-head-title">이번 주 · ' + esc(shortDate(monday, false)) + '~' + esc(shortDate(sunday, false)) + '</span>' +
        '<span class="pill pill-soft">' + (weekList.length ? weekList.length + '개' : '없음') + '</span>' +
      '</div>';
    wk += weekList.length
      ? '<div class="lecture-list">' + weekList.map(function (it) { return lectureRow(it, true); }).join('') + '</div>'
      : '<p class="lecture-empty">이번 주에는 남은 일정이 없어요</p>';
    byId('lecture-week').innerHTML = wk;

    var up = '<div class="lecture-head">' +
        '<span class="lecture-head-title">다가오는 일정 · 다음 주까지</span>' +
        (upcomingAll.length > 6
          ? '<button class="lecture-more" type="button" data-action="toggle-lecture-more">' +
              (lectureExpanded ? '접기 ▴' : '외 ' + (upcomingAll.length - upcoming.length) + '개 더 보기 ▾') +
            '</button>'
          : '') +
      '</div>';
    up += upcoming.length
      ? '<div class="lecture-list">' + upcoming.map(function (it) { return lectureRow(it, true); }).join('') + '</div>'
      : '<p class="lecture-empty">다가오는 일정은 아직 없어요</p>';
    byId('lecture-upcoming').innerHTML = up;
  }

  /* ---------------- 독서 기록 ---------------- */
  /* 책 한 권 카드 — 오늘 목록과 누적 보기에서 같이 씁니다. arch=1 이면 누적 보기에서 연 것 */
  function bookRow(b, arch) {
    return '<article class="book-row">' +
      '<div class="book-top">' +
        '<span class="book-emoji" aria-hidden="true">' + ric('book') + '</span>' +
        '<div class="book-info">' +
          '<p class="book-title">' + esc(b.title) + '</p>' +
          '<p class="book-date">' + esc(shortDate(b.date, false)) + '</p>' +
        '</div>' +
        '<span class="book-actions">' +
          '<button class="mini-btn" data-action="edit-book" data-id="' + b.id + '"' + (arch ? ' data-arch="1"' : '') + ' ' +
            'aria-label="' + esc(b.title) + ' 고치기">✏️</button>' +
          '<button class="mini-btn del" data-action="delete-book" data-id="' + b.id + '" ' +
            'aria-label="' + esc(b.title) + ' 지우기">✕</button>' +
        '</span>' +
      '</div>' +
      (b.review ? '<p class="book-review">' + esc(b.review) + '</p>' : '') +
    '</article>';
  }

  function todayBooks() {
    if (!Books) return [];
    var today = Store.todayISO();
    return Books.list().filter(function (b) { return String(b.date || '').slice(0, 10) === today; });
  }

  function renderBooks() {
    if (!Books) return;
    var today = Store.todayISO();
    var list = Books.list();
    var todayList = list.filter(function (b) { return String(b.date || '').slice(0, 10) === today; });
    var todayCount = todayList.length;
    byId('book-sub').textContent = list.length
      ? '오늘 ' + todayCount + '권 · 지금까지 ' + list.length + '권'
      : '읽은 책과 짧은 감상평을 남겨요';

    /* 오늘 기록을 남기면 엔트리코딩 +10분 — 지금 상태를 안내해요 */
    var bonus = byId('book-bonus');
    if (bonus) {
      var bonusIcons = byId('book-bonus-icons');
      if (bonusIcons && !bonusIcons.firstChild) {
        bonusIcons.innerHTML = '<span class="bb-ic">' + ric('coding') + '</span>' +
          '<span class="bb-ic">' + ric('cat') + '</span>';
      }
      var kid = rewardKid();
      var jaeneungDone = kid ? !!Store.rewardProgress(kid.id, today).jaeneung.all : false;
      var codingMin = (jaeneungDone ? 30 : 0) + (todayCount > 0 ? 10 : 0);
      bonus.className = 'book-bonus' + (todayCount > 0 ? ' is-on' : '');
      byId('book-bonus-title').textContent = todayCount > 0
        ? '오늘 책 기록 완료! 엔트리코딩 +10분 · 냥코 20분 해금'
        : '오늘 책 기록 남기면 엔트리코딩 +10분 · 냥코 20분!';
      byId('book-bonus-sub').textContent = todayCount > 0
        ? (jaeneungDone
            ? '지금 엔트리코딩 ' + codingMin + '분 + 냥코 20분 완료!'
            : '지금 엔트리코딩 10분 + 냥코 20분 · 재능까지 끝내면 40분')
        : '오늘 날짜로 책을 남기면 두 보상이 함께 열려요';
    }

    /* 오늘 남긴 책만 보여 주고, 지난 기록은 '누적 N권 보기'에서 모아 봐요 */
    byId('book-list').innerHTML = todayList.length
      ? todayList.map(function (b) { return bookRow(b, false); }).join('')
      : '<div class="book-empty-card">' +
          '<span class="book-empty-emoji" aria-hidden="true">📚</span>' +
          '<p class="book-empty-text">오늘 읽은 책이 아직 없어요</p>' +
          '<button class="book-empty-btn" type="button" data-action="add-book">오늘 읽은 책 남기기</button>' +
        '</div>';

    var archBtn = byId('btn-book-archive');
    if (archBtn) {
      archBtn.hidden = list.length <= 0;
      archBtn.textContent = '📚 누적 ' + list.length + '권 보기';
    }
  }

  /* ---------------- 💌 엄마·아빠 한마디 ---------------- */
  function noteAuthor(who) {
    for (var i = 0; i < NOTE_AUTHORS.length; i++) {
      if (NOTE_AUTHORS[i].who === who) return NOTE_AUTHORS[i];
    }
    return NOTE_AUTHORS[0];
  }

  function noteWhen(n) {
    if (!n || !n.updatedAt) return '';
    var d = new Date(n.updatedAt);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  /* 누적 보기에서 쓰는 시각 표시 */
  function noteClock(n) {
    if (!n || !n.updatedAt) return '';
    var d = new Date(n.updatedAt);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function notesNow() {
    if (Store.parentNotesOn) return Store.parentNotesOn(Store.todayISO());
    return Store.parentNotes() || { mom: { text: '' }, dad: { text: '' } };
  }

  function notesOn(dateISO) {
    return Store.parentNotesOn ? Store.parentNotesOn(dateISO) : notesNow();
  }

  /* '11월 26일 (수)' — 해가 다르면 연도도 붙입니다 */
  function archiveDayLabel(dateISO) {
    var d = Store.parseDate(dateISO);
    var thisYear = Store.parseDate(Store.todayISO()).getFullYear();
    var head = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAYS[d.getDay()] + ')';
    return d.getFullYear() === thisYear ? head : d.getFullYear() + '년 ' + head;
  }

  /* 📖 오늘의 영단어 & 사자성어 — 기기 날짜로 매일 한 개씩 바뀝니다 */
  function renderDailyStudy() {
    var box = byId('study-body');
    if (!box || !DailyStudy) return;
    var date = Store.todayISO();
    var word = DailyStudy.wordFor(date);
    var idiom = DailyStudy.idiomFor(date);
    var d = Store.parseDate(date);
    var sub = byId('daily-study-sub');
    var dayPill = byId('daily-study-day');
    if (sub) sub.textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAYS[d.getDay()] + '요일 · 매일 새로 바뀌어요';
    if (dayPill) dayPill.textContent = DAYS[d.getDay()] + '요일';

    var wordHTML = word
      ? '<article class="study-card study-word">' +
          '<p class="study-badge">🔤 오늘의 영단어</p>' +
          '<div class="study-word-row">' +
            '<p class="study-word-text">' + esc(word.word) + '</p>' +
            '<button class="study-speak" type="button" data-action="speak-word" data-word="' + esc(word.word) + '" ' +
              'aria-label="' + esc(word.word) + ' 발음 듣기">' +
              '<span aria-hidden="true">🔊</span><span class="study-speak-label">발음 듣기</span>' +
            '</button>' +
          '</div>' +
          '<p class="study-meaning">' + esc(word.meaning) + '</p>' +
          '<p class="study-sentence">' + esc(word.sentence) + '</p>' +
          '<p class="study-korean">' + esc(word.korean) + '</p>' +
        '</article>'
      : '';

    var idiomHTML = idiom
      ? '<article class="study-card study-idiom">' +
          '<p class="study-badge">📜 오늘의 사자성어</p>' +
          '<div class="study-idiom-row">' +
            '<span class="study-hanja">' + esc(idiom.hanja) + '</span>' +
            '<span class="study-reading">' + esc(idiom.word) + '</span>' +
          '</div>' +
          '<div class="study-chars">' +
            idiom.chars.map(function (c) {
              return '<span class="study-char">' +
                '<b>' + esc(c.char) + '</b>' +
                '<i>' + esc(c.eum) + '</i>' +
                '<em>' + esc(c.hun) + '</em>' +
              '</span>';
            }).join('') +
          '</div>' +
          '<p class="study-meaning">' + esc(idiom.meaning) + '</p>' +
          '<p class="study-example">예) ' + esc(idiom.example) + '</p>' +
        '</article>'
      : '';

    box.innerHTML = wordHTML + idiomHTML;
  }

  function renderNotes() {
    var list = byId('note-list');
    if (!list) return;
    var notes = notesNow();
    var filled = NOTE_AUTHORS.filter(function (a) { return notes[a.who] && notes[a.who].text; });
    var sub = byId('note-sub');
    renderNoteArchiveBtn();

    /* 오늘 남긴 한마디가 하나도 없으면 어제 글이 남지 않고 새 화면으로 뜹니다 */
    if (!filled.length) {
      if (sub) sub.textContent = '오늘의 응원을 짧게 남겨요';
      list.innerHTML =
        '<div class="note-empty">' +
          '<span class="note-empty-emoji" aria-hidden="true">💌</span>' +
          '<p class="note-empty-text">오늘 남겨진 한마디가 아직 없어요 ✨</p>' +
          '<button class="note-empty-btn" type="button" data-action="edit-note">✏️ 첫 한마디 남기기</button>' +
        '</div>';
      return;
    }

    if (sub) sub.textContent = filled.length + '개의 한마디가 찌니를 응원해요';
    list.innerHTML = NOTE_AUTHORS.map(function (a) {
      var n = notes[a.who] || { text: '', updatedAt: 0 };
      var has = !!n.text;
      return '<article class="note-row' + (has ? ' is-filled' : ' is-empty') + '" data-who="' + a.who + '">' +
        '<span class="note-face" aria-hidden="true">' + a.emoji + '</span>' +
        '<div class="note-main">' +
          '<p class="note-who">' + a.name + ' 한마디' +
            (has ? '<span class="note-when">' + noteWhen(n) + '</span>' : '') +
          '</p>' +
          '<p class="note-text">' + (has ? esc(n.text) : '아직 한마디가 없어요') + '</p>' +
        '</div>' +
        '<button class="mini-btn" type="button" data-action="edit-note" data-who="' + a.who + '" ' +
          'aria-label="' + a.name + ' 한마디 ' + (has ? '고치기' : '남기기') + '">✏️</button>' +
      '</article>';
    }).join('');
  }

  function renderNoteArchiveBtn() {
    var btn = byId('btn-note-archive');
    if (!btn) return;
    var total = Store.notesCount ? Store.notesCount() : 0;
    btn.hidden = total <= 0;
    btn.textContent = '💌 지난 한마디 보기 · 누적 ' + total + '개';
  }

  /* 지난 한마디 — 날짜별(최신순) 누적 보기 */
  function renderNoteArchive() {
    var box = byId('note-archive-list');
    if (!box) return;
    var dates = Store.noteDates ? Store.noteDates() : [];
    var total = Store.notesCount ? Store.notesCount() : 0;
    byId('note-archive-count').textContent = total ? '누적 ' + total + '개' : '아직 한마디가 없어요';
    var today = Store.todayISO();

    if (!dates.length) {
      box.innerHTML = '<div class="archive-empty">' +
        '<span class="archive-empty-emoji" aria-hidden="true">💌</span>' +
        '<p class="archive-empty-text">아직 쌓인 한마디가 없어요.<br />오늘 첫 한마디를 남겨 볼까요?</p>' +
        '</div>';
      return;
    }

    box.innerHTML = dates.map(function (date) {
      var notes = notesOn(date);
      var rows = NOTE_AUTHORS.filter(function (a) { return notes[a.who] && notes[a.who].text; })
        .map(function (a) {
          var n = notes[a.who];
          return '<article class="note-row archive-note" data-who="' + a.who + '">' +
            '<span class="note-face" aria-hidden="true">' + a.emoji + '</span>' +
            '<div class="note-main">' +
              '<p class="note-who">' + a.name + ' 한마디' +
                (n.updatedAt ? '<span class="note-when">' + noteClock(n) + '</span>' : '') +
              '</p>' +
              '<p class="note-text">' + esc(n.text) + '</p>' +
            '</div>' +
            '<span class="archive-actions">' +
              '<button class="mini-btn" type="button" data-action="edit-note-arch" data-who="' + a.who + '" ' +
                'data-date="' + date + '" aria-label="' + a.name + ' ' + date + ' 한마디 고치기">✏️</button>' +
              '<button class="mini-btn del" type="button" data-action="delete-note-arch" data-who="' + a.who + '" ' +
                'data-date="' + date + '" aria-label="' + a.name + ' ' + date + ' 한마디 지우기">✕</button>' +
            '</span>' +
          '</article>';
        }).join('');
      return '<section class="archive-day">' +
        '<h3 class="archive-day-title"><span>' + esc(archiveDayLabel(date)) + '</span>' +
          (date === today ? '<span class="archive-today">오늘</span>' : '') +
        '</h3>' +
        rows +
      '</section>';
    }).join('');
  }

  /* 누적 독서 기록 — 날짜별(최신순) */
  function renderBookArchive() {
    var box = byId('book-archive-list');
    if (!box) return;
    var all = Books ? Books.list() : [];
    byId('book-archive-count').textContent = all.length ? '지금까지 ' + all.length + '권' : '아직 기록이 없어요';
    var today = Store.todayISO();

    if (!all.length) {
      box.innerHTML = '<div class="archive-empty">' +
        '<span class="archive-empty-emoji" aria-hidden="true">📚</span>' +
        '<p class="archive-empty-text">아직 읽은 책이 없어요.<br />오늘 읽은 책을 남겨 볼까요?</p>' +
        '</div>';
      return;
    }

    var order = [];
    var byDate = {};
    all.forEach(function (b) {
      var date = String(b.date || '').slice(0, 10) || today;
      if (!byDate[date]) { byDate[date] = []; order.push(date); }
      byDate[date].push(b);
    });

    box.innerHTML = order.map(function (date) {
      return '<section class="archive-day">' +
        '<h3 class="archive-day-title"><span>' + esc(archiveDayLabel(date)) + '</span>' +
          (date === today ? '<span class="archive-today">오늘</span>' : '') +
          '<span class="archive-day-count">' + byDate[date].length + '권</span>' +
        '</h3>' +
        byDate[date].map(function (b) { return bookRow(b, true); }).join('') +
      '</section>';
    }).join('');
  }

  /* 한마디 시트 — 작성자를 고르고 한 줄을 적습니다 */
  function noteSheetPick(who, keepTyped) {
    noteCtx.who = who;
    var date = noteCtx.date || Store.todayISO();
    var n = notesOn(date)[who] || { text: '', updatedAt: 0 };
    var ta = byId('note-text');
    var sameAsSaved = !keepTyped || ta.value.trim() === String(noteCtx.saved || '').trim();
    if (sameAsSaved) ta.value = n.text || '';
    noteCtx.saved = n.text || '';

    Array.prototype.forEach.call(byId('note-who-chips').children, function (b) {
      b.setAttribute('aria-pressed', b.dataset.who === who ? 'true' : 'false');
    });
    byId('note-sheet-title').textContent = '💌 ' + noteAuthor(who).name + ' 한마디';
    var hint = byId('note-date-hint');
    if (hint) {
      var past = date !== Store.todayISO();
      hint.hidden = !past;
      hint.textContent = past ? archiveDayLabel(date) + '에 남긴 한마디를 고쳐요' : '';
    }
    byId('note-delete').hidden = !n.text;
    renderNoteCount();
  }

  function renderNoteCount() {
    var el = byId('note-count');
    var ta = byId('note-text');
    if (el && ta) el.textContent = ta.value.length + '/120';
  }

  function openNoteSheet(who, dateISO, opts) {
    var raw = String(dateISO || '').slice(0, 10);
    noteCtx.date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : Store.todayISO();
    noteCtx.fromArchive = !!(opts && opts.fromArchive);
    var notes = notesOn(noteCtx.date);
    var target = who;
    if (!target) {
      /* 아직 비어 있는 사람을 먼저 고릅니다 (둘 다 비었으면 엄마) */
      var empty = NOTE_AUTHORS.filter(function (a) { return !(notes[a.who] && notes[a.who].text); });
      target = empty.length ? empty[0].who : 'mom';
    }
    noteCtx.saved = '';
    noteSheetPick(target, false);
    openSheet('sheet-note');
    setTimeout(function () { byId('note-text').focus(); }, 120);
  }

  /* ---------------- 설정 ---------------- */
  function renderSettings() {
    byId('city-current').textContent = state.settings.place.name;
    renderSoundUI();
    if (Reminder && Reminder.renderSettings) Reminder.renderSettings();

    byId('city-presets').innerHTML = Weather.PRESETS.map(function (p) {
      var active = p.name === state.settings.place.name;
      return '<button class="chip' + (active ? ' is-active' : '') + '" data-action="pick-city" ' +
        'data-name="' + esc(p.name) + '" data-lat="' + p.lat + '" data-lon="' + p.lon + '">' + esc(p.name) + '</button>';
    }).join('');

    byId('member-edit-list').innerHTML = state.members.map(function (m) {
      return '<div class="member-edit-row">' +
        '<span class="member-edit-avatar">' + Chars.svg(m.char) + '</span>' +
        '<div class="member-edit-fields">' +
          '<input class="name" type="text" maxlength="12" value="' + esc(m.name) + '" ' +
            'data-member-field="name" data-member="' + m.id + '" aria-label="' + esc(m.name) + ' 이름">' +
          '<input class="sub" type="text" maxlength="20" value="' + esc(m.sub || '') + '" ' +
            'data-member-field="sub" data-member="' + m.id + '" aria-label="' + esc(m.name) + ' 한 줄 소개">' +
        '</div></div>';
    }).join('');
  }

  /* ---------------- 시트 ---------------- */
  function openSheet(id) {
    byId('sheet-backdrop').hidden = false;
    SHEETS.forEach(function (s) { byId(s).hidden = (s !== id); });
    document.body.style.overflow = 'hidden';
  }
  function closeSheets() {
    byId('sheet-backdrop').hidden = true;
    SHEETS.forEach(function (s) { byId(s).hidden = true; });
    document.body.style.overflow = '';
  }

  /* ---------------- 달력 ---------------- */
  function openCalendar() {
    var now = Store.now();
    calCursor = { y: now.getFullYear(), m: now.getMonth() };
    renderCalendar();
    openSheet('sheet-calendar');
  }

  function renderCalendar() {
    var kid = Store.member(stampKid) || kids()[0];
    if (!kid) return;
    byId('calendar-kid').textContent = kid.name;
    var y = calCursor.y, m = calCursor.m;
    byId('cal-month').textContent = y + '년 ' + (m + 1) + '월';

    byId('cal-head').innerHTML = ['일', '월', '화', '수', '목', '금', '토'].map(function (d) {
      return '<span>' + d + '</span>';
    }).join('');

    var startDow = new Date(y, m, 1, 12).getDay();
    var daysInMonth = new Date(y, m + 1, 0).getDate();
    var today = Store.todayISO();
    var html = '';
    var count = 0;
    var i, day;

    for (i = 0; i < startDow; i++) html += '<span class="cal-cell is-empty"></span>';
    for (day = 1; day <= daysInMonth; day++) {
      var ds = y + '-' + pad(m + 1) + '-' + pad(day);
      var stamped = Store.hasStamp(kid.id, ds);
      if (stamped) count++;
      var future = ds > today;
      var cls = 'cal-cell' + (stamped ? ' is-stamped' : '') + (ds === today ? ' is-today' : '') + (future ? ' is-future' : '');
      var inner = '<span>' + day + '</span>' +
        (stamped ? '<span class="cal-char">' + Chars.svg(kid.char) + '</span>' : '');
      html += future
        ? '<span class="' + cls + '">' + inner + '</span>'
        : '<button class="' + cls + '" data-action="cal-day" data-date="' + ds + '">' + inner + '</button>';
    }
    byId('cal-grid').innerHTML = html;
    byId('cal-summary').textContent = (m + 1) + '월 도장 ' + count + '개';
  }

  /* ---------------- 주간 시간표 ---------------- */
  function renderTimetable() {
    var kidList = kids();
    var tabRow = byId('timetable-tabs');
    tabRow.hidden = kidList.length < 2; // 혼자면 탭 없이 바로 보여요
    tabRow.innerHTML = kidList.map(function (k) {
      var active = k.id === timetableKid;
      return '<button class="stamp-tab' + (active ? ' is-active' : '') + '" data-action="tt-kid" data-kid="' + k.id + '">' +
        '<span class="tab-avatar">' + Chars.svg(k.char) + '</span>' + esc(k.name) + '</button>';
    }).join('');

    var kid = Sched.kids[timetableKid] || Sched.kids.jjini;
    var todayDow = Store.parseDate(Store.todayISO()).getDay();
    var html = '';

    for (var dow = 1; dow <= 5; dow++) {
      var day = kid.days[dow];
      var isToday = dow === todayDow;
      var items = '';
      if (day) {
        items += '<div class="timetable-line"><span class="school">🏫 학교 <b>' + day.school + '</b> 하교</span></div>';
        day.items.forEach(function (it) {
          items += '<div class="timetable-line">' +
            '<span class="chip-subject tone-' + tone(it.name) + '">' + esc(it.name) + ' <b>' + it.start + '~' + it.end + '</b></span>' +
          '</div>';
        });
        if (!day.items.length) items += '<div class="timetable-line">방과후 일정 없음</div>';
      } else {
        items = '<div class="timetable-line">일정 없음</div>';
      }
      html += '<div class="timetable-row' + (isToday ? ' is-today' : '') + '">' +
        '<span class="timetable-day">' + DAYS[dow] + '</span>' +
        '<div class="timetable-items">' + items + '</div>' +
      '</div>';
    }
    byId('timetable-body').innerHTML = html;
    byId('timetable-hint').textContent = Sched.semester + ' · ' + kid.name + ' 평일 시간표';
  }

  /* ---------------- 할 일 시트 ---------------- */
  function openTaskSheet(opts) {
    taskCtx = {
      mode: opts.mode || 'add',
      memberId: opts.memberId || state.members[0].id,
      taskId: opts.taskId || null,
      repeat: opts.repeat || 'once'
    };
    byId('task-title').textContent = taskCtx.mode === 'edit' ? '✏️ 할 일 고치기' : '+ 할 일 추가';

    byId('task-member-chips').innerHTML = state.members.map(function (m) {
      var active = m.id === taskCtx.memberId;
      return '<button class="chip chip-choice" data-action="task-member" data-member="' + m.id + '" ' +
        'aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(m.name) + '</button>';
    }).join('');

    Array.prototype.forEach.call(byId('task-repeat-chips').children, function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-repeat') === taskCtx.repeat ? 'true' : 'false');
    });

    var input = byId('task-text');
    input.value = opts.text || '';
    byId('task-delete').hidden = taskCtx.mode !== 'edit';

    if (taskCtx.mode === 'edit') {
      input.value = opts.text || '';
    }

    openSheet('sheet-task');
    setTimeout(function () { input.focus(); }, 120);
  }

  /* ---------------- 일정 시트 ---------------- */
  function openLectureSheet(opts) {
    lectureCtx = {
      mode: opts.mode || 'add',
      id: (opts.item && opts.item.id) || null,
      manual: false,
      lecture: false
    };
    var it = opts.item || { date: Store.todayISO(), time: '', title: '', note: '' };

    byId('lecture-sheet-title').textContent = lectureCtx.mode === 'edit' ? '👩 일정 고치기' : '👩 일정 추가';
    byId('lecture-date').value = it.date || Store.todayISO();
    byId('lecture-time').value = it.time || '';
    byId('lecture-name').value = it.title || '';
    byId('lecture-note').value = it.note || '';
    /* 이미 정해 둔 종류가 있으면 그대로, 없으면 낱말로 알아본 값을 보여 줍니다 */
    lectureCtx.manual = typeof it.lecture === 'boolean';
    lectureCtx.lecture = lectureCtx.manual ? it.lecture : looksLikeLecture(it.title, it.note);
    renderLectureKind();
    byId('lecture-name').oninput = renderLectureKind;
    byId('lecture-note').oninput = renderLectureKind;
    byId('lecture-delete').hidden = lectureCtx.mode !== 'edit';

    openSheet('sheet-lecture');
    setTimeout(function () { byId('lecture-name').focus(); }, 120);
  }

  /* 시트의 '일정 종류' 버튼 — 직접 고른 뒤에는 낱말보다 그 선택을 따릅니다 */
  function currentLectureKind() {
    if (lectureCtx.manual) return !!lectureCtx.lecture;
    return looksLikeLecture(byId('lecture-name').value, byId('lecture-note').value);
  }
  function renderLectureKind() {
    var btn = byId('lecture-kind-toggle');
    if (!btn) return;
    var on = currentLectureKind();
    btn.textContent = on ? '🎤 강의 일정' : '📅 일반 일정';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.className = 'btn btn-light btn-wide lecture-kind' + (on ? ' is-lecture' : '');
  }

  /* ---------------- 독서 기록 시트 ---------------- */
  function openBookSheet(opts) {
    bookCtx = {
      mode: opts.mode || 'add',
      id: (opts.item && opts.item.id) || null,
      fromArchive: !!opts.fromArchive
    };
    var b = opts.item || { date: Store.todayISO(), title: '', review: '' };

    byId('book-sheet-title').textContent = bookCtx.mode === 'edit' ? '✏️ 독서 기록 고치기' : '+ 독서 기록 추가';
    byId('book-date').value = b.date || Store.todayISO();
    byId('book-title').value = b.title || '';
    byId('book-review').value = b.review || '';
    byId('book-delete').hidden = bookCtx.mode !== 'edit';

    openSheet('sheet-book');
    setTimeout(function () { byId('book-title').focus(); }, 120);
  }

  /* ---------------- 아킬레스건 운동 미완료 벌점 알림 ---------------- */
  /* 별이 이미 깎인 뒤에 처음 알게 된 순간에만 한 번 알려 줍니다 (새로고침해도 다시 말하지 않아요) */
  function announceAchillesPenalty() {
    var list = Store.takePenaltyNotices ? Store.takePenaltyNotices() : [];
    if (!list || !list.length) return;
    var total = 0;
    list.forEach(function (it) { total += Number(it.deducted) || 0; });

    var msg;
    if (list.length === 1) {
      var when = list[0].date === Store.addDays(Store.todayISO(), -1)
        ? '어제'
        : shortDate(list[0].date);
      msg = total > 0
        ? when + ' 아킬레스건 운동 미완료로 별 ' + total + '개가 차감됐어요'
        : when + ' 아킬레스건 운동을 못 했어요 · 별이 없어 차감은 없었어요';
    } else {
      msg = '아킬레스건 운동 미완료 ' + list.length + '일치로 별 ' + total + '개가 차감됐어요';
    }
    toast(msg, { duration: 4200 });
  }

  /* ---------------- 토스트 / 축하 ---------------- */
  function toast(message, opts) {
    var t = byId('toast');
    t.hidden = false;
    t.innerHTML = '';
    var span = document.createElement('span');
    span.textContent = message;
    t.appendChild(span);
    var hasAction = !!(opts && opts.label);
    if (hasAction) {
      var btn = document.createElement('button');
      btn.className = 'toast-action';
      btn.textContent = opts.label;
      btn.addEventListener('click', function () {
        t.classList.remove('is-show');
        if (opts.onAction) opts.onAction();
      });
      t.appendChild(btn);
    }
    t.style.pointerEvents = hasAction ? 'auto' : 'none';
    requestAnimationFrame(function () { t.classList.add('is-show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-show'); }, (opts && opts.duration) || 2800);
  }

  function confetti() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var layer = byId('confetti');
    var colors = ['#F6C24A', '#E98DA0', '#8FD3A0', '#8FB8E8', '#F0A96A'];
    for (var i = 0; i < 16; i++) {
      (function (n) {
        var p = document.createElement('span');
        p.className = 'confetti-piece';
        p.style.left = (18 + Math.random() * 64) + '%';
        p.style.top = (28 + Math.random() * 24) + '%';
        p.style.background = colors[n % colors.length];
        p.style.animationDelay = (Math.random() * 140) + 'ms';
        p.style.borderRadius = n % 3 === 0 ? '50%' : '2px';
        layer.appendChild(p);
        setTimeout(function () { p.remove(); }, 1400);
      })(i);
    }
  }

  /* ---------------- 전체 그리기 ---------------- */
  function renderAll() {
    state = Store.get();
    lastToday = Store.todayISO();
    renderHeader();
    renderWeather();
    renderSchedule();
    renderSchool();
    renderMembers();
    renderTodos();
    renderRewards();
    renderStamps();
    renderPrep();
    renderLectures();
    renderBooks();
    renderNotes();
    renderDailyStudy();
    if (!byId('sheet-school-week').hidden) renderSchoolWeek();
    if (!byId('sheet-pet').hidden) renderPetSheet();
    if (!byId('sheet-task-archive').hidden) renderTaskArchive();
    announceAchillesPenalty();
  }

  function renderAfterTaskChange() {
    renderMembers();
    renderTodos();
    renderBooks();
    renderRewards();
    renderStamps();
    if (!byId('sheet-pet').hidden) renderPetSheet();
  }

  /* ---------------- 페이지(탭) 전환 ---------------- */
  function applyTab(name, silent) {
    if (TABS.indexOf(name) < 0) name = 'today';
    var changed = name !== currentTab;
    currentTab = name;

    TABS.forEach(function (t) {
      var page = byId('page-' + t);
      if (page) page.hidden = (t !== name);
    });

    Array.prototype.forEach.call(document.querySelectorAll('.tabbar [data-tab]'), function (btn) {
      var on = btn.getAttribute('data-tab') === name;
      btn.classList.toggle('is-active', on);
      if (on) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    /* 탭마다 필요한 부분만 새로 그려요 */
    if (name === 'prep') {
      renderPrep();
      refreshPrepTimers();
    } else if (name === 'todo') {
      renderTodos();
      renderBooks();
      renderRewards();
      renderStamps();
    } else if (name === 'lecture') {
      renderLectures();
    } else {
      renderSchedule();
      renderSchool();
      renderMembers();
      renderLectures();
      renderNotes();
      renderDailyStudy();
    }

    if (changed && !silent) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- 동작 ---------------- */
  var actions = {

    'switch-tab': function (el) {
      applyTab(el.dataset.tab);
    },

    'open-settings': function () {
      renderSettings();
      openSheet('sheet-settings');
    },

    'toggle-sound': function () {
      if (!Sound) return;
      var on = Sound.toggle();
      renderSoundUI();
      toast(on ? '효과음을 켰어요 🔊' : '효과음을 껐어요 🔇');
      /* 알림 설정 안내 문구도 함께 맞춰요 */
      if (Reminder && Reminder.renderSoundHint) Reminder.renderSoundHint();
    },

    'toggle-reminder': function () {
      if (!Reminder) return;
      var on = Reminder.toggle();
      toast(on ? '⏰ 이 기기에서 알림을 켰어요' : '🔕 이 기기에서 알림을 껐어요');
    },

    'reminder-set': function (el) {
      if (!Reminder) return;
      Reminder.set(el.dataset.field, el.dataset.value);
    },

    'test-reminder': function () {
      if (!Reminder) return;
      var wasOn = Reminder.config().on;
      var res = Reminder.test();
      if (!res.speech) toast('이 브라우저에서는 음성을 읽을 수 없어요');
      else if (!wasOn) toast('이 기기 알림은 꺼져 있어요 · 켜면 정각에 울려요');
    },

    'dismiss-reminder': function () {
      if (Reminder) Reminder.dismiss();
    },

    'reminder-go': function () {
      if (Reminder) Reminder.dismiss();
      closeSheets();
      applyTab('prep');
    },

    'share': function () {
      var payload = {
        title: '찌니 대시보드',
        text: '찌니 대시보드 — 오늘도 함께 기록해요 ✨',
        url: location.href
      };
      if (navigator.share) {
        navigator.share(payload).catch(function () { /* 사용자가 취소 */ });
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(payload.text + ' ' + payload.url)
          .then(function () { toast('주소를 복사했어요 📋'); })
          .catch(function () { toast(payload.text); });
        return;
      }
      toast(payload.text);
    },

    'toggle-task': function (el) {
      var memberId = el.dataset.member;
      var before = Store.rewardProgress(memberId);
      var res = Store.toggleTask(memberId, el.dataset.task);
      if (!res) return;
      renderAfterTaskChange();
      if (!res.done) {
        if (Sound) Sound.playUncheck();
        return;
      }

      confetti();
      var after = Store.rewardProgress(memberId);
      var bookBonus = Books && Books.countOn ? Books.countOn(Store.todayISO()) > 0 : false;
      var codingTotal = (after.jaeneung.all ? 30 : 0) + (bookBonus ? 10 : 0);
      var codingText = codingTotal > 30 ? '노트북(엔트리코딩) 40분(책 +10분 포함)' : '노트북(엔트리코딩) 30분';
      var unlockedVideo = !before.workbook.all && after.workbook.all;
      var unlockedLaptop = !before.jaeneung.all && after.jaeneung.all;
      var todayList = Store.tasks(memberId, Store.todayISO());
      var allDoneToday = todayList.length > 0 && todayList.every(function (t) { return t.done; });
      if (unlockedVideo && unlockedLaptop) {
        toast('🎉 문제집·재능 모두 완료! 영상 30분 + ' + codingText + ' 해금!');
      } else if (unlockedVideo) {
        toast('🎉 문제집 완료! 영상 30분 보기 해금!');
      } else if (unlockedLaptop) {
        toast('🎉 재능 완료! ' + codingText + ' 해금!');
      } else if (allDoneToday) {
        toast('🎉 오늘 할 일 모두 완료! 정말 잘했어요');
      } else {
        toast('할 일 완료! 별 1개를 모았어요 ⭐️');
      }

      /* 보상 해금·올클리어·도장은 축하 소리, 그냥 체크는 짧은 소리 */
      if (Sound) {
        if (unlockedVideo || unlockedLaptop || allDoneToday || res.stamped) Sound.playSuccess();
        else Sound.playCheck();
      }

      var wk = Store.weekWorkbookDays(memberId);
      if (wk.full) setTimeout(function () { toast('🎮 5일 완주! 주말 닌텐도 4시간 30분!'); }, 3200);
    },

    'add-task': function (el) {
      openTaskSheet({ mode: 'add', memberId: el.dataset.member || state.members[0].id, repeat: 'once' });
    },

    'edit-task': function (el) {
      var memberId = el.dataset.member;
      var taskId = el.dataset.task;
      var task = Store.tasks(memberId).filter(function (t) { return t.id === taskId; })[0];
      if (!task) return;
      openTaskSheet({
        mode: 'edit',
        memberId: memberId,
        taskId: taskId,
        text: task.text,
        repeat: task.repeat || 'once'
      });
    },

    'delete-task': function (el) {
      var memberId = el.dataset.member;
      var taskId = el.dataset.task;
      var task = Store.tasks(memberId).filter(function (t) { return t.id === taskId; })[0];
      if (!task) return;
      Store.deleteTask(memberId, taskId);
      renderAfterTaskChange();
      toast('할 일을 지웠어요', {
        label: '되돌리기',
        onAction: function () {
          Store.addTask(memberId, task.text, task.repeat === 'once' ? 'once' : task.repeat);
          renderAfterTaskChange();
          toast('할 일을 되돌렸어요');
        }
      });
    },

    'task-member': function (el) {
      taskCtx.memberId = el.dataset.member;
      Array.prototype.forEach.call(byId('task-member-chips').children, function (b) {
        b.setAttribute('aria-pressed', b.dataset.member === taskCtx.memberId ? 'true' : 'false');
      });
    },

    'task-repeat': function (el) {
      taskCtx.repeat = el.dataset.repeat;
      Array.prototype.forEach.call(byId('task-repeat-chips').children, function (b) {
        b.setAttribute('aria-pressed', b.dataset.repeat === taskCtx.repeat ? 'true' : 'false');
      });
    },

    'task-save': function () {
      var text = byId('task-text').value.trim();
      if (!text) {
        toast('할 일 내용을 적어주세요 ✏️');
        byId('task-text').focus();
        return;
      }
      if (taskCtx.mode === 'edit') {
        Store.updateTask(taskCtx.memberId, taskCtx.taskId, { text: text, repeat: taskCtx.repeat });
        toast('할 일을 고쳤어요');
      } else {
        var added = Store.addTask(taskCtx.memberId, text, taskCtx.repeat);
        var who = Store.member(taskCtx.memberId);
        var whoName = who ? who.name : '가족';
        if (added && added.addedToday === false) {
          toast('평일(월~금)에 ' + whoName + ' 할 일로 나타나요');
        } else {
          toast(whoName + ' 할 일을 추가했어요');
        }
      }
      closeSheets();
      renderAfterTaskChange();
    },

    'task-delete': function () {
      if (taskCtx.mode !== 'edit') return;
      Store.deleteTask(taskCtx.memberId, taskCtx.taskId);
      closeSheets();
      renderAfterTaskChange();
      toast('할 일을 지웠어요');
    },

    'open-pet': function () {
      openPetSheet('evolve');
    },

    'pet-tab': function (el) {
      petView = el.dataset.tab || 'evolve';
      renderPetSheet();
    },

    'pet-cheer': function (el) {
      var kind = el.dataset.kind === 'snack' ? 'snack' : 'pet';
      var pet = Store.pet();
      var route = Pets.route(pet.activeId);
      if (!route) return;
      var stage = Pets.stageIndex(route, pet.xp);
      petCheerText = Pets.cheer(kind, pet.activeId, stage);
      Store.petCheer(kind);
      renderPetCheer();
      spawnCheerHearts(kind);
      if (Sound) Sound.playCheck();
    },

    'pet-pick': function (el) {
      var id = el.dataset.route;
      var route = Pets.route(id);
      if (!route) return;
      var already = Store.pet().activeId === id;
      var res = Store.setPetPartner(id);
      if (!res) return;
      if (already) { renderPetSheet(); return; }
      renderMembers();
      renderPetSheet();
      if (Sound) Sound.playCheck();
      if (res.restart) {
        toast(route.name + ' 라인을 0 EXP부터 다시 키워요! 🐣');
      } else {
        toast(Pets.stageName(id, 0) + '와 함께 키워 볼까요? 🐣');
        confetti();
      }
    },

    'claim-nintendo': function () {
      var kid = rewardKid();
      if (!kid) return;
      var stars = Store.stars(kid.id);
      if (stars < STAR_REWARD_COST) {
        toast('별이 ' + (STAR_REWARD_COST - stars) + '개 더 모이면 받을 수 있어요');
        return;
      }
      if (!window.confirm('⭐ 별 ' + STAR_REWARD_COST + '개를 사용해 🎮 닌텐도 게임 1개를 받을까요?\n받으면 모은 별이 ' + STAR_REWARD_COST + '개 줄어들어요.')) return;
      var claim = Store.redeemStars(kid.id, STAR_REWARD_COST, STAR_REWARD_LABEL);
      if (!claim) {
        toast('별이 모자라요');
        return;
      }
      renderRewards();
      renderMembers();
      if (Sound) Sound.playSuccess();
      confetti();
      toast('🎮 닌텐도 게임 1개 받았어요! 별 ' + STAR_REWARD_COST + '개를 사용했어요');
    },

    'stamp-kid': function (el) {
      stampKid = el.dataset.kid;
      renderStamps();
      if (!byId('sheet-calendar').hidden) renderCalendar();
    },

    'stamp-day': function (el) {
      if (el.dataset.date > Store.todayISO()) {
        toast('아직 오지 않은 날이에요 😊');
        return;
      }
      var on = Store.toggleStamp(stampKid, el.dataset.date);
      renderStamps();
      if (on) {
        if (Sound) Sound.playSuccess();
        confetti();
        toast('도장을 찍었어요! 🎉');
      } else {
        if (Sound) Sound.playUncheck();
        toast('도장을 지웠어요');
      }
    },

    'open-calendar': function () {
      openCalendar();
    },

    'cal-prev': function () {
      calCursor.m--;
      if (calCursor.m < 0) { calCursor.m = 11; calCursor.y--; }
      renderCalendar();
    },

    'cal-next': function () {
      calCursor.m++;
      if (calCursor.m > 11) { calCursor.m = 0; calCursor.y++; }
      renderCalendar();
    },

    'cal-day': function (el) {
      var on = Store.toggleStamp(stampKid, el.dataset.date);
      renderCalendar();
      renderStamps();
      if (on) {
        if (Sound) Sound.playSuccess();
        toast('도장을 찍었어요! 🎉');
      } else {
        if (Sound) Sound.playUncheck();
        toast('도장을 지웠어요');
      }
    },

    'school-preview': function () {
      schoolPreviewDate = schoolPreviewDate ? null : (Sched.nextSchoolDay(Store.todayISO()) || null);
      renderSchool();
    },

    'open-timetable': function () {
      renderTimetable();
      openSheet('sheet-timetable');
    },

    'open-school-week': function () {
      renderSchoolWeek();
      openSheet('sheet-school-week');
    },

    'tt-kid': function (el) {
      timetableKid = el.dataset.kid;
      renderTimetable();
    },

    'prep-school-toggle': function (el) {
      var res = Prep.toggleSchool(Store.todayISO(), el.dataset.item);
      renderPrep();
      refreshPrepTimers();
      if (res.done) {
        if (Sound) Sound.playSuccess();
        confetti();
        toast('등교 준비 완료! 잘 다녀와요 🎒');
      } else if (res.checked) {
        if (Sound) Sound.playCheck();
        toast('챙겼어요 ' + res.count + '/' + res.total + ' ✓');
      } else {
        if (Sound) Sound.playUncheck();
        toast('체크를 풀었어요');
      }
    },

    'prep-academy-toggle': function (el) {
      var res = Prep.toggleAcademy(Store.todayISO(), el.dataset.start, el.dataset.item);
      renderPrep();
      refreshPrepTimers();
      if (res.checked) {
        if (Sound) Sound.playCheck();
        confetti();
        toast('학원 준비 확인 완료 ✓');
      } else {
        if (Sound) Sound.playUncheck();
        toast('체크를 풀었어요');
      }
    },

    'prep-bed-toggle': function (el) {
      var res = Prep.toggleBed(Store.todayISO(), el.dataset.item);
      renderPrep();
      refreshPrepTimers();
      if (res.done) {
        if (Sound) Sound.playSuccess();
        confetti();
        toast('취침 준비 완료! 잘 자요 🌙');
      } else if (res.checked) {
        if (Sound) Sound.playCheck();
        toast(res.item === 'shower' ? '샤워 완료 ✓ 이제 잘 준비!' : '체크 완료 ✓');
      } else {
        if (Sound) Sound.playUncheck();
        toast('체크를 풀었어요');
      }
    },

    'toggle-lecture-more': function () {
      lectureExpanded = !lectureExpanded;
      renderLectures();
    },

    'add-lecture': function () {
      openLectureSheet({ mode: 'add' });
    },

    'edit-lecture': function (el) {
      var it = Lectures.get(el.dataset.id);
      if (!it) return;
      openLectureSheet({ mode: 'edit', item: it });
    },

    'toggle-lecture-kind': function () {
      var on = currentLectureKind();
      lectureCtx.manual = true;
      lectureCtx.lecture = !on;
      renderLectureKind();
    },

    'delete-lecture': function (el) {
      var it = Lectures.remove(el.dataset.id);
      if (!it) return;
      renderLectures();
      toast('일정을 지웠어요', {
        label: '되돌리기',
        onAction: function () {
          Lectures.restore(it);
          renderLectures();
          toast('일정을 되돌렸어요');
        }
      });
    },

    'lecture-save': function () {
      var date = byId('lecture-date').value;
      var title = byId('lecture-name').value.trim();
      if (!date) {
        toast('날짜를 골라 주세요 📅');
        return;
      }
      if (!title) {
        toast('일정 이름을 적어 주세요 ✏️');
        byId('lecture-name').focus();
        return;
      }
      var payload = {
        date: date,
        time: byId('lecture-time').value.trim(),
        title: title,
        note: byId('lecture-note').value.trim(),
        lecture: currentLectureKind()
      };
      if (lectureCtx.mode === 'edit') {
        Lectures.update(lectureCtx.id, payload);
        toast('일정을 고쳤어요');
      } else {
        Lectures.add(payload);
        toast('일정을 추가했어요');
      }
      closeSheets();
      renderLectures();
    },

    'lecture-delete': function () {
      if (lectureCtx.mode !== 'edit') return;
      Lectures.remove(lectureCtx.id);
      closeSheets();
      renderLectures();
      toast('일정을 지웠어요');
    },

    /* 📖 오늘의 영단어 — 발음 듣기 (en-US) */
    'speak-word': function (el) {
      var word = el && el.dataset ? el.dataset.word : '';
      if (!word) return;
      if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance === 'undefined') {
        toast('이 브라우저에서는 발음 듣기를 할 수 없어요');
        return;
      }
      try {
        window.speechSynthesis.cancel();
        var utter = new window.SpeechSynthesisUtterance(word);
        utter.lang = 'en-US';
        utter.rate = 0.85;
        utter.pitch = 1;
        window.speechSynthesis.speak(utter);
        el.classList.add('is-speaking');
        setTimeout(function () { el.classList.remove('is-speaking'); }, 1200);
      } catch (e) {
        toast('발음 듣기가 잠시 안 되네요');
      }
    },

    /* 💌 엄마·아빠 한마디 */
    'edit-note': function (el) {
      openNoteSheet(el.dataset.who || null);
    },

    'open-note-archive': function () {
      renderNoteArchive();
      openSheet('sheet-note-archive');
    },

    'edit-note-arch': function (el) {
      openNoteSheet(el.dataset.who || null, el.dataset.date, { fromArchive: true });
    },

    'delete-note-arch': function (el) {
      var who = el.dataset.who;
      var date = el.dataset.date;
      var before = (notesOn(date)[who] || {}).text || '';
      if (!before) return;
      Store.clearParentNote(who, date);
      renderNoteArchive();
      renderNotes();
      toast(noteAuthor(who).name + ' ' + archiveDayLabel(date) + ' 한마디를 지웠어요', {
        label: '되돌리기',
        onAction: function () {
          Store.setParentNote(who, before, date);
          renderNoteArchive();
          renderNotes();
          toast('한마디를 되돌렸어요');
        }
      });
    },

    'note-who': function (el) {
      var who = el.dataset.who;
      if (!who || who === noteCtx.who) return;
      noteSheetPick(who, true);
      byId('note-text').focus();
    },

    'note-save': function () {
      var who = noteCtx.who;
      var whoName = noteAuthor(who).name;
      var date = noteCtx.date || Store.todayISO();
      var backToArchive = noteCtx.fromArchive;
      var text = byId('note-text').value.trim();
      if (!text) {
        toast('한마디를 적어 주세요 ✏️');
        byId('note-text').focus();
        return;
      }
      Store.setParentNote(who, text, date);
      closeSheets();
      renderNotes();
      if (backToArchive) { renderNoteArchive(); openSheet('sheet-note-archive'); }
      renderNoteArchiveBtn();
      if (Sound) Sound.playCheck();
      toast(date === Store.todayISO()
        ? '💌 ' + whoName + ' 한마디를 남겼어요'
        : '💌 ' + archiveDayLabel(date) + ' ' + whoName + ' 한마디를 고쳤어요');
    },

    'note-delete': function () {
      var who = noteCtx.who;
      var whoName = noteAuthor(who).name;
      var date = noteCtx.date || Store.todayISO();
      var before = (notesOn(date)[who] || {}).text || '';
      if (!before) return;
      Store.clearParentNote(who, date);
      closeSheets();
      renderNotes();
      renderNoteArchiveBtn();
      toast(whoName + ' 한마디를 지웠어요', {
        label: '되돌리기',
        onAction: function () {
          Store.setParentNote(who, before, date);
          renderNotes();
          renderNoteArchiveBtn();
          toast('한마디를 되돌렸어요');
        }
      });
    },

    'add-book': function () {
      openBookSheet({ mode: 'add' });
    },
    'edit-book': function (el) {
      var b = Books.get(el.dataset.id);
      if (!b) return;
      openBookSheet({ mode: 'edit', item: b, fromArchive: el.dataset.arch === '1' });
    },

    'open-book-archive': function () {
      renderBookArchive();
      openSheet('sheet-book-archive');
    },

    /* 📋 지난 할 일 — 날짜별 체크 기록 (보기 전용) */
    'open-task-archive': function () {
      taskArchiveLimit = 14;
      renderTaskArchive();
      openSheet('sheet-task-archive');
    },
    'task-archive-more': function () {
      taskArchiveLimit += 30;
      renderTaskArchive();
    },

    'delete-book': function (el) {
      var b = Books.remove(el.dataset.id);
      if (!b) return;
      renderBooks();
      renderRewards();
      if (!byId('sheet-book-archive').hidden) renderBookArchive();
      toast('독서 기록을 지웠어요', {
        label: '되돌리기',
        onAction: function () {
          Books.restore(b);
          renderBooks();
          renderRewards();
          if (!byId('sheet-book-archive').hidden) renderBookArchive();
          toast('기록을 되돌렸어요');
        }
      });
    },

    'book-save': function () {
      var title = byId('book-title').value.trim();
      if (!title) {
        toast('책 제목을 적어 주세요 📖');
        byId('book-title').focus();
        return;
      }
      var payload = {
        date: byId('book-date').value || Store.todayISO(),
        title: title,
        review: byId('book-review').value.trim()
      };
      var todayISO = Store.todayISO();
      var before = Books.countOn(todayISO);
      var wasEdit = bookCtx.mode === 'edit';
      var backToArchive = wasEdit && bookCtx.fromArchive;
      if (wasEdit) {
        Books.update(bookCtx.id, payload);
      } else {
        Books.add(payload);
      }
      /* 📚 그날 첫 독서 기록이면 파트너 EXP +1 (하루에 한 번만) */
      var petGain = wasEdit ? 0 : Store.petBookBonus(payload.date);
      closeSheets();
      renderBooks();
      renderRewards();
      renderMembers();
      if (backToArchive || (!byId('sheet-book-archive').hidden)) { renderBookArchive(); }
      if (backToArchive) openSheet('sheet-book-archive');
      var after = Books.countOn(todayISO);
      if (payload.date === todayISO && after > before) {
        if (Sound) Sound.playSuccess();
        toast('📚 오늘 기록 완료! 엔트리코딩 +10분 & 냥코 20분이 열렸어요' +
          (petGain ? ' · 파트너 EXP +1' : ''));
        confetti();
      } else if (wasEdit) {
        toast('독서 기록을 고쳤어요');
      } else {
        if (Sound) Sound.playCheck();
        toast('독서 기록을 남겼어요 📚');
        confetti();
      }
    },

    'book-delete': function () {
      if (bookCtx.mode !== 'edit') return;
      var backToArchive = bookCtx.fromArchive;
      Books.remove(bookCtx.id);
      closeSheets();
      renderBooks();
      renderRewards();
      if (backToArchive) { renderBookArchive(); openSheet('sheet-book-archive'); }
      toast('독서 기록을 지웠어요');
    },

    'pick-city': function (el) {
      applyPlace({ name: el.dataset.name, lat: el.dataset.lat, lon: el.dataset.lon });
    },

    'pick-result': function (el) {
      applyPlace({ name: el.dataset.name, lat: el.dataset.lat, lon: el.dataset.lon });
      byId('city-results').innerHTML = '';
      byId('city-search').value = '';
    },

    'close': function () {
      closeSheets();
    },

    'lock-now': function () {
      closeSheets();
      if (window.FamilyLock) window.FamilyLock.lock();
    },

    'reset': function () {
      if (!window.confirm('모든 기록을 지울까요?\n할 일, 별, 도장, 준비 체크, 독서 기록, 파트너 캐릭터(도감), 엄마·아빠 한마디가 모두 사라지고 엄마 일정은 처음 기본 일정으로 들어가요. 되돌릴 수 없어요.')) return;
      if (Prep && Prep.clear) Prep.clear();
      if (Books && Books.clear) Books.clear();
      if (Lectures && Lectures.clear) Lectures.clear();
      lectureExpanded = false;
      Store.reset();
      closeSheets();
      renderAll();
      loadWeather(true);
      toast('기록을 모두 지웠어요');
    }
  };

  function applyPlace(place) {
    if (!place || !place.name) return;
    Store.setPlace(place);
    renderSettings();
    loadWeather(true);
    toast(place.name + ' 날씨로 바뀌었어요');
  }

  /* ---------------- 이벤트 ---------------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (el) {
      var fn = actions[el.dataset.action];
      if (fn) {
        e.preventDefault();
        fn(el, e);
        return;
      }
    }
    var closer = e.target.closest('[data-close]');
    if (closer) {
      closeSheets();
      return;
    }
    if (e.target === byId('sheet-backdrop')) closeSheets();
  });

  document.addEventListener('change', function (e) {
    var input = e.target.closest('[data-member-field]');
    if (!input) return;
    var changes = {};
    changes[input.dataset.memberField] = input.value;
    Store.setMember(input.dataset.member, changes);
    renderMembers();
    renderTodos();
    renderRewards();
    renderStamps();
    renderSchedule();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !byId('sheet-backdrop').hidden) closeSheets();
    if (e.key === 'Enter' && !byId('sheet-task').hidden && e.target === byId('task-text')) {
      e.preventDefault();
      actions['task-save']();
    }
  });

  byId('btn-city-search').addEventListener('click', function () {
    var q = byId('city-search').value.trim();
    var box = byId('city-results');
    if (!q) return;
    box.innerHTML = '<p class="field-hint">찾는 중…</p>';
    Weather.search(q).then(function (list) {
      if (!list.length) {
        box.innerHTML = '<p class="field-hint">그 이름의 동네를 찾지 못했어요. 다른 이름으로 해보세요.</p>';
        return;
      }
      box.innerHTML = list.map(function (r) {
        return '<button class="search-result" data-action="pick-result" data-name="' + esc(r.name) + '" ' +
          'data-lat="' + r.lat + '" data-lon="' + r.lon + '"><b>' + esc(r.name) + '</b>' +
          (r.region ? '<span>' + esc(r.region) + '</span>' : '') + '</button>';
      }).join('');
    }).catch(function () {
      box.innerHTML = '<p class="field-hint">검색이 잠시 안 되네요. 목록에서 골라주세요.</p>';
    });
  });

  byId('city-search').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      byId('btn-city-search').click();
    }
  });

  byId('weather-card').addEventListener('click', function () {
    loadWeather(true);
    toast('날씨를 새로 확인했어요');
  });

  /* 한마디 글자 수 */
  var noteTextInput = byId('note-text');
  if (noteTextInput) noteTextInput.addEventListener('input', renderNoteCount);

  /* ---------------- 시작 ---------------- */
  function tick() {
    if (!state) return;
    var t = Store.todayISO();
    if (t !== lastToday) {
      /* 날짜가 바뀌면 어제 못 한 아킬레스건 운동 벌점도 함께 정리해요 */
      Store.settlePenalties();
      renderAll();
      loadWeather(false);
    } else {
      renderSchedule();
      refreshPrepTimers();
    }
  }

  function start() {
    Store.init().then(function () {
      state = Store.get();
      Store.listenRemote();
      // 다른 기기에서 기록이 바뀌면 다시 그립니다 (시트가 열려 있을 땐 잠시 미룸)
      Store.subscribe(function () {
        /* 다른 기기 기록에도 아킬레스건 벌점 규칙을 맞춘 뒤 화면을 다시 그려요 */
        Store.settlePenalties();
        if (!byId('sheet-backdrop').hidden) return;
        var tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        renderAll();
      });
      renderAll();
      applyTab('today', true);
      loadWeather(false);
      setInterval(tick, 30000);
      setInterval(refreshPrepTimers, 15000);
      if (Reminder && Reminder.start) Reminder.start();
      weatherTimer = setInterval(function () { loadWeather(false); }, 20 * 60 * 1000);
    });

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* 오프라인 캐시는 없어도 괜찮아요 */ });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
