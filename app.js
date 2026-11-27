/* =========================================================
   강의 스케줄러
   - 데이터는 이 브라우저(localStorage)에 저장됩니다.
   ========================================================= */

const STORE_KEY = 'lectureScheduler.v1';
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
  return { lectures: [], personals: [], weekMemos: {}, monthMemos: {} };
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
  return `강의 ${d.lectures.length}개 · 개인 일정 ${d.personals.length}개 · 메모 ${memos}개`;
}
function backupFile() {
  const json = JSON.stringify({ app: 'lectureScheduler', version: 1, savedAt: new Date().toISOString(), data }, null, 2);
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
function saveBackup() {
  downloadFile(backupFile());
  toast('백업 파일을 저장했어요');
}
async function importBackup(file) {
  let incoming;
  try {
    const parsed = JSON.parse(await file.text());
    incoming = parsed && parsed.app === 'lectureScheduler' ? parsed.data : parsed;
    if (!incoming || !Array.isArray(incoming.lectures) || !Array.isArray(incoming.personals)) throw new Error('형식');
  } catch (e) {
    alert('강의 스케줄러 백업 파일이 아니에요. 다른 파일을 골라 주세요.');
    return;
  }
  const ok = confirm(
    `백업 파일: ${countText(incoming)}\n지금 일정: ${countText(data)}\n\n` +
    '지금 일정이 모두 백업 파일 내용으로 바뀌어요. 불러올까요?');
  if (!ok) return;
  localStorage.setItem(STORE_KEY, JSON.stringify(incoming));
  data = loadData(); // 빠진 칸(메모 등)을 채우고 다시 읽기
  $('#backupModal').close();
  render();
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

/* ---------- 시작 ---------- */
renderDowRow();
render();
