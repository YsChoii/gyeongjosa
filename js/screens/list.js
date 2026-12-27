// 첫 화면: 이름 검색이 먼저. 그 아래 걸러 보기, 한 줄 합계, 사람 목록

import { clean, summarize, unsavedCount, usedValues } from '../model.js';
import { h, won, shortWon, categoryLabel, topBar } from '../dom.js';
import { draft } from './record.js';

// 행사별 받은 돈·낸 돈 합계. 걸러진 결과 기준이고, 펼친 상태는 남는다.
let showEvents = false;
const eventTable = (byEvent) => h('details', {
  class: 'card by-event',
  open: showEvents,
  ontoggle: (toggled) => { showEvents = toggled.target.open; },
},
h('summary', null, '행사별 합계'),
h('table', null,
  h('thead', null, h('tr', null, h('th', null, '행사'), h('th', null, '받은 돈'), h('th', null, '낸 돈'))),
  h('tbody', null, byEvent.map(({ event, received, given }) => h('tr', null,
    h('th', { scope: 'row' }, event),
    h('td', { class: received ? 'received' : 'sub' }, won(received)),
    h('td', { class: given ? 'given' : 'sub' }, won(given)))))));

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

export function listScreen({ ledger }) {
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
      empty = '아직 기록이 없습니다. 아래 "기록 더하기"로 넣거나, 위의 "가져오기·내보내기"에서 엑셀을 가져오세요.';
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
      h('p', { class: 'sub summary' },
        `${summary.rows.length}명 · 받은 돈 ${shortWon(summary.received)} · 낸 돈 ${shortWon(summary.given)}`),
      ...shown,
      summary.byEvent.length && eventTable(summary.byEvent),
    ].filter(Boolean));
  };

  const search = h('input', {
    type: 'search', class: 'search', placeholder: '이름 검색', value: filter.query,
    autocomplete: 'off', enterkeyhint: 'search',
    oninput: () => {
      filter.query = search.value;
      update();
    },
  });
  update();

  return [
    topBar(h('h1', null, '경조사 장부'), h('a', { href: '#/data' }, '가져오기·내보내기')),
    search,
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
    h('div', { class: 'bottom' }, h('a', { class: 'button', href: '#/record/new' }, '기록 더하기')),
  ].filter(Boolean);
}
