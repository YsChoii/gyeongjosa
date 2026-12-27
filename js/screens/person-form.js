// 이름과 분류 고치기, 사람 지우기

import { clean, usedValues } from '../model.js';
import { h, topBar, choiceField } from '../dom.js';

export function personFormScreen({ ledger, nav, person }) {
  const { people } = ledger.state;
  const name = h('input', { type: 'text', value: person.name, autocomplete: 'off', autocorrect: 'off' });
  const category = choiceField({
    label: '대분류',
    value: person.category,
    options: () => usedValues(people, 'category'),
    onChange: () => subcategory.refresh(),
  });
  const subcategory = choiceField({
    label: '소분류',
    value: person.subcategory,
    optional: true,
    options: () => usedValues(
      people.filter((other) => other.category === clean(category.input.value)), 'subcategory'),
  });
  const error = h('p', { class: 'error', role: 'alert' });

  const submit = async (submitted) => {
    submitted.preventDefault();
    error.textContent = '';
    try {
      await ledger.updatePerson(person.id, {
        name: name.value, category: category.input.value, subcategory: subcategory.input.value,
      });
      nav.back(`#/person/${person.id}`);
    } catch (failure) {
      error.textContent = failure.message;
    }
  };

  const remove = async () => {
    const count = ledger.recordsOf(person.id).length;
    if (!confirm(`${person.name} 님과 기록 ${count}건을 지울까요? 되돌릴 수 없습니다.`)) return;
    try {
      await ledger.deletePerson(person.id);
      nav.replace('#/');
    } catch (failure) {
      error.textContent = failure.message;
    }
  };

  return [
    topBar(h('button', { type: 'button', class: 'plain', onclick: () => nav.back() }, '‹ 취소')),
    h('h1', null, '이름·분류 고치기'),
    h('form', { onsubmit: submit },
      h('div', { class: 'card' },
        h('label', { class: 'field' }, h('span', null, '이름'), name),
        category.node,
        subcategory.node),
      error,
      h('button', { type: 'submit', class: 'button' }, '저장'),
      h('button', { type: 'button', class: 'button danger', onclick: remove }, '이 사람 지우기')),
  ];
}
