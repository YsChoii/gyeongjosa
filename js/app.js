// 시작과 화면 바꾸기. 주소의 # 뒤가 지금 화면이다.

import { createLedger } from './ledger.js';
import { createIndexedDBStore } from './store.js';
import { h } from './dom.js';
import { isBusy, watchUpdates } from './update.js';
import { listScreen } from './screens/list.js';
import { personScreen } from './screens/person.js';
import { personFormScreen } from './screens/person-form.js';
import { recordScreen } from './screens/record.js';
import { dataScreen } from './screens/data.js';
import { totalsScreen } from './screens/totals.js';

const ledger = createLedger(createIndexedDBStore());
const root = document.getElementById('app');

// 앱 안에서 몇 번 들어왔는지. 뒤로 갈 곳이 있는지 알려고 history.state 에 적는다.
let depth = history.state?.depth ?? 0;
history.replaceState({ depth }, '');
let listScroll = 0;
let onList = false;

const nav = {
  // 누른 그 순간에 바로 그린다. 링크를 그대로 두면 hashchange 를 기다리게 되는데,
  // 아이폰은 그 뒤에 한 focus 로는 자판을 띄우지 않는다.
  open(hash) {
    depth += 1;
    history.pushState({ depth }, '', hash);
    render();
    root.querySelector('[data-autofocus]')?.focus();
  },
  replace(hash) {
    history.replaceState({ depth }, '', hash);
    render();
  },
  back(fallback = '#/') {
    if (depth > 0) history.back();
    else nav.replace(fallback);
  },
};

function screen() {
  const [path, query] = location.hash.slice(1).split('?');
  const [first, second, third] = path.split('/').filter(Boolean);
  const context = { ledger, nav };

  if (!first) return listScreen(context);
  if (first === 'data') return dataScreen(context);
  if (first === 'totals') return totalsScreen(context);
  if (first === 'person' && ledger.getPerson(second)) {
    const person = ledger.getPerson(second);
    return third === 'edit'
      ? personFormScreen({ ...context, person })
      : personScreen({ ...context, person });
  }
  if (first === 'record') {
    if (second === 'new') {
      const person = ledger.getPerson(new URLSearchParams(query).get('person'));
      return recordScreen({ ...context, person });
    }
    const record = ledger.getRecord(second);
    if (record) return recordScreen({ ...context, record, person: ledger.getPerson(record.personId) });
  }
  return null; // 지운 것을 가리키는 주소
}

function render() {
  if (onList) listScroll = window.scrollY;
  const view = screen();
  if (!view) {
    nav.replace('#/');
    return;
  }
  onList = !location.hash.slice(1).split('/').filter(Boolean).length;
  root.replaceChildren(...view);
  window.scrollTo(0, onList ? listScroll : 0);
  applyUpdate(); // 입력하느라 미뤄 둔 새 판
}

const applyUpdate = navigator.serviceWorker
  ? watchUpdates({
    serviceWorker: navigator.serviceWorker,
    document,
    reload: () => location.reload(),
    busy: () => isBusy(location.hash, document.activeElement),
  })
  : () => {};

window.addEventListener('hashchange', () => {
  if (history.state?.depth === undefined) history.replaceState({ depth: depth + 1 }, '');
  depth = history.state.depth;
  render();
});

ledger.load().then(render).catch((error) => {
  root.replaceChildren(h('p', { class: 'error' }, `자료를 열지 못했습니다. ${error.message}`));
});

navigator.storage?.persist?.();
