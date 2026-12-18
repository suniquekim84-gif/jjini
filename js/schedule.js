/* 찌니 대시보드 — 2학기 주간 일정 데이터
   새 학기가 되면 이 파일의 시간만 고치면 대시보드에 바로 반영됩니다.
   days 의 숫자는 요일입니다. 1=월 … 5=금 (토·일은 학교·학원이 없어요)

   아래 schoolWeeks 는 그날그날 학교 시간표입니다. 주간학습안내를 받으면
   날짜별로 morning(아침활동) · periods(교시) · prep(준비물)을 적어 두면
   대시보드 '오늘' 탭과 '준비' 탭에 그날 것만 나옵니다.
   주간학습안내 한 장이 한 덩어리({ from, to, days })이고, 새 안내가 오면
   지난 덩어리는 그대로 두고 뒤에 이어 붙이면 됩니다. 그래야 오늘(지난 주) 시간표가
   사라지지 않고, '이번 주 시간표' 시트는 오늘이 속한 주를 골라 보여 줍니다. */
(function () {
  'use strict';

  window.FamilySchedule = {
    semester: '2학기',
    kids: {
      jjini: {
        id: 'jjini',
        name: '찌니',
        char: 'pikachu',
        days: {
          1: { school: '13:40', items: [{ name: '영어', start: '16:20', end: '17:30' }] },
          2: { school: '13:40', items: [{ name: '검도', start: '16:30', end: '17:30' }, { name: '줄넘기', start: '18:20', end: '19:20' }] },
          3: { school: '13:40', items: [{ name: '재능', start: '15:30', end: '15:50' }, { name: '영어', start: '16:20', end: '17:30' }] },
          4: { school: '14:30', items: [{ name: '검도', start: '16:30', end: '17:30' }, { name: '줄넘기', start: '18:20', end: '19:20' }] },
          5: { school: '13:40', items: [{ name: '줄넘기', start: '14:10', end: '15:10' }] }
        }
      }
    },
    /** 과목별 파스텔 색 (CSS 클래스 접미사) */
    colors: {
      영어: 'violet',
      줄넘기: 'amber',
      검도: 'mint',
      재능: 'orange',
      국어: 'pink',
      수학: 'blue',
      과학: 'mint',
      사회: 'orange',
      도덕: 'violet',
      음악: 'amber',
      미술: 'pink',
      체육: 'mint',
      자율: 'violet',
      진로: 'violet'
    },

    /* 그날그날 학교 시간표 (주간학습안내 기준) — 주간학습안내 한 장이 한 덩어리입니다.
       · periods : 1교시부터 차례로 { subject, note(선택), test(수행평가 이름, 선택) }
       · prep    : 그날 학교에 챙길 준비물 [{ id, label, emoji }] — '준비' 탭 체크 항목이 됩니다
       · school  : (선택) 그날만 다른 하교 시각 — 예: 5교시만 하는 날 '13:40'. 없으면 요일 기본 시간
       · holiday : (선택) 공휴일·휴업일 이름 — 예: '성탄절'. 그날은 시간표·등교 대신 휴업으로 보여 줍니다
       · 지난 주 덩어리는 지우지 말고 그대로 두세요. 오늘 시간표가 그 주에 있을 수 있어요. */
    schoolWeeks: [
      {
        from: '2026-12-07',
        to: '2026-12-11',
        days: {
          '2026-12-07': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '국어' },
              { subject: '국어' },
              { subject: '음악', note: '음악회 발표' },
              { subject: '수학' },
              { subject: '사회' }
            ],
            prep: []
          },
          '2026-12-08': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '국어' },
              { subject: '영어', test: "Culture, Let's Try!" },
              { subject: '국어' },
              { subject: '사회' },
              { subject: '사회' }
            ],
            prep: []
          },
          '2026-12-09': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '자율', note: '전교임원선거' },
              { subject: '자율', note: '전교임원선거' },
              { subject: '수학' },
              { subject: '수학' },
              { subject: '사회' }
            ],
            prep: []
          },
          '2026-12-10': {
            morning: [{ text: '독서기록장 제출', strong: true }],
            periods: [
              { subject: '과학', test: '실천하는 과학' },
              { subject: '국어' },
              { subject: '국어' },
              { subject: '자율', note: '통일 교육' },
              { subject: '미술', note: '세계 명절 음식 모형 만들기' },
              { subject: '미술', note: '세계 명절 음식 모형 만들기' }
            ],
            prep: [
              { id: 'school-reading-log', label: '독서기록장 제출', emoji: '📖' },
              { id: 'school-holiday-food-art', label: '세계 명절 음식 그림', emoji: '🎨' }
            ]
          },
          '2026-12-11': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '사회' },
              { subject: '체육' },
              { subject: '영어', test: "Project, Let's Check!" },
              { subject: '수학' },
              { subject: '음악' }
            ],
            prep: [
              { id: 'school-comfy-clothes', label: '활동하기 편한 복장', emoji: '🧥' }
            ]
          }
        }
      },
      {
        from: '2026-12-14',
        to: '2026-12-18',
        days: {
          '2026-12-14': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '국어' },
              { subject: '국어' },
              { subject: '수학' },
              { subject: '음악', note: '눈꽃송이' },
              { subject: '진로', note: '진로교육·진로활동' }
            ],
            prep: []
          },
          '2026-12-15': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '과학' },
              { subject: '영어' },
              { subject: '국어' },
              { subject: '국어' },
              { subject: '음악', note: '눈꽃송이' }
            ],
            prep: []
          },
          '2026-12-16': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '사회' },
              { subject: '체육' },
              { subject: '사회' },
              { subject: '국어' },
              { subject: '국어' }
            ],
            prep: [
              { id: 'school-comfy-clothes', label: '활동하기 편한 복장', emoji: '🧥' }
            ]
          },
          '2026-12-17': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '과학' },
              { subject: '수학' },
              { subject: '수학' },
              { subject: '사회' },
              { subject: '사회' },
              { subject: '자율', note: '통일교육·자율자치활동' }
            ],
            prep: []
          },
          '2026-12-18': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '사회' },
              { subject: '체육' },
              { subject: '도덕' },
              { subject: '수학' },
              { subject: '음악', note: '기악 합주 꼬마 눈사람' }
            ],
            prep: [
              { id: 'school-comfy-clothes', label: '활동하기 편한 복장', emoji: '🧥' }
            ]
          }
        }
      },
      {
        from: '2026-12-21',
        to: '2026-12-25',
        days: {
          '2026-12-21': {
            morning: [{ text: '세줄 쓰기' }, { text: '독서' }],
            periods: [
              { subject: '국어' },
              { subject: '국어' },
              { subject: '미술', note: '디지털 도구로 그리는 그림' },
              { subject: '미술', note: '그림판으로 그리기' },
              { subject: '음악', note: '기악 합주 꼬마 눈사람' }
            ],
            prep: []
          },
          '2026-12-22': {
            morning: [{ text: '독서' }],
            periods: [
              { subject: '수학' },
              { subject: '영어' },
              { subject: '국어' },
              { subject: '국어' },
              { subject: '음악', note: '자람 확인하기' }
            ],
            prep: []
          },
          '2026-12-23': {
            morning: [{ text: '독서' }],
            periods: [
              { subject: '사회' },
              { subject: '체육' },
              { subject: '국어' },
              { subject: '국어' },
              { subject: '자율', note: '경제금융교육·모둠별 보드게임' }
            ],
            prep: [
              { id: 'school-comfy-clothes', label: '활동하기 편한 복장', emoji: '🧥' }
            ]
          },
          '2026-12-24': {
            school: '13:40',
            morning: [{ text: '독서' }],
            periods: [
              { subject: '과학', note: '단원 마무리·과학책 읽기' },
              { subject: '수학' },
              { subject: '미술', note: '겨울 장식품 만들기' },
              { subject: '미술', note: '겨울 장식품 만들기' },
              { subject: '체육' }
            ],
            prep: [
              { id: 'school-comfy-clothes', label: '활동하기 편한 복장', emoji: '🧥' }
            ]
          },
          '2026-12-25': {
            holiday: '성탄절'
          }
        }
      }
    ],

    /** 그날이 들어 있는 주간학습안내 주차 (없으면 null) */
    schoolWeekOf: function (dateISO) {
      var weeks = window.FamilySchedule.schoolWeeks || [];
      for (var i = 0; i < weeks.length; i++) {
        var w = weeks[i];
        if (w && dateISO >= w.from && dateISO <= w.to) return w;
      }
      return null;
    },

    /** '이번 주 시간표' 시트에 보여 줄 주차
        오늘이 속한 주 → 없으면 오늘 뒤에 시작하는 가장 가까운 주 → 그것도 없으면 마지막 주 */
    schoolWeekFor: function (dateISO) {
      var weeks = (window.FamilySchedule.schoolWeeks || []).filter(function (w) {
        return w && w.days;
      });
      var own = window.FamilySchedule.schoolWeekOf(dateISO);
      if (own) return own;
      var later = null;
      for (var i = 0; i < weeks.length; i++) {
        if (weeks[i].from > dateISO && (!later || weeks[i].from < later.from)) later = weeks[i];
      }
      if (later) return later;
      return weeks.length ? weeks[weeks.length - 1] : null;
    },

    /** 그날의 학교 시간표 (없는 날은 null) */
    schoolDay: function (dateISO) {
      var week = window.FamilySchedule.schoolWeekOf(dateISO);
      return (week && week.days && week.days[dateISO]) || null;
    },

    /** 그날이 공휴일·휴업일이면 이름(예: '성탄절'), 아니면 null */
    schoolHoliday: function (dateISO) {
      var entry = window.FamilySchedule.schoolDay(dateISO);
      return (entry && entry.holiday) || null;
    },

    /** 그날의 하교 시각 — 그날 안내(school)가 있으면 그 시각, 없으면 요일 기본 시간 (없는 날은 null) */
    schoolEndOf: function (dateISO) {
      var entry = window.FamilySchedule.schoolDay(dateISO);
      if (entry && entry.holiday) return null;
      if (entry && entry.school) return entry.school;
      var p = String(dateISO).split('-');
      var dow = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0).getDay();
      var kid = window.FamilySchedule.kids && window.FamilySchedule.kids.jjini;
      var day = kid && kid.days && kid.days[dow];
      return (day && day.school) || null;
    },

    /** 오늘 이후 가장 가까운 학교 시간표 날짜 (공휴일·휴업일은 건너뜀, 없으면 null) */
    nextSchoolDay: function (dateISO) {
      var weeks = window.FamilySchedule.schoolWeeks || [];
      var best = null;
      for (var i = 0; i < weeks.length; i++) {
        var days = (weeks[i] && weeks[i].days) || {};
        var keys = Object.keys(days);
        for (var j = 0; j < keys.length; j++) {
          if (days[keys[j]] && days[keys[j]].holiday) continue;
          if (keys[j] >= dateISO && (!best || keys[j] < best)) best = keys[j];
        }
      }
      return best;
    }
  };
})();
