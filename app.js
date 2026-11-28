/* =========================================================
   강의 스케줄러
   - 데이터는 이 브라우저(localStorage)에 저장됩니다.
   ========================================================= */

const STORE_KEY = 'lectureScheduler.v1';
const DEFAULT_TITLE = 'My Page';
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const ICAL_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const COLORS = ['#4a7bd0', '#3b9c6e', '#d9822b', '#c2508a', '#7a5bc7', '#2a9bb0', '#c94f4f', '#8a8780'];
const ICONS = ['', '📝', '📌', '📚', '✏️', '💼', '☕', '🍽️', '🏃', '🎂', '🎉', '✈️', '🏥', '🛒', '🎵', '💡', '❤️'];
// 접힌 주에서 하루에 보여줄 일정 수 (탭별)
const MAX_FOLDED = {
  all: 4,      // 나의 일정 (강의 + 개인 합쳐서)
  lecture: 3,  // 강의 일정
  personal: 4, // 개인 일정
};

/* ---------- 데이터 ---------- */
let data = loadData();

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved && Array.isArray(saved.lectures) && Array.isArray(saved.personals)) {
      saved.weekMemos = saved.weekMemos || {};   // 주간 메모 { '주 시작일(일요일)': '메모' }
      saved.monthMemos = saved.monthMemos || {}; // 월간 메모 { '2026-11': ['메모', ...] }
      saved.goals = saved.goals || {};           // 원단 목표 { '2027': { title, blocks: [...] } }
      saved.appTitle = saved.appTitle || DEFAULT_TITLE;
      saved.records = saved.records || {};       // 기록 { '2026-11-28': [노트, ...] }
      saved.mindmaps = saved.mindmaps || {};     // 마인드맵 { '2026-11-28': [{ id, createdAt, root }, ...] }
      // 예전 방식(한 칸에 통째로 쓴 글)은 줄마다 메모 하나로 나눠서 옮김
      for (const [k, v] of Object.entries(saved.monthMemos)) {
        if (typeof v === 'string') {
          const lines = v.split('\n').map((s) => s.trim()).filter(Boolean);
          if (lines.length) saved.monthMemos[k] = lines; else delete saved.monthMemos[k];
        }
      }
      return saved;
    }
  } catch (e) { /* 저장된 값이 없거나 깨졌으면 새로 시작 */ }
  return { lectures: [], personals: [], weekMemos: {}, monthMemos: {}, goals: {}, records: {}, mindmaps: {}, appTitle: DEFAULT_TITLE };
}
function saveData() {
  localStorage.setItem(STORE_KEY, JSON.stringify(data));
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- 날짜 도우미 ---------- */
const pad = (n) => String(n).padStart(2, '0');
const toYmd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const todayYmd = () => toYmd(new Date());

/* ---------- 화면 상태 ---------- */
const now = new Date();
const view = {
  section: 'calendar',      // calendar(캘린더) | goals(원단 목표)
  goalYear: null,           // 보고 있는 목표 연도 ('2027')
  tab: 'all',               // all | lecture | personal
  year: now.getFullYear(),
  month: now.getMonth(),    // 0~11
  expanded: new Set(),      // 펼친 주의 시작일(일요일)
  monthMemoOpen: false,     // 월간 메모를 3줄 넘게 펼쳤는지
};

/* ---------- 특정 날짜의 일정 모으기 ---------- */
function eventsOn(ds) {
  const list = [];
  const dow = parseYmd(ds).getDay();

  if (view.tab !== 'personal') {
    for (const L of data.lectures) {
      const onDay = L.days.length ? L.days.includes(dow) : ds === L.startDate; // 반복 없음 = 그 날 하루
      if (ds >= L.startDate && ds <= L.endDate && onDay && !L.skip.includes(ds)) {
        const missed = (L.missed || []).includes(ds); // 미수강 표시한 수업
        list.push({ kind: 'lecture', item: L, start: L.startTime, end: L.endTime, title: L.name, color: L.color, missed });
      }
    }
  }
  if (view.tab !== 'lecture') {
    for (const P of data.personals) {
      if (P.date === ds) {
        list.push({
          kind: 'personal', item: P, title: P.title, color: P.color, icon: P.icon,
          start: P.allDay ? '' : P.startTime, end: P.allDay ? '' : P.endTime,
        });
      }
    }
  }
  // 하루 종일 → 시간 빠른 순
  return list.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
}

/* ---------- 그리기 ---------- */
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function render() {
  // 페이지 제목
  if (document.activeElement !== $('#appTitle')) $('#appTitle').value = data.appTitle;
  document.title = data.appTitle;
  // 큰 카테고리바: 캘린더 / 원단 목표 / 기록
  const isCal = view.section === 'calendar';
  document.querySelectorAll('.main-tab').forEach((t) => t.classList.toggle('active', t.dataset.section === view.section));
  $('#calendarView').hidden = !isCal;
  $('#goalsView').hidden = view.section !== 'goals';
  $('#recordsView').hidden = view.section !== 'records';
  document.querySelectorAll('.calendar-only').forEach((b) => { b.hidden = !isCal; });
  if (view.section === 'goals') { renderGoals(); return; }
  if (view.section === 'records') { renderRecords(); return; }

  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === view.tab));
  $('#monthTitle').textContent = `${view.year}. ${pad(view.month + 1)}`;
  $('#tabHint').textContent = view.tab === 'personal'
    ? '날짜를 누르면 바로 메모를 적을 수 있어요. 주 오른쪽 ▼를 누르면 상세 일정이 펼쳐져요.'
    : '날짜를 누르면 일정을 추가할 수 있어요. 주 오른쪽 ▼를 누르면 상세 일정이 펼쳐져요.';
  // 월간 메모: 보고 있는 달의 메모로 바꿔 끼움
  $('#monthMemoLabel').textContent = `${view.month + 1}월 메모`;
  renderMonthMemo();
  renderCalendar();
}
const monthKey = () => `${view.year}-${pad(view.month + 1)}`;

function renderDowRow() {
  $('#dowRow').innerHTML =
    DOW.map((d, i) => `<div class="dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</div>`).join('') +
    '<div class="dow memo-head">주간 메모</div>' +
    '<div class="dow" aria-hidden="true"></div>';
}

function renderCalendar() {
  const first = new Date(view.year, view.month, 1);
  const lastDate = new Date(view.year, view.month + 1, 0).getDate();
  const gridStart = addDays(first, -first.getDay());
  const weekCount = Math.ceil((first.getDay() + lastDate) / 7);
  const today = todayYmd();

  let html = '';
  for (let w = 0; w < weekCount; w++) {
    const weekStart = addDays(gridStart, w * 7);
    const key = toYmd(weekStart);
    const open = view.expanded.has(key);

    html += `<div class="week ${open ? 'expanded' : ''}">`;
    for (let i = 0; i < 7; i++) {
      const d = addDays(weekStart, i);
      html += renderDay(d, open, today);
    }
    const label = `${toYmd(weekStart).slice(5).replace('-', '/')}~${toYmd(addDays(weekStart, 6)).slice(5).replace('-', '/')}`;
    // 주간 메모: PC는 바로 입력, 휴대폰은 📝를 눌러 입력 창에서
    const memo = data.weekMemos[key] || '';
    html += `<div class="week-memo">
      <textarea data-memo="${key}" placeholder="이번 주 메모" aria-label="${label} 주간 메모">${esc(memo)}</textarea>
      <button type="button" class="memo-open ${memo ? 'has' : ''}" data-memo-open="${key}" aria-label="${label} 주간 메모 ${memo ? '보기' : '쓰기'}">${memo ? '📝' : '+'}</button>
    </div>`;
    html += `<button type="button" class="week-toggle" data-week="${key}" aria-expanded="${open}"
               title="${label} 상세 일정 ${open ? '접기' : '펼치기'}" aria-label="${label} 상세 일정 ${open ? '접기' : '펼치기'}">
               <span class="arrow">${open ? '▲' : '▼'}</span></button>`;
    html += '</div>';
  }
  $('#weeks').innerHTML = html;
}

function renderDay(d, open, today) {
  const ds = toYmd(d);
  const dow = d.getDay();
  const holiday = HOLIDAYS[ds];
  const cls = [
    'day',
    d.getMonth() !== view.month && 'other',
    dow === 0 && 'sun',
    dow === 6 && 'sat',
    holiday && 'holiday',
    ds === today && 'today',
  ].filter(Boolean).join(' ');

  const events = eventsOn(ds);
  let body = '';
  if (open) {
    body = events.length ? events.map(detailChip).join('') : '<span class="empty-day">일정 없음</span>';
  } else {
    // 접힌 주: 탭마다 정해진 개수까지만 (시간 순서는 유지)
    const shown = events.slice(0, MAX_FOLDED[view.tab]);
    body = shown.map(compactChip).join('');
    if (events.length > shown.length) body += `<span class="more">+${events.length - shown.length}개 더보기</span>`;
  }

  return `<div class="${cls}" data-date="${ds}">
    <div class="day-head"><span class="num">${d.getDate()}</span>${holiday ? `<span class="hol">${esc(holiday)}</span>` : ''}</div>
    <div class="events">${body}</div>
  </div>`;
}

const MISSED_MARK = '<span class="miss-mark" aria-label="미수강">✕</span>';

function chipAttrs(ev, extra = '') {
  return `class="ev ${extra} ${ev.missed ? 'missed' : ''}" data-kind="${ev.kind}" data-id="${ev.item.id}" style="--c:${ev.color}"`;
}

function compactChip(ev) {
  const tip = ev.kind === 'lecture'
    ? `${ev.missed ? '[미수강] ' : ''}${ev.title} (${ev.item.instructor || '강사 미정'}, ${ev.item.mode === 'online' ? '온라인' : '오프라인'}) ${ev.start}~${ev.end}`
    : `${ev.title} ${ev.start ? ev.start + (ev.end ? '~' + ev.end : '') : '하루 종일'}`;
  const lead = ev.kind === 'lecture'
    ? (ev.missed ? MISSED_MARK : `<span class="mode">${ev.item.mode === 'online' ? '온' : '오프'}</span>`) // 미수강이면 ✕가 온/오프 자리를 대신함
    : (ev.icon ? `<span class="ico">${ev.icon}</span>` : '');
  // 둘째 줄: 시간 · 강사명 (좁으면 끝부분부터 '…'로 줄어듦, 모바일은 시작 시간만)
  let sub = '';
  if (ev.start) {
    sub = `<span class="tm">${ev.start}</span>${ev.end ? `<span class="tm-end">~${ev.end}</span>` : ''}`;
    if (ev.kind === 'lecture' && ev.item.instructor) sub += `<span class="ins"> · ${esc(ev.item.instructor)}</span>`;
  } else if (ev.kind === 'lecture' && ev.item.instructor) {
    sub = `<span class="ins">${esc(ev.item.instructor)}</span>`;
  }
  return `<button type="button" ${chipAttrs(ev, 'two-line')} title="${esc(tip)}">
    <span class="line1">${lead}<span class="t">${esc(ev.title)}</span></span>
    ${sub ? `<span class="line2">${sub}</span>` : ''}
  </button>`;
}

// 펼친 주: 4줄 카드
//  강의: ① [온]강의명 ② 시간 ③ 강사명 ④ 장소(없으면 메모)
//  개인: ① 아이콘 제목 ② 시간 ③~④ 메모(2줄까지)
function detailChip(ev) {
  const time = !ev.start ? '하루 종일' : ev.end ? `${ev.start} ~ ${ev.end}` : ev.start;
  let lead, line3 = '', line4 = '';
  if (ev.kind === 'lecture') {
    const L = ev.item;
    lead = ev.missed ? MISSED_MARK : `<span class="mode">${L.mode === 'online' ? '온' : '오프'}</span>`;
    if (L.instructor) line3 = `<span class="dl">${esc(L.instructor)} 강사${ev.missed ? ' · 미수강' : ''}</span>`;
    else if (ev.missed) line3 = '<span class="dl">미수강</span>';
    if (L.place) line4 = `<span class="dl">📍 ${esc(L.place)}</span>`;
    else if (L.memo) line4 = `<span class="dl">${esc(L.memo)}</span>`;
  } else {
    lead = ev.icon ? `<span class="ico">${ev.icon}</span>` : '';
    if (ev.item.memo) line3 = `<span class="dl memo2">${esc(ev.item.memo)}</span>`;
  }
  return `<button type="button" ${chipAttrs(ev, 'detail')}>
    <span class="line1">${lead}<span class="t">${esc(ev.title)}</span></span>
    <span class="dl time">${time}</span>${line3}${line4}
  </button>`;
}

/* ---------- 입력 창 ---------- */
const modal = $('#eventModal');
const form = $('#eventForm');
let editing = null; // { kind, id, date } 또는 null(새 일정)

function buildPickers() {
  $('#dayChecks').innerHTML =
    '<label class="no-repeat"><input type="checkbox" name="noRepeat" />없음</label>' +
    DOW.map((d, i) => `<label><input type="checkbox" name="days" value="${i}" />${d}</label>`).join('');

  document.querySelectorAll('.swatches').forEach((box) => {
    const target = box.dataset.for;
    box.innerHTML = COLORS.map((c) =>
      `<button type="button" class="swatch" data-color="${c}" style="--c:${c}" aria-label="색 ${c}"></button>`).join('') +
      `<label class="swatch-custom" title="다른 색 고르기">+<input type="color" data-custom="${target}" /></label>`;
  });

  $('#iconPicker').innerHTML = ICONS.map((ic) =>
    `<button type="button" class="icon-opt ${ic ? '' : 'none'}" data-icon="${ic}">${ic || '없음'}</button>`).join('');
}

function setColor(name, color) {
  form.elements[name].value = color;
  const box = document.querySelector(`.swatches[data-for="${name}"]`);
  let matched = false;
  box.querySelectorAll('.swatch').forEach((s) => {
    const on = s.dataset.color.toLowerCase() === color.toLowerCase();
    s.classList.toggle('selected', on);
    if (on) matched = true;
  });
  const custom = box.querySelector('.swatch-custom');
  custom.style.background = matched ? '' : color;
  custom.style.borderStyle = matched ? 'dashed' : 'solid';
  custom.querySelector('input').value = color;
}

function setIcon(ic) {
  form.elements.icon.value = ic;
  document.querySelectorAll('.icon-opt').forEach((b) => b.classList.toggle('selected', b.dataset.icon === ic));
}

function setType(type) {
  form.querySelectorAll('input[name="type"]').forEach((r) => { r.checked = r.value === type; });
  $('#lectureFields').hidden = type !== 'lecture';
  $('#personalFields').hidden = type !== 'personal';
}
const currentType = () => form.querySelector('input[name="type"]:checked').value;

function nextLectureColor() {
  const used = data.lectures.map((L) => L.color);
  return COLORS.find((c) => !used.includes(c)) || COLORS[data.lectures.length % COLORS.length];
}

function fillLecture(L) {
  const f = form.elements;
  f.name.value = L.name;
  f.instructor.value = L.instructor;
  form.querySelectorAll('input[name="mode"]').forEach((r) => { r.checked = r.value === L.mode; });
  f.place.value = L.place;
  f.startDate.value = L.startDate;
  f.endDate.value = L.endDate;
  form.querySelectorAll('input[name="days"]').forEach((c) => { c.checked = L.days.includes(Number(c.value)); });
  setNoRepeat(L.days.length === 0);
  f.lStart.value = L.startTime;
  f.lEnd.value = L.endTime;
  f.lMemo.value = L.memo;
  setColor('lColor', L.color);
}

// 반복 '없음': 요일 선택을 풀고, 종료일 칸을 숨겨 하루짜리 강의로 만듦
function setNoRepeat(on) {
  form.elements.noRepeat.checked = on;
  if (on) form.querySelectorAll('input[name="days"]').forEach((c) => { c.checked = false; });
  $('#endDateField').hidden = on;
  $('#startDateLabel').textContent = on ? '수업 날짜' : '수업 시작일';
}

// 개인 일정 종료 시간 '없음': 시간 칸을 숨기고 시작 시간만 저장
function setNoEnd(on) {
  const f = form.elements;
  f.pNoEnd.checked = on;
  f.pEnd.hidden = on;
  $('#pNoEndText').hidden = !on;
  // '없음'을 풀었는데 칸이 비어 있으면 시작 1시간 뒤로 채워 줌
  if (!on && !f.pEnd.value && f.pStart.value) {
    const [h, m] = f.pStart.value.split(':').map(Number);
    f.pEnd.value = `${pad(Math.min(h + 1, 23))}:${pad(h >= 23 ? 59 : m)}`;
  }
}

function fillPersonal(P) {
  const f = form.elements;
  f.title.value = P.title;
  f.date.value = P.date;
  f.allDay.checked = P.allDay;
  f.pStart.value = P.startTime;
  f.pEnd.value = P.endTime || '';
  setNoEnd(!P.endTime); // 종료 시간이 없으면 '없음' 체크
  f.pMemo.value = P.memo;
  $('#pTimeRow').hidden = P.allDay;
  setIcon(P.icon);
  setColor('pColor', P.color);
}

function openNew(date) {
  editing = null;
  const ds = date || todayYmd();
  const d = parseYmd(ds);
  $('#modalTitle').textContent = '일정 추가';
  $('#typeSwitch').hidden = false;

  fillLecture({
    name: '', instructor: '', mode: 'offline', place: '',
    startDate: ds, endDate: ds, days: [], // 기본: 반복 '없음', 종료일 = 시작일
    startTime: '10:00', endTime: '11:30', memo: '', color: nextLectureColor(),
  });
  fillPersonal({ title: '', date: ds, allDay: false, startTime: '09:00', endTime: '', memo: '', icon: '', color: COLORS[4] }); // 기본: 종료 시간 '없음', 색은 퍼플
  setType(view.tab === 'lecture' ? 'lecture' : 'personal');

  $('#skipBtn').hidden = true;
  $('#deleteBtn').hidden = true;
  $('#gcalBtn').hidden = true;
  $('#copyBtn').hidden = true;
  $('#missBtn').hidden = true;
  showError('');
  modal.showModal();
}

// 복사: 지금 열린 일정의 내용을 그대로 둔 채 '새 일정' 창으로 바꿈
function onCopy() {
  if (!editing) return;
  const kind = editing.kind;
  editing = null; // 저장하면 원본은 그대로 두고 새 일정으로 추가됨
  $('#modalTitle').textContent = kind === 'lecture' ? '강의 복사 · 고친 뒤 저장하세요' : '일정 복사 · 고친 뒤 저장하세요';
  $('#skipBtn').hidden = true;
  $('#deleteBtn').hidden = true;
  $('#gcalBtn').hidden = true;
  $('#copyBtn').hidden = true;
  $('#missBtn').hidden = true;
  showError('');
  const first = form.elements[kind === 'lecture' ? 'name' : 'title'];
  first.focus();
  first.select();
  toast('복사했어요. 내용을 고친 뒤 저장하세요');
}

function openEdit(kind, id, date) {
  const item = (kind === 'lecture' ? data.lectures : data.personals).find((x) => x.id === id);
  if (!item) return;
  editing = { kind, id, date };
  $('#typeSwitch').hidden = true;
  setType(kind);

  if (kind === 'lecture') {
    fillLecture(item);
    $('#modalTitle').textContent = date ? `강의 수정 · ${date.slice(5).replace('-', '/')} 수업` : '강의 수정';
    const repeats = item.days.length > 0;
    $('#skipBtn').hidden = !date || !repeats; // 하루짜리 강의는 '삭제'만
    $('#deleteBtn').textContent = repeats ? '강의 전체 삭제' : '삭제';
    // 미수강 표시 (온라인·오프라인 모두)
    const isMissed = !!date && (item.missed || []).includes(date);
    $('#missBtn').hidden = !date; // 날짜를 눌러 연 수업에서만
    $('#missBtn').textContent = isMissed ? '↺ 미수강 해제' : '✕ 미수강 표시';
    $('#missBtn').classList.toggle('on', isMissed);
  } else {
    fillPersonal(item);
    $('#modalTitle').textContent = '개인 일정 수정';
    $('#skipBtn').hidden = true;
    $('#missBtn').hidden = true;
    $('#deleteBtn').textContent = '삭제';
  }
  $('#deleteBtn').hidden = false;
  $('#copyBtn').hidden = false;
  $('#gcalBtn').hidden = false;
  $('#gcalBtn').href = googleUrl(kind, item);
  showError('');
  modal.showModal();
}

function showError(msg) { $('#formError').textContent = msg; }

/* 폼 값 읽기 + 확인 */
function readLecture() {
  const f = form.elements;
  const days = [...form.querySelectorAll('input[name="days"]:checked')].map((c) => Number(c.value));
  const noRepeat = f.noRepeat.checked;
  if (noRepeat) f.endDate.value = f.startDate.value; // 하루짜리: 종료일 = 수업 날짜
  const L = {
    name: f.name.value.trim(),
    instructor: f.instructor.value.trim(),
    mode: form.querySelector('input[name="mode"]:checked').value,
    place: f.place.value.trim(),
    startDate: f.startDate.value,
    endDate: f.endDate.value,
    days,
    startTime: f.lStart.value,
    endTime: f.lEnd.value,
    memo: f.lMemo.value.trim(),
    color: f.lColor.value,
  };
  if (!L.name) return [null, '강의명을 입력해 주세요.'];
  if (!L.startDate || !L.endDate) return [null, noRepeat ? '수업 날짜를 골라 주세요.' : '수업 시작일과 종료일을 골라 주세요.'];
  if (L.endDate < L.startDate) return [null, '종료일이 시작일보다 빨라요.'];
  if (!days.length && !noRepeat) return [null, "반복 요일을 고르거나 '없음'을 골라 주세요."];
  if (!L.startTime || !L.endTime) return [null, '수업 시간을 입력해 주세요.'];
  if (L.endTime <= L.startTime) return [null, '종료 시간이 시작 시간보다 늦어야 해요.'];
  if (!firstOccurrence(L)) return [null, '기간 안에 고른 요일이 없어요. 날짜나 요일을 확인해 주세요.'];
  return [L, ''];
}

function readPersonal() {
  const f = form.elements;
  const P = {
    title: f.title.value.trim(),
    date: f.date.value,
    allDay: f.allDay.checked,
    startTime: f.pStart.value,
    endTime: f.pNoEnd.checked ? '' : f.pEnd.value,
    memo: f.pMemo.value.trim(),
    icon: f.icon.value,
    color: f.pColor.value,
  };
  if (!P.title) return [null, '제목을 입력해 주세요.'];
  if (!P.date) return [null, '날짜를 골라 주세요.'];
  if (!P.allDay) {
    if (!P.startTime) return [null, '시작 시간을 입력하거나 "하루 종일"을 체크해 주세요.'];
    if (!f.pNoEnd.checked && !P.endTime) return [null, '종료 시간을 입력하거나 "없음"을 체크해 주세요.'];
    if (P.endTime && P.endTime <= P.startTime) return [null, '종료 시간이 시작 시간보다 늦어야 해요.'];
  }
  return [P, ''];
}

function onSubmit(e) {
  e.preventDefault();
  const type = currentType();
  const [values, err] = type === 'lecture' ? readLecture() : readPersonal();
  if (err) { showError(err); return; }

  const list = type === 'lecture' ? data.lectures : data.personals;
  if (editing) {
    const item = list.find((x) => x.id === editing.id);
    Object.assign(item, values);
    // 수업 기간 밖으로 밀려난 휴강 기록은 정리
    if (item.skip) item.skip = item.skip.filter((s) => s >= item.startDate && s <= item.endDate);
    if (item.missed) item.missed = item.missed.filter((s) => s >= item.startDate && s <= item.endDate);
    toast('수정했어요');
  } else {
    list.push({ id: newId(), ...(type === 'lecture' ? { skip: [], missed: [] } : {}), ...values });
    toast(type === 'lecture' ? '강의를 등록했어요' : '일정을 추가했어요');
    // 지금 보고 있는 달에 새 일정이 없으면, 일정이 있는 달로 이동
    const monthStart = toYmd(new Date(view.year, view.month, 1));
    const monthEnd = toYmd(new Date(view.year, view.month + 1, 0));
    const visible = type === 'lecture'
      ? values.startDate <= monthEnd && values.endDate >= monthStart
      : values.date >= monthStart && values.date <= monthEnd;
    if (!visible) {
      const d = parseYmd(type === 'lecture' ? firstOccurrence(values) : values.date);
      view.year = d.getFullYear(); view.month = d.getMonth();
    }
  }
  saveData();
  modal.close();
  render();
}

function onDelete() {
  if (!editing) return;
  const isLec = editing.kind === 'lecture';
  const lec = isLec && data.lectures.find((x) => x.id === editing.id);
  const msg = lec && lec.days.length ? '이 강의의 모든 수업을 삭제할까요? 되돌릴 수 없어요.' : '이 일정을 삭제할까요? 되돌릴 수 없어요.';
  if (!confirm(msg)) return;
  if (isLec) data.lectures = data.lectures.filter((x) => x.id !== editing.id);
  else data.personals = data.personals.filter((x) => x.id !== editing.id);
  saveData();
  modal.close();
  render();
  toast('삭제했어요');
}

// 그 날 수업을 미수강으로 표시하거나 해제
function onToggleMissed() {
  if (!editing || !editing.date) return;
  const L = data.lectures.find((x) => x.id === editing.id);
  L.missed = L.missed || [];
  const i = L.missed.indexOf(editing.date);
  if (i >= 0) L.missed.splice(i, 1); else L.missed.push(editing.date);
  saveData();
  modal.close();
  render();
  toast(i >= 0 ? '미수강 표시를 지웠어요' : '미수강으로 표시했어요');
}

function onSkip() {
  if (!editing || !editing.date) return;
  const L = data.lectures.find((x) => x.id === editing.id);
  if (!confirm(`${editing.date.slice(5).replace('-', '/')} 수업만 캘린더에서 뺄까요?`)) return;
  if (!L.skip.includes(editing.date)) L.skip.push(editing.date);
  saveData();
  modal.close();
  render();
  toast('이 날 수업을 뺐어요');
}

/* ---------- 구글 캘린더 연동 ---------- */
const compactDate = (ds) => ds.replace(/-/g, '');
const compactTime = (t) => t.replace(':', '') + '00';

// 기간 안에서 첫 수업 날짜
function firstOccurrence(L) {
  if (!L.days.length) return L.startDate; // 반복 없음
  let d = parseYmd(L.startDate);
  for (let i = 0; i < 7; i++) {
    const ds = toYmd(d);
    if (ds > L.endDate) return null;
    if (L.days.includes(d.getDay())) return ds;
    d = addDays(d, 1);
  }
  return null;
}

// 매주 반복 규칙 (종료일 23:59:59 한국시간 = 14:59:59 UTC)
function rrule(L) {
  return `FREQ=WEEKLY;BYDAY=${L.days.map((d) => ICAL_DAYS[d]).join(',')};UNTIL=${compactDate(L.endDate)}T145959Z`;
}

function lectureDescription(L) {
  return [
    L.instructor && `강사: ${L.instructor}`,
    `수업 방식: ${L.mode === 'online' ? '온라인' : '오프라인'}`,
    L.memo,
  ].filter(Boolean).join('\n');
}

// 일정 하나를 구글 캘린더 '일정 만들기' 화면으로 여는 주소
function googleUrl(kind, item) {
  const p = new URLSearchParams({ action: 'TEMPLATE', ctz: 'Asia/Seoul' });
  if (kind === 'lecture') {
    const first = firstOccurrence(item) || item.startDate;
    p.set('text', item.name);
    p.set('dates', `${compactDate(first)}T${compactTime(item.startTime)}/${compactDate(first)}T${compactTime(item.endTime)}`);
    if (item.days.length) p.set('recur', `RRULE:${rrule(item)}`);
    p.set('details', lectureDescription(item));
    if (item.place) p.set('location', item.place);
  } else {
    const title = (item.icon ? item.icon + ' ' : '') + item.title;
    p.set('text', title);
    if (item.allDay) {
      p.set('dates', `${compactDate(item.date)}/${compactDate(toYmd(addDays(parseYmd(item.date), 1)))}`);
    } else {
      // 종료 시간이 없으면 시작 시각에 끝나는 일정으로
      p.set('dates', `${compactDate(item.date)}T${compactTime(item.startTime)}/${compactDate(item.date)}T${compactTime(item.endTime || item.startTime)}`);
    }
    if (item.memo) p.set('details', item.memo);
  }
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}

// .ics 글자 규칙
const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// 한 줄이 75바이트를 넘으면 줄을 접어야 함 (한글은 3바이트)
function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  let out = '', cur = '', len = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out ? 74 : 75; // 이어지는 줄은 맨 앞 공백 1바이트 포함
    if (len + b > limit) { out += cur + '\r\n '; cur = ''; len = 0; }
    cur += ch; len += b;
  }
  return out + cur;
}

function buildIcs() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lecture Scheduler//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:강의 스케줄러', 'X-WR-TIMEZONE:Asia/Seoul',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE',
  ];
  let count = 0;

  if (view.tab !== 'personal') {
    for (const L of data.lectures) {
      const first = firstOccurrence(L);
      if (!first) continue;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${L.id}@lecture-scheduler`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Seoul:${compactDate(first)}T${compactTime(L.startTime)}`,
        `DTEND;TZID=Asia/Seoul:${compactDate(first)}T${compactTime(L.endTime)}`,
      );
      if (L.days.length) lines.push(`RRULE:${rrule(L)}`);
      if (L.days.length && L.skip.length) {
        lines.push(`EXDATE;TZID=Asia/Seoul:${L.skip.map((s) => `${compactDate(s)}T${compactTime(L.startTime)}`).join(',')}`);
      }
      lines.push(`SUMMARY:${icsText(L.name)}`, `DESCRIPTION:${icsText(lectureDescription(L))}`);
      if (L.place) lines.push(`LOCATION:${icsText(L.place)}`);
      lines.push('END:VEVENT');
      count++;
    }
  }
  if (view.tab !== 'lecture') {
    for (const P of data.personals) {
      lines.push('BEGIN:VEVENT', `UID:${P.id}@lecture-scheduler`, `DTSTAMP:${stamp}`);
      if (P.allDay) {
        lines.push(`DTSTART;VALUE=DATE:${compactDate(P.date)}`, `DTEND;VALUE=DATE:${compactDate(toYmd(addDays(parseYmd(P.date), 1)))}`);
      } else {
        lines.push(
          `DTSTART;TZID=Asia/Seoul:${compactDate(P.date)}T${compactTime(P.startTime)}`,
          `DTEND;TZID=Asia/Seoul:${compactDate(P.date)}T${compactTime(P.endTime || P.startTime)}`,
        );
      }
      lines.push(`SUMMARY:${icsText((P.icon ? P.icon + ' ' : '') + P.title)}`);
      if (P.memo) lines.push(`DESCRIPTION:${icsText(P.memo)}`);
      lines.push('END:VEVENT');
      count++;
    }
  }
  lines.push('END:VCALENDAR');
  return { text: lines.map(foldLine).join('\r\n') + '\r\n', count };
}

function exportIcs() {
  const { text, count } = buildIcs();
  if (!count) { toast('내보낼 일정이 없어요'); return; }
  const name = { all: '나의일정', lecture: '강의일정', personal: '개인일정' }[view.tab];
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}_${compactDate(todayYmd())}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('#helpModal').showModal();
}

/* ---------- 백업 / 불러오기 ----------
   다른 기기(폰 ↔ 컴퓨터)로 일정을 옮기거나, 데이터가 지워질 때를 대비해 파일로 보관 */
function countText(d) {
  const monthCount = Object.values(d.monthMemos || {})
    .reduce((n, v) => n + (Array.isArray(v) ? v.length : String(v).split('\n').filter((s) => s.trim()).length), 0);
  const memos = Object.keys(d.weekMemos || {}).length + monthCount;
  const goalYears = Object.keys(d.goals || {}).length;
  const notes = Object.values(d.records || {}).reduce((n, list) => n + list.length, 0);
  const maps = Object.values(d.mindmaps || {}).reduce((n, list) => n + list.length, 0);
  return `강의 ${d.lectures.length}개 · 개인 일정 ${d.personals.length}개 · 메모 ${memos}개 · 목표 ${goalYears}개 연도 · 기록 ${notes}장 · 마인드맵 ${maps}개`;
}
// 기록에 붙인 사진도 백업 파일 안에 함께 넣음
async function backupFile() {
  const photos = await photosForBackup(data).catch(() => ({}));
  const json = JSON.stringify({ app: 'lectureScheduler', version: 2, savedAt: new Date().toISOString(), data, photos });
  return new File([json], `강의스케줄러_백업_${compactDate(todayYmd())}.json`, { type: 'application/json' });
}
function downloadFile(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function openBackup() {
  $('#backupCount').textContent = `지금 저장된 일정: ${countText(data)}`;
  $('#backupModal').showModal();
}
async function saveBackup() {
  if (rec.editId) { finishEdit(true); render(); } // 쓰던 기록도 저장한 뒤 백업
  downloadFile(await backupFile());
  toast('백업 파일을 저장했어요');
}
async function importBackup(file) {
  let incoming, photos = {};
  try {
    const parsed = JSON.parse(await file.text());
    incoming = parsed && parsed.app === 'lectureScheduler' ? parsed.data : parsed;
    photos = (parsed && parsed.photos) || {};
    if (!incoming || !Array.isArray(incoming.lectures) || !Array.isArray(incoming.personals)) throw new Error('형식');
  } catch (e) {
    alert('강의 스케줄러 백업 파일이 아니에요. 다른 파일을 골라 주세요.');
    return;
  }
  const ok = confirm(
    `백업 파일: ${countText(incoming)}\n지금 일정: ${countText(data)}\n\n` +
    '지금 일정이 모두 백업 파일 내용으로 바뀌어요. 불러올까요?');
  if (!ok) return;
  rec.editId = null;
  await restorePhotos(photos).catch(() => toast('사진 일부를 불러오지 못했어요'));
  localStorage.setItem(STORE_KEY, JSON.stringify(incoming));
  data = loadData(); // 빠진 칸(메모 등)을 채우고 다시 읽기
  $('#backupModal').close();
  render();
  cleanupPhotos();
  toast('백업을 불러왔어요');
}

/* ---------- 알림 ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- 이벤트 연결 ---------- */
buildPickers(); // 요일·색·아이콘 버튼을 먼저 만든 뒤 클릭을 연결

function moveMonth(delta) {
  const d = new Date(view.year, view.month + delta, 1);
  view.year = d.getFullYear();
  view.month = d.getMonth();
  view.expanded.clear();
  view.monthMemoOpen = false; // 달을 바꾸면 월간 메모도 접은 상태로
  render();
}

document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
  view.tab = t.dataset.tab;
  view.expanded.clear(); // 탭을 바꾸면 모든 주를 접은 상태로
  render();
}));
$('#prevBtn').addEventListener('click', () => moveMonth(-1));
$('#nextBtn').addEventListener('click', () => moveMonth(1));
$('#todayBtn').addEventListener('click', () => {
  view.year = now.getFullYear(); view.month = now.getMonth(); view.expanded.clear(); view.monthMemoOpen = false; render();
});
$('#addBtn').addEventListener('click', () => {
  const t = new Date();
  const inView = t.getFullYear() === view.year && t.getMonth() === view.month;
  openNew(inView ? todayYmd() : toYmd(new Date(view.year, view.month, 1)));
});
$('#exportBtn').addEventListener('click', exportIcs);
$('#backupBtn').addEventListener('click', openBackup);
$('#saveBackupBtn').addEventListener('click', saveBackup);
$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = ''; // 같은 파일을 다시 골라도 동작하게
  if (file) importBackup(file);
});

$('#weeks').addEventListener('click', (e) => {
  // '+n개 더보기'를 누르면 그 주를 펼침
  const toggle = e.target.closest('.week-toggle') ||
    (e.target.closest('.more') && e.target.closest('.week').querySelector('.week-toggle'));
  if (toggle) {
    const k = toggle.dataset.week;
    view.expanded.has(k) ? view.expanded.delete(k) : view.expanded.add(k);
    renderCalendar();
    return;
  }
  const chip = e.target.closest('.ev');
  const day = e.target.closest('.day');
  if (chip) { openEdit(chip.dataset.kind, chip.dataset.id, day.dataset.date); return; }
  // 개인 일정 탭: 날짜를 누르면 빠른 메모 입력칸, 다른 탭: 일정 추가 창
  if (day) view.tab === 'personal' ? openQuickMemo(day) : openNew(day.dataset.date);
  const memoBtn = e.target.closest('.memo-open');
  if (memoBtn) openMemo(memoBtn.dataset.memoOpen);
});

/* ---------- 빠른 메모 (개인 일정 탭에서 날짜 클릭) ----------
   한 줄 쓰고 Enter → 그 날의 '하루 종일' 개인 일정(📝)으로 저장 */
const quick = document.createElement('div');
quick.className = 'quick-memo';
quick.hidden = true;
quick.innerHTML = `
  <div class="qm-date" id="qmDate"></div>
  <input type="text" id="qmText" maxlength="60" placeholder="메모 입력 후 Enter" aria-label="빠른 메모" />
  <div class="qm-foot">
    <span class="qm-hint">Esc 취소</span>
    <button type="button" class="btn btn-small" id="qmMore">자세히</button>
    <button type="button" class="btn btn-small btn-primary" id="qmSave">추가</button>
  </div>`;
document.body.appendChild(quick);
let quickDate = null;

function openQuickMemo(dayEl) {
  quickDate = dayEl.dataset.date;
  const d = parseYmd(quickDate);
  $('#qmDate').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
  $('#qmText').value = '';
  quick.hidden = false;
  // 누른 날짜 칸 바로 위에 띄우고, 화면 밖으로 나가지 않게 맞춤
  const r = dayEl.getBoundingClientRect();
  const w = quick.offsetWidth, h = quick.offsetHeight;
  const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
  const top = r.top + 26 + h > window.innerHeight - 8 ? Math.max(8, r.top - h + 26) : r.top + 26;
  quick.style.left = `${left}px`;
  quick.style.top = `${top}px`;
  $('#qmText').focus();
}
function closeQuickMemo() { quick.hidden = true; quickDate = null; }

function saveQuickMemo() {
  const text = $('#qmText').value.trim();
  if (!text) { closeQuickMemo(); return; }
  data.personals.push({
    id: newId(), title: text, date: quickDate, allDay: true,
    startTime: '', endTime: '', memo: '', icon: '📝', color: COLORS[7],
  });
  saveData();
  closeQuickMemo();
  renderCalendar();
  toast('메모를 추가했어요');
}

$('#qmText').addEventListener('keydown', (e) => {
  if (e.isComposing) return; // 한글 입력 중 Enter는 무시 (글자 확정용)
  if (e.key === 'Enter') { e.preventDefault(); saveQuickMemo(); }
  if (e.key === 'Escape') closeQuickMemo();
});
$('#qmSave').addEventListener('click', saveQuickMemo);
// 자세히: 쓴 내용을 제목에 넣은 채 일정 추가 창으로
$('#qmMore').addEventListener('click', () => {
  const ds = quickDate, text = $('#qmText').value.trim();
  closeQuickMemo();
  openNew(ds);
  form.elements.title.value = text;
  form.elements.title.focus();
});
// 바깥을 누르면 닫힘 (쓴 내용이 있으면 저장)
document.addEventListener('mousedown', (e) => {
  if (quick.hidden || quick.contains(e.target)) return;
  saveQuickMemo();
});
window.addEventListener('resize', () => { if (!quick.hidden) closeQuickMemo(); });
window.addEventListener('scroll', () => { if (!quick.hidden) saveQuickMemo(); }, true);

/* ---------- 월간 메모 (한 줄 쓰고 Enter → 추가) ----------
   새 메모가 맨 앞에 오고, 가로 2개씩 3줄(6개)까지 보이고 나머지는 '펼치기' */
const MONTH_MEMO_ROWS = 3;
const monthMemoList = () => data.monthMemos[monthKey()] || [];
function setMonthMemos(list) {
  if (list.length) data.monthMemos[monthKey()] = list;
  else delete data.monthMemos[monthKey()];
  saveData();
  renderMonthMemo();
}
function renderMonthMemo() {
  const list = monthMemoList();
  const limit = MONTH_MEMO_ROWS * 2;
  const shown = view.monthMemoOpen ? list : list.slice(0, limit);
  $('#monthMemoList').innerHTML = shown.map((m, i) => `
    <li class="mm-item" data-i="${i}">
      <span class="mm-text" title="${esc(m)} (눌러서 고치기)">${esc(m)}</span>
      <button type="button" class="mm-del" aria-label="메모 지우기">✕</button>
    </li>`).join('');
  const toggle = $('#monthMemoToggle');
  toggle.hidden = list.length <= limit;
  toggle.textContent = view.monthMemoOpen ? '접기 ▲' : `펼치기 ▼ +${list.length - limit}`;
}

const mmInput = $('#monthMemoInput');
mmInput.addEventListener('keydown', (e) => {
  if (e.isComposing || e.key !== 'Enter') return; // 한글 입력 중 Enter는 글자 확정용
  e.preventDefault();
  const text = mmInput.value.trim();
  if (!text) return;
  setMonthMemos([text, ...monthMemoList()]);
  mmInput.value = '';
});
$('#monthMemoToggle').addEventListener('click', () => {
  view.monthMemoOpen = !view.monthMemoOpen;
  renderMonthMemo();
});
$('#monthMemoList').addEventListener('click', (e) => {
  const li = e.target.closest('.mm-item');
  if (!li) return;
  const i = Number(li.dataset.i);
  if (e.target.closest('.mm-del')) {
    setMonthMemos(monthMemoList().filter((_, j) => j !== i));
    return;
  }
  // 메모 글자를 누르면 그 자리에서 고치기 (Enter 저장, Esc 취소, 다 지우면 삭제)
  const span = e.target.closest('.mm-text');
  if (!span || li.querySelector('input')) return;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'mm-edit';
  input.maxLength = 80;
  input.value = monthMemoList()[i];
  span.replaceWith(input);
  input.focus();
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    if (!save) { renderMonthMemo(); return; }
    const list = [...monthMemoList()];
    const text = input.value.trim();
    if (text) list[i] = text; else list.splice(i, 1);
    setMonthMemos(list);
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.isComposing) return;
    if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
    if (ev.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
});

/* ---------- 주간 메모 ---------- */
function setWeekMemo(key, text) {
  if (text.trim()) data.weekMemos[key] = text;
  else delete data.weekMemos[key];
  saveData();
}
// PC: 칸에 쓰는 즉시 저장
$('#weeks').addEventListener('input', (e) => {
  const ta = e.target.closest('textarea[data-memo]');
  if (ta) setWeekMemo(ta.dataset.memo, ta.value);
});
// 휴대폰: 입력 창으로
let memoKey = null;
function openMemo(key) {
  memoKey = key;
  const end = toYmd(addDays(parseYmd(key), 6));
  $('#memoTitle').textContent = `주간 메모 · ${key.slice(5).replace('-', '/')} ~ ${end.slice(5).replace('-', '/')}`;
  $('#memoText').value = data.weekMemos[key] || '';
  $('#memoModal').showModal();
}
$('#memoSave').addEventListener('click', () => {
  setWeekMemo(memoKey, $('#memoText').value);
  $('#memoModal').close();
  renderCalendar();
  toast('주간 메모를 저장했어요');
});

form.addEventListener('submit', onSubmit);
form.querySelectorAll('input[name="type"]').forEach((r) => r.addEventListener('change', () => { setType(r.value); showError(''); }));
form.addEventListener('input', () => showError(''));
form.elements.noRepeat.addEventListener('change', (e) => setNoRepeat(e.target.checked));
// 시작일을 바꾸면, 종료일이 시작일과 같았거나 더 빠를 때 종료일도 같이 맞춤
let prevStart = '';
form.elements.startDate.addEventListener('focus', (e) => { prevStart = e.target.value; });
form.elements.startDate.addEventListener('change', (e) => {
  const end = form.elements.endDate;
  if (!end.value || end.value === prevStart || end.value < e.target.value) end.value = e.target.value;
  prevStart = e.target.value;
});
form.querySelectorAll('input[name="days"]').forEach((c) => c.addEventListener('change', () => {
  if (c.checked && form.elements.noRepeat.checked) setNoRepeat(false); // 요일을 고르면 '없음' 해제
}));
form.elements.pNoEnd.addEventListener('change', (e) => setNoEnd(e.target.checked));
form.elements.allDay.addEventListener('change', (e) => { $('#pTimeRow').hidden = e.target.checked; });
$('#deleteBtn').addEventListener('click', onDelete);
$('#skipBtn').addEventListener('click', onSkip);
$('#copyBtn').addEventListener('click', onCopy);
$('#missBtn').addEventListener('click', onToggleMissed);

document.querySelectorAll('.swatches').forEach((box) => {
  box.addEventListener('click', (e) => {
    const s = e.target.closest('.swatch');
    if (s) setColor(box.dataset.for, s.dataset.color);
  });
  box.querySelector('input[type="color"]').addEventListener('input', (e) => setColor(box.dataset.for, e.target.value));
});
$('#iconPicker').addEventListener('click', (e) => {
  const b = e.target.closest('.icon-opt');
  if (b) setIcon(b.dataset.icon);
});

document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach((dlg) => dlg.addEventListener('click', (e) => {
  if (e.target === dlg) dlg.close(); // 바깥 클릭 시 닫기
}));

/* ---------- 페이지 제목 (눌러서 바꾸기) ---------- */
const appTitle = $('#appTitle');
appTitle.addEventListener('input', () => {
  data.appTitle = appTitle.value.trim() || DEFAULT_TITLE;
  document.title = data.appTitle;
  saveData();
});
appTitle.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) appTitle.blur(); });
appTitle.addEventListener('blur', () => { appTitle.value = data.appTitle; }); // 비워 두면 'My Page'로

/* ---------- 큰 카테고리바 ---------- */
document.querySelectorAll('.main-tab').forEach((t) => t.addEventListener('click', () => {
  const next = t.dataset.section;
  if (view.section === 'records' && next !== 'records') { if (rec.editId) finishEdit(true); pruneEmptyNotes(); mmCommitEdit(); } // 수정 중이던 기록은 저장, 빈 장은 정리
  if (next === 'records' && view.section !== 'records') {
    view.section = next;
    if (view.recTab === 'note') openRecordDay(view.recDate); // 기록 탭에 들어오면 그 날 노트를 펼침
    render();
    return;
  }
  view.section = next;
  render();
}));

/* ---------- 원단 목표 (연도별, 자유 블록) ----------
   블록 종류: heading(중간 타이틀) · memo(메모) · check(체크박스)
   data.goals = { '2027': { title: '2027 원단 목표', blocks: [{ id, type, text, done }] } } */
const BLOCK_LABEL = { heading: '중간 타이틀', memo: '메모', check: '체크박스' };
const BLOCK_PLACEHOLDER = { heading: '중간 타이틀 (예: 건강)', memo: '메모를 적어 보세요', check: '할 일 / 목표 (Enter로 다음 항목)' };
const goalPage = $('#goalPage');

// 처음 들어오면 기본 연도를 하나 만들어 줌 (11~12월이면 다음 해, 아니면 올해)
function defaultGoalYear() {
  const t = new Date();
  return String(t.getMonth() >= 10 ? t.getFullYear() + 1 : t.getFullYear());
}
const goalYears = () => Object.keys(data.goals).sort();
const curGoal = () => data.goals[view.goalYear];

function ensureGoalYear() {
  if (!goalYears().length) {
    const y = defaultGoalYear();
    data.goals[y] = { title: `${y} 원단 목표`, blocks: [] };
    saveData();
  }
  if (!data.goals[view.goalYear]) {
    const def = defaultGoalYear();
    view.goalYear = data.goals[def] ? def : goalYears().at(-1);
  }
}

function renderGoals() {
  ensureGoalYear();
  $('#yearTabs').innerHTML =
    goalYears().map((y) => `<button type="button" class="year-tab ${y === view.goalYear ? 'active' : ''}" data-year="${y}" role="tab">${y}</button>`).join('') +
    '<button type="button" class="year-tab year-add" id="yearAdd" title="연도 추가">＋ 연도 추가</button>';

  const g = curGoal();
  const blocks = g.blocks.map(blockHtml).join('');
  goalPage.innerHTML = `
    <div class="goal-head">
      <input type="text" class="goal-title" id="goalTitle" maxlength="40" value="${esc(g.title)}" placeholder="${view.goalYear} 원단 목표" aria-label="제목" />
      <div class="goal-progress" id="goalProgress"></div>
    </div>
    <div class="blocks" id="blocks">${blocks || '<div class="goal-empty">아래 버튼으로 중간 타이틀, 메모, 체크박스를 추가해 보세요.</div>'}</div>
    <div class="add-bar">
      <button type="button" class="btn btn-small" data-add="heading">＋ 중간 타이틀</button>
      <button type="button" class="btn btn-small" data-add="memo">＋ 메모</button>
      <button type="button" class="btn btn-small" data-add="check">＋ 체크박스</button>
    </div>
    <div class="goal-foot">
      <button type="button" class="btn btn-small btn-danger-text" id="yearDelete">${view.goalYear}년 목표 삭제</button>
    </div>`;
  goalPage.querySelectorAll('textarea.b-text').forEach(autoGrow);
  renderProgress();
}

function blockHtml(b) {
  const text = esc(b.text);
  const ph = BLOCK_PLACEHOLDER[b.type];
  const field = b.type === 'memo'
    ? `<textarea class="b-text" rows="1" placeholder="${ph}" aria-label="메모">${text}</textarea>`
    : `<input type="text" class="b-text" value="${text}" placeholder="${ph}" aria-label="${BLOCK_LABEL[b.type]}" />`;
  return `<div class="block b-${b.type} ${b.done ? 'done' : ''}" data-id="${b.id}">
    ${b.type === 'check' ? `<input type="checkbox" class="b-done" ${b.done ? 'checked' : ''} aria-label="완료" />` : ''}
    ${field}
    <div class="b-tools">
      <button type="button" data-move="-1" title="위로" aria-label="위로">↑</button>
      <button type="button" data-move="1" title="아래로" aria-label="아래로">↓</button>
      <button type="button" class="b-del" title="삭제" aria-label="삭제">✕</button>
    </div>
  </div>`;
}

function renderProgress() {
  const checks = curGoal().blocks.filter((b) => b.type === 'check');
  const done = checks.filter((b) => b.done).length;
  const pct = checks.length ? Math.round((done / checks.length) * 100) : 0;
  $('#goalProgress').innerHTML = checks.length
    ? `<span>달성 ${done} / ${checks.length} · ${pct}%</span><div class="goal-bar"><i style="width:${pct}%"></i></div>`
    : '';
}

// 메모 칸은 글 길이에 맞춰 높이가 늘어남
function autoGrow(ta) { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; }

const blockIndex = (el) => curGoal().blocks.findIndex((b) => b.id === el.closest('.block').dataset.id);

// 새 블록 추가 (afterIndex 뒤에, 없으면 맨 끝) 후 그 칸에 커서
function addBlock(type, afterIndex) {
  const blocks = curGoal().blocks;
  const b = { id: newId(), type, text: '', done: false };
  const at = afterIndex === undefined ? blocks.length : afterIndex + 1;
  blocks.splice(at, 0, b);
  saveData();
  renderGoals();
  goalPage.querySelector(`.block[data-id="${b.id}"] .b-text`).focus();
}

// 연도 탭 · 연도 추가
$('#yearTabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.year-tab');
  if (!tab) return;
  if (tab.id !== 'yearAdd') { view.goalYear = tab.dataset.year; renderGoals(); return; }
  const next = String(Number(goalYears().at(-1)) + 1);
  const y = (prompt('추가할 연도를 입력해 주세요 (예: 2028)', next) || '').trim();
  if (!y) return;
  if (!/^\d{4}$/.test(y)) { alert('연도는 숫자 4자리로 적어 주세요. (예: 2028)'); return; }
  if (!data.goals[y]) {
    data.goals[y] = { title: `${y} 원단 목표`, blocks: [] };
    saveData();
    toast(`${y}년 목표를 만들었어요`);
  }
  view.goalYear = y;
  renderGoals();
});

// 글자 입력 → 바로 저장 (화면은 다시 그리지 않아 커서가 그대로)
goalPage.addEventListener('input', (e) => {
  const g = curGoal();
  if (e.target.id === 'goalTitle') { g.title = e.target.value; saveData(); return; }
  if (e.target.classList.contains('b-text')) {
    g.blocks[blockIndex(e.target)].text = e.target.value;
    if (e.target.tagName === 'TEXTAREA') autoGrow(e.target);
    saveData();
  }
});
goalPage.addEventListener('focusout', (e) => {
  if (e.target.id === 'goalTitle' && !e.target.value.trim()) {
    curGoal().title = `${view.goalYear} 원단 목표`; // 제목을 비우면 기본 제목으로
    e.target.value = curGoal().title;
    saveData();
  }
});

// 체크박스 → 완료 표시
goalPage.addEventListener('change', (e) => {
  if (!e.target.classList.contains('b-done')) return;
  const b = curGoal().blocks[blockIndex(e.target)];
  b.done = e.target.checked;
  e.target.closest('.block').classList.toggle('done', b.done);
  saveData();
  renderProgress();
});

// 키보드: 타이틀·체크에서 Enter → 아래에 체크 항목 추가 / 빈 체크에서 Backspace → 그 줄 지우기
goalPage.addEventListener('keydown', (e) => {
  if (e.isComposing) return; // 한글 입력 중
  const t = e.target;
  if (t.id === 'goalTitle' && e.key === 'Enter') { t.blur(); return; }
  if (!t.classList.contains('b-text') || t.tagName === 'TEXTAREA') return;
  const i = blockIndex(t);
  if (e.key === 'Enter') { e.preventDefault(); addBlock('check', i); }
  if (e.key === 'Backspace' && !t.value && curGoal().blocks[i].type === 'check') {
    e.preventDefault();
    const prevId = curGoal().blocks[i - 1]?.id;
    curGoal().blocks.splice(i, 1);
    saveData();
    renderGoals();
    if (prevId) {
      const prev = goalPage.querySelector(`.block[data-id="${prevId}"] .b-text`);
      prev.focus();
      if (prev.setSelectionRange) prev.setSelectionRange(prev.value.length, prev.value.length);
    }
  }
});

// 버튼: 블록 추가 · 위/아래 이동 · 삭제 · 연도 삭제
goalPage.addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]');
  if (add) { addBlock(add.dataset.add); return; }

  const move = e.target.closest('[data-move]');
  if (move) {
    const blocks = curGoal().blocks;
    const i = blockIndex(move);
    const j = i + Number(move.dataset.move);
    if (j < 0 || j >= blocks.length) return;
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    saveData();
    renderGoals();
    goalPage.querySelector(`.block[data-id="${blocks[j].id}"] [data-move="${move.dataset.move}"]`).focus();
    return;
  }

  if (e.target.closest('.b-del')) {
    const blocks = curGoal().blocks;
    const i = blockIndex(e.target);
    const b = blocks[i];
    const josa = b.type === 'heading' ? '을' : '를'; // 타이틀'을' / 메모·체크박스'를'
    if (b.text.trim() && !confirm(`이 ${BLOCK_LABEL[b.type]}${josa} 지울까요?\n"${b.text.trim().slice(0, 40)}"`)) return;
    blocks.splice(i, 1);
    saveData();
    renderGoals();
    return;
  }

  if (e.target.id === 'yearDelete') {
    const y = view.goalYear;
    const last = goalYears().length === 1; // 연도가 하나뿐이면 지운 뒤 빈 페이지로 다시 시작
    const msg = last
      ? `${y}년 목표의 제목과 모든 블록을 지우고 빈 페이지로 다시 시작할까요?\n되돌릴 수 없어요.`
      : `${y}년 목표 페이지를 통째로 지울까요?\n제목과 모든 블록이 지워지고 되돌릴 수 없어요.`;
    if (!confirm(msg)) return;
    delete data.goals[y];
    view.goalYear = null;
    saveData();
    renderGoals();
    toast(last ? `${y}년 목표를 비웠어요` : `${y}년 목표를 지웠어요`);
  }
});

/* =========================================================
   기록 (왼쪽 미니 캘린더 + 노트 다이어리)
   data.records = { '2026-11-28': [ { id, createdAt, html, draw, chips, photos, tags, h } ] }
   - html  : 글 (글씨 크기·색·굵게 포함)
   - draw  : 펜·형광펜·도형 (NOTE_W 너비 기준 좌표라 화면 크기가 달라도 같은 비율로 보임)
   - chips : 메모칩 { id, x, y, text, bg }
   - photos: 사진 { id, x, y, w, r(세로/가로 비율) } — 사진 파일은 브라우저 사진 저장소(IndexedDB)에
   - 저장된 기록은 '보기' 상태, [수정]을 누르면 고칠 수 있고 [저장]/[취소]로 끝냄
   ========================================================= */
const NOTE_W = 760;        // 그림 좌표의 기준 너비
const NOTE_MIN_H = 560;    // 새 노트 종이 높이 (기준 좌표)
// 종이 디자인: 메모장(줄 노트) · 스케치북(하얀 종이) · 줄눈 일기장(점선 가로줄)
const PAPERS = [['memo', '메모장'], ['sketch', '스케치북'], ['grid', '줄눈 일기장']];
const PAPER_STEP = 240;    // 늘리기·줄이기 한 번에 바뀌는 높이
// 글씨·그림 색 (검정 다음 색 계열 순서: 빨강·분홍 → 주황·피치 → 노랑 → 브라운 → 초록 → 파랑 → 보라 → 밝은 무채색)
const PEN_PALETTE = [
  ['#2c2c2a', '검정'],
  ['#e24b4a', '빨강'], ['#e36559', '상그리아'], ['#f88379', '코랄'], ['#fe7eb9', '슈가 플럼'],
  ['#febc68', '마리골드'], ['#ffd98a', '버터'],
  ['#c9a98f', '모카'],
  ['#657652', '팜'], ['#1d9e75', '초록'], ['#a8ebcf', '진민트'],
  ['#23617e', '오디세이'], ['#378add', '파랑'], ['#92ceff', '세레니티'],
  ['#69328d', '딥 퍼플'], ['#c89eff', '라일락'],
  ['#cdc8bc', '그레이지'], ['#f6f5f1', '아이보리'], ['#ffffff', '흰색'],
];
const PEN_COLORS = PEN_PALETTE.map(([c]) => c);
const CHIP_COLORS = ['#faeeda', '#e1f5ee', '#fbeaf0', '#e6f1fb'];
const rec = {
  tool: 'text', color: PEN_COLORS[0], size: 16, width: 4,
  editId: null,   // 지금 수정 중인 기록
  isNew: false,   // 새로 쓰는 기록인지 (취소하면 없어짐)
  snap: null,     // 수정 시작할 때 모습 (취소하면 이걸로 되돌림)
  undo: {}, range: null,
};
view.recDate = todayYmd();
view.recYear = now.getFullYear();
view.recMonth = now.getMonth();
const recBody = $('#recBody');

const dayNotes = (ds = view.recDate) => data.records[ds] || [];
const noteById = (id) => dayNotes().find((n) => n.id === id);
const noteEl = (id) => recBody.querySelector(`.note[data-id="${id}"]`);
const editingNote = () => (rec.editId ? noteById(rec.editId) : null);
const round1 = (n) => Math.round(n * 10) / 10;
const fixNote = (n) => { n.draw = n.draw || []; n.chips = n.chips || []; n.photos = n.photos || []; n.stickers = n.stickers || []; n.tags = n.tags || []; n.paper = n.paper || 'memo'; return n; };

function newNote(ds, paper = 'memo') {
  const n = { id: newId(), createdAt: new Date().toISOString(), paper, html: '', draw: [], chips: [], photos: [], stickers: [], tags: [], h: NOTE_MIN_H };
  (data.records[ds] = data.records[ds] || []).push(n);
  saveData();
  return n;
}
function isEmptyNote(n) {
  const text = (n.html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  return !text && !(n.draw || []).length && !(n.chips || []).length && !(n.photos || []).length && !(n.stickers || []).length && !(n.tags || []).length;
}
function removeNote(ds, id) {
  data.records[ds] = (data.records[ds] || []).filter((x) => x.id !== id);
  if (!data.records[ds].length) delete data.records[ds];
}
// 아무것도 안 쓴 노트는 지움
function pruneEmptyNotes() {
  let changed = false;
  for (const [ds, list] of Object.entries(data.records)) {
    const kept = list.filter((n) => n.id === rec.editId || !isEmptyNote(n));
    if (kept.length !== list.length) changed = true;
    if (kept.length) data.records[ds] = kept; else delete data.records[ds];
  }
  if (changed) saveData();
}
// 날짜 열기 (수정 중이던 기록은 저장하고 닫음)
function openRecordDay(ds) {
  if (rec.editId) finishEdit(true);
  pruneEmptyNotes();
  view.recDate = ds;
  const d = parseYmd(ds);
  view.recYear = d.getFullYear();
  view.recMonth = d.getMonth();
}
// 백업에서 불러온 글에 위험한 코드가 섞여 있지 않게
const cleanHtml = (h) => String(h || '')
  .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, '')
  .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

/* ---------- 수정 시작 · 저장 · 취소 ---------- */
function startEdit(n, isNew = false) {
  if (rec.editId && rec.editId !== n.id) finishEdit(true);
  fixNote(n);
  rec.editId = n.id;
  rec.isNew = isNew;
  rec.snap = JSON.stringify(n);
  rec.undo[n.id] = [];
  renderRecords();
  const el = noteEl(n.id);
  el.scrollIntoView({ block: 'nearest' });
  const text = el.querySelector('.note-text');
  text.focus();
  const sel = window.getSelection();
  sel.selectAllChildren(text);
  sel.collapseToEnd();
}
function finishEdit(save) {
  const n = editingNote();
  const id = rec.editId;
  rec.editId = null;
  if (!n) return;
  // 키워드 칸에 쓰다 만 글이 있으면 키워드로
  const tagInput = noteEl(id)?.querySelector('.tag-input');
  if (save && tagInput && tagInput.value.trim()) {
    n.tags.push(...tagInput.value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean)
      .filter((w) => !n.tags.some((t) => t.toLowerCase() === w.toLowerCase())));
  }
  if (!save) {
    if (rec.isNew) removeNote(view.recDate, id);
    else Object.assign(n, JSON.parse(rec.snap));
  } else if (isEmptyNote(n)) {
    removeNote(view.recDate, id);
    toast('내용이 없어서 기록을 만들지 않았어요');
  } else {
    toast('저장했어요');
  }
  rec.snap = null;
  rec.isNew = false;
  clearTimeout(saveTimer);
  saveData();
  cleanupPhotos();
}

/* ---------- 그리기 ---------- */
function renderRecords() {
  // 작은 카테고리바: 노트 / 키워드
  document.querySelectorAll('.rec-tab').forEach((t) => t.classList.toggle('active', t.dataset.rectab === view.recTab));
  $('#recNoteView').hidden = view.recTab !== 'note';
  $('#recKeyView').hidden = view.recTab !== 'keyword';
  $('#recMapView').hidden = view.recTab !== 'mindmap';
  if (view.recTab === 'keyword') { renderKeywords(); return; }
  if (view.recTab === 'mindmap') { renderMindmaps(); return; }
  renderRecCal();
  renderNotes();
  syncToolbar();
}

// 왼쪽 위 미니 캘린더 (날짜만, 기록 있는 날은 동그라미)
function renderRecCal() {
  const y = view.recYear, m = view.recMonth;
  $('#recMonthTitle').textContent = `${y}. ${pad(m + 1)}`;
  const first = new Date(y, m, 1).getDay();
  const last = new Date(y, m + 1, 0).getDate();
  const today = todayYmd();
  let html = DOW.map((d, i) => `<span class="rc-dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</span>`).join('');
  html += '<span></span>'.repeat(first);
  for (let d = 1; d <= last; d++) {
    const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
    const dow = (first + d - 1) % 7;
    const has = dayNotes(ds).some((n) => !isEmptyNote(n));
    const cls = ['rc-day', dow === 0 && 'sun', dow === 6 && 'sat', HOLIDAYS[ds] && 'holiday',
      ds === today && 'today', ds === view.recDate && 'sel', has && 'has'].filter(Boolean).join(' ');
    html += `<button type="button" class="${cls}" data-date="${ds}" title="${m + 1}월 ${d}일${has ? ' · 기록 있음' : ''}">${d}</button>`;
  }
  $('#recCal').innerHTML = html;
}

function renderNotes() {
  const notes = dayNotes().map(fixNote);
  const d = parseYmd(view.recDate);
  const count = notes.filter((n) => !isEmptyNote(n)).length;
  const label = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  recBody.innerHTML = `
    <div class="rec-day-head">
      <b>${label} (${DOW[d.getDay()]})</b>
      <span id="recCount">${count ? `기록 ${count}장` : '아직 기록이 없어요'}</span>
      ${notes.length ? '<button type="button" class="btn btn-small" id="recNew">＋ 새 기록 쓰기</button>' : ''}
    </div>
    ${notes.length ? notes.map(noteHtml).join('') : `<div class="rec-empty">${label}의 기록이 없어요.<br>
      <button type="button" class="btn btn-primary" id="recNew">＋ 이 날 기록 쓰기</button></div>`}`;
  notes.forEach(layoutNote);
}

function noteHtml(n) {
  const d = parseYmd(view.recDate);
  const c = new Date(n.createdAt);
  const time = c.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
  // 다른 날에 쓴 기록이면 쓴 날짜도 같이 보여 줌
  const when = toYmd(c) === view.recDate ? `${time} 기록` : `${c.getMonth() + 1}/${c.getDate()} ${time} 기록`;
  const editing = n.id === rec.editId;
  const actions = editing
    ? `<button type="button" class="btn note-cancel">취소</button><button type="button" class="btn btn-primary note-save">저장</button>`
    : `<button type="button" class="btn note-edit">✏️ 수정</button><button type="button" class="btn btn-danger-text note-del">삭제</button>`;
  return `<article class="note paper-${n.paper} ${editing ? 'editing' : ''}" data-id="${n.id}">
    <header class="note-head">
      <span class="note-date">${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일</span>
      <span class="note-time">🕒 ${when}</span>
      <span class="note-actions">${actions}</span>
    </header>
    ${editing || n.tags.length ? `<div class="note-tags">${tagsHtml(n, editing)}</div>` : ''}
    <div class="note-paper">
      <div class="note-text" contenteditable="${editing}" spellcheck="false" data-ph="${editing ? '여기에 자유롭게 적어 보세요' : ''}">${cleanHtml(n.html)}</div>
      <div class="note-photos"></div>
      <div class="note-stickers"></div>
      <svg class="note-draw" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg>
      <div class="note-chips"></div>
    </div>
    ${editing ? `<div class="note-foot">
      <button type="button" class="note-shrink">↑ 종이 줄이기</button>
      <button type="button" class="note-grow">↓ 종이 늘리기</button>
      <label class="note-paper-pick">종이
        <select class="paper-select" aria-label="종이 바꾸기">
          ${PAPERS.map(([key, name]) => `<option value="${key}" ${key === n.paper ? 'selected' : ''}>${name}</option>`).join('')}
        </select>
      </label>
    </div>` : ''}
  </article>`;
}

// 노트 키워드: 수정할 때는 ✕와 입력칸, 볼 때는 키워드만
function tagsHtml(n, editing = n.id === rec.editId) {
  return n.tags.map((t, i) =>
    `<span class="tag">#${esc(t)}${editing ? `<button type="button" class="tag-del" data-tag-i="${i}" aria-label="${esc(t)} 키워드 지우기">✕</button>` : ''}</span>`).join('') +
    (editing ? `<input type="text" class="tag-input" maxlength="20" placeholder="${n.tags.length ? '키워드 추가' : '키워드 입력 후 Enter (쉼표로 여러 개)'}" aria-label="키워드 추가" />` : '');
}
// 입력칸의 글을 키워드로 추가 (쉼표로 나눔, 같은 키워드는 한 번만)
function addTags(input, focus = true) {
  const el = input.closest('.note');
  const n = noteById(el.dataset.id);
  const words = input.value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean);
  input.value = '';
  if (!words.length) return;
  for (const w of words) {
    if (!n.tags.some((t) => t.toLowerCase() === w.toLowerCase())) n.tags.push(w.slice(0, 20));
  }
  saveData();
  renderTags(el, n, focus);
}
function renderTags(el, n, focus) {
  el.querySelector('.note-tags').innerHTML = tagsHtml(n);
  if (focus) el.querySelector('.tag-input').focus();
  refreshRecCount();
}

// 종이 높이·사진·그림·메모칩 위치를 지금 화면 너비에 맞춰 다시 배치
function layoutNote(n) {
  const el = noteEl(n.id);
  if (!el) return;
  const editing = n.id === rec.editId;
  fitPaper(el, n);
  const s = scaleOf(el);
  el.querySelector('.note-photos').innerHTML = n.photos.map((p) => photoHtml(p, editing)).join('');
  el.querySelector('.note-stickers').innerHTML = n.stickers.map((st) => stickerHtml(st, editing)).join('');
  el.querySelectorAll('.sticker').forEach((sEl) => placeSticker(sEl, n.stickers.find((x) => x.id === sEl.dataset.sticker), s));
  el.querySelectorAll('.photo').forEach((pEl) => {
    const p = n.photos.find((x) => x.id === pEl.dataset.photo);
    placePhoto(pEl, p, s);
    loadPhotoInto(pEl, p.id);
  });
  el.querySelector('.note-draw').innerHTML = n.draw.map(drawSvg).join('');
  el.querySelector('.note-chips').innerHTML = n.chips.map((c) => chipHtml(c, editing)).join('');
  el.querySelectorAll('.chip').forEach((chipEl) => {
    placeChip(chipEl, n.chips.find((c) => c.id === chipEl.dataset.chip), s);
    autoGrow(chipEl.querySelector('textarea'));
  });
  if (editing) markSelChip();
}
const scaleOf = (el) => (el.querySelector('.note-paper').clientWidth || NOTE_W) / NOTE_W;
// 글·그림·메모칩·사진이 있는 가장 아래 (기준 좌표)
function contentBottom(el, n) {
  const s = scaleOf(el);
  const text = el.querySelector('.note-text');
  text.style.minHeight = '0';
  const textH = text.offsetHeight / s;
  text.style.minHeight = '';
  return Math.max(textH + 30,
    ...n.draw.map(itemBottom).map((b) => b + 20),
    ...n.chips.map((c) => c.y + Math.max(120, (c.shape === 'circle' ? 1.05 : 0.75) * (c.w || CHIP_W))),
    ...n.photos.map((p) => p.y + p.w * p.r + 20),
    ...n.stickers.map((st) => st.y + st.s * 1.25 + 10));
}
function fitPaper(el, n) {
  const s = scaleOf(el);
  const h = Math.max(n.h, contentBottom(el, n)) * s;
  el.querySelector('.note-paper').style.height = `${h}px`;
  el.querySelector('.note-draw').setAttribute('viewBox', `0 0 ${NOTE_W} ${round1(h / s)}`);
}
// 메모칩 색 · 모양
// 색 계열 순서: 분홍·빨강 → 주황·피치 → 노랑 → 브라운 → 초록 → 파랑 → 보라 → 무채색
const MEMO_COLORS = [
  ['#fbeaf0', '분홍'], ['#ffc2d4', '진분홍'], ['#f7c1c1', '빨강'],
  ['#fde2c8', '주황'], ['#ffd3b8', '피치'], ['#f4b9a0', '살구'],
  ['#faeeda', '노랑'], ['#ffd98a', '버터'],
  ['#c9a98f', '모카'],
  ['#eaf3de', '연두'], ['#e1f5ee', '민트'], ['#a8ebcf', '진민트'],
  ['#e6f1fb', '파랑'], ['#a5d8f3', '하늘'],
  ['#eeedfe', '보라'], ['#d4c2f0', '라벤더'],
  ['#ffffff', '흰색'], ['#f6f5f1', '아이보리'], ['#f1efe8', '회색'], ['#cdc8bc', '그레이지'],
];
const MEMO_SHAPES = [
  ['note', '▢', '메모지'], ['round', '▭', '둥근 칸'], ['circle', '◯', '동그라미'],
  ['bubble', '💬', '말풍선'], ['tape', '🎞️', '테이프'], ['fold', '◪', '접힌 종이'],
];
const CHIP_W = 180; // 메모칩 기본 너비 (기준 좌표)
const chipFont = (c, s) => Math.min(30, Math.max(11, 13 * ((c.w || CHIP_W) / CHIP_W) * Math.max(s, 0.75)));

function placeChip(chipEl, c, s) {
  const w = Math.max(70, (c.w || CHIP_W) * s);
  chipEl.style.left = `${c.x * s}px`;
  chipEl.style.top = `${c.y * s}px`;
  chipEl.style.width = `${w}px`;
  chipEl.style.height = c.shape === 'circle' ? `${w}px` : '';
  chipEl.style.setProperty('--chip-bg', c.bg);
  chipEl.style.fontSize = `${chipFont(c, s)}px`;
  chipEl.className = chipEl.className.replace(/\bshape-\w+/g, '').trim() + ` shape-${c.shape || 'note'}`;
}
function chipHtml(c, editing) {
  const panel = editing ? `<div class="chip-panel" hidden>
      <div class="cp-row cp-colors">${MEMO_COLORS.map(([bg, name]) =>
        `<button type="button" class="cp-color ${bg === c.bg ? 'on' : ''}" data-bg="${bg}" style="background:${bg}" title="${name}"></button>`).join('')}</div>
      <div class="cp-row">${MEMO_SHAPES.map(([key, icon, name]) =>
        `<button type="button" class="cp-shape ${key === (c.shape || 'note') ? 'on' : ''}" data-shape="${key}" title="${name}">${icon}</button>`).join('')}</div>
    </div>` : '';
  return `<div class="chip shape-${c.shape || 'note'}" data-chip="${c.id}">
    <div class="chip-bar" ${editing ? 'title="끌어서 옮기기"' : ''}><span class="grip">${editing ? '⠿' : ''}</span>
      ${editing ? `<button type="button" class="chip-color" title="색·모양 바꾸기">🎨</button>
      <button type="button" class="chip-del" title="메모칩 지우기">✕</button>` : ''}</div>
    ${panel}
    <textarea rows="2" placeholder="메모를 적어요" ${editing ? '' : 'readonly'}>${esc(c.text)}</textarea>
    ${editing ? '<span class="chip-resize" title="크기 조절"></span>' : ''}
  </div>`;
}
function placePhoto(pEl, p, s) {
  pEl.style.left = `${p.x * s}px`;
  pEl.style.top = `${p.y * s}px`;
  pEl.style.width = `${p.w * s}px`;
  pEl.style.height = `${p.w * p.r * s}px`;
}
function photoHtml(p, editing) {
  return `<div class="photo" data-photo="${p.id}" ${editing ? 'title="끌어서 옮기기 · 모서리로 크기 조절"' : 'title="크게 보기"'}>
    <img alt="첨부 사진" draggable="false" />
    ${editing ? '<button type="button" class="photo-del" title="사진 빼기">✕</button><span class="photo-resize" title="크기 조절"></span>' : ''}
  </div>`;
}

/* ---------- 이모티콘 ----------
   스티커: 종이 위에 붙임 { id, e(이모티콘), x, y, s(크기) } — 옮기기·크기 조절 가능
   글에 넣기: 글을 쓰던 자리에 글자처럼 들어감 */
const EMOJI_SETS = [
  ['😊', '표정', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 😎 🤓 🥳 😏 😌 😴 🤔 🤗 🤭 😶 😐 🙄 😬 😮 😯 😲 🥺 😢 😭 😤 😠 😡 🤯 😳 🥵 🥶 😱 😨 😰 😓 🤒 🤕 🤧 😷 🫠 🫡 🫶 👍 👎 👏 🙌 🙏 💪 ✌️ 🤞 👌 👋'],
  ['❤️', '하트', '❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 🩷 🩵 💖 💗 💓 💞 💕 💘 💝 💟 ❣️ 💔 ❤️‍🔥 💌 💋 💐 🌹 🌷 🌸 💮 🎀'],
  ['🐶', '동물·자연', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦆 🦉 🐝 🦋 🐌 🐞 🐢 🐠 🐬 🐳 🌱 🌿 🍀 🌵 🌴 🌳 🍁 🍂 🌻 🌼 🌺'],
  ['☀️', '날씨', '☀️ 🌤️ ⛅ 🌥️ ☁️ 🌦️ 🌧️ ⛈️ 🌩️ 🌨️ ❄️ ☃️ ⛄ 🌬️ 💨 🌪️ 🌫️ 🌈 ☔ 💧 🌊 🌙 🌛 ⭐ 🌟 ✨ ⚡ 🔥 🌍 🌕'],
  ['🍰', '음식', '🍎 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥝 🥑 🥕 🌽 🍞 🥐 🧀 🍳 🥞 🍔 🍟 🍕 🌭 🥪 🌮 🍜 🍝 🍣 🍱 🍙 🍚 🍤 🍗 🥗 🍦 🍩 🍪 🎂 🍰 🧁 🍫 🍬 🍭 ☕ 🍵 🧋 🥤 🍺 🍷'],
  ['🎉', '활동', '🎉 🎊 🎈 🎁 🎂 🎄 🎃 🏆 🥇 🎯 🎮 🎲 🧩 🎨 🎬 🎤 🎧 🎵 🎶 🎹 🎸 📸 ⚽ 🏀 ⚾ 🎾 🏐 🏓 🏸 🏊 🚴 🏃 🧘 🏋️ ⛰️ 🏕️ 🏖️ ✈️ 🚗 🚌 🚆 🚲'],
  ['📚', '공부·물건', '📚 📖 📝 ✏️ 🖊️ 🖍️ 📌 📍 📎 ✂️ 📏 📐 🗂️ 📁 📅 🗓️ ⏰ ⏳ 💡 💻 🖥️ 📱 ⌨️ 🖱️ 🎒 👓 💼 💰 💳 🛒 🏠 🏫 🏢 🔑 🔔 📣 💊 🩹'],
  ['✅', '기호', '✅ ☑️ ✔️ ❌ ❎ ⭕ ❗ ❓ ⚠️ 🚫 💯 🆗 🆕 🔝 🔺 🔻 ▶️ ⏸️ ⭐ 🌟 💫 ✨ 💥 💤 💬 💭 🗯️ 🔴 🟠 🟡 🟢 🔵 🟣 ⚪ ⚫ ⬆️ ➡️ ⬇️ ⬅️ 🔁'],
];
const STICKER_S = 48; // 스티커 기본 크기 (기준 좌표)
const emoji = { tab: 0, mode: 'sticker' };

function placeSticker(sEl, st, s) {
  sEl.style.left = `${st.x * s}px`;
  sEl.style.top = `${st.y * s}px`;
  sEl.style.fontSize = `${st.s * s}px`;
}
function stickerHtml(st, editing) {
  return `<div class="sticker" data-sticker="${st.id}" ${editing ? 'title="끌어서 옮기기 · 모서리로 크기 조절"' : ''}>
    <span class="st-e">${esc(st.e)}</span>
    ${editing ? '<button type="button" class="sticker-del" title="이모티콘 빼기">✕</button><span class="sticker-resize" title="크기 조절"></span>' : ''}
  </div>`;
}

function renderEmojiPanel() {
  $('#emojiTabs').innerHTML = EMOJI_SETS.map(([icon, name], i) =>
    `<button type="button" class="ep-tab ${i === emoji.tab ? 'on' : ''}" data-etab="${i}" title="${name}">${icon}</button>`).join('');
  $('#emojiGrid').innerHTML = EMOJI_SETS[emoji.tab][2].split(' ').map((e) =>
    `<button type="button" class="ep-emoji" data-e="${e}">${e}</button>`).join('');
  document.querySelectorAll('.ep-opt').forEach((b) => b.classList.toggle('on', b.dataset.emode === emoji.mode));
}
// 이모티콘 칸 열기 (툴바 버튼 바로 아래에)
function toggleEmojiPanel() {
  const pan = $('#emojiPanel');
  if (!pan.hidden) { pan.hidden = true; return; }
  $('#recPalette').hidden = true;
  renderEmojiPanel();
  const btn = $('#recEmoji').getBoundingClientRect();
  const main = pan.parentElement.getBoundingClientRect();
  pan.hidden = false;
  const left = Math.min(btn.left - main.left, main.width - pan.offsetWidth - 8);
  pan.style.left = `${Math.max(8, left)}px`;
  pan.style.top = `${btn.bottom - main.top + 4}px`;
}
// 스티커로 붙이기: 지금 보이는 종이 위쪽에 (여러 개면 조금씩 비켜서)
function addSticker(e) {
  const n = editingNote();
  if (!n) return;
  const el = noteEl(n.id);
  const s = scaleOf(el);
  const paper = el.querySelector('.note-paper').getBoundingClientRect();
  const body = recBody.getBoundingClientRect();
  const y = Math.max(10, (Math.max(body.top, paper.top) + 30 - paper.top) / s) + (n.stickers.length % 5) * 14;
  const x = NOTE_W / 2 - STICKER_S / 2 + (n.stickers.length % 5) * 40 - 80;
  pushUndo(n);
  n.stickers.push({ id: newId(), e, x: round1(x), y: round1(y), s: STICKER_S });
  saveData();
  layoutNote(n);
  refreshRecCount();
}
// 글에 넣기: 글을 쓰던 자리(없으면 글 끝)에 넣음
function insertEmojiText(e) {
  const n = editingNote();
  if (!n) return;
  const text = noteEl(n.id).querySelector('.note-text');
  const active = document.activeElement === text;
  if (!active && !(restoreRange() && document.activeElement === text)) {
    text.focus();
    const sel = window.getSelection();
    sel.selectAllChildren(text);
    sel.collapseToEnd();
  }
  document.execCommand('insertText', false, e);
  saveNoteText(text);
}

$('#emojiPanel').addEventListener('mousedown', (e) => {
  if (e.target.closest('button')) e.preventDefault(); // 글에서 커서가 빠지지 않게
});
$('#emojiPanel').addEventListener('click', (e) => {
  if (e.target.closest('#emojiClose')) { $('#emojiPanel').hidden = true; return; }
  const tab = e.target.closest('.ep-tab');
  if (tab) { emoji.tab = Number(tab.dataset.etab); renderEmojiPanel(); return; }
  const opt = e.target.closest('.ep-opt');
  if (opt) { emoji.mode = opt.dataset.emode; renderEmojiPanel(); return; }
  const em = e.target.closest('.ep-emoji');
  if (!em) return;
  if (emoji.mode === 'text') insertEmojiText(em.dataset.e);
  else addSticker(em.dataset.e);
});
/* ---------- 수정 중: 종이 바꾸기 · 메모칩 색·모양 (도구 모음) ---------- */
rec.selChip = null; // 고른 메모칩 (마지막으로 누른 메모칩)
const TOOL_PANELS = ['#recPalette', '#emojiPanel', '#paperPanel', '#chipStylePanel'];
// 도구 모음 버튼 바로 아래에 칸 열기 (다른 칸은 닫음)
function openToolPanel(panel, btn) {
  if (!panel.hidden) { panel.hidden = true; return; }
  TOOL_PANELS.forEach((sel) => { if ($(sel) !== panel) $(sel).hidden = true; });
  const b = btn.getBoundingClientRect();
  const main = panel.parentElement.getBoundingClientRect();
  panel.hidden = false;
  panel.style.left = `${Math.max(8, Math.min(b.left - main.left, main.width - panel.offsetWidth - 8))}px`;
  panel.style.top = `${b.bottom - main.top + 4}px`;
}

function renderPaperPanel() {
  const n = editingNote();
  document.querySelectorAll('#paperPanelChoices .paper-choice').forEach((b) => b.classList.toggle('on', !!n && b.dataset.paper === n.paper));
}
function setNotePaper(paper) {
  const n = editingNote();
  if (!n || n.paper === paper) return;
  const el = noteEl(n.id);
  el.classList.remove(`paper-${n.paper}`);
  n.paper = paper;
  el.classList.add(`paper-${n.paper}`);
  const sel = el.querySelector('.paper-select');
  if (sel) sel.value = paper;
  saveData();
}

const selectedChip = () => editingNote()?.chips.find((c) => c.id === rec.selChip) || null;
function markSelChip() {
  recBody.querySelectorAll('.chip').forEach((ch) => ch.classList.toggle('sel', ch.dataset.chip === rec.selChip && !!editingNote()));
}
function renderChipStylePanel() {
  const c = selectedChip();
  const bg = c ? c.bg : (rec.chipBg || '#faeeda');
  const shape = c ? (c.shape || 'note') : (rec.chipShape || 'note');
  $('#chipStyleHint').textContent = c ? '· 고른 메모칩이 바뀌어요' : '· 새로 붙일 메모칩 (메모칩을 누르면 그 칩이 바뀌어요)';
  $('#chipStyleColors').innerHTML = MEMO_COLORS.map(([c2, name]) =>
    `<button type="button" class="cp-color ${c2 === bg ? 'on' : ''}" data-bg="${c2}" style="background:${c2}" title="${name}"></button>`).join('');
  $('#chipStyleShapes').innerHTML = MEMO_SHAPES.map(([key, icon, name]) =>
    `<button type="button" class="cp-shape ${key === shape ? 'on' : ''}" data-shape="${key}" title="${name}">${icon}</button>`).join('');
}

['#paperPanel', '#chipStylePanel'].forEach((sel) => $(sel).addEventListener('mousedown', (e) => {
  if (e.target.closest('button')) e.preventDefault(); // 글에서 커서가 빠지지 않게
}));
$('#paperPanelChoices').addEventListener('click', (e) => {
  const b = e.target.closest('.paper-choice');
  if (!b) return;
  setNotePaper(b.dataset.paper);
  renderPaperPanel();
});
$('#chipStylePanel').addEventListener('click', (e) => {
  const pick = e.target.closest('.cp-color, .cp-shape');
  if (!pick) return;
  if (pick.dataset.bg) rec.chipBg = pick.dataset.bg;
  if (pick.dataset.shape) rec.chipShape = pick.dataset.shape;
  const c = selectedChip();
  if (c) {
    const n = editingNote();
    const el = noteEl(n.id);
    pushUndo(n);
    if (pick.dataset.bg) c.bg = pick.dataset.bg;
    if (pick.dataset.shape) c.shape = pick.dataset.shape;
    const chipEl = el.querySelector(`.chip[data-chip="${c.id}"]`);
    placeChip(chipEl, c, scaleOf(el));
    autoGrow(chipEl.querySelector('textarea'));
    fitPaper(el, n);
    saveData();
  }
  renderChipStylePanel();
});
// 메모칩을 누르면 '고른 메모칩'이 됨
recBody.addEventListener('pointerdown', (e) => {
  const chipEl = e.target.closest('.note.editing .chip');
  if (!chipEl) return;
  rec.selChip = chipEl.dataset.chip;
  markSelChip();
  if (!$('#chipStylePanel').hidden) renderChipStylePanel();
}, true);
// 수정 중인 종이 밖을 누르면 종이·메모칩 칸이 닫힘
document.addEventListener('pointerdown', (e) => {
  const paper = $('#paperPanel');
  if (!paper.hidden && !paper.contains(e.target) && !e.target.closest('#recPaperBtn')) paper.hidden = true;
  const cs = $('#chipStylePanel');
  if (!cs.hidden && !cs.contains(e.target) && !e.target.closest('#recChipStyle') && !e.target.closest('.note.editing')) cs.hidden = true;
});

// 이모티콘 칸 바깥을 누르면 닫힘 (종이 위 스티커를 옮길 때는 열어 둠)
document.addEventListener('pointerdown', (e) => {
  const pan = $('#emojiPanel');
  if (pan.hidden || pan.contains(e.target) || e.target.closest('#recEmoji') || e.target.closest('.note.editing')) return;
  pan.hidden = true;
});

/* ---------- 사진 저장소 (IndexedDB: 사진처럼 큰 파일도 넉넉히 저장) ---------- */
const photoDB = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('myPagePhotos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('photos', mode);
      const req = fn(t.objectStore('photos'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    put: (id, blob) => run('readwrite', (s) => s.put(blob, id)),
    get: (id) => run('readonly', (s) => s.get(id)),
    del: (id) => run('readwrite', (s) => s.delete(id)),
    keys: () => run('readonly', (s) => s.getAllKeys()),
  };
})();
const photoUrls = new Map(); // 사진 id → 화면에 보여줄 주소
async function photoUrl(id) {
  if (photoUrls.has(id)) return photoUrls.get(id);
  const blob = await photoDB.get(id).catch(() => null);
  const url = blob ? URL.createObjectURL(blob) : '';
  photoUrls.set(id, url);
  return url;
}
function loadPhotoInto(pEl, id) {
  photoUrl(id).then((url) => {
    if (url) pEl.querySelector('img').src = url;
    else pEl.querySelector('img').outerHTML = '<div class="photo-missing">사진을 찾을 수 없어요</div>';
  });
}
// 큰 사진은 줄여서 저장 (긴 쪽 1280px, JPEG)
async function shrinkImage(file, max = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.85));
    return { blob, ratio: h / w };
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function addPhotos(files) {
  const n = editingNote();
  if (!n || !files.length) return;
  const el = noteEl(n.id);
  const s = scaleOf(el);
  const paper = el.querySelector('.note-paper').getBoundingClientRect();
  const body = recBody.getBoundingClientRect();
  // 글을 가리지 않게 글 아래(또는 지금 보이는 곳)에 놓음
  const text = el.querySelector('.note-text');
  text.style.minHeight = '0';
  const textBottom = text.offsetHeight / s + 6;
  text.style.minHeight = '';
  let y = Math.max(10, textBottom, (Math.max(body.top, paper.top) + 20 - paper.top) / s);
  pushUndo(n);
  let added = 0;
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    try {
      const { blob, ratio } = await shrinkImage(file);
      const id = newId();
      await photoDB.put(id, blob);
      const w = Math.min(320, NOTE_W - 120);
      n.photos.push({ id, x: round1(60 + (added % 3) * 30), y: round1(y), w, r: round1(ratio * 1000) / 1000 });
      y += w * ratio + 16;
      added++;
    } catch (err) {
      toast('사진을 넣지 못했어요. 다른 사진으로 해 보세요');
    }
  }
  if (!added) { rec.undo[n.id].pop(); return; }
  saveData();
  layoutNote(n);
  refreshRecCount();
  toast(`사진 ${added}장을 넣었어요`);
}
// 어떤 기록에도 쓰이지 않는 사진 파일은 지움
async function cleanupPhotos() {
  if (rec.editId) return; // 수정 중엔 되돌리기에 필요할 수 있어서 건너뜀
  try {
    const used = new Set();
    for (const list of Object.values(data.records)) for (const n of list) for (const p of n.photos || []) used.add(p.id);
    for (const id of await photoDB.keys()) {
      if (!used.has(id)) {
        await photoDB.del(id);
        if (photoUrls.get(id)) URL.revokeObjectURL(photoUrls.get(id));
        photoUrls.delete(id);
      }
    }
  } catch (e) { /* 사진 저장소를 못 쓰는 브라우저면 넘어감 */ }
}

/* 그림 한 개 → SVG */
function drawSvg(it, i) {
  const common = `data-i="${i}" fill="none" stroke="${it.c}" stroke-width="${it.w}" stroke-linecap="round" stroke-linejoin="round"`;
  if (it.t === 'path') {
    const p = it.p;
    let d = `M${p[0]} ${p[1]}`;
    for (let k = 2; k < p.length; k += 2) d += ` L${p[k]} ${p[k + 1]}`;
    return `<path ${common} d="${d}"${it.hl ? ' stroke-opacity="0.35"' : ''}/>`;
  }
  const x = Math.min(it.x1, it.x2), y = Math.min(it.y1, it.y2);
  const w = Math.abs(it.x2 - it.x1), h = Math.abs(it.y2 - it.y1);
  if (it.t === 'rect') return `<rect ${common} x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`;
  if (it.t === 'ellipse') return `<ellipse ${common} cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}"/>`;
  // 화살표: 선 + 끝의 꺾쇠
  const ang = Math.atan2(it.y2 - it.y1, it.x2 - it.x1);
  const len = 10 + it.w * 2;
  const a1 = ang + Math.PI * 0.85, a2 = ang - Math.PI * 0.85;
  const head = `M${round1(it.x2 + len * Math.cos(a1))} ${round1(it.y2 + len * Math.sin(a1))} L${it.x2} ${it.y2} L${round1(it.x2 + len * Math.cos(a2))} ${round1(it.y2 + len * Math.sin(a2))}`;
  return `<path ${common} d="M${it.x1} ${it.y1} L${it.x2} ${it.y2} ${head}"/>`;
}
const itemBottom = (it) => (it.t === 'path' ? Math.max(...it.p.filter((_, k) => k % 2)) : Math.max(it.y1, it.y2));

/* 지우개: 그 점 가까이에 있는 그림을 찾음 */
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function hitItem(it, x, y, tol) {
  tol += it.w / 2;
  if (it.t === 'path') {
    const p = it.p;
    if (p.length === 2) return Math.hypot(x - p[0], y - p[1]) <= tol;
    for (let k = 0; k < p.length - 2; k += 2) if (segDist(x, y, p[k], p[k + 1], p[k + 2], p[k + 3]) <= tol) return true;
    return false;
  }
  const x1 = Math.min(it.x1, it.x2), x2 = Math.max(it.x1, it.x2), y1 = Math.min(it.y1, it.y2), y2 = Math.max(it.y1, it.y2);
  if (it.t === 'rect') {
    return [[x1, y1, x2, y1], [x2, y1, x2, y2], [x2, y2, x1, y2], [x1, y2, x1, y1]].some((s) => segDist(x, y, ...s) <= tol);
  }
  if (it.t === 'ellipse') {
    const rx = (x2 - x1) / 2 || 1, ry = (y2 - y1) / 2 || 1;
    const r = Math.hypot((x - x1 - rx) / rx, (y - y1 - ry) / ry);
    return Math.abs(r - 1) * Math.min(rx, ry) <= tol;
  }
  return segDist(x, y, it.x1, it.y1, it.x2, it.y2) <= tol;
}

/* 되돌리기 (그림·메모칩·사진) */
function pushUndo(n) {
  const stack = (rec.undo[n.id] = rec.undo[n.id] || []);
  stack.push(JSON.stringify({ draw: n.draw, chips: n.chips, photos: n.photos, stickers: n.stickers, h: n.h }));
  if (stack.length > 50) stack.shift();
}
function undoNote() {
  const n = editingNote();
  const stack = n && rec.undo[n.id];
  if (!stack || !stack.length) { toast('되돌릴 그림·메모칩·사진이 없어요'); return; }
  Object.assign(n, JSON.parse(stack.pop()));
  saveData();
  layoutNote(n);
  refreshRecCount();
}

/* ---------- 도구 모음 ---------- */
$('#recColors').innerHTML = PEN_PALETTE.map(([c, name]) =>
  `<button type="button" class="rt-color" data-color="${c}" style="background:${c}" title="${name}"></button>`).join('');

function syncToolbar() {
  // 기록을 쓰거나 고칠 때만 도구 모음이 보임
  $('#recToolbar').hidden = !editingNote();
  if (!editingNote()) TOOL_PANELS.forEach((sel) => { $(sel).hidden = true; });
  markSelChip();
  document.querySelectorAll('#recToolbar [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === rec.tool));
  // 지금 색: 툴바 버튼의 동그라미 + 팔레트에서 표시
  $('#recColorCur').style.background = rec.color;
  document.querySelectorAll('#recColors .rt-color').forEach((b) => b.classList.toggle('on', b.dataset.color === rec.color));
  const isCustom = !PEN_COLORS.includes(rec.color);
  $('#recCustomCur').style.background = isCustom ? rec.color : '';
  $('#recCustomCur').classList.toggle('on', isCustom);
  const drawTool = rec.tool !== 'text';
  recBody.classList.toggle('mode-text', !drawTool);
  recBody.classList.toggle('mode-draw', drawTool);
  recBody.classList.toggle('mode-eraser', rec.tool === 'eraser');
  // 글씨 도구일 때는 글씨 크기·굵게, 그리기 도구일 때는 펜 굵기만 보이게
  $('#recSize').hidden = drawTool;
  $('#recBold').hidden = drawTool;
  $('#recWidth').hidden = !drawTool || rec.tool === 'eraser';
}

// 툴바 버튼을 눌러도 글에서 고른 부분(선택)이 풀리지 않게
$('#recToolbar').addEventListener('mousedown', (e) => {
  if (e.target.closest('button')) e.preventDefault();
});
$('#recPalette').addEventListener('mousedown', (e) => {
  if (e.target.closest('button')) e.preventDefault();
});
// 색 팔레트 열기 (툴바 버튼 바로 아래에)
function togglePalette() {
  const pal = $('#recPalette');
  if (!pal.hidden) { pal.hidden = true; return; }
  const btn = $('#recColorBtn').getBoundingClientRect();
  const main = pal.parentElement.getBoundingClientRect();
  pal.hidden = false;
  const left = Math.min(btn.left - main.left, main.width - pal.offsetWidth - 8);
  pal.style.left = `${Math.max(8, left)}px`;
  pal.style.top = `${btn.bottom - main.top + 4}px`;
}
$('#recPalette').addEventListener('click', (e) => {
  const color = e.target.closest('.rt-color');
  if (!color) return;
  rec.color = color.dataset.color;
  syncToolbar();
  $('#recPalette').hidden = true;
  formatText('foreColor', rec.color, true); // 글을 쓰는 중이 아니면 그리기 색만 바뀜
});
// 팔레트 바깥을 누르면 닫힘
document.addEventListener('pointerdown', (e) => {
  const pal = $('#recPalette');
  if (!pal.hidden && !pal.contains(e.target) && !e.target.closest('#recColorBtn')) pal.hidden = true;
});
// 이 위치(글자·칸)가 노트 글 안인지
const inNoteText = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('.note-text') || null;
// 글에서 고른 부분을 기억 (글씨 크기 목록을 열면 선택이 풀리기 때문)
document.addEventListener('selectionchange', () => {
  const sel = window.getSelection();
  if (sel.rangeCount && sel.anchorNode && inNoteText(sel.anchorNode)) {
    rec.range = sel.getRangeAt(0).cloneRange();
  }
});
function restoreRange() {
  if (!rec.range) return false;
  const text = inNoteText(rec.range.startContainer);
  if (!text || !text.isConnected || text.contentEditable !== 'true') return false;
  text.focus();
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(rec.range);
  return true;
}
// 글이 바뀌었으면 저장 (execCommand로 바꾼 뒤에도 호출)
function saveNoteText(textEl) {
  const el = textEl.closest('.note');
  const n = noteById(el.dataset.id);
  if (!n) return;
  // execCommand가 만든 <font size="7">을 지금 고른 글씨 크기로 바꿈
  textEl.querySelectorAll('font[size="7"]').forEach((f) => {
    const span = document.createElement('span');
    span.style.fontSize = `${rec.size}px`;
    span.innerHTML = f.innerHTML;
    f.replaceWith(span);
  });
  n.html = textEl.innerHTML;
  fitPaper(el, n);
  saveSoon();
}
let saveTimer;
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveData, 300); refreshRecCount(); }
// 그 날 기록 장 수와 미니 캘린더의 동그라미를 바로 고침 (화면 전체를 다시 그리지 않고)
function refreshRecCount() {
  const count = dayNotes().filter((n) => !isEmptyNote(n)).length;
  const span = $('#recCount');
  if (span) span.textContent = count ? `기록 ${count}장` : '아직 기록이 없어요';
  const day = document.querySelector(`#recCal .rc-day[data-date="${view.recDate}"]`);
  if (day) day.classList.toggle('has', count > 0);
}

function formatText(cmd, value, quiet = false) {
  if (rec.tool !== 'text') return;
  const active = document.activeElement?.closest?.('.note-text[contenteditable="true"]');
  if (!active && !restoreRange()) { if (!quiet) toast('먼저 글을 쓰거나 바꿀 글자를 골라 주세요'); return; }
  document.execCommand('styleWithCSS', false, cmd !== 'fontSize');
  document.execCommand(cmd, false, value);
  const textEl = document.activeElement?.closest?.('.note-text');
  if (textEl) saveNoteText(textEl);
}

$('#recToolbar').addEventListener('click', (e) => {
  const tool = e.target.closest('[data-tool]');
  if (tool) { rec.tool = tool.dataset.tool; syncToolbar(); return; }
  if (e.target.closest('#recColorBtn')) { togglePalette(); return; }
  if (e.target.closest('#recBold')) { formatText('bold'); return; }
  if (e.target.closest('#recChip')) { addChip(); return; }
  if (e.target.closest('#recPhoto')) { $('#recPhotoFile').click(); return; }
  if (e.target.closest('#recEmoji')) { toggleEmojiPanel(); return; }
  if (e.target.closest('#recPaperBtn')) { renderPaperPanel(); openToolPanel($('#paperPanel'), $('#recPaperBtn')); return; }
  if (e.target.closest('#recChipStyle')) { renderChipStylePanel(); openToolPanel($('#chipStylePanel'), $('#recChipStyle')); return; }
  if (e.target.closest('#recUndo')) undoNote();
});
$('#recPhotoFile').addEventListener('change', (e) => {
  const files = [...e.target.files];
  e.target.value = ''; // 같은 사진을 다시 골라도 되게
  addPhotos(files);
});
$('#recColorPick').addEventListener('input', (e) => {
  rec.color = e.target.value;
  syncToolbar();
});
$('#recColorPick').addEventListener('change', () => {
  $('#recPalette').hidden = true;
  formatText('foreColor', rec.color, true);
});
$('#recSize').addEventListener('change', (e) => {
  rec.size = Number(e.target.value);
  formatText('fontSize', '7');
});
$('#recWidth').addEventListener('change', (e) => { rec.width = Number(e.target.value); });

/* ---------- 미니 캘린더 ---------- */
$('#recCal').addEventListener('click', (e) => {
  const day = e.target.closest('.rc-day');
  if (!day) return;
  openRecordDay(day.dataset.date);
  renderRecords();
});
function moveRecMonth(delta) {
  const d = new Date(view.recYear, view.recMonth + delta, 1);
  view.recYear = d.getFullYear();
  view.recMonth = d.getMonth();
  renderRecCal();
}
$('#recPrev').addEventListener('click', () => moveRecMonth(-1));
$('#recNext').addEventListener('click', () => moveRecMonth(1));
$('#recToday').addEventListener('click', () => { openRecordDay(todayYmd()); renderRecords(); });

/* ---------- 노트: 글쓰기 · 키워드 ---------- */
recBody.addEventListener('input', (e) => {
  const text = e.target.closest('.note-text');
  if (text) { saveNoteText(text); return; }
  const ta = e.target.closest('.chip textarea');
  if (ta) {
    const n = noteById(ta.closest('.note').dataset.id);
    n.chips.find((c) => c.id === ta.closest('.chip').dataset.chip).text = ta.value;
    autoGrow(ta);
    saveSoon();
    return;
  }
  // 키워드 칸: 쉼표를 치면 바로 키워드로 (한글 입력 중에도 쉼표는 글자가 확정된 뒤 들어옴)
  const tagInput = e.target.closest('.tag-input');
  if (tagInput && tagInput.value.includes(',')) addTags(tagInput);
});
recBody.addEventListener('keydown', (e) => {
  const input = e.target.closest('.tag-input');
  if (!input || e.isComposing) return;
  if (e.key === 'Enter') { e.preventDefault(); addTags(input); }
  // 빈 칸에서 Backspace → 마지막 키워드 지우기
  if (e.key === 'Backspace' && !input.value) {
    const el = input.closest('.note');
    const n = noteById(el.dataset.id);
    if (!n.tags.length) return;
    e.preventDefault();
    n.tags.pop();
    saveData();
    renderTags(el, n, true);
  }
});
// 붙여넣기는 글자만 (다른 사이트의 큰 그림·서식이 딸려오지 않게)
recBody.addEventListener('paste', (e) => {
  if (!e.target.closest('.note-text')) return;
  e.preventDefault();
  document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
});
recBody.addEventListener('focusout', (e) => {
  // 키워드 칸을 벗어나면 쓰던 키워드도 추가
  const input = e.target.closest('.tag-input');
  if (input && input.value.trim()) addTags(input, false);
  clearTimeout(saveTimer);
  saveData();
});

/* ---------- 노트: 버튼 ---------- */
recBody.addEventListener('click', (e) => {
  // 새 기록: 먼저 종이(메모장·스케치북·줄눈 일기장)를 고름
  if (e.target.closest('#recNew')) {
    document.querySelectorAll('.paper-choice').forEach((b) => b.classList.toggle('on', b.dataset.paper === rec.lastPaper));
    $('#paperModal').showModal();
    return;
  }
  const el = e.target.closest('.note');
  if (!el) return;
  const n = noteById(el.dataset.id);

  if (e.target.closest('.note-edit')) { startEdit(n); return; }
  if (e.target.closest('.note-save')) { finishEdit(true); renderRecords(); return; }
  if (e.target.closest('.note-cancel')) {
    const changed = JSON.stringify(n) !== rec.snap;
    if (changed && !confirm(rec.isNew ? '쓰던 기록을 버릴까요?' : '고친 내용을 버리고 전으로 되돌릴까요?')) return;
    finishEdit(false);
    renderRecords();
    return;
  }
  if (e.target.closest('.note-del')) {
    if (!confirm('이 기록을 지울까요? 글·그림·메모칩·사진이 모두 지워지고 되돌릴 수 없어요.')) return;
    removeNote(view.recDate, n.id);
    saveData();
    renderRecords();
    cleanupPhotos();
    toast('기록을 지웠어요');
    return;
  }
  // 종이 늘리기 · 줄이기 (줄일 때는 내용이 있는 곳 아래까지만)
  if (e.target.closest('.note-grow') || e.target.closest('.note-shrink')) {
    const s = scaleOf(el);
    const cur = el.querySelector('.note-paper').offsetHeight / s;
    pushUndo(n);
    if (e.target.closest('.note-grow')) {
      n.h = Math.round(cur + PAPER_STEP);
    } else {
      const min = Math.ceil(contentBottom(el, n));
      if (cur - min < 4) { rec.undo[n.id].pop(); toast('더 줄이면 내용이 잘려요'); return; }
      n.h = Math.max(min, Math.round(cur - PAPER_STEP));
    }
    saveData();
    fitPaper(el, n);
    return;
  }
  if (e.target.closest('.tag-del')) {
    n.tags.splice(Number(e.target.closest('.tag-del').dataset.tagI), 1);
    saveData();
    renderTags(el, n, false);
    return;
  }
  const stickerDel = e.target.closest('.sticker-del');
  if (stickerDel && n.id === rec.editId) {
    pushUndo(n);
    const sEl = stickerDel.closest('.sticker');
    n.stickers = n.stickers.filter((st) => st.id !== sEl.dataset.sticker);
    sEl.remove();
    saveData();
    refreshRecCount();
    return;
  }
  const photoEl = e.target.closest('.photo');
  if (photoEl) {
    if (e.target.closest('.photo-del')) {
      pushUndo(n);
      n.photos = n.photos.filter((p) => p.id !== photoEl.dataset.photo);
      photoEl.remove();
      saveData();
      refreshRecCount();
    } else if (n.id !== rec.editId) {
      // 보기 상태: 사진 크게 보기
      photoUrl(photoEl.dataset.photo).then((url) => {
        if (!url) return;
        $('#photoModalImg').src = url;
        $('#photoModal').showModal();
      });
    }
    return;
  }
  const chipEl = e.target.closest('.chip');
  if (chipEl && n.id === rec.editId) {
    const c = n.chips.find((x) => x.id === chipEl.dataset.chip);
    const pick = e.target.closest('.cp-color, .cp-shape');
    if (e.target.closest('.chip-color')) {
      // 색·모양 고르는 칸 열고 닫기
      const panel = chipEl.querySelector('.chip-panel');
      panel.hidden = !panel.hidden;
      panel.classList.toggle('right', c.x > NOTE_W / 2); // 오른쪽에 붙은 메모칩은 칸을 왼쪽으로 펼침
      chipEl.classList.toggle('picking', !panel.hidden);
    } else if (pick) {
      pushUndo(n);
      if (pick.dataset.bg) c.bg = rec.chipBg = pick.dataset.bg;
      if (pick.dataset.shape) c.shape = rec.chipShape = pick.dataset.shape;
      pick.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === pick));
      placeChip(chipEl, c, scaleOf(el));
      autoGrow(chipEl.querySelector('textarea'));
      fitPaper(el, n);
      saveData();
    } else if (e.target.closest('.chip-del')) {
      pushUndo(n);
      n.chips = n.chips.filter((x) => x.id !== c.id);
      chipEl.remove();
      refreshRecCount();
      saveData();
    }
  }
});
$('#photoModal').addEventListener('click', (e) => { if (e.target.id !== 'photoModalImg') $('#photoModal').close(); });

// 종이 고르기 → 그 종이로 새 기록 시작 (고른 종이는 다음에도 먼저 표시)
rec.lastPaper = 'memo';
$('#paperChoices').addEventListener('click', (e) => {
  const choice = e.target.closest('.paper-choice');
  if (!choice) return;
  $('#paperModal').close();
  rec.lastPaper = choice.dataset.paper;
  if (rec.editId) finishEdit(true);
  startEdit(newNote(view.recDate, choice.dataset.paper), true);
});
// 수정 중에 종이 바꾸기 (취소하면 원래 종이로 돌아감)
recBody.addEventListener('change', (e) => {
  const sel = e.target.closest('.paper-select');
  if (!sel) return;
  const el = sel.closest('.note');
  const n = noteById(el.dataset.id);
  el.classList.remove(`paper-${n.paper}`);
  n.paper = sel.value;
  el.classList.add(`paper-${n.paper}`);
  saveData();
});

function addChip() {
  const n = editingNote();
  if (!n) return;
  const el = noteEl(n.id);
  const s = scaleOf(el);
  const paper = el.querySelector('.note-paper').getBoundingClientRect();
  const body = recBody.getBoundingClientRect();
  // 지금 화면에 보이는 종이 위쪽에 붙임 (여러 개면 조금씩 비켜서)
  const visibleTop = Math.max(body.top + 20, paper.top + 20);
  const y = Math.min(Math.max(10, (visibleTop - paper.top) / s), paper.height / s - 90);
  const x = NOTE_W - 220 - (n.chips.length % 4) * 24;
  pushUndo(n);
  // 마지막으로 고른 색·모양으로 새 메모칩을 만듦
  const c = { id: newId(), x: round1(x), y: round1(y + (n.chips.length % 4) * 16), text: '',
    bg: rec.chipBg || '#faeeda', shape: rec.chipShape || 'note', w: CHIP_W }; // 처음엔 노랑 메모지
  n.chips.push(c);
  rec.selChip = c.id; // 새로 붙인 메모칩이 '고른 메모칩'
  saveData();
  layoutNote(n);
  refreshRecCount();
  el.querySelector(`.chip[data-chip="${c.id}"] textarea`).focus();
}

/* ---------- 노트: 그리기 · 도형 · 지우개 · 메모칩/사진 옮기기 ---------- */
let act = null; // 지금 하고 있는 동작
function pointOf(el, e) {
  const r = el.querySelector('.note-paper').getBoundingClientRect();
  const s = r.width / NOTE_W;
  return { x: round1((e.clientX - r.left) / s), y: round1((e.clientY - r.top) / s) };
}
function redrawSvg(el, n) { el.querySelector('.note-draw').innerHTML = n.draw.map(drawSvg).join(''); }

recBody.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.note.editing');
  if (!el || e.target.closest('button')) return; // 수정 중인 기록에서만
  const n = editingNote();
  const p = pointOf(el, e);

  // 메모칩 크기 조절 (오른쪽 아래 모서리)
  const chipResize = e.target.closest('.chip-resize');
  if (chipResize) {
    const chipEl = chipResize.closest('.chip');
    const c = n.chips.find((x) => x.id === chipEl.dataset.chip);
    pushUndo(n);
    act = { kind: 'chipSize', el, n, chipEl, c, moved: false };
    chipResize.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  // 메모칩 옮기기 (윗부분을 잡고 끌기)
  const bar = e.target.closest('.chip-bar');
  if (bar) {
    const chipEl = bar.closest('.chip');
    const c = n.chips.find((x) => x.id === chipEl.dataset.chip);
    pushUndo(n);
    act = { kind: 'chip', el, n, chipEl, c, dx: p.x - c.x, dy: p.y - c.y, moved: false };
    bar.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  // 이모티콘 스티커 옮기기 / 모서리로 크기 조절
  const stickerEl = e.target.closest('.sticker');
  if (stickerEl) {
    const st = n.stickers.find((x) => x.id === stickerEl.dataset.sticker);
    pushUndo(n);
    act = e.target.closest('.sticker-resize')
      ? { kind: 'stickerSize', el, n, sEl: stickerEl, st, moved: false }
      : { kind: 'sticker', el, n, sEl: stickerEl, st, dx: p.x - st.x, dy: p.y - st.y, moved: false };
    stickerEl.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  // 사진 옮기기 / 모서리로 크기 조절
  const photoEl = e.target.closest('.photo');
  if (photoEl) {
    const ph = n.photos.find((x) => x.id === photoEl.dataset.photo);
    pushUndo(n);
    act = e.target.closest('.photo-resize')
      ? { kind: 'resize', el, n, photoEl, ph, moved: false }
      : { kind: 'photo', el, n, photoEl, ph, dx: p.x - ph.x, dy: p.y - ph.y, moved: false };
    photoEl.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  const svg = e.target.closest('.note-draw');
  if (!svg || rec.tool === 'text') return;
  svg.setPointerCapture(e.pointerId);
  e.preventDefault();
  pushUndo(n);
  if (rec.tool === 'eraser') {
    act = { kind: 'erase', el, n, erased: false };
    eraseAt(p);
    return;
  }
  const hl = rec.tool === 'highlighter';
  const item = rec.tool === 'pen' || hl
    ? { t: 'path', p: [p.x, p.y], c: rec.color, w: hl ? rec.width * 4 : rec.width, hl }
    : { t: rec.tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y, c: rec.color, w: rec.width };
  n.draw.push(item);
  act = { kind: 'draw', el, n, item };
  redrawSvg(el, n);
});

function eraseAt(p) {
  const { n, el } = act;
  const s = scaleOf(el);
  const i = n.draw.findLastIndex((it) => hitItem(it, p.x, p.y, 6 / s));
  if (i < 0) return;
  n.draw.splice(i, 1);
  act.erased = true;
  redrawSvg(el, n);
}

recBody.addEventListener('pointermove', (e) => {
  if (!act) return;
  const p = pointOf(act.el, e);
  const s = scaleOf(act.el);
  if (act.kind === 'chipSize') {
    const { c, chipEl } = act;
    c.w = round1(Math.min(Math.max(90, p.x - c.x), 520));
    act.moved = true;
    placeChip(chipEl, c, s);
    autoGrow(chipEl.querySelector('textarea'));
    return;
  }
  if (act.kind === 'chip') {
    const { c, chipEl } = act;
    c.x = round1(Math.min(Math.max(0, p.x - act.dx), NOTE_W - 60));
    c.y = round1(Math.max(0, p.y - act.dy));
    act.moved = true;
    placeChip(chipEl, c, s);
    return;
  }
  if (act.kind === 'photo') {
    const { ph, photoEl } = act;
    ph.x = round1(Math.min(Math.max(-ph.w + 40, p.x - act.dx), NOTE_W - 40));
    ph.y = round1(Math.max(0, p.y - act.dy));
    act.moved = true;
    placePhoto(photoEl, ph, s);
    return;
  }
  if (act.kind === 'sticker') {
    const { st, sEl } = act;
    st.x = round1(Math.min(Math.max(-st.s / 2, p.x - act.dx), NOTE_W - st.s / 2));
    st.y = round1(Math.max(0, p.y - act.dy));
    act.moved = true;
    placeSticker(sEl, st, s);
    return;
  }
  if (act.kind === 'stickerSize') {
    const { st, sEl } = act;
    // 오른쪽 아래로 끌수록 커짐 (가로·세로 중 큰 쪽 기준)
    st.s = round1(Math.min(Math.max(20, Math.max(p.x - st.x, p.y - st.y)), 320));
    act.moved = true;
    placeSticker(sEl, st, s);
    return;
  }
  if (act.kind === 'resize') {
    const { ph, photoEl } = act;
    ph.w = round1(Math.min(Math.max(60, p.x - ph.x), NOTE_W * 1.2));
    act.moved = true;
    placePhoto(photoEl, ph, s);
    return;
  }
  if (act.kind === 'erase') { eraseAt(p); return; }
  const it = act.item;
  if (it.t === 'path') {
    const lx = it.p[it.p.length - 2], ly = it.p[it.p.length - 1];
    if (Math.hypot(p.x - lx, p.y - ly) < 1.5) return; // 너무 촘촘한 점은 건너뜀
    it.p.push(p.x, p.y);
  } else {
    it.x2 = p.x; it.y2 = p.y;
  }
  // 마지막 그림만 다시 그림
  const svg = act.el.querySelector('.note-draw');
  svg.lastElementChild?.remove();
  svg.insertAdjacentHTML('beforeend', drawSvg(it, act.n.draw.length - 1));
});

function endPointer() {
  if (!act) return;
  const { n, el } = act;
  const stack = rec.undo[n.id];
  if (['chip', 'chipSize', 'photo', 'resize', 'sticker', 'stickerSize'].includes(act.kind) && !act.moved) stack.pop(); // 누르기만 했으면 되돌리기 기록 안 남김
  if (act.kind === 'erase' && !act.erased) stack.pop();
  if (act.kind === 'draw') {
    const it = act.item;
    if (it.t === 'path' && it.p.length === 2) it.p.push(it.p[0] + 0.1, it.p[1]); // 점 하나도 보이게
    if (it.t !== 'path' && Math.hypot(it.x2 - it.x1, it.y2 - it.y1) < 4) { n.draw.pop(); stack.pop(); } // 너무 작은 도형은 취소
    redrawSvg(el, n);
  }
  // 종이 아래쪽 끝까지 그리거나 옮기면 종이가 따라 늘어남
  const bottom = contentBottom(el, n);
  if (bottom > n.h) n.h = Math.round(bottom + 60);
  fitPaper(el, n);
  act = null;
  refreshRecCount();
  saveData();
}
recBody.addEventListener('pointerup', endPointer);
recBody.addEventListener('pointercancel', endPointer);

// 창 크기가 바뀌면 그림·메모칩·사진 위치를 새 너비에 맞춤
window.addEventListener('resize', () => {
  if (view.section === 'records' && view.recTab === 'note') dayNotes().forEach(layoutNote);
});

/* ---------- 백업용: 사진 파일을 백업 파일에 넣고 빼기 ---------- */
const blobToDataUrl = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
async function photosForBackup(d) {
  const out = {};
  for (const list of Object.values(d.records || {})) {
    for (const n of list) {
      for (const p of n.photos || []) {
        const blob = await photoDB.get(p.id).catch(() => null);
        if (blob) out[p.id] = await blobToDataUrl(blob);
      }
    }
  }
  return out;
}
async function restorePhotos(photos) {
  for (const [id, url] of Object.entries(photos || {})) {
    const blob = await (await fetch(url)).blob();
    await photoDB.put(id, blob);
    photoUrls.delete(id);
  }
}

/* ---------- 작은 카테고리바: 노트 / 키워드 ---------- */
view.recTab = 'note';
document.querySelectorAll('.rec-tab').forEach((t) => t.addEventListener('click', () => {
  const next = t.dataset.rectab;
  if (next === view.recTab) return;
  mmCommitEdit(); // 고치던 마인드맵 단어는 저장
  if (next === 'note') openRecordDay(view.recDate);
  else { if (rec.editId) finishEdit(true); pruneEmptyNotes(); } // 수정 중이던 기록은 저장
  view.recTab = next;
  renderRecords();
}));

/* =========================================================
   키워드: 흩어진 메모지(키워드) + 가운데 검색바 + 찾은 기록 카드
   ========================================================= */
view.kw = { mode: 'keyword', match: 'all' }; // mode: keyword(키워드만) | text(전체 내용)  match: all | any
const kwInput = $('#kwInput');

// 빈 노트를 뺀 모든 기록 (최근 날짜 먼저)
function allNotes() {
  const out = [];
  for (const [ds, list] of Object.entries(data.records)) {
    for (const n of list) if (!isEmptyNote(n)) out.push({ ds, n });
  }
  return out.sort((a, b) => b.ds.localeCompare(a.ds) || b.n.createdAt.localeCompare(a.n.createdAt));
}
// 키워드별 기록 수 (대소문자 구분 없이 묶음)
function tagCounts() {
  const map = new Map();
  for (const { n } of allNotes()) {
    for (const t of n.tags || []) {
      const k = t.toLowerCase();
      if (!map.has(k)) map.set(k, { name: t, count: 0 });
      map.get(k).count++;
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
// 노트 글의 순수 글자만
function plainText(html) {
  const t = document.createElement('textarea');
  t.innerHTML = cleanHtml(html).replace(/<br\s*\/?>|<\/(div|p|li)>/gi, ' ').replace(/<[^>]*>/g, '');
  return t.value.replace(/\s+/g, ' ').trim();
}
// 검색어: 쉼표로 나눈 단어들
const searchTerms = () => kwInput.value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean);

function noteMatches(n, terms) {
  const low = terms.map((t) => t.toLowerCase());
  const tags = (n.tags || []).map((t) => t.toLowerCase());
  let ok;
  if (view.kw.mode === 'keyword') {
    ok = (t) => tags.some((tag) => tag.includes(t));
  } else {
    const hay = [plainText(n.html), ...n.chips.map((c) => c.text), ...tags].join(' ').toLowerCase();
    ok = (t) => hay.includes(t);
  }
  return view.kw.match === 'all' ? low.every(ok) : low.some(ok);
}

// 글자 해시 → 메모지마다 늘 같은 기울기·색
function strHash(s) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

function renderKeywords() {
  document.querySelectorAll('.kw-opt[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === view.kw.mode));
  document.querySelectorAll('.kw-opt[data-match]').forEach((b) => b.classList.toggle('on', b.dataset.match === view.kw.match));
  kwInput.placeholder = view.kw.mode === 'keyword'
    ? '키워드 검색 (쉼표로 여러 개: 프로젝트, 카페)'
    : '글·메모칩·키워드에서 글자 찾기 (쉼표로 여러 개)';
  renderKwBoard();
  renderKwResults();
}

// 메모지를 검색바 둘레에 흩어 놓음 (기록이 많은 키워드일수록 검색바 가까이)
function renderKwBoard() {
  const board = $('#kwBoard');
  const search = $('#kwSearch');
  board.querySelectorAll('.kw-memo, .kw-empty').forEach((m) => m.remove());
  const tags = tagCounts();
  const cols = board.clientWidth && board.clientWidth < 560 ? 3 : 6;
  const span = cols === 6 ? 4 : 3;          // 검색바가 차지하는 칸 수
  const startCol = cols === 6 ? 2 : 1;
  const rows = Math.max(3, Math.ceil((tags.length + span) / cols));
  const midRow = Math.ceil(rows / 2);
  board.style.setProperty('--kw-cols', cols);
  search.style.gridRow = midRow;
  search.style.gridColumn = `${startCol} / span ${span}`;

  const cells = [];
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      if (r === midRow && c >= startCol && c < startCol + span) continue;
      cells.push({ r, c, d: Math.hypot((r - midRow) * 1.4, c - (cols + 1) / 2) });
    }
  }
  cells.sort((a, b) => a.d - b.d);

  if (!tags.length) {
    board.insertAdjacentHTML('beforeend', `<div class="kw-empty" style="grid-row:${midRow - 1};grid-column:1 / -1">
      아직 키워드가 없어요.<br>노트에서 기록마다 키워드를 달면 여기에 메모지로 붙어요.</div>`);
    return;
  }
  const selected = searchTerms().map((t) => t.toLowerCase());
  board.insertAdjacentHTML('beforeend', tags.map((t, i) => {
    const { r, c } = cells[i];
    const h = strHash(t.name);
    const on = view.kw.mode === 'keyword' && selected.includes(t.name.toLowerCase());
    return `<button type="button" class="kw-memo ${on ? 'on' : ''}" data-tag="${esc(t.name)}"
      style="grid-row:${r};grid-column:${c};background:${CHIP_COLORS[h % CHIP_COLORS.length]};--dx:${(h % 21) - 10}px;--dy:${((h >> 4) % 13) - 6}px;--rot:${((h >> 8) % 13) - 6}deg"
      title="'${esc(t.name)}' 키워드 기록 보기"><b>#${esc(t.name)}</b><span>기록 ${t.count}장</span></button>`;
  }).join(''));
}
function syncMemoSelection() {
  const selected = searchTerms().map((t) => t.toLowerCase());
  document.querySelectorAll('.kw-memo').forEach((m) =>
    m.classList.toggle('on', view.kw.mode === 'keyword' && selected.includes(m.dataset.tag.toLowerCase())));
  $('#kwClear').hidden = !kwInput.value;
}

// 찾은 글자를 형광펜으로
function highlight(text, terms) {
  let html = esc(text);
  for (const t of terms) {
    const pat = esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    html = html.replace(new RegExp(pat, 'gi'), (m) => `<mark>${m}</mark>`);
  }
  return html;
}
// 글에서 찾은 곳 근처만 잘라 보여줌
function snippet(text, terms) {
  const low = text.toLowerCase();
  const idx = Math.min(...terms.map((t) => low.indexOf(t.toLowerCase())).filter((i) => i >= 0), Infinity);
  if (!isFinite(idx) || idx < 40) return text.slice(0, 160) + (text.length > 160 ? '…' : '');
  const start = idx - 30;
  return '…' + text.slice(start, start + 160) + (text.length > start + 160 ? '…' : '');
}

function renderKwResults() {
  const box = $('#kwResults');
  const terms = searchTerms();
  syncMemoSelection();
  const total = allNotes().length;
  if (!terms.length) {
    box.innerHTML = `<div class="kw-hint">메모지를 누르거나 검색어를 입력하면 기록이 여기에 나와요.${total ? `<br>지금까지 쓴 기록 ${total}장` : ''}</div>`;
    return;
  }
  const found = allNotes().filter(({ n }) => noteMatches(n, terms));
  const maps = allMaps().filter(({ m }) => mapMatches(m, terms)); // 마인드맵 단어도 함께 찾기
  const label = `${view.kw.mode === 'keyword' ? '키워드' : '전체 내용'} · ${view.kw.match === 'all' ? '모두 포함' : '하나라도 포함'}`;
  box.innerHTML = `<div class="kw-results-head">찾은 기록 ${found.length}장${maps.length ? ` · 마인드맵 ${maps.length}개` : ''} <span>${label}</span></div>` +
    (found.length || maps.length
      ? found.map(({ ds, n }) => kwCard(ds, n, terms)).join('') + maps.map(({ ds, m }) => mmCard(ds, m, terms)).join('')
      : '<div class="kw-hint">조건에 맞는 기록이 없어요. 검색 범위나 \'하나라도 포함\'으로 바꿔 보세요.</div>');
}

function kwCard(ds, n, terms) {
  const d = parseYmd(ds);
  const c = new Date(n.createdAt);
  const time = c.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
  const low = terms.map((t) => t.toLowerCase());
  const tags = (n.tags || []).map((t) =>
    `<span class="tag ${low.some((x) => t.toLowerCase().includes(x)) ? 'hit' : ''}">#${esc(t)}</span>`).join('');
  const text = plainText(n.html);
  const showTerms = view.kw.mode === 'text' ? terms : [];
  // 전체 내용 검색이면, 글에 없고 메모칩에만 있는 경우 그 메모칩을 보여줌
  const chipHit = view.kw.mode === 'text' && n.chips.find((ch) => low.some((x) => ch.text.toLowerCase().includes(x)));
  const extra = [(n.photos || []).length && `사진 ${n.photos.length}`, (n.stickers || []).length && `이모티콘 ${n.stickers.length}`, n.draw.length && `그림 ${n.draw.length}`, n.chips.length && `메모칩 ${n.chips.length}`].filter(Boolean).join(' · ');
  return `<button type="button" class="kw-card" data-date="${ds}" data-id="${n.id}" title="노트에서 열기">
    <div class="kw-card-top">
      <span class="kw-card-date">${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()} (${DOW[d.getDay()]})</span>
      <span class="kw-card-time">🕒 ${time}</span>
      ${extra ? `<span class="kw-card-extra">${extra}</span>` : ''}
    </div>
    ${tags ? `<div class="kw-card-tags">${tags}</div>` : ''}
    <div class="kw-card-text">${text ? highlight(snippet(text, showTerms), showTerms) : '<i>(글 없음)</i>'}</div>
    ${chipHit ? `<div class="kw-card-chip">🗒️ ${highlight(chipHit.text.slice(0, 80), terms)}</div>` : ''}
  </button>`;
}

// 검색바
kwInput.addEventListener('input', renderKwResults);
$('#kwClear').addEventListener('click', () => { kwInput.value = ''; renderKwResults(); kwInput.focus(); });
document.querySelectorAll('.kw-opt').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.mode) view.kw.mode = b.dataset.mode;
  if (b.dataset.match) view.kw.match = b.dataset.match;
  renderKeywords();
}));
// 메모지 누르기 → 그 키워드를 검색어에 넣거나 빼기
$('#kwBoard').addEventListener('click', (e) => {
  const memo = e.target.closest('.kw-memo');
  if (!memo) return;
  const tag = memo.dataset.tag;
  if (view.kw.mode !== 'keyword') { view.kw.mode = 'keyword'; kwInput.value = ''; }
  const list = view.kw.mode === 'keyword' ? searchTerms() : [];
  const i = list.findIndex((t) => t.toLowerCase() === tag.toLowerCase());
  if (i >= 0) list.splice(i, 1); else list.push(tag);
  kwInput.value = list.join(', ');
  renderKeywords();
});
// 카드 누르기 → 노트 화면에서 그 기록 열기
$('#kwResults').addEventListener('click', (e) => {
  const card = e.target.closest('.kw-card');
  if (!card) return;
  if (card.dataset.map) { // 마인드맵 카드 → 마인드맵 화면에서 열기
    view.recTab = 'mindmap';
    mmOpenMap(card.dataset.date, card.dataset.map);
    renderRecords();
    return;
  }
  view.recTab = 'note';
  openRecordDay(card.dataset.date);
  renderRecords();
  const el = noteEl(card.dataset.id);
  if (el) {
    el.scrollIntoView({ block: 'start' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1500);
  }
});
window.addEventListener('resize', () => {
  if (view.section === 'records' && view.recTab === 'keyword') renderKwBoard();
});

/* =========================================================
   마인드맵: 가운데 중심 키워드 → 가지(단어)를 직접 뻗어 가며 확장
   데이터: data.mindmaps['YYYY-MM-DD'] = [{ id, createdAt, root: { id, text, color, children: [...] } }]
   ========================================================= */
// 가지 색: 라벤더 · 스카이 · 민트 · 코랄 · 탠저린 · 플럼 · 딥 오션 · 모카 (부드럽고 선명한 요즘 톤)
const MM_COLORS = ['#8b7cf6', '#4f9cf9', '#2ec4a6', '#ff7a85', '#f59e42', '#e86fb4', '#3d7ea6', '#9c8577'];
const MM_GAP_X = 46, MM_GAP_Y = 12, MM_PAD = 90;
const mm = {
  date: todayYmd(), year: now.getFullYear(), month: now.getMonth(),
  mapId: null, sel: null, editing: null, newNodeId: null,
  zoom: 1, pos: {}, undo: new Map(), pan: null,
};
const mmWrap = $('#mmWrap');
const mmStage = $('#mmStage');

const dayMaps = (ds = mm.date) => data.mindmaps[ds] || [];
const curMap = () => dayMaps().find((m) => m.id === mm.mapId) || null;
const mmNode = (text = '') => ({ id: newId(), text, color: null, children: [] });
const countNodes = (n) => 1 + n.children.reduce((s, c) => s + countNodes(c), 0);
const allWords = (n) => [n.text, ...n.children.flatMap(allWords)].filter(Boolean);
function findNode(n, id, parent = null) {
  if (n.id === id) return { node: n, parent };
  for (const c of n.children) { const f = findNode(c, id, n); if (f) return f; }
  return null;
}

function mmOpenDay(ds) {
  mmCommitEdit();
  mm.date = ds;
  const d = parseYmd(ds);
  mm.year = d.getFullYear();
  mm.month = d.getMonth();
  mm.mapId = dayMaps()[0]?.id || null;
  mm.sel = null;
}
function mmOpenMap(ds, id) {
  mmOpenDay(ds);
  mm.mapId = id;
}

/* ----- 그리기 ----- */
function renderMindmaps() {
  if (!curMap()) mm.mapId = dayMaps()[0]?.id || null; // 고른 게 없으면 그 날 첫 마인드맵
  renderMmCal();
  renderMmList();
  renderMmStage();
}
function renderMmCal() {
  const y = mm.year, m = mm.month;
  $('#mmMonthTitle').textContent = `${y}. ${pad(m + 1)}`;
  const first = new Date(y, m, 1).getDay();
  const last = new Date(y, m + 1, 0).getDate();
  const today = todayYmd();
  let html = DOW.map((d, i) => `<span class="rc-dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</span>`).join('');
  html += '<span></span>'.repeat(first);
  for (let d = 1; d <= last; d++) {
    const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
    const dow = (first + d - 1) % 7;
    const has = dayMaps(ds).length > 0;
    const cls = ['rc-day', dow === 0 && 'sun', dow === 6 && 'sat', HOLIDAYS[ds] && 'holiday',
      ds === today && 'today', ds === mm.date && 'sel', has && 'has'].filter(Boolean).join(' ');
    html += `<button type="button" class="${cls}" data-date="${ds}" title="${m + 1}월 ${d}일${has ? ' · 마인드맵 있음' : ''}">${d}</button>`;
  }
  $('#mmCal').innerHTML = html;
}
function renderMmList() {
  const d = parseYmd(mm.date);
  const maps = dayMaps();
  $('#mmListHead').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]}) 마인드맵 ${maps.length}개`;
  $('#mmList').innerHTML = maps.length ? maps.map((m) => {
    const t = new Date(m.createdAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
    return `<div class="mp-item ${m.id === mm.mapId ? 'on' : ''}" data-id="${m.id}" role="button" tabindex="0">
      <b>${esc(m.root.text) || '<i>(중심 키워드 없음)</i>'}</b>
      <span>🕒 ${t} · 단어 ${countNodes(m.root)}개</span>
      <button type="button" class="mp-item-del" aria-label="이 마인드맵 지우기" title="지우기">✕</button>
    </div>`;
  }).join('') : '<div class="mp-list-empty">이 날의 마인드맵이 없어요.</div>';
}

// 가지 색: 직접 고른 색 → 없으면 부모 색 → 첫 가지는 차례로 기본 색
function mmLayoutTree(map) {
  const items = []; // { node, depth, color, side, parentId }
  const walk = (n, depth, color, side, parentId) => {
    items.push({ node: n, depth, color, side, parentId });
    n.children.forEach((c, i) => {
      // 첫 가지: 끌어서 놓은 쪽(side)이 있으면 그쪽, 없으면 앞 절반은 오른쪽·뒤 절반은 왼쪽
      const s = depth === 0 ? (c.side || (i < Math.ceil(n.children.length / 2) ? 'right' : 'left')) : side;
      const col = c.color || (depth === 0 ? MM_COLORS[i % MM_COLORS.length] : color);
      walk(c, depth + 1, col, s, n.id);
    });
  };
  walk(map.root, 0, map.root.color || '#6d5dfc', 'right', null);
  return items;
}

function renderMmStage() {
  const map = curMap();
  $('#mmToolbar').hidden = !map;
  if (!map) {
    mmStage.style.width = mmStage.style.height = '';
    mmStage.innerHTML = `<div class="mp-empty">가운데에 중심 키워드를 적고,<br>가지를 뻗어 생각을 넓혀 보세요.<br>
      <button type="button" class="btn btn-primary" id="mmNew2">＋ 새 마인드맵</button></div>`;
    return;
  }
  // 화면이 튀지 않게: 다시 그리기 전 중심 키워드의 화면 위치 기억
  const oldRoot = mm.pos[map.root.id];
  const oldScroll = { l: mmWrap.scrollLeft, t: mmWrap.scrollTop };
  const z = mm.zoom;

  const items = mmLayoutTree(map);
  const byId = Object.fromEntries(items.map((it) => [it.node.id, it]));
  const inner = document.createElement('div');
  inner.className = 'mp-inner';
  inner.innerHTML = '<svg class="mp-lines"></svg>' + items.map((it) => {
    const cls = ['mp-node', it.depth === 0 ? 'd0' : it.depth === 1 ? 'd1' : 'dn',
      it.node.id === mm.sel && 'sel'].filter(Boolean).join(' ');
    return `<div class="${cls}" data-id="${it.node.id}" style="--c:${it.color}" data-ph="${it.depth ? '단어' : '중심 키워드'}">${esc(it.node.text)}</div>`;
  }).join('');
  mmStage.innerHTML = '';
  mmStage.appendChild(inner);

  // 크기 재기 → 자리 정하기 (중심 기준 왼쪽·오른쪽으로 펼침)
  const size = {};
  inner.querySelectorAll('.mp-node').forEach((el) => { size[el.dataset.id] = { w: el.offsetWidth, h: el.offsetHeight }; });
  const subH = {};
  const calcH = (n) => {
    const kids = n.children.reduce((s, c) => s + calcH(c), 0) + MM_GAP_Y * Math.max(0, n.children.length - 1);
    return (subH[n.id] = Math.max(size[n.id].h, kids));
  };
  calcH(map.root);
  const pos = {};
  const placeKids = (kids, side, edgeX, cy) => {
    const total = kids.reduce((s, c) => s + subH[c.id], 0) + MM_GAP_Y * Math.max(0, kids.length - 1);
    let y = cy - total / 2;
    for (const c of kids) {
      const { w, h } = size[c.id];
      const ccy = y + subH[c.id] / 2;
      const x = side === 'right' ? edgeX + MM_GAP_X : edgeX - MM_GAP_X - w;
      pos[c.id] = { x, y: ccy - h / 2, w, h };
      placeKids(c.children, side, side === 'right' ? x + w : x, ccy);
      y += subH[c.id] + MM_GAP_Y;
    }
  };
  const r = size[map.root.id];
  pos[map.root.id] = { x: -r.w / 2, y: -r.h / 2, w: r.w, h: r.h };
  placeKids(map.root.children.filter((c) => byId[c.id].side === 'right'), 'right', r.w / 2, 0);
  placeKids(map.root.children.filter((c) => byId[c.id].side === 'left'), 'left', -r.w / 2, 0);

  // 전체 크기 (화면보다 작으면 화면 크기로, 중심을 가운데에)
  const ps = Object.values(pos);
  const ex = mmExtraBounds(map); // 그림·메모지도 화면 안에 들어오게
  const minX = Math.min(...ps.map((p) => p.x), ...ex.map((p) => p.x)), maxX = Math.max(...ps.map((p) => p.x + p.w), ...ex.map((p) => p.x + p.w));
  const minY = Math.min(...ps.map((p) => p.y), ...ex.map((p) => p.y)), maxY = Math.max(...ps.map((p) => p.y + p.h), ...ex.map((p) => p.y + p.h));
  const vw = mmWrap.clientWidth / z, vh = mmWrap.clientHeight / z;
  const W = Math.max(maxX - minX + MM_PAD * 2, vw);
  const H = Math.max(maxY - minY + MM_PAD * 2, vh);
  const ox = W / 2 - (minX + maxX) / 2, oy = H / 2 - (minY + maxY) / 2;
  for (const p of ps) { p.x += ox; p.y += oy; }
  mm.pos = pos;

  inner.style.width = `${W}px`;
  inner.style.height = `${H}px`;
  inner.style.transform = `scale(${z})`;
  mmStage.style.width = `${W * z}px`;
  mmStage.style.height = `${H * z}px`;
  inner.querySelectorAll('.mp-node').forEach((el) => {
    const p = pos[el.dataset.id];
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
  });
  // 가지 선
  const svg = inner.querySelector('.mp-lines');
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  // 선: 부모 색 → 자기 색으로 번지는 그라데이션 + 은은한 빛 번짐
  const lines = items.filter((it) => it.parentId).map((it) => {
    const p = pos[it.parentId], c = pos[it.node.id];
    const right = it.side === 'right';
    const x1 = right ? p.x + p.w : p.x, y1 = p.y + p.h / 2;
    const x2 = right ? c.x : c.x + c.w, y2 = c.y + c.h / 2;
    const mx = (x1 + x2) / 2;
    const from = byId[it.parentId].color;
    const w = it.depth === 1 ? 4 : 2.5;
    const d = `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
    return {
      grad: `<linearGradient id="g-${it.node.id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">
        <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${it.color}"/></linearGradient>`,
      path: `<path d="${d}" stroke="${it.color}" stroke-width="${w + 7}" stroke-opacity=".10" fill="none" stroke-linecap="round"/>
        <path d="${d}" stroke="url(#g-${it.node.id})" stroke-width="${w}" fill="none" stroke-linecap="round"/>`,
    };
  });
  svg.innerHTML = `<defs>${lines.map((l) => l.grad).join('')}</defs>${lines.map((l) => l.path).join('')}`;
  // 그림 · 메모지 (마인드맵 좌표는 중심 키워드 가운데 = 0,0)
  mm.origin = { x: ox, y: oy };
  inner.insertAdjacentHTML('beforeend',
    `<svg class="mp-draw" width="${W}" height="${H}"><g id="mmDrawG" transform="translate(${ox} ${oy})"></g></svg>` +
    (map.memos || []).map(memoHtml).join(''));
  mmRenderDraw();
  $('#mmZoomVal').textContent = `${Math.round(z * 100)}%`;
  renderMmColors();

  // 스크롤 맞추기: 처음 열면 가운데, 아니면 중심 키워드가 제자리에 있게
  const nr = pos[map.root.id];
  if (oldRoot && mm.lastMap === map.id && mm.lastZoom === z) {
    mmWrap.scrollLeft = oldScroll.l + (nr.x - oldRoot.x) * z;
    mmWrap.scrollTop = oldScroll.t + (nr.y - oldRoot.y) * z;
  } else mmCenter();
  mm.lastMap = map.id;
  mm.lastZoom = z;
}
function mmCenter() {
  const map = curMap();
  const p = map && mm.pos[map.root.id];
  if (!p) return;
  mmWrap.scrollLeft = (p.x + p.w / 2) * mm.zoom - mmWrap.clientWidth / 2;
  mmWrap.scrollTop = (p.y + p.h / 2) * mm.zoom - mmWrap.clientHeight / 2;
}
const mmEl = (id) => mmStage.querySelector(`.mp-node[data-id="${id}"]`);
function mmSelect(id) {
  mm.sel = id;
  mmStage.querySelectorAll('.mp-node').forEach((el) => el.classList.toggle('sel', el.dataset.id === id));
  renderMmColors();
}
function renderMmColors() {
  const map = curMap();
  const f = map && mm.sel && findNode(map.root, mm.sel);
  const cur = f ? f.node.color : undefined;
  $('#mmColors').innerHTML = `<button type="button" class="mp-color auto ${f && !cur ? 'on' : ''}" data-color="" title="기본 색">A</button>` +
    MM_COLORS.map((c) => `<button type="button" class="mp-color ${cur === c ? 'on' : ''}" data-color="${c}" style="background:${c}" title="가지 색 바꾸기"></button>`).join('');
}

/* ----- 바꾸기 (되돌리기 지원) ----- */
function mmPushUndo() {
  const map = curMap();
  if (!map) return;
  const st = mm.undo.get(map.id) || [];
  st.push(JSON.stringify({ root: map.root, draw: map.draw || [], memos: map.memos || [] }));
  if (st.length > 60) st.shift();
  mm.undo.set(map.id, st);
}
function mmUndo() {
  mmCommitEdit();
  const map = curMap();
  const st = map && mm.undo.get(map.id);
  if (!st || !st.length) { toast('더 되돌릴 게 없어요'); return; }
  Object.assign(map, JSON.parse(st.pop())); // 단어 · 그림 · 메모지를 한꺼번에 되돌림
  if (mm.sel && !findNode(map.root, mm.sel)) mm.sel = null;
  saveData();
  renderMindmaps();
}
function mmNewMap() {
  mmCommitEdit();
  const map = { id: newId(), createdAt: new Date().toISOString(), root: mmNode('') };
  (data.mindmaps[mm.date] = data.mindmaps[mm.date] || []).push(map);
  mm.mapId = map.id;
  saveData();
  renderMindmaps();
  mmStartEdit(map.root.id, true);
}
function mmDeleteMap(id) {
  const list = dayMaps();
  const i = list.findIndex((m) => m.id === id);
  if (i < 0) return;
  list.splice(i, 1);
  if (!list.length) delete data.mindmaps[mm.date];
  mm.undo.delete(id);
  if (mm.mapId === id) { mm.mapId = dayMaps()[0]?.id || null; mm.sel = null; }
  saveData();
}
function mmAdd(asChild) {
  mmCommitEdit();
  const map = curMap();
  if (!map) return;
  if (!mm.sel) mm.sel = map.root.id;
  const f = findNode(map.root, mm.sel);
  if (!f) return;
  mmPushUndo();
  const n = mmNode('');
  if (asChild || !f.parent) f.node.children.push(n);
  else f.parent.children.splice(f.parent.children.indexOf(f.node) + 1, 0, n);
  mm.sel = n.id;
  saveData();
  renderMindmaps();
  mmStartEdit(n.id, true);
}
function mmDelete() {
  mmCommitEdit();
  const map = curMap();
  if (!map || !mm.sel) { toast('지울 단어를 먼저 골라 주세요'); return; }
  const f = findNode(map.root, mm.sel);
  if (!f) return;
  if (!f.parent) {
    if (!confirm(`'${map.root.text || '이 마인드맵'}' 마인드맵 전체를 지울까요?`)) return;
    mmDeleteMap(map.id);
    renderMindmaps();
    return;
  }
  const kids = countNodes(f.node) - 1;
  if (kids && !confirm(`'${f.node.text}'와 그 아래 단어 ${kids}개를 함께 지울까요?`)) return;
  mmPushUndo();
  f.parent.children.splice(f.parent.children.indexOf(f.node), 1);
  mm.sel = f.parent.id;
  saveData();
  renderMindmaps();
  mmWrap.focus({ preventScroll: true });
}
function mmSetColor(c) {
  const map = curMap();
  const f = map && mm.sel && findNode(map.root, mm.sel);
  if (!f) { toast('색을 바꿀 단어를 먼저 골라 주세요'); return; }
  mmPushUndo();
  f.node.color = c || null;
  saveData();
  renderMmStage();
}

/* ----- 글자 고치기 ----- */
function mmStartEdit(id, isNew = false) {
  const el = mmEl(id);
  if (!el) return;
  mm.editing = id;
  mm.newNodeId = isNew ? id : null;
  mmSelect(id);
  el.contentEditable = 'true';
  el.classList.add('editing');
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = document.createRange();
  r.selectNodeContents(el);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
}
// 고친 글자 저장 (cancel = 원래대로)
function mmCommitEdit(cancel = false) {
  const id = mm.editing;
  if (!id) return;
  mm.editing = null;
  const map = curMap();
  const el = mmEl(id);
  const f = map && findNode(map.root, id);
  const isNew = mm.newNodeId === id;
  mm.newNodeId = null;
  if (!f) return;
  const text = cancel ? f.node.text : (el ? el.textContent.replace(/\s+/g, ' ').trim() : f.node.text);
  if (!text) {
    if (!f.parent) {
      if (!f.node.children.length && !(map.draw || []).length && !(map.memos || []).length) { mmDeleteMap(map.id); renderMindmaps(); return; } // 비워 둔 새 마인드맵은 없앰
    } else if (isNew) { // 새로 만든 칸을 비워 두면 없앰
      f.parent.children.splice(f.parent.children.indexOf(f.node), 1);
      mm.undo.get(map.id)?.pop();
      mm.sel = f.parent.id;
      saveData();
      renderMindmaps();
      return;
    }
    renderMmStage(); // 이미 있던 단어는 지우지 않고 원래 글자로
    return;
  }
  if (text !== f.node.text) {
    if (!isNew) mmPushUndo();
    f.node.text = text;
    saveData();
  }
  renderMmList();
  renderMmCal();
  renderMmStage();
}

/* ----- 이벤트 ----- */
$('#mmCal').addEventListener('click', (e) => {
  const day = e.target.closest('.rc-day');
  if (!day) return;
  mmOpenDay(day.dataset.date);
  renderMindmaps();
});
function moveMmMonth(delta) {
  const d = new Date(mm.year, mm.month + delta, 1);
  mm.year = d.getFullYear();
  mm.month = d.getMonth();
  renderMmCal();
}
$('#mmPrev').addEventListener('click', () => moveMmMonth(-1));
$('#mmNext').addEventListener('click', () => moveMmMonth(1));
$('#mmToday').addEventListener('click', () => { mmOpenDay(todayYmd()); renderMindmaps(); });
$('#mmNew').addEventListener('click', mmNewMap);
$('#mmList').addEventListener('click', (e) => {
  const item = e.target.closest('.mp-item');
  if (!item) return;
  if (e.target.closest('.mp-item-del')) {
    const m = dayMaps().find((x) => x.id === item.dataset.id);
    if (m && confirm(`'${m.root.text || '제목 없는'}' 마인드맵을 지울까요?`)) { mmDeleteMap(m.id); renderMindmaps(); }
    return;
  }
  mmCommitEdit();
  mm.mapId = item.dataset.id;
  mm.sel = null;
  renderMindmaps();
});
$('#mmList').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('mp-item')) e.target.click(); });
$('#mmAddChild').addEventListener('click', () => mmAdd(true));
$('#mmAddSib').addEventListener('click', () => mmAdd(false));
$('#mmEdit').addEventListener('click', () => {
  const map = curMap();
  if (map) mmStartEdit(mm.sel || map.root.id);
});
$('#mmDel').addEventListener('click', mmDelete);
$('#mmUndo').addEventListener('click', mmUndo);
$('#mmColors').addEventListener('click', (e) => {
  const b = e.target.closest('.mp-color');
  if (b) mmSetColor(b.dataset.color);
});
function mmSetZoom(z) {
  mmCommitEdit();
  const wrapW = mmWrap.clientWidth / 2, wrapH = mmWrap.clientHeight / 2;
  const cx = (mmWrap.scrollLeft + wrapW) / mm.zoom, cy = (mmWrap.scrollTop + wrapH) / mm.zoom;
  mm.zoom = Math.min(2, Math.max(0.4, Math.round(z * 10) / 10));
  mm.lastZoom = mm.zoom;
  renderMmStage();
  mmWrap.scrollLeft = cx * mm.zoom - wrapW;
  mmWrap.scrollTop = cy * mm.zoom - wrapH;
}
$('#mmZoomIn').addEventListener('click', () => mmSetZoom(mm.zoom + 0.1));
$('#mmZoomOut').addEventListener('click', () => mmSetZoom(mm.zoom - 0.1));
$('#mmCenter').addEventListener('click', mmCenter);
mmWrap.addEventListener('wheel', (e) => {
  if (!e.ctrlKey || !curMap()) return; // Ctrl + 휠 = 확대·축소
  e.preventDefault();
  mmSetZoom(mm.zoom + (e.deltaY < 0 ? 0.1 : -0.1));
}, { passive: false });

// 단어 누르기: 한 번 = 고르기, 고른 단어를 한 번 더(또는 두 번 누르기) = 글자 고치기
// 고치는 중에 다른 곳을 누르면: 먼저 저장하고, 누른 단어를 고름
mmStage.addEventListener('pointerdown', (e) => {
  if (!mm.editing) return;
  const node = e.target.closest('.mp-node');
  if (node && node.dataset.id === mm.editing) return;
  const id = node && node.dataset.id;
  mmCommitEdit();
  mmSelect(id && mmEl(id) ? id : null);
  mm.skipClick = true;
});
mmStage.addEventListener('click', (e) => {
  if (e.target.closest('#mmNew2')) { mmNewMap(); return; }
  if (mm.skipClick) { mm.skipClick = false; mmWrap.focus({ preventScroll: true }); return; }
  if (mm.panMoved) { mm.panMoved = false; return; }
  const node = e.target.closest('.mp-node');
  if (node && node.dataset.id === mm.editing) return;
  if (!node) { mmCommitEdit(); mmSelect(null); return; }
  if (mm.editing) mmCommitEdit();
  const id = node.dataset.id;
  if (mm.sel === id) { mmStartEdit(id); return; }
  mmSelect(id);
  mmWrap.focus({ preventScroll: true });
});
// 빈 곳을 끌면 화면 이동 (마우스) — 손가락은 기본 스크롤
mmWrap.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('.mp-node')) return;
  mm.pan = { x: e.clientX, y: e.clientY, l: mmWrap.scrollLeft, t: mmWrap.scrollTop };
  mm.panMoved = false;
});
window.addEventListener('pointermove', (e) => {
  if (!mm.pan) return;
  const dx = e.clientX - mm.pan.x, dy = e.clientY - mm.pan.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) { mm.panMoved = true; mmWrap.classList.add('panning'); }
  mmWrap.scrollLeft = mm.pan.l - dx;
  mmWrap.scrollTop = mm.pan.t - dy;
});
window.addEventListener('pointerup', () => {
  if (!mm.pan) return;
  mm.pan = null;
  mmWrap.classList.remove('panning');
  setTimeout(() => { mm.panMoved = false; }, 0);
});

// 키보드: 고친 글자 / 고른 단어
mmWrap.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return; // 한글 입력 중
  if (mm.editing) {
    if (e.key === 'Enter') { e.preventDefault(); mmCommitEdit(); mmWrap.focus({ preventScroll: true }); }
    else if (e.key === 'Tab') { e.preventDefault(); mmCommitEdit(); if (curMap()) mmAdd(true); }
    else if (e.key === 'Escape') { e.preventDefault(); mmCommitEdit(true); mmWrap.focus({ preventScroll: true }); }
    return;
  }
  if (!curMap()) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); mmUndo(); return; }
  if (!mm.sel) return;
  if (e.key === 'Tab') { e.preventDefault(); mmAdd(true); }
  else if (e.key === 'Enter') { e.preventDefault(); mmAdd(false); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); mmDelete(); }
  else if (e.key === 'F2' || e.key === ' ') { e.preventDefault(); mmStartEdit(mm.sel); }
  else if (e.key === 'Escape') mmSelect(null);
});

/* ----- 단어를 끌어서 놓으면 그 자리 쪽에 새 가지 ----- */
const SVG_NS = 'http://www.w3.org/2000/svg';
function mmStagePoint(e) { // 화면 좌표 → 마인드맵 안 좌표
  const r = mmStage.getBoundingClientRect();
  return { x: (e.clientX - r.left) / mm.zoom, y: (e.clientY - r.top) / mm.zoom };
}
mmStage.addEventListener('pointerdown', (e) => {
  const node = e.target.closest('.mp-node');
  if (!node || mm.editing || e.button > 0) return;
  mm.drag = { id: node.dataset.id, x: e.clientX, y: e.clientY, on: false };
});
window.addEventListener('pointermove', (e) => {
  const d = mm.drag;
  if (!d) return;
  if (!d.on) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return; // 살짝 움직인 건 그냥 누르기
    d.on = true;
    const inner = mmStage.querySelector('.mp-inner');
    const src = mmEl(d.id);
    if (!inner || !src) { mm.drag = null; return; }
    d.color = getComputedStyle(src).getPropertyValue('--c').trim() || '#7f77dd';
    src.classList.add('drag-src');
    d.line = document.createElementNS(SVG_NS, 'path');
    d.line.setAttribute('class', 'mp-drag-line');
    d.line.setAttribute('stroke', d.color);
    inner.querySelector('.mp-lines').appendChild(d.line);
    d.ghost = document.createElement('div');
    d.ghost.className = 'mp-ghost';
    d.ghost.style.setProperty('--c', d.color);
    d.ghost.textContent = '＋ 새 단어';
    inner.appendChild(d.ghost);
    mmWrap.classList.add('branching');
  }
  const p = mm.pos[d.id];
  const pt = mmStagePoint(e);
  const right = pt.x >= p.x + p.w / 2;
  const x1 = right ? p.x + p.w : p.x, y1 = p.y + p.h / 2;
  const mx = (x1 + pt.x) / 2;
  d.line.setAttribute('d', `M${x1} ${y1} C${mx} ${y1} ${mx} ${pt.y} ${pt.x} ${pt.y}`);
  d.ghost.style.left = `${pt.x}px`;
  d.ghost.style.top = `${pt.y}px`;
  d.ghost.classList.toggle('left', !right);
  // 끝에 놓을 곳이 안 보이면 화면을 조금씩 밀어 줌
  const r = mmWrap.getBoundingClientRect(), edge = 30;
  if (e.clientX < r.left + edge) mmWrap.scrollLeft -= 12; else if (e.clientX > r.right - edge) mmWrap.scrollLeft += 12;
  if (e.clientY < r.top + edge) mmWrap.scrollTop -= 12; else if (e.clientY > r.bottom - edge) mmWrap.scrollTop += 12;
});
function mmEndDrag(e, cancel) {
  const d = mm.drag;
  mm.drag = null;
  if (!d || !d.on) return;
  d.line?.remove();
  d.ghost?.remove();
  mmEl(d.id)?.classList.remove('drag-src');
  mmWrap.classList.remove('branching');
  mm.skipClick = true; // 끌기가 끝나며 생기는 '누르기'는 무시
  setTimeout(() => { mm.skipClick = false; }, 0);
  if (cancel) return;
  const under = document.elementFromPoint(e.clientX, e.clientY);
  if (!under || !mmWrap.contains(under) || under.closest('.mp-node')) return; // 다른 단어 위·밖에 놓으면 취소
  const map = curMap();
  const f = map && findNode(map.root, d.id);
  if (!f) return;
  const pt = mmStagePoint(e);
  mmPushUndo();
  const n = mmNode('');
  const kids = f.node.children;
  let group = kids;
  if (!f.parent) {
    // 중심 키워드에서 끌면: 놓은 쪽(왼쪽/오른쪽)에 붙이고, 지금 있는 가지들의 쪽도 그대로 고정
    const sides = Object.fromEntries(mmLayoutTree(map).map((it) => [it.node.id, it.side]));
    kids.forEach((c) => { c.side = sides[c.id]; });
    const rp = mm.pos[map.root.id];
    n.side = pt.x < rp.x + rp.w / 2 ? 'left' : 'right';
    group = kids.filter((c) => c.side === n.side);
  }
  // 놓은 높이에 맞춰 형제들 사이에 끼워 넣기
  const below = group.find((c) => mm.pos[c.id] && mm.pos[c.id].y + mm.pos[c.id].h / 2 > pt.y);
  if (below) kids.splice(kids.indexOf(below), 0, n);
  else if (group.length) kids.splice(kids.indexOf(group[group.length - 1]) + 1, 0, n);
  else kids.push(n);
  mm.sel = n.id;
  saveData();
  renderMindmaps();
  mmStartEdit(n.id, true);
}
window.addEventListener('pointerup', (e) => mmEndDrag(e, false));
window.addEventListener('pointercancel', (e) => mmEndDrag(e, true));
// 고치던 칸 밖을 누르면 저장
mmStage.addEventListener('focusout', (e) => {
  if (mm.editing && e.target.dataset?.id === mm.editing) setTimeout(() => { if (mm.editing === e.target.dataset.id && document.activeElement !== e.target) mmCommitEdit(); }, 0);
});
// 붙여넣기는 글자만, 한 줄로
mmStage.addEventListener('paste', (e) => {
  if (!mm.editing) return;
  e.preventDefault();
  document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' '));
});
// 도구 버튼을 눌러도 고치던 글자가 먼저 저장되게
$('#mmToolbar').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
window.addEventListener('resize', () => {
  if (view.section === 'records' && view.recTab === 'mindmap' && !mm.editing && !document.activeElement?.classList.contains('mp-memo-text')) renderMmStage(); // 메모지에 쓰는 중(폰 키보드)엔 다시 그리지 않음
});

/* ----- 그림판 · 메모지 -----
   map.draw  = [{ id, tool: 'pen'|'hl', color, w, pts: [[x, y], ...] }]
   map.memos = [{ id, x, y, w, h, text, bg }]   (좌표: 중심 키워드 가운데 = 0,0) */
const MM_PEN_COLORS = ['#2c2c2a', ...MM_COLORS];
const MM_MEMO_BGS = ['#fff3a8', '#ffd6e0', '#d3f5e8', '#d9eaff', '#e9e1ff', '#ffe3c8', '#ffffff'];
Object.assign(mm, { tool: 'map', penColor: '#2c2c2a', penW: 4 });

function mmExtraBounds(map) {
  const out = (map.memos || []).map((m) => ({ x: m.x, y: m.y, w: m.w, h: m.h }));
  for (const s of map.draw || []) {
    const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    out.push({ x: minX - s.w, y: minY - s.w, w: Math.max(...xs) - minX + s.w * 2, h: Math.max(...ys) - minY + s.w * 2 });
  }
  return out;
}
const strokeD = (pts) => pts.length === 1
  ? `M${pts[0][0]} ${pts[0][1]} l0.01 0`
  : 'M' + pts.map((p) => `${p[0]} ${p[1]}`).join(' L');
function strokeAttrs(s) {
  return `d="${strokeD(s.pts)}" stroke="${s.color}" stroke-width="${s.tool === 'hl' ? s.w * 4 : s.w}"
    stroke-opacity="${s.tool === 'hl' ? 0.35 : 1}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
}
function mmRenderDraw() {
  const g = $('#mmDrawG');
  const map = curMap();
  if (g && map) g.innerHTML = (map.draw || []).map((s) => `<path ${strokeAttrs(s)}/>`).join('');
}
function memoHtml(m) {
  return `<div class="mp-memo" data-id="${m.id}" style="left:${m.x + mm.origin.x}px;top:${m.y + mm.origin.y}px;width:${m.w}px;height:${m.h}px;--bg:${m.bg}">
    <div class="mp-memo-bar" title="끌어서 옮기기">
      <button type="button" class="mp-memo-color" title="메모지 색 바꾸기" aria-label="메모지 색 바꾸기"></button>
      <button type="button" class="mp-memo-del" title="메모지 떼기" aria-label="메모지 떼기">✕</button>
    </div>
    <textarea class="mp-memo-text" placeholder="메모를 적어요" spellcheck="false">${esc(m.text)}</textarea>
    <span class="mp-memo-size" title="크기 조절"></span>
  </div>`;
}
// 마인드맵 좌표 (중심 키워드 가운데 = 0,0)
function mmMapPoint(e) {
  const p = mmStagePoint(e);
  return [Math.round((p.x - mm.origin.x) * 10) / 10, Math.round((p.y - mm.origin.y) * 10) / 10];
}
const mmMemo = (id) => (curMap()?.memos || []).find((m) => m.id === id);

function mmSetTool(t) {
  mmCommitEdit();
  mm.tool = t;
  document.querySelectorAll('#mmModes [data-mmtool]').forEach((b) => b.classList.toggle('on', b.dataset.mmtool === t));
  const draw = t === 'pen' || t === 'hl';
  $('#mmMapOpts').hidden = t !== 'map';
  $('#mmPenOpts').hidden = !draw;
  $('#mmToolHint').hidden = !(t === 'eraser' || t === 'memo');
  $('#mmToolHint').textContent = t === 'eraser' ? '지울 선 위를 문질러요' : '메모지를 붙일 곳을 눌러요';
  mmWrap.classList.remove('tool-map', 'tool-pen', 'tool-hl', 'tool-eraser', 'tool-memo', 'tool-draw');
  mmWrap.classList.add(`tool-${t}`);
  if (draw || t === 'eraser') mmWrap.classList.add('tool-draw');
  if (t !== 'map') mmSelect(null);
  renderMmPenColors();
}
function renderMmPenColors() {
  $('#mmPenColors').innerHTML = MM_PEN_COLORS.map((c) =>
    `<button type="button" class="mp-color ${c === mm.penColor ? 'on' : ''}" data-color="${c}" style="background:${c}" title="펜 색"></button>`).join('');
}
$('#mmModes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mmtool]');
  if (b) mmSetTool(b.dataset.mmtool);
});
$('#mmPenColors').addEventListener('click', (e) => {
  const b = e.target.closest('.mp-color');
  if (!b) return;
  mm.penColor = b.dataset.color;
  renderMmPenColors();
});
$('#mmPenWidth').addEventListener('change', (e) => { mm.penW = Number(e.target.value); });

// 지우개: 지점 근처를 지나는 선을 통째로 지움
function mmEraseAt(pt) {
  const map = curMap();
  const before = (map.draw || []).length;
  map.draw = (map.draw || []).filter((s) => {
    const r = (s.tool === 'hl' ? s.w * 2 : s.w / 2) + 8;
    for (let i = 0; i < s.pts.length; i++) {
      const a = s.pts[i], b = s.pts[i + 1] || a;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = dx || dy ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
      if (Math.hypot(pt[0] - a[0] - t * dx, pt[1] - a[1] - t * dy) <= r) return false;
    }
    return true;
  });
  if (map.draw.length !== before) { mm.act.erased = true; mmRenderDraw(); }
}

// 그리기 · 지우기 · 메모지 붙이기/옮기기는 먼저 가로채서 처리 (단어·화면 이동 동작과 겹치지 않게)
mmWrap.addEventListener('pointerdown', (e) => {
  const map = curMap();
  if (!map || e.button > 0) return;
  const memo = e.target.closest('.mp-memo');
  const draw = mm.tool === 'pen' || mm.tool === 'hl' || mm.tool === 'eraser';
  if (!memo && !draw) return;
  if (!e.target.closest('.mp-stage')) return;
  e.stopPropagation();
  if (mm.editing) { mmCommitEdit(); return; }
  if (memo) { // 메모지: 윗줄을 끌면 이동, 오른쪽 아래 모서리를 끌면 크기
    const m = mmMemo(memo.dataset.id);
    const kind = e.target.closest('.mp-memo-size') ? 'size' : e.target.closest('.mp-memo-bar') && !e.target.closest('button') ? 'move' : null;
    if (!m || !kind) return;
    e.preventDefault();
    mmPushUndo();
    mm.act = { kind, m, el: memo, sx: e.clientX, sy: e.clientY, x: m.x, y: m.y, w: m.w, h: m.h, moved: false };
    memo.classList.add('lift');
    return;
  }
  e.preventDefault();
  mmWrap.setPointerCapture?.(e.pointerId);
  const pt = mmMapPoint(e);
  mmPushUndo();
  if (mm.tool === 'eraser') { mm.act = { kind: 'erase', erased: false }; mmEraseAt(pt); return; }
  const s = { id: newId(), tool: mm.tool, color: mm.penColor, w: mm.penW, pts: [pt] };
  const path = document.createElementNS(SVG_NS, 'path');
  $('#mmDrawG').appendChild(path);
  mm.act = { kind: 'draw', s, path };
  for (const [k, v] of Object.entries({ stroke: s.color, 'stroke-width': s.tool === 'hl' ? s.w * 4 : s.w, 'stroke-opacity': s.tool === 'hl' ? 0.35 : 1, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: strokeD(s.pts) })) path.setAttribute(k, v);
}, true);
window.addEventListener('pointermove', (e) => {
  const a = mm.act;
  if (!a) return;
  if (a.kind === 'draw') {
    const pt = mmMapPoint(e);
    const last = a.s.pts[a.s.pts.length - 1];
    if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 1.5) return;
    a.s.pts.push(pt);
    a.path.setAttribute('d', strokeD(a.s.pts));
  } else if (a.kind === 'erase') {
    mmEraseAt(mmMapPoint(e));
  } else {
    const dx = (e.clientX - a.sx) / mm.zoom, dy = (e.clientY - a.sy) / mm.zoom;
    if (Math.abs(dx) + Math.abs(dy) > 2) a.moved = true;
    if (a.kind === 'move') {
      a.m.x = Math.round(a.x + dx); a.m.y = Math.round(a.y + dy);
      a.el.style.left = `${a.m.x + mm.origin.x}px`; a.el.style.top = `${a.m.y + mm.origin.y}px`;
    } else {
      a.m.w = Math.max(110, Math.round(a.w + dx)); a.m.h = Math.max(80, Math.round(a.h + dy));
      a.el.style.width = `${a.m.w}px`; a.el.style.height = `${a.m.h}px`;
    }
  }
});
function mmEndAct() {
  const a = mm.act;
  mm.act = null;
  if (!a) return;
  const map = curMap();
  if (a.kind === 'draw') { (map.draw = map.draw || []).push(a.s); saveData(); renderMmStage(); return; }
  if (a.kind === 'erase') { if (a.erased) { saveData(); renderMmStage(); } else mm.undo.get(map.id)?.pop(); return; }
  a.el.classList.remove('lift');
  if (!a.moved) { mm.undo.get(map.id)?.pop(); return; }
  saveData();
  renderMmStage(); // 바깥으로 옮겼으면 화면을 넓힘
}
window.addEventListener('pointerup', mmEndAct);
window.addEventListener('pointercancel', mmEndAct);

// 누르기: 메모지 모드면 빈 곳에 메모지 붙이기 / 메모지 안 버튼
mmWrap.addEventListener('click', (e) => {
  const map = curMap();
  if (!map || !e.target.closest('.mp-stage')) return;
  const memo = e.target.closest('.mp-memo');
  if (memo) {
    e.stopPropagation();
    const m = mmMemo(memo.dataset.id);
    if (!m) return;
    if (e.target.closest('.mp-memo-del')) {
      mmPushUndo();
      map.memos = map.memos.filter((x) => x !== m);
      saveData();
      renderMmStage();
      toast('메모지를 뗐어요 (되돌리기로 다시 붙일 수 있어요)');
    } else if (e.target.closest('.mp-memo-color')) {
      mmPushUndo();
      m.bg = MM_MEMO_BGS[(MM_MEMO_BGS.indexOf(m.bg) + 1) % MM_MEMO_BGS.length];
      memo.style.setProperty('--bg', m.bg);
      saveData();
    }
    return;
  }
  if (mm.tool === 'pen' || mm.tool === 'hl' || mm.tool === 'eraser') { e.stopPropagation(); return; }
  if (mm.tool !== 'memo' || e.target.closest('.mp-node')) return;
  e.stopPropagation();
  const [x, y] = mmMapPoint(e);
  mmPushUndo();
  const m = { id: newId(), x: Math.round(x - 20), y: Math.round(y - 14), w: 180, h: 130, text: '', bg: MM_MEMO_BGS[0] };
  (map.memos = map.memos || []).push(m);
  saveData();
  mmSetTool('map');
  renderMmStage();
  mmStage.querySelector(`.mp-memo[data-id="${m.id}"] textarea`)?.focus({ preventScroll: true });
}, true);
// 메모지에 글 쓰기
mmStage.addEventListener('input', (e) => {
  const ta = e.target.closest('.mp-memo-text');
  const m = ta && mmMemo(ta.closest('.mp-memo').dataset.id);
  if (!m) return;
  m.text = ta.value;
  saveData();
});
// 메모지에 쓰는 동안엔 Tab·Enter·Delete가 단어 기능으로 가지 않게
mmWrap.addEventListener('keydown', (e) => {
  if (e.target.closest?.('.mp-memo-text')) { e.stopPropagation(); return; }
  if (e.key === 'Escape' && mm.tool !== 'map') { mmSetTool('map'); e.stopPropagation(); }
}, true);
mmSetTool('map');

// 키워드 검색용: 모든 마인드맵
function allMaps() {
  const out = [];
  for (const [ds, list] of Object.entries(data.mindmaps)) for (const m of list) out.push({ ds, m });
  return out.sort((a, b) => b.ds.localeCompare(a.ds) || b.m.createdAt.localeCompare(a.m.createdAt));
}
const mapWords = (m) => [...allWords(m.root), ...(m.memos || []).map((x) => x.text).filter(Boolean)];
function mapMatches(m, terms) {
  const words = mapWords(m).map((w) => w.toLowerCase());
  const ok = (t) => words.some((w) => w.includes(t.toLowerCase()));
  return view.kw.match === 'all' ? terms.every(ok) : terms.some(ok);
}
function mmCard(ds, m, terms) {
  const d = parseYmd(ds);
  const low = terms.map((t) => t.toLowerCase());
  const hits = mapWords(m).filter((w) => low.some((t) => w.toLowerCase().includes(t)));
  return `<button type="button" class="kw-card mp-card" data-date="${ds}" data-map="${m.id}" title="마인드맵에서 열기">
    <div class="kw-card-top">
      <span class="kw-card-date">${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()} (${DOW[d.getDay()]})</span>
      <span class="kw-card-extra">🧠 마인드맵 · 단어 ${countNodes(m.root)}개</span>
    </div>
    <div class="kw-card-text"><b>${highlight(m.root.text || '(중심 키워드 없음)', terms)}</b></div>
    <div class="kw-card-tags">${hits.slice(0, 12).map((w) => `<span class="tag hit">${highlight(w, terms)}</span>`).join('')}</div>
  </button>`;
}

/* ---------- 시작 ---------- */
pruneEmptyNotes(); // 지난번에 열기만 하고 안 쓴 노트 정리
cleanupPhotos();  // 어디에도 안 쓰이는 사진 파일 정리
renderDowRow();
render();
