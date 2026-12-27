// 첫 화면: 이름 검색이 먼저. 그 아래 걸러 보기, 한 줄 합계, 사람 목록

import { clean, summarize, unsavedCount, usedValues } from '../model.js';
import { h, won, shortWon, categoryLabel, topBar } from '../dom.js';
import { draft } from './record.js';

// 자판이 뜨면 아이폰은 화면을 통째로 밀어 올리기도 한다. 붙은 줄은 밀린 만큼 내려 붙여야 보인다.
const follow = () => document.documentElement.style
  .setProperty('--pan', `${Math.max(0, window.visualViewport.offsetTop)}px`);
window.visualViewport?.addEventListener('resize', follow);
window.visualViewport?.addEventListener('scroll', follow);

// 다른 화면에 다녀와도 남는다.
const filter = { query: '', category: '', subcategory: '', event: '', status: '' };

// 걸러 보기가 켜져 있으면 색으로 보인다.
const select = (label, options, current, onPick) => {
  const node = h('select', {
    'aria-label': label,
    onchange: () => {
      node.classList.toggle('on', Boolean(node.value));
      onPick(node.value);
    },
  },
  options.map(([value, text]) => h('option', { value }, text)));
  node.value = current;
  node.classList.toggle('on', Boolean(current));
  return node;
};

// 열 이름은 목록 위에 한 번만 있으니, 화면 읽기에는 줄마다 말해 준다.
const amountCell = (kind, label, amount) =>
  h('span', { class: `amount ${amount ? kind : 'sub'}` },
    h('span', { class: 'sr' }, `${label} `), amount ? won(amount) : '–');

const personRow = ({ person, received, given }) =>
  h('li', null, h('a', { href: `#/person/${person.id}` },
    h('div', { class: 'grow' },
      h('strong', null, person.name),
      h('span', { class: 'sub' }, categoryLabel(person))),
    amountCell('received', '받은 돈', received),
    amountCell('given', '낸 돈', given)));

function backupNotice({ records, meta }) {
  const count = unsavedCount(records, meta.lastExportedAt);
  if (!count) return null;
  return h('a', { class: 'notice', href: '#/data' },
    meta.lastExportedAt ? `백업한 뒤 새 기록 ${count}건` : `아직 백업하지 않은 기록 ${count}건`,
    h('span', { 'aria-hidden': 'true' }, '›'));
}

function categoryOptions(people) {
  const options = [['', '분류 전체']];
  for (const category of usedValues(people, 'category')) {
    options.push([JSON.stringify([category, '']), category]);
    const own = people.filter((person) => person.category === category);
    for (const sub of usedValues(own, 'subcategory')) {
      options.push([JSON.stringify([category, sub]), `${category} · ${sub}`]);
    }
  }
  return options;
}

export function listScreen({ ledger, nav }) {
  const { people, records } = ledger.state;
  const events = usedValues(records, 'event');
  const categories = categoryOptions(people);

  // 지웠거나 고쳐서 없어진 값으로는 거르지 않는다.
  if (!events.includes(filter.event)) filter.event = '';
  const chosen = () => (filter.category ? JSON.stringify([filter.category, filter.subcategory]) : '');
  if (!categories.some(([value]) => value === chosen())) {
    filter.category = '';
    filter.subcategory = '';
  }

  const notice = backupNotice(ledger.state);
  const results = h('div');
  const update = () => {
    const summary = summarize(people, records, filter);
    const query = clean(filter.query);
    // 검색 중에는 결과가 자판에 가리지 않게 알림을 접는다.
    if (notice) notice.hidden = Boolean(query);
    let empty = null;
    if (summary.rows.length === 0 && query) {
      empty = '해당하는 사람이 없습니다.';
    } else if (people.length === 0) {
      empty = '아직 기록이 없습니다. 아래 "기록 더하기"로 넣거나, 위의 "백업·복원"에서 엑셀을 가져오세요.';
    } else if (summary.rows.length === 0) {
      empty = '해당하는 사람이 없습니다.';
    }
    const shown = empty
      ? [
        h('p', { class: 'empty' }, empty),
        query && h('a', {
          class: 'button secondary', href: '#/record/new',
          onclick: () => { draft.name = query; },
        }, `${query} 기록 더하기`),
      ]
      : [
        h('div', { class: 'columns', 'aria-hidden': 'true' },
          h('span', { class: 'grow' }), h('span', { class: 'amount' }, '받은 돈'), h('span', { class: 'amount' }, '낸 돈')),
        h('ul', { class: 'card rows people' }, summary.rows.map(personRow)),
      ];
    results.replaceChildren(...[
      // 누르면 합계 화면으로
      h('a', { class: 'summary', href: '#/totals' },
        h('span', null,
          `${summary.rows.length}명 · 받은 돈 ${shortWon(summary.received)} · 낸 돈 ${shortWon(summary.given)}`),
        h('span', { 'aria-hidden': 'true' }, '›')),
      ...shown,
    ].filter(Boolean));
  };

  const search = h('input', {
    type: 'search', class: 'search', placeholder: '이름 검색', value: filter.query,
    autocomplete: 'off', enterkeyhint: 'search',
    oninput: () => {
      filter.query = search.value;
      update();
      // 목록을 내려 놓고 찾으면 결과의 첫 줄이 붙은 검색 칸 뒤로 지나가 있다. 검색 칸 바로 아래로 되돌린다.
      // 자판이 뜬 동안 화면 좌표는 어긋날 수 있어, 밀림과 상관없는 문서 안 위치로 잰다.
      const start = results.offsetTop - searchbar.offsetHeight - statusfill.offsetHeight;
      if (window.scrollY > start) window.scrollTo(0, start);
    },
  });
  const searchbar = h('div', { class: 'searchbar' }, search);
  // 홈 화면 앱에서 올라가는 목록이 상태 표시줄 뒤로 비치지 않게 가린다.
  const statusfill = h('div', { class: 'statusfill', 'aria-hidden': 'true' });
  update();
  // 그냥 누르게 두면 아이폰은 검색 칸이 붙기 전 자리에 있다고 보고 화면을 되밀어, 목록이 튀고 선택 표시가
  // 엉뚱한 곳에 그려진다. 화면을 밀지 않고 초점을 준다.
  search.addEventListener('mousedown', (event) => {
    if (document.activeElement === search) return;
    event.preventDefault();
    search.focus({ preventScroll: true });
  });
  // 글자가 있는 채로 다시 누르면 모두 선택해, 바로 치면 새 검색이 된다. 한 번 더 누르면 커서가 놓인다.
  // 아이폰은 누른 뒤에 커서를 놓으므로 그 뒤로 미룬다.
  search.addEventListener('focus', () => {
    if (search.value) setTimeout(() => search.select(), 50);
  });

  return [
    statusfill,
    topBar(h('h1', null, '경조사 장부'), h('a', { href: '#/data' }, '백업·복원')),
    searchbar,
    h('div', { class: 'filters' },
      select('분류', categories, chosen(), (value) => {
        [filter.category, filter.subcategory] = value ? JSON.parse(value) : ['', ''];
        update();
      }),
      select('행사', [['', '행사 전체'], ...events.map((event) => [event, event])], filter.event,
        (value) => {
          filter.event = value;
          update();
        }),
      select('사람',
        [['', '사람 전체'], ['notGiven', '받기만 한 사람'], ['given', '낸 적 있는 사람']], filter.status,
        (value) => {
          filter.status = value;
          update();
        })),
    notice,
    results,
    h('div', { class: 'bottom' }, h('a', {
      class: 'button', href: '#/record/new',
      onclick: (event) => {
        event.preventDefault();
        nav.open('#/record/new');
      },
    }, '기록 더하기')),
  ].filter(Boolean);
}
