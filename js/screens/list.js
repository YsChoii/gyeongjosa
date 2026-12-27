// 첫 화면: 사람 목록, 이름 검색, 걸러 보기, 합계

import { summarize, usedValues } from '../model.js';
import { h, won, categoryLabel, topBar, totalsCard } from '../dom.js';

// 행사별 받은 합계·준 합계. 걸러진 결과 기준이고, 펼친 상태는 남는다.
let showEvents = false;
const eventTable = (byEvent) => h('details', {
  class: 'card by-event',
  open: showEvents,
  ontoggle: (toggled) => { showEvents = toggled.target.open; },
},
h('summary', null, '행사별 합계'),
h('table', null,
  h('thead', null, h('tr', null, h('th', null, '행사'), h('th', null, '받음'), h('th', null, '줌'))),
  h('tbody', null, byEvent.map(({ event, received, given }) => h('tr', null,
    h('th', { scope: 'row' }, event),
    h('td', { class: received ? 'received' : 'sub' }, won(received)),
    h('td', { class: given ? 'given' : 'sub' }, won(given)))))));

// 다른 화면에 다녀와도 남는다.
const filter = { query: '', category: '', subcategory: '', event: '', status: '' };

const select = (label, options, current, onPick) => {
  const node = h('select', { 'aria-label': label, onchange: () => onPick(node.value) },
    options.map(([value, text]) => h('option', { value }, text)));
  node.value = current;
  return node;
};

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

  const results = h('div');
  const update = () => {
    const summary = summarize(people, records, filter);
    let empty = null;
    if (people.length === 0) {
      empty = '아직 기록이 없습니다. 아래 "기록 더하기"로 넣거나, 위의 "가져오기·내보내기"에서 엑셀을 가져오세요.';
    } else if (summary.rows.length === 0) {
      empty = '해당하는 사람이 없습니다.';
    }
    results.replaceChildren(
      totalsCard(summary, `${summary.rows.length}명`),
      ...(summary.byEvent.length ? [eventTable(summary.byEvent)] : []),
      empty
        ? h('p', { class: 'empty' }, empty)
        : h('ul', { class: 'card rows' }, summary.rows.map(({ person, received, given }) =>
          h('li', null, h('a', { href: `#/person/${person.id}` },
            h('div', { class: 'grow' },
              h('strong', null, person.name),
              h('span', { class: 'sub' }, categoryLabel(person))),
            h('div', { class: 'amounts' },
              h('span', { class: received ? 'received' : 'sub' }, `받음 ${won(received)}`),
              h('span', { class: given ? 'given' : 'sub' }, `줌 ${won(given)}`)))))),
    );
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
      select('준 사람·안 준 사람',
        [['', '준·안 준'], ['given', '준 사람'], ['notGiven', '안 준 사람']], filter.status,
        (value) => {
          filter.status = value;
          update();
        })),
    results,
    h('p', { class: 'footnote' }, h('a', { href: 'check.html' }, '저장 시험 화면')),
    h('div', { class: 'bottom' }, h('a', { class: 'button', href: '#/record/new' }, '기록 더하기')),
  ];
}
