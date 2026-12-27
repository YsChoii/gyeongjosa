// 사람 화면: 그 사람과 주고받은 기록과 합계

import { RECEIVED, compareRecords, totals } from '../model.js';
import { h, won, showDay, categoryLabel, topBar, totalsCard } from '../dom.js';

export function personScreen({ ledger, person }) {
  const records = ledger.recordsOf(person.id).sort(compareRecords);
  return [
    topBar(h('a', { href: '#/' }, '‹ 목록'), h('a', { href: `#/person/${person.id}/edit` }, '이름·분류 고치기')),
    h('h1', null, person.name),
    h('p', { class: 'sub' }, categoryLabel(person)),
    totalsCard(totals(records)),
    records.length === 0
      ? h('p', { class: 'empty' }, '아직 기록이 없습니다.')
      : h('ul', { class: 'card rows' }, records.map((record) => {
        const received = record.direction === RECEIVED;
        return h('li', null, h('a', { href: `#/record/${record.id}` },
          h('div', { class: 'grow' },
            h('strong', null, [record.event, record.whose].filter(Boolean).join(' · ')),
            h('span', { class: 'sub' }, [showDay(record.date), record.memo].filter(Boolean).join(' · '))),
          h('div', { class: 'amounts' },
            h('span', { class: received ? 'received' : 'given' },
              `${won(record.amount)} `, h('span', { class: 'way' }, received ? '받은 돈' : '낸 돈')))));
      })),
    records.length > 0 && h('p', { class: 'footnote' }, '기록을 누르면 고치거나 지울 수 있습니다.'),
    h('div', { class: 'bottom' },
      h('a', { class: 'button', href: `#/record/new?person=${person.id}` }, '기록 더하기')),
  ].filter(Boolean);
}
