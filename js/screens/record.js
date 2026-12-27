// 기록 입력과 고치기

import { RECEIVED, GIVEN, clean, comparePeople, parseAmount, usedValues } from '../model.js';
import { h, readWon, categoryLabel, localDay, topBar, choiceField } from '../dom.js';

const FIRST_EVENTS = ['결혼', '장례'];
const FIRST_WHOSE = ['본인', '부모', '조부모'];
const QUICK_AMOUNTS = [1, 5, 10]; // 만 원
const MAX_AMOUNT = 999999999999; // 금액 칸은 12자리까지

const keyboardUp = () => window.visualViewport.height <= window.innerHeight - 100;

// 자판이 없을 때 저장 단추는 화면 아래에 붙어 있다. 자판이 뜨면 붙인 채로는 뒤에 숨어 제자리로 돌리고,
// 내려가면 다시 붙이면서 저장을 밀어 올리려고 만든 아래 자리도 없앤다. 초점이 아니라 자판을 보는 것은
// 저장을 누르는 순간에 단추가 손가락 밑에서 옮겨 가지 않게 하려는 것이다.
let keyboard = false;
window.visualViewport?.addEventListener('resize', () => {
  if (keyboard === keyboardUp()) return;
  keyboard = !keyboard;
  document.documentElement.classList.toggle('keyboard', keyboard);
  if (!keyboard) document.querySelector('form.typing')?.classList.remove('typing');
});

// 첫 화면에서 검색한 이름을 넘겨받는 자리. 주소에 이름을 싣지 않으려고 여기 둔다.
export const draft = { name: '' };

// 사람 고르기: 이름을 치면 있는 사람이 뜬다. 분류 칸은 '새 사람으로 더하기'를 누르거나
// 찾은 사람이 없을 때만 나온다.
function personPicker(ledger, firstName) {
  let picked = null;
  let adding = false;
  const { people } = ledger.state;

  const name = h('input', {
    type: 'text', value: firstName, autocomplete: 'off', autocorrect: 'off', enterkeyhint: 'done',
    'data-autofocus': firstName ? false : '', // 빈 새 기록은 이름부터 친다
  });
  const matches = h('ul', { class: 'card rows matches' });
  const warning = h('p', { class: 'warning', role: 'status' });
  const newPerson = () => ({
    name: name.value, category: category.input.value, subcategory: subcategory.input.value,
  });
  const check = () => {
    const same = ledger.findPerson(newPerson());
    warning.textContent = same ? '이미 등록된 사람입니다. 저장하면 이 사람에게 기록을 더합니다.' : '';
  };
  const category = choiceField({
    label: '대분류',
    options: () => usedValues(people, 'category'),
    onChange: () => {
      subcategory.refresh();
      check();
    },
  });
  const subcategory = choiceField({
    label: '소분류',
    optional: true,
    options: () => usedValues(
      people.filter((person) => person.category === clean(category.input.value)), 'subcategory'),
    onChange: check,
  });
  const fresh = h('div', { hidden: true },
    h('p', { class: 'sub' }, '새 사람'), category.node, subcategory.node, warning);

  const chosen = h('div', { class: 'picked', hidden: true });
  const search = h('div', null,
    h('label', { class: 'field' }, h('span', null, '이름'), name), matches, fresh);

  const pick = (person) => {
    picked = person;
    search.hidden = Boolean(person);
    chosen.hidden = !person;
    if (!person) return;
    chosen.replaceChildren(
      h('div', { class: 'grow' }, h('strong', null, person.name), h('span', { class: 'sub' }, categoryLabel(person))),
      h('button', { type: 'button', class: 'plain', onclick: () => pick(null) }, '바꾸기'));
  };
  const update = () => {
    const query = clean(name.value).toLowerCase();
    const found = query
      ? people.filter((person) => person.name.toLowerCase().includes(query)).sort(comparePeople).slice(0, 6)
      : [];
    const listing = found.length > 0 && !adding;
    matches.replaceChildren(...(listing ? [
      ...found.map((person) => h('li', null,
        h('button', { type: 'button', onclick: () => pick(person) },
          h('strong', null, person.name), h('span', { class: 'sub' }, categoryLabel(person))))),
      h('li', null, h('button', {
        type: 'button', class: 'add',
        onclick: () => {
          adding = true;
          update();
        },
      }, '+ 새 사람으로 더하기')),
    ] : []));
    matches.hidden = !listing;
    fresh.hidden = !query || listing;
    check();
  };
  name.addEventListener('input', () => {
    adding = false;
    update();
  });
  update();

  return {
    node: h('div', { class: 'card' }, chosen, search),
    value: () => {
      if (picked) return { personId: picked.id };
      if (!matches.hidden) throw new Error('목록에서 사람을 고르거나 "새 사람으로 더하기"를 눌러 주세요.');
      return { person: newPerson() };
    },
  };
}

export function recordScreen({ ledger, nav, record, person }) {
  const picker = person ? null : personPicker(ledger, draft.name);
  draft.name = '';
  const { records } = ledger.state;

  const event = choiceField({
    label: '행사',
    value: record?.event,
    options: () => [...new Set([...usedValues(records, 'event'), ...FIRST_EVENTS])],
  });

  // 그 행사를 치른 사람 쪽에서 본 값. 받은 돈이면 내 쪽, 낸 돈이면 그 사람 쪽.
  const whose = choiceField({
    label: '누구',
    value: record?.whose,
    optional: true,
    clearable: true,
    options: () => [...new Set([...FIRST_WHOSE, ...usedValues(records, 'whose')])],
  });

  const direction = (value, text) => h('label', null,
    h('input', { type: 'radio', name: 'direction', value, checked: record?.direction === value }),
    h('span', null, text));

  const amount = h('input', {
    type: 'text', inputmode: 'numeric', autocomplete: 'off',
    value: record ? record.amount.toLocaleString('ko-KR') : '',
    oninput: () => {
      const digits = amount.value.replace(/\D/g, '').slice(0, 12);
      amount.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      showAmount();
      reveal(); // 읽는 글이 생기면 저장 단추가 밀려 내려간다
    },
  });
  const amountText = h('p', { class: 'reading', 'aria-live': 'polite' });
  const showAmount = () => { amountText.textContent = readWon(parseAmount(amount.value)); };
  showAmount();

  // 누를 때마다 지금 금액에 더한다. mousedown 을 막아야 금액 칸의 커서와 자판이 그대로 남는다.
  const quick = h('div', { class: 'quick' }, QUICK_AMOUNTS.map((man) => h('button', {
    type: 'button',
    class: 'chip',
    onmousedown: (event) => event.preventDefault(),
    onclick: () => {
      const sum = Number(amount.value.replace(/\D/g, '')) + man * 10000;
      amount.value = Math.min(sum, MAX_AMOUNT).toLocaleString('ko-KR');
      showAmount();
      reveal();
    },
  }, `+${man}만`)));

  const date = h('input', { type: 'date', value: record ? record.date : localDay() });
  const memo = h('textarea', { rows: '2' });
  memo.value = record?.memo ?? '';

  const error = h('p', { class: 'error', role: 'alert' });
  const save = h('button', { type: 'submit', class: 'button' }, '저장');

  // 숫자 자판에는 완료 키가 없다. 자판을 닫지 않고 저장을 누를 수 있게 저장 단추까지 밀어 올린다.
  // iOS 사파리는 getBoundingClientRect 를 보이는 화면 기준으로 주므로 offsetTop 은 더하지 않는다.
  const reveal = () => {
    if (document.activeElement !== amount) return;
    // 자판이 뜨기 전에 재면, 사파리가 스스로 미는 것과 겹쳐 금액 칸이 위로 사라진다.
    if (!keyboardUp()) return;
    const hidden = save.getBoundingClientRect().bottom + 8 - window.visualViewport.height;
    if (hidden > 0) window.scrollBy(0, hidden);
  };
  amount.addEventListener('focus', () => {
    // 끝까지 내려가 있으면 더 밀 수 없어 아래에 자리를 만든다. 자판이 내려갈 때 없앤다.
    form.classList.add('typing');
    window.visualViewport.addEventListener('resize', reveal);
    setTimeout(reveal, 400); // 자판이 이미 떠 있으면 resize 가 오지 않는다
    // 적힌 금액이 있으면 모두 선택해, 바로 치면 새 금액이 된다. 검색 칸과 같은 방식이고,
    // 아이폰은 누른 뒤에 커서를 놓으므로 그 뒤로 미룬다.
    if (amount.value) setTimeout(() => amount.select(), 50);
  });
  amount.addEventListener('blur', () => window.visualViewport.removeEventListener('resize', reveal));

  const submit = async (submitted) => {
    submitted.preventDefault();
    error.textContent = '';
    save.disabled = true;
    try {
      const saved = await ledger.saveRecord({
        id: record?.id,
        ...(picker ? picker.value() : { personId: person.id }),
        event: event.input.value,
        whose: whose.input.value,
        direction: form.elements.direction.value,
        amount: parseAmount(amount.value),
        date: date.value,
        memo: memo.value,
      });
      // 사람 화면에서 왔으면 돌아가고, 첫 화면에서 왔으면 그 사람 화면으로 간다.
      if (person) nav.back(`#/person/${saved.personId}`);
      else nav.replace(`#/person/${saved.personId}`);
    } catch (failure) {
      error.textContent = failure.message;
      save.disabled = false;
    }
  };

  const remove = async () => {
    if (!confirm('이 기록을 지울까요? 되돌릴 수 없습니다.')) return;
    try {
      await ledger.deleteRecord(record.id);
      nav.back(`#/person/${person.id}`);
    } catch (failure) {
      error.textContent = failure.message;
    }
  };

  const form = h('form', { onsubmit: submit },
    picker
      ? picker.node
      : h('div', { class: 'card picked' },
        h('div', { class: 'grow' }, h('strong', null, person.name), h('span', { class: 'sub' }, categoryLabel(person)))),
    h('div', { class: 'card' },
      event.node,
      whose.node,
      h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': '받은 돈 또는 낸 돈' },
        direction(RECEIVED, '받은 돈'), direction(GIVEN, '낸 돈')),
      h('div', { class: 'field' }, h('label', null, h('span', null, '금액 (원)'), amount), quick, amountText),
      h('div', { class: 'field date' },
        h('label', null, h('span', null, '날짜'), date),
        h('button', { type: 'button', class: 'plain', onclick: () => { date.value = ''; } }, '날짜 비우기')),
      h('details', { open: Boolean(record?.memo) }, h('summary', null, '메모'), memo)),
    h('div', { class: 'savebar' }, error, save),
    record && h('button', { type: 'button', class: 'button danger', onclick: remove }, '이 기록 지우기'));

  // 사람을 고르거나 새로 더하기를 누르면, 앞서 뜬 안내는 지운다.
  picker?.node.addEventListener('click', () => { error.textContent = ''; });

  return [
    topBar(h('button', { type: 'button', class: 'plain', onclick: () => nav.back() }, '‹ 취소')),
    h('h1', null, record ? '기록 고치기' : '기록 더하기'),
    form,
  ];
}
