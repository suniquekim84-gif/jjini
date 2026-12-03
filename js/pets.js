/* 찌니 대시보드 — 파트너 캐릭터 & 진화 도감
   ------------------------------------------------------------------
   별을 모으면 지금 파트너 캐릭터의 EXP 가 함께 올라요. 50 EXP 를 채우면
   그 진화 라인이 도감에 등록되고, 새 파트너를 골라 다시 키울 수 있습니다.

   · 포켓몬 라인 : PokéAPI 공식 일러스트(raw.githubusercontent.com)를 쓰고,
                   그림을 못 불러오면 이 파일 안의 알(egg) SVG 로 대신 보여요.
   · 냥코·공룡·로봇 라인 : 인라인 SVG 로 직접 그려서 언제나 깨지지 않아요.
   · 이 파일은 화면에 그릴 그림·이름만 담당합니다. EXP·도감 기록은 store.js.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var TOTAL = 50;   /* 파트너 한 마리를 완성하는 EXP (별 50개 = 1주일) */

  var POKE_ART = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ==================================================================
     로스터 (진화 라인 9개)
     ================================================================== */
  var ROUTES = [
    {
      id: 'pichu', group: 'pokemon', name: '피츄',
      stages: [
        { name: '피츄', dex: 172, color: '#FFD93B' },
        { name: '피카츄', dex: 25, color: '#FFD93B' },
        { name: '라이츄', dex: 26, color: '#F3B33C' }
      ]
    },
    {
      id: 'charmander', group: 'pokemon', name: '파이리',
      stages: [
        { name: '파이리', dex: 4, color: '#F6A15C' },
        { name: '리자드', dex: 5, color: '#EE7A4F' },
        { name: '리자몽', dex: 6, color: '#E4683C' }
      ]
    },
    {
      id: 'squirtle', group: 'pokemon', name: '꼬부기',
      stages: [
        { name: '꼬부기', dex: 7, color: '#7ECBE8' },
        { name: '어니부기', dex: 8, color: '#7CA8E0' },
        { name: '거북왕', dex: 9, color: '#5F86CE' }
      ]
    },
    {
      id: 'bulbasaur', group: 'pokemon', name: '이상해씨',
      stages: [
        { name: '이상해씨', dex: 1, color: '#8FD3A0' },
        { name: '이상해풀', dex: 2, color: '#6FC08B' },
        { name: '이상해꽃', dex: 3, color: '#5AAE7E' }
      ]
    },
    {
      id: 'eevee', group: 'pokemon', name: '이브이',
      stages: [
        { name: '이브이', dex: 133, color: '#D9B27C' },
        { name: '님피아', dex: 700, color: '#F6B6CE' }
      ]
    },
    {
      id: 'dratini', group: 'pokemon', name: '미뇽',
      stages: [
        { name: '미뇽', dex: 147, color: '#9DB8F0' },
        { name: '신뇽', dex: 148, color: '#9DB8F0' },
        { name: '망나뇽', dex: 149, color: '#E8A15C' }
      ]
    },
    {
      id: 'nyanko', group: 'nyanko', name: '냥코',
      stages: [
        { name: '아기 냥코', draw: 'nyanko1', color: '#F3E3C3' },
        { name: '탱크 냥코', draw: 'nyanko2', color: '#C3CEDB' },
        { name: '킹 냥코', draw: 'nyanko3', color: '#FFD25E' }
      ]
    },
    {
      id: 'dino', group: 'dino', name: '공룡',
      stages: [
        { name: '아기 티라노', draw: 'dino1', color: '#A8E0B4' },
        { name: '뿔 공룡', draw: 'dino2', color: '#F7C08A' },
        { name: '메가 티라노', draw: 'dino3', color: '#6FB7A0' }
      ]
    },
    {
      id: 'robot', group: 'robot', name: '로봇',
      stages: [
        { name: '미니 봇', draw: 'robot1', color: '#BFD9F5' },
        { name: '부스터 봇', draw: 'robot2', color: '#A9C4EE' },
        { name: '우주 메카', draw: 'robot3', color: '#9AA8E8' }
      ]
    }
  ];

  var GROUP_LABEL = { pokemon: '포켓몬', nyanko: '냥코', dino: '공룡', robot: '로봇' };

  function route(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return ROUTES[i];
    return null;
  }

  function thresholds(r) { return r.stages.length <= 2 ? [25] : [15, 35]; }

  /** 지금 EXP 가 몇 번째 모습인지 (0부터) */
  function stageIndex(r, xp) {
    if (!r) return 0;
    var steps = thresholds(r);
    var idx = 0;
    for (var i = 0; i < steps.length; i++) if (xp >= steps[i]) idx = i + 1;
    return Math.min(idx, r.stages.length - 1);
  }

  /** 다음 진화(또는 완성)까지 필요한 EXP 값 (이미 완성했으면 null) */
  function nextAt(r, xp) {
    var steps = thresholds(r).concat([TOTAL]);
    for (var i = 0; i < steps.length; i++) if (xp < steps[i]) return steps[i];
    return null;
  }

  function lineText(r) {
    return r ? r.stages.map(function (s) { return s.name; }).join(' → ') : '';
  }

  /* ==================================================================
     그림 — 포켓몬은 공식 일러스트 + 알 SVG 대비, 나머지는 인라인 SVG
     ================================================================== */
  function shadow() {
    return '<ellipse cx="60" cy="108" rx="27" ry="4.2" fill="#C9A882" opacity=".14"/>';
  }

  /** 그림을 불러오지 못했을 때 보여 줄 알 — 이름 색으로 만든 귀여운 대타 */
  function eggSvg(st) {
    var c = st.color || '#FFD93B';
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M60 14 C83 14 97 45 97 70 C97 93 80 105 60 105 C40 105 23 93 23 70 C23 45 37 14 60 14 Z" fill="' + c + '" opacity=".92"/>' +
      '<path d="M60 14 C83 14 97 45 97 70 C97 93 80 105 60 105 C40 105 23 93 23 70 C23 45 37 14 60 14 Z" fill="none" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="3"/>' +
      '<ellipse cx="45" cy="42" rx="9" ry="6" fill="#FFFFFF" opacity=".45" transform="rotate(-24 45 42)"/>' +
      '<ellipse cx="50" cy="64" rx="2.8" ry="3.4" fill="#4A3A30"/>' +
      '<ellipse cx="70" cy="64" rx="2.8" ry="3.4" fill="#4A3A30"/>' +
      '<path d="M54 76 q6 5 12 0" stroke="#4A3A30" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      '<circle cx="42" cy="72" r="4.2" fill="#F8AEBE" opacity=".8"/>' +
      '<circle cx="78" cy="72" r="4.2" fill="#F8AEBE" opacity=".8"/>' +
      '</svg>';
  }

  /* ---------------- 냥코 스타일 (둥글고 무표정한 하얀 냥코) ---------------- */
  function nyankoFace(happy) {
    var eyes = happy
      ? '<path d="M45 58 q4 -6 8 0" stroke="#3A342E" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
        '<path d="M67 58 q4 -6 8 0" stroke="#3A342E" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
      : '<ellipse cx="49" cy="58" rx="3.1" ry="3.8" fill="#3A342E"/>' +
        '<ellipse cx="71" cy="58" rx="3.1" ry="3.8" fill="#3A342E"/>';
    return eyes +
      '<path d="M54.6 68 q2.7 2.8 5.4 0 q2.7 2.8 5.4 0" fill="none" stroke="#B79A86" stroke-width="1.9" stroke-linecap="round"/>' +
      '<path d="M27 62 h-8 M27 68 h-7 M93 62 h8 M93 68 h7" stroke="#E4DAC6" stroke-width="2" stroke-linecap="round"/>' +
      '<ellipse cx="37" cy="67" rx="5" ry="3.2" fill="#F8C9D6" opacity=".9"/>' +
      '<ellipse cx="83" cy="67" rx="5" ry="3.2" fill="#F8C9D6" opacity=".9"/>';
  }

  function nyanko1() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M88 92 q13 -3 11 -14" fill="none" stroke="#F3EADA" stroke-width="7.5" stroke-linecap="round"/>' +
      '<path d="M36 42 L33 20 L55 32 Z" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path d="M84 42 L87 20 L65 32 Z" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path d="M40 37 L38 26 L49 32 Z" fill="#F8C9D6"/>' +
      '<path d="M80 37 L82 26 L71 32 Z" fill="#F8C9D6"/>' +
      '<ellipse cx="60" cy="90" rx="26" ry="18" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.6"/>' +
      '<ellipse cx="49" cy="104" rx="8" ry="5" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.2"/>' +
      '<ellipse cx="71" cy="104" rx="8" ry="5" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.2"/>' +
      '<ellipse cx="60" cy="60" rx="31" ry="28" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.6"/>' +
      nyankoFace(false) +
      '</svg>';
  }

  function nyanko2() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<rect x="22" y="88" width="76" height="19" rx="9.5" fill="#8C97A6"/>' +
      '<circle cx="34" cy="97.5" r="4.6" fill="#CBD4DE"/><circle cx="50" cy="97.5" r="4.6" fill="#CBD4DE"/>' +
      '<circle cx="70" cy="97.5" r="4.6" fill="#CBD4DE"/><circle cx="86" cy="97.5" r="4.6" fill="#CBD4DE"/>' +
      '<rect x="84" y="60" width="20" height="9" rx="4.5" fill="#8C97A6"/>' +
      '<rect x="33" y="64" width="54" height="28" rx="13" fill="#B9C4D0" stroke="#93A0AE" stroke-width="2.4"/>' +
      '<rect x="44" y="73" width="32" height="11" rx="3" fill="#DCE4EC"/>' +
      '<path d="M37 34 L33 16 L53 27 Z" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path d="M83 34 L87 16 L67 27 Z" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<ellipse cx="60" cy="54" rx="28" ry="25" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.6"/>' +
      '<path d="M32 54 a28 26 0 0 1 56 0 z" fill="#A9B6C4" stroke="#8290A0" stroke-width="2.2"/>' +
      '<circle cx="60" cy="31" r="3.4" fill="#FFD25E" stroke="#D9A62A" stroke-width="1.4"/>' +
      '<rect x="30" y="50" width="60" height="5" rx="2.5" fill="#8290A0"/>' +
      nyankoFace(false) +
      '<path d="M44 26 h10 M68 26 h10" stroke="#DCE4EC" stroke-width="2.4" stroke-linecap="round"/>' +
      '</svg>';
  }

  function nyanko3() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M32 64 q28 -8 56 0 l7 36 q-35 9 -70 0 z" fill="#E2574C" opacity=".92"/>' +
      '<path d="M32 64 q28 -8 56 0 l7 36 q-35 9 -70 0 z" fill="none" stroke="#C2433A" stroke-width="2"/>' +
      '<circle cx="60" cy="86" r="4" fill="#FFD25E"/>' +
      '<path d="M36 44 L33 24 L54 34 Z" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path d="M84 44 L87 24 L66 34 Z" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<ellipse cx="60" cy="60" rx="30" ry="27" fill="#FFFDF6" stroke="#E4DAC6" stroke-width="2.6"/>' +
      '<path d="M40 36 l-1 -15 8.5 7 6 -13 6.5 13 6.5 -13 6 13 8.5 -7 -1 15 z" fill="#FFC93B" stroke="#E0A61E" stroke-width="2" stroke-linejoin="round"/>' +
      '<circle cx="43" cy="30" r="2.3" fill="#FFF3C4"/><circle cx="60" cy="26" r="2.3" fill="#FFF3C4"/><circle cx="77" cy="30" r="2.3" fill="#FFF3C4"/>' +
      nyankoFace(false) +
      '<path d="M95 96 v-30" stroke="#C08A3C" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M95 62 l3.4 6.4 7 .9 -5 5 1.2 7 -6.6 -3.5 -6.6 3.5 1.2 -7 -5 -5 7 -.9 z" fill="#FFD25E"/>' +
      '</svg>';
  }

  /* ---------------- 공룡 라인 ---------------- */
  function dino1() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M82 90 q18 5 20 -7 q2 -11 -9 -9" fill="#A8E0B4" stroke="#7FC894" stroke-width="2.4" stroke-linecap="round"/>' +
      '<ellipse cx="58" cy="86" rx="24" ry="20" fill="#A8E0B4" stroke="#7FC894" stroke-width="2.4"/>' +
      '<ellipse cx="58" cy="91" rx="14" ry="12" fill="#EAF9EE"/>' +
      '<rect x="43" y="98" width="15" height="13" rx="6.5" fill="#8FD3A0"/>' +
      '<rect x="61" y="98" width="15" height="13" rx="6.5" fill="#8FD3A0"/>' +
      /* 팔 — 몸 앞쪽에 보이도록 */
      '<path d="M37 82 q-9 5 -6 14" stroke="#8FD3A0" stroke-width="9" stroke-linecap="round" fill="none"/>' +
      '<path d="M79 82 q9 5 6 14" stroke="#8FD3A0" stroke-width="9" stroke-linecap="round" fill="none"/>' +
      '<circle cx="30" cy="97" r="3" fill="#7FC894"/><circle cx="86" cy="97" r="3" fill="#7FC894"/>' +
      '<path d="M54 18 l7 10 h-14 z" fill="#7FC894"/>' +
      '<path d="M70 22 l6 9 h-12 z" fill="#7FC894"/>' +
      '<ellipse cx="56" cy="50" rx="30" ry="26" fill="#A8E0B4" stroke="#7FC894" stroke-width="2.4"/>' +
      /* 주둥이 */
      '<ellipse cx="63" cy="61" rx="18" ry="13" fill="#CDF1D6"/>' +
      '<circle cx="45" cy="45" r="6" fill="#2F4A38"/><circle cx="47" cy="42.6" r="2" fill="#FFFFFF"/>' +
      '<circle cx="70" cy="45" r="6" fill="#2F4A38"/><circle cx="72" cy="42.6" r="2" fill="#FFFFFF"/>' +
      '<circle cx="57" cy="58" r="1.7" fill="#6CB884"/><circle cx="67" cy="58" r="1.7" fill="#6CB884"/>' +
      /* 웃는 입 + 이빨 */
      '<path d="M53 65 q8 8 16 0" stroke="#4E9884" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '<path d="M57 67 l2.6 5 2.6 -5 z" fill="#FFFFFF" stroke="#8FD3A0" stroke-width="1"/>' +
      '<path d="M64 67 l2.4 4.6 2.4 -4.6 z" fill="#FFFFFF" stroke="#8FD3A0" stroke-width="1"/>' +
      '<ellipse cx="33" cy="59" rx="5" ry="3.2" fill="#F8AEBE" opacity=".75"/>' +
      '<ellipse cx="80" cy="59" rx="5" ry="3.2" fill="#F8AEBE" opacity=".75"/>' +
      '</svg>';
  }

  function dino2() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M89 92 q14 2 12 -9" fill="none" stroke="#E8A96A" stroke-width="7" stroke-linecap="round"/>' +
      '<ellipse cx="60" cy="86" rx="27" ry="20" fill="#F7C08A" stroke="#DFA165" stroke-width="2.4"/>' +
      '<ellipse cx="60" cy="91" rx="15" ry="11" fill="#FDE3C6"/>' +
      '<rect x="37" y="98" width="14" height="13" rx="6" fill="#EBB278"/>' +
      '<rect x="53" y="100" width="13" height="12" rx="6" fill="#EBB278"/>' +
      '<rect x="69" y="98" width="14" height="13" rx="6" fill="#EBB278"/>' +
      /* 프릴 — 머리 뒤 둥근 방패 */
      '<circle cx="34" cy="46" r="8" fill="#F3A96A" stroke="#DE8E52" stroke-width="2"/>' +
      '<circle cx="60" cy="34" r="8" fill="#F3A96A" stroke="#DE8E52" stroke-width="2"/>' +
      '<circle cx="86" cy="46" r="8" fill="#F3A96A" stroke="#DE8E52" stroke-width="2"/>' +
      '<path d="M60 30 C86 30 96 48 92 68 L28 68 C24 48 34 30 60 30 Z" fill="#F6B57E" stroke="#DE8E52" stroke-width="2.4"/>' +
      '<path d="M60 38 C78 38 86 50 84 64 L36 64 C34 50 42 38 60 38 Z" fill="#FFD9B4" opacity=".75"/>' +
      /* 머리 */
      '<ellipse cx="60" cy="62" rx="23" ry="19" fill="#F7C08A" stroke="#DFA165" stroke-width="2.4"/>' +
      /* 뿔 — 눈썹 위 두 개, 코 위 하나 */
      '<path d="M47 51 L42 31 L56 45 Z" fill="#FFF6E8" stroke="#DFA165" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M73 51 L78 31 L64 45 Z" fill="#FFF6E8" stroke="#DFA165" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M60 58 L64 48 L68 58 Z" fill="#FFF6E8" stroke="#DFA165" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<circle cx="50" cy="63" r="5.2" fill="#3F2F24"/><circle cx="52" cy="61" r="1.7" fill="#FFFFFF"/>' +
      '<circle cx="70" cy="63" r="5.2" fill="#3F2F24"/><circle cx="72" cy="61" r="1.7" fill="#FFFFFF"/>' +
      /* 주둥이 */
      '<ellipse cx="60" cy="74" rx="13" ry="8" fill="#FFE3C4"/>' +
      '<circle cx="56" cy="72" r="1.5" fill="#C98B54"/><circle cx="64" cy="72" r="1.5" fill="#C98B54"/>' +
      '<path d="M54 77 q6 4 12 0" stroke="#C98B54" stroke-width="2" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="37" cy="70" rx="4.6" ry="3" fill="#F8AEBE" opacity=".7"/>' +
      '<ellipse cx="83" cy="70" rx="4.6" ry="3" fill="#F8AEBE" opacity=".7"/>' +
      '</svg>';
  }

  function dino3() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M86 88 q20 6 22 -8 q2 -12 -10 -10" fill="#6FB7A0" stroke="#4E9884" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M56 20 l7 10 h-14 z M40 30 l6 9 h-12 z M76 28 l6 9 h-12 z M32 46 l5 8 h-10 z M90 44 l5 8 h-10 z" fill="#4E9884"/>' +
      '<ellipse cx="58" cy="84" rx="26" ry="22" fill="#6FB7A0" stroke="#4E9884" stroke-width="2.4"/>' +
      '<ellipse cx="58" cy="90" rx="15" ry="13" fill="#D6F0E6"/>' +
      '<rect x="41" y="98" width="16" height="13" rx="6" fill="#5CA691"/>' +
      '<rect x="61" y="98" width="16" height="13" rx="6" fill="#5CA691"/>' +
      '<path d="M36 78 q-10 3 -8 12" stroke="#5CA691" stroke-width="8" stroke-linecap="round" fill="none"/>' +
      '<path d="M78 74 q10 2 9 10" stroke="#5CA691" stroke-width="8" stroke-linecap="round" fill="none"/>' +
      '<ellipse cx="58" cy="50" rx="31" ry="25" fill="#6FB7A0" stroke="#4E9884" stroke-width="2.4"/>' +
      '<path d="M36 42 q6 -8 14 -4" stroke="#3E7D6C" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M80 42 q-6 -8 -14 -4" stroke="#3E7D6C" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<circle cx="46" cy="46" r="5.4" fill="#1F3B34"/><circle cx="48" cy="44" r="1.8" fill="#FFFFFF"/>' +
      '<circle cx="72" cy="46" r="5.4" fill="#1F3B34"/><circle cx="74" cy="44" r="1.8" fill="#FFFFFF"/>' +
      '<path d="M46 62 q14 16 28 0 z" fill="#3E2A24"/>' +
      '<path d="M50 63 l3 5 3 -5 z M58 64 l3 5 3 -5 z M66 63 l3 4.4 2.6 -4.4 z" fill="#FFFFFF"/>' +
      '<path d="M48 60 q10 3 20 0" stroke="#4E9884" stroke-width="2" fill="none" stroke-linecap="round"/>' +
      '</svg>';
  }

  /* ---------------- 로봇 라인 ---------------- */
  function robot1() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M60 20 v-8" stroke="#8FB2DB" stroke-width="3" stroke-linecap="round"/>' +
      '<circle cx="60" cy="10" r="4.4" fill="#FFD25E" stroke="#E0A61E" stroke-width="1.4"/>' +
      '<rect x="27" y="32" width="9" height="14" rx="4.5" fill="#9FB6D8"/>' +
      '<rect x="84" y="32" width="9" height="14" rx="4.5" fill="#9FB6D8"/>' +
      '<rect x="35" y="22" width="50" height="38" rx="13" fill="#CFE4FA" stroke="#8FB2DB" stroke-width="2.4"/>' +
      '<circle cx="50" cy="38" r="6" fill="#5B79A8"/><circle cx="52" cy="36" r="2" fill="#FFFFFF"/>' +
      '<circle cx="70" cy="38" r="6" fill="#5B79A8"/><circle cx="72" cy="36" r="2" fill="#FFFFFF"/>' +
      '<path d="M52 48 q8 4 16 0" stroke="#8FB2DB" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '<rect x="21" y="60" width="10" height="24" rx="5" fill="#9FB6D8"/>' +
      '<rect x="89" y="60" width="10" height="24" rx="5" fill="#9FB6D8"/>' +
      '<rect x="34" y="60" width="52" height="36" rx="12" fill="#BFD9F5" stroke="#8FB2DB" stroke-width="2.4"/>' +
      '<rect x="44" y="70" width="32" height="15" rx="4" fill="#EAF4FF"/>' +
      '<path d="M60 83 C53 78 53 72 60 74 C67 72 67 78 60 83 Z" fill="#FF8FA3"/>' +
      '<rect x="45" y="96" width="13" height="12" rx="5" fill="#9FB6D8"/>' +
      '<rect x="62" y="96" width="13" height="12" rx="5" fill="#9FB6D8"/>' +
      '</svg>';
  }

  function robot2() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M20 66 q-8 8 -2 18 q6 -6 4 -18 z" fill="#FFB347" opacity=".9"/>' +
      '<path d="M100 66 q8 8 2 18 q-6 -6 -4 -18 z" fill="#FFB347" opacity=".9"/>' +
      '<path d="M28 58 l-14 -8 v22 z" fill="#9CB6E4" stroke="#7E9BD0" stroke-width="2"/>' +
      '<path d="M92 58 l14 -8 v22 z" fill="#9CB6E4" stroke="#7E9BD0" stroke-width="2"/>' +
      '<path d="M60 18 v-7" stroke="#7E9BD0" stroke-width="3" stroke-linecap="round"/>' +
      '<circle cx="60" cy="9" r="4" fill="#7EF0C8" stroke="#3FBB9A" stroke-width="1.4"/>' +
      '<rect x="35" y="20" width="50" height="36" rx="12" fill="#CFE0FA" stroke="#7E9BD0" stroke-width="2.4"/>' +
      '<rect x="41" y="30" width="38" height="14" rx="7" fill="#3C5687"/>' +
      '<path d="M46 37 h10 M66 37 h10" stroke="#7EF0C8" stroke-width="3.4" stroke-linecap="round"/>' +
      '<rect x="34" y="58" width="52" height="34" rx="11" fill="#A9C4EE" stroke="#7E9BD0" stroke-width="2.4"/>' +
      '<circle cx="60" cy="75" r="9" fill="#EAF4FF" stroke="#7E9BD0" stroke-width="2"/>' +
      '<path d="M60 70 v10 M55 75 h10" stroke="#FF8FA3" stroke-width="2.6" stroke-linecap="round"/>' +
      '<rect x="24" y="60" width="10" height="22" rx="5" fill="#8FA9DA"/>' +
      '<rect x="86" y="60" width="10" height="22" rx="5" fill="#8FA9DA"/>' +
      '<rect x="44" y="94" width="14" height="12" rx="5" fill="#8FA9DA"/>' +
      '<rect x="62" y="94" width="14" height="12" rx="5" fill="#8FA9DA"/>' +
      '</svg>';
  }

  function robot3() {
    return '<svg class="pet-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      shadow() +
      '<path d="M14 34 l3 6 6 .8 -4.4 4.3 1 6 -5.6 -3 -5.6 3 1 -6 -4.4 -4.3 6 -.8 z" fill="#FFE9A8"/>' +
      '<path d="M106 46 l2.4 4.8 5 .7 -3.6 3.5 .8 5 -4.6 -2.5 -4.6 2.5 .8 -5 -3.6 -3.5 5 -.7 z" fill="#FFE9A8"/>' +
      '<rect x="30" y="44" width="16" height="16" rx="5" fill="#7C8FD8" stroke="#5E71BC" stroke-width="2"/>' +
      '<rect x="74" y="44" width="16" height="16" rx="5" fill="#7C8FD8" stroke="#5E71BC" stroke-width="2"/>' +
      '<path d="M52 18 l8 -6 8 6" fill="none" stroke="#8B9BE0" stroke-width="3" stroke-linecap="round"/>' +
      '<circle cx="60" cy="12" r="3.4" fill="#FFD25E"/>' +
      '<rect x="38" y="20" width="44" height="30" rx="10" fill="#B9C6F5" stroke="#7C8FD8" stroke-width="2.4"/>' +
      '<path d="M44 30 h32 l-4 8 h-24 z" fill="#2F3E6E"/>' +
      '<path d="M48 34 h24" stroke="#7EF0C8" stroke-width="2.6" stroke-linecap="round"/>' +
      '<rect x="34" y="52" width="52" height="38" rx="10" fill="#9AA8E8" stroke="#7C8FD8" stroke-width="2.4"/>' +
      '<circle cx="60" cy="70" r="10" fill="#2F3E6E"/>' +
      '<circle cx="60" cy="70" r="4.6" fill="#7EF0C8"/>' +
      '<path d="M45 82 h30" stroke="#7EF0C8" stroke-width="2.4" stroke-linecap="round"/>' +
      '<rect x="24" y="54" width="11" height="26" rx="5.5" fill="#7C8FD8"/>' +
      '<rect x="85" y="54" width="11" height="26" rx="5.5" fill="#7C8FD8"/>' +
      '<rect x="42" y="90" width="15" height="14" rx="5" fill="#7C8FD8"/>' +
      '<rect x="63" y="90" width="15" height="14" rx="5" fill="#7C8FD8"/>' +
      '</svg>';
  }

  var CUSTOM = {
    nyanko1: nyanko1, nyanko2: nyanko2, nyanko3: nyanko3,
    dino1: dino1, dino2: dino2, dino3: dino3,
    robot1: robot1, robot2: robot2, robot3: robot3
  };

  /**
   * 캐릭터 그림 한 개.
   * 포켓몬은 공식 일러스트를 먼저 보여 주고, 못 불러오면 알 SVG 가 그대로 남습니다.
   */
  function figure(routeId, stageIdx, cls) {
    var r = route(routeId);
    if (!r) return '';
    var i = Math.max(0, Math.min(r.stages.length - 1, Number(stageIdx) || 0));
    var st = r.stages[i];
    var frame;
    if (st.dex) {
      frame = '<span class="pet-frame">' +
          '<span class="pet-fallback">' + eggSvg(st) + '</span>' +
          '<img class="pet-img" alt="' + esc(st.name) + '" src="' + POKE_ART + st.dex + '.png" ' +
            'loading="lazy" decoding="async" ' +
            'onload="this.parentNode.classList.add(\'is-loaded\')" ' +
            'onerror="this.parentNode.classList.add(\'is-fallback\'); this.remove();">' +
        '</span>';
    } else {
      frame = '<span class="pet-frame">' + (CUSTOM[st.draw] || eggSvg)(st) + '</span>';
    }
    return '<span class="pet-figure' + (cls ? ' ' + cls : '') + '" data-group="' + r.group + '" ' +
      'style="--pet-tone:' + (st.color || '#FFD93B') + '">' + frame + '</span>';
  }

  /* ==================================================================
     응원 대사 — 쓰다듬기 / 간식주기
     ================================================================== */
  var CHEER = {
    pokemon: {
      pet: [
        '{name}가 눈을 감고 기분 좋아 보여요 ✨',
        '{name}의 머리를 쓰다듬었어요. 폭신폭신!',
        '{name}가 손끝을 콕 하고 물었어요 😆',
        '{name}가 칭찬받고 힘이 났어요! ⚡'
      ],
      snack: [
        '{name}가 간식을 냠냠! 기운이 올라갔어요 🍪',
        '{name}가 맛있어서 꼬리를 흔들어요 🎵',
        '냠냠! {name}가 배부르다고 해요 😋',
        '{name}가 간식 반쪽을 남겨 두고 싶대요 🥠'
      ]
    },
    nyanko: {
      pet: [
        '{name}가 무표정하게 쓰다듬어지는 걸 좋아해요 ✨',
        '{name}가 "냐~" 하고 아주 작게 울었어요',
        '{name}가 눈을 가늘게 떴어요. 기분 좋다는 뜻이래요',
        '{name}의 볼을 살살 눌렀어요. 말랑말랑!'
      ],
      snack: [
        '{name}가 생선 간식을 냠냠! 🐟',
        '{name}가 간식을 다 먹고도 더 달라고 쳐다봐요 👀',
        '{name}가 그릇을 깨끗이 비웠어요',
        '{name}가 만족해서 그 자리에 드러누웠어요 😴'
      ]
    },
    dino: {
      pet: [
        '{name}가 "끼룩!" 하고 기분 좋게 울었어요 ✨',
        '{name}의 등에 손을 대니 따뜻해요',
        '{name}가 꼬리를 살랑살랑 흔들어요',
        '{name}의 머리를 쓰다듬자 눈이 동그래졌어요'
      ],
      snack: [
        '{name}가 간식을 한입에 꿀꺽! 🍖',
        '{name}가 맛있어서 발을 구르고 있어요',
        '{name}의 볼이 빵빵해졌어요 😋',
        '{name}가 간식을 먹고 더 힘이 세졌어요!'
      ]
    },
    robot: {
      pet: [
        '{name}의 머리를 쓰다듬자 삐- 소리가 났어요 ✨',
        '{name}가 좋아서 안테나를 흔들어요',
        '{name}가 "고마워!" 하고 전구를 깜빡여요 💡',
        '{name}의 볼을 닦아 주었어요. 반짝반짝!'
      ],
      snack: [
        '{name}가 배터리를 냠냠! 충전 완료 🔋',
        '{name}의 눈이 초록빛으로 반짝여요',
        '{name}가 간식을 먹고 힘이 100%가 되었어요',
        '{name}가 "맛있다!" 를 세 번 깜빡였어요'
      ]
    }
  };

  /** 응원 한마디 (같은 말이 연달아 나오지 않게 앞의 것과 다른 걸 고릅니다) */
  function cheer(kind, routeId, stageIdx) {
    var r = route(routeId);
    if (!r) return '';
    var set = (CHEER[r.group] || CHEER.pokemon)[kind] || CHEER.pokemon.pet;
    var st = r.stages[Math.max(0, Math.min(r.stages.length - 1, Number(stageIdx) || 0))];
    var pick = set[Math.floor(Math.random() * set.length)];
    if (set.length > 1 && pick === cheer.last) pick = set[(set.indexOf(pick) + 1) % set.length];
    cheer.last = pick;
    return pick.replace(/\{name\}/g, st.name);
  }

  /** 진화했을 때 / 도감을 완성했을 때의 인사 */
  function evolveLine(routeId, stageIdx) {
    var r = route(routeId);
    if (!r) return '';
    var st = r.stages[Math.max(0, Math.min(r.stages.length - 1, Number(stageIdx) || 0))];
    return st.name + '로 진화했어요!';
  }

  window.FamilyPets = {
    TOTAL: TOTAL,
    routes: function () { return ROUTES.slice(); },
    route: route,
    groupLabel: function (id) {
      var r = route(id);
      return r ? (GROUP_LABEL[r.group] || '') : '';
    },
    stages: function (routeId) { var r = route(routeId); return r ? r.stages.slice() : []; },
    stageCount: function (routeId) { var r = route(routeId); return r ? r.stages.length : 0; },
    stageIndex: stageIndex,
    nextAt: nextAt,
    thresholds: thresholds,
    lineText: lineText,
    stageName: function (routeId, stageIdx) {
      var r = route(routeId);
      if (!r) return '';
      return r.stages[Math.max(0, Math.min(r.stages.length - 1, Number(stageIdx) || 0))].name;
    },
    stageNameOfXp: function (routeId, xp) {
      var r = route(routeId);
      return r ? stageIndex(r, xp) : 0;
    },
    figure: figure,
    figureOf: function (routeId, xp, cls) {
      var r = route(routeId);
      return figure(routeId, r ? stageIndex(r, xp) : 0, cls);
    },
    cheer: cheer,
    evolveLine: evolveLine
  };
})();
