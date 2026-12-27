// 합계 화면: 갚을 돈, 전체, 행사별. 걸러 보기와 상관없이 모든 기록으로 센다.

import { repayment, summarize } from '../model.js';
import { h, won, topBar, totalsCard } from '../dom.js';

const eventTable = (byEvent) => h('section', { class: 'card by-event' },
  h('h2', null, '행사별 합계'),
  h('table', null,
    h('thead', null, h('tr', null, h('th', null, '행사'), h('th', null, '받은 돈'), h('th', null, '낸 돈'))),
    h('tbody', null, byEvent.map(({ event, received, given }) => h('tr', null,
      h('th', { scope: 'row' }, event),
      h('td', { class: received ? 'received' : 'sub' }, won(received)),
      h('td', { class: given ? 'given' : 'sub' }, won(given)))))));

export function totalsScreen({ ledger }) {
  const { people, records } = ledger.state;
  const summary = summarize(people, records);
  const { amount, receivedOnly } = repayment(summary.rows);

  return [
    topBar(h('a', { href: '#/' }, '‹ 목록')),
    h('h1', null, '전체 합계'),
    h('section', { class: 'card repay' },
      h('h2', null, '갚을 돈'),
      h('strong', null, won(amount)),
      h('p', null, `받기만 한 사람 ${receivedOnly}명`),
      h('p', { class: 'sub' }, '사람마다 받은 돈에서 낸 돈을 빼고, 남는 것만 더했습니다.')),
    totalsCard(summary),
    summary.byEvent.length > 0 && eventTable(summary.byEvent),
  ].filter(Boolean);
}
