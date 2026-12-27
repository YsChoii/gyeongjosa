// 화면을 만드는 작은 도구. 사용자가 적은 글은 항상 글자로만 넣는다(innerHTML 안 씀).

export function h(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (value === true) node[key] = true;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== undefined && c !== null && c !== false));
  return node;
}

export const won = (amount) => `${amount.toLocaleString('ko-KR')}원`;

// 한 줄 합계용. 천 원 단위로 떨어지면 '만'으로 줄이고, 아니면 그대로 적는다(반올림하지 않는다).
export const shortWon = (amount) => (amount >= 10000 && amount % 1000 === 0
  ? `${(amount / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}만`
  : won(amount));

// 'YYYY-MM-DD' -> '2024. 5. 18.'
export const showDay = (day) => (day
  ? `${day.split('-').map(Number).join('. ')}.`
  : '');

// 친 금액을 우리말 단위로 읽어 준다. 50,000 과 500,000 을 헷갈리지 않게.
export const readWon = (amount) => {
  if (!amount) return '';
  const rest = amount % 10000;
  const parts = [
    [Math.floor(amount / 100000000), '억'],
    [Math.floor(amount / 10000) % 10000, '만'],
    [rest, ''],
  ].filter(([count]) => count > 0)
    .map(([count, unit]) => `${count.toLocaleString('ko-KR')}${unit}`);
  return `${parts.join(' ')}${rest ? '원' : ' 원'}`;
};

export const categoryLabel = (person) =>
  [person.category, person.subcategory].filter(Boolean).join(' · ');

// 그 기기의 날짜 'YYYY-MM-DD'
export const localDay = (date = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const topBar = (left, right) =>
  h('nav', { class: 'top' }, left ?? h('span'), right ?? h('span'));

export const totalsCard = ({ received, given }, note) =>
  h('div', { class: 'card totals' },
    h('div', null, h('span', { class: 'sub' }, '받은 돈'), h('strong', null, won(received))),
    h('div', null, h('span', { class: 'sub' }, '낸 돈'), h('strong', null, won(given))),
    note && h('p', { class: 'sub note' }, note));

// 글자 칸 + 이미 쓴 값 단추. 눌러서 고르거나 새로 적는다.
// clearable 이면 고른 단추를 다시 눌러 비운다.
export function choiceField({ label, value = '', options, onChange, optional = false, clearable = false }) {
  const input = h('input', {
    type: 'text', value, autocomplete: 'off', enterkeyhint: 'done',
    placeholder: optional ? '선택' : '',
  });
  const chips = h('div', { class: 'chips' });
  const refresh = () => {
    chips.replaceChildren(...options().map((option) => h('button', {
      type: 'button',
      class: option === input.value.trim() ? 'chip on' : 'chip',
      onclick: () => {
        input.value = clearable && input.value.trim() === option ? '' : option;
        refresh();
        onChange?.();
      },
    }, option)));
  };
  input.addEventListener('input', () => {
    refresh();
    onChange?.();
  });
  refresh();
  return {
    node: h('div', { class: 'field' }, h('label', null, h('span', null, label), input), chips),
    input,
    refresh,
  };
}
