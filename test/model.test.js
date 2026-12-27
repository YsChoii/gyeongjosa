// 이름과 금액은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, parseDate, personKey, repayment, summarize, totals, unsavedCount, usedValues } from '../js/model.js';
import { readWon, shortWon, showDay } from '../js/dom.js';

test('금액: ₩, 쉼표, 공백을 떼고 읽는다', () => {
  assert.equal(parseAmount(100000), 100000);
  assert.equal(parseAmount('₩ 100,000'), 100000);
  assert.equal(parseAmount('￦50,000 '), 50000);
});

test('금액: 비었거나 0 이면 없는 것', () => {
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount(undefined), null);
  assert.equal(parseAmount(0), null);
});

test('금액: 읽지 못하면 던진다', () => {
  for (const bad of ['십만', '100,000원', -1000, 1000.5, '1e5']) {
    assert.throws(() => parseAmount(bad), /금액/, String(bad));
  }
});

test('날짜: 글자 꼴', () => {
  assert.equal(parseDate('2025-03-02'), '2025-03-02');
  assert.equal(parseDate('2025.3.2'), '2025-03-02');
  assert.equal(parseDate('2025. 3. 2.'), '2025-03-02');
  assert.equal(parseDate(''), '');
});

test('날짜: 엑셀 날짜 값', () => {
  assert.equal(parseDate(45718), '2025-03-02');
  assert.equal(parseDate(45718.75), '2025-03-02');
  assert.equal(parseDate(45718 - 1462, { date1904: true }), '2025-03-02');
});

test('날짜: 없는 날짜와 연도만 적은 숫자는 던진다', () => {
  for (const bad of ['2025-02-30', '3월 2일', 2025]) {
    assert.throws(() => parseDate(bad), /날짜/, String(bad));
  }
});

test('같은 사람: 이름·대분류·소분류가 모두 같아야 한다', () => {
  const a = { name: '김하나', category: '회사', subcategory: 'A사' };
  assert.equal(personKey(a), personKey({ ...a, name: ' 김하나 ' }));
  assert.notEqual(personKey(a), personKey({ ...a, subcategory: 'B사' }));
});

const people = [
  { id: 'p1', name: '이두리', category: '친구', subcategory: '대학교' },
  { id: 'p2', name: '김하나', category: '회사', subcategory: 'A사' },
  { id: 'p3', name: '박세찬', category: '친구', subcategory: '중학교' },
  { id: 'p4', name: '최네모', category: '가족', subcategory: '' },
];
const record = (personId, event, direction, amount) =>
  ({ personId, event, direction, amount, date: '', memo: '' });
const records = [
  record('p1', '결혼', 'received', 50000),
  record('p2', '결혼', 'received', 100000),
  record('p2', '결혼', 'given', 100000),
  record('p3', '장례', 'given', 50000),
  record('p1', '장례', 'given', 30000),
];
const names = (result) => result.rows.map((row) => row.person.name);

test('합계', () => {
  assert.deepEqual(totals(records), { received: 150000, given: 180000 });
});

test('목록: 가나다순, 기록 없는 사람도 나온다', () => {
  const result = summarize(people, records);
  assert.deepEqual(names(result), ['김하나', '박세찬', '이두리', '최네모']);
  assert.equal(result.received, 150000);
  assert.equal(result.given, 180000);
});

test('검색: 이름 일부', () => {
  assert.deepEqual(names(summarize(people, records, { query: '두' })), ['이두리']);
  assert.deepEqual(names(summarize(people, records, { query: 'ㄷ' })), []);
});

test('분류로 거르기', () => {
  assert.deepEqual(names(summarize(people, records, { category: '친구' })), ['박세찬', '이두리']);
  assert.deepEqual(
    names(summarize(people, records, { category: '친구', subcategory: '대학교' })),
    ['이두리'],
  );
});

test('행사로 거르면 합계도 그 행사 기록만', () => {
  const result = summarize(people, records, { event: '결혼' });
  assert.deepEqual(names(result), ['김하나', '이두리']);
  assert.equal(result.received, 150000);
  assert.equal(result.given, 100000);
});

test('낸 적 있는 사람 / 받기만 한 사람', () => {
  assert.deepEqual(names(summarize(people, records, { status: 'given' })), ['김하나', '박세찬', '이두리']);
  // 받기만 한 사람은 받은 것이 있어야 한다. 기록 없는 사람은 빠진다.
  assert.deepEqual(names(summarize(people, records, { status: 'notGiven' })), []);
});

test('행사를 고른 상태의 받기만 한 사람은 그 행사 기록만으로 가린다', () => {
  const result = summarize(people, records, { event: '결혼', status: 'notGiven' });
  assert.deepEqual(names(result), ['이두리']); // 장례 때 준 것은 보지 않는다
  assert.equal(result.received, 50000);
});

test('행사별 합계: 걸러진 결과 기준', () => {
  assert.deepEqual(summarize(people, records).byEvent, [
    { event: '결혼', received: 150000, given: 100000 },
    { event: '장례', received: 0, given: 80000 },
  ]);
  assert.deepEqual(summarize(people, records, { category: '친구' }).byEvent, [
    { event: '결혼', received: 50000, given: 0 },
    { event: '장례', received: 0, given: 80000 },
  ]);
  assert.deepEqual(summarize(people, records, { query: '없음' }).byEvent, []);
});

test('이미 쓴 값', () => {
  assert.deepEqual(usedValues(people, 'category'), ['가족', '친구', '회사']);
  assert.deepEqual(usedValues(people, 'subcategory'), ['대학교', '중학교', 'A사']);
});

test('백업 뒤 새 기록: 내보낸 적이 없으면 전부, 있으면 그 뒤에 더한 것만', () => {
  const list = [
    { createdAt: '2026-12-27T01:00:00.000Z' },
    { createdAt: '2026-12-28T01:00:00.000Z' },
    {}, // 예전에 넣어 더한 때가 없는 기록
  ];
  assert.equal(unsavedCount(list, undefined), 3);
  assert.equal(unsavedCount(list, '2026-12-27T12:00:00.000Z'), 1);
  assert.equal(unsavedCount(list, '2026-12-29T00:00:00.000Z'), 0);
});

test('한 줄 합계: 만 단위로 줄이되 반올림하지 않는다', () => {
  assert.equal(shortWon(21040000), '2,104만');
  assert.equal(shortWon(235000), '23.5만');
  assert.equal(shortWon(0), '0원');
  assert.equal(shortWon(5000), '5,000원');
  assert.equal(shortWon(105500), '105,500원');
});

test('금액 읽기: 억·만 단위로 끊는다', () => {
  const cases = [
    [null, ''],
    [0, ''],
    [5000, '5,000원'],
    [50000, '5만 원'],
    [100000, '10만 원'],
    [500000, '50만 원'],
    [1050000, '105만 원'],
    [55000, '5만 5,000원'],
    [100000000, '1억 원'],
    [150000000, '1억 5,000만 원'],
    [100003000, '1억 3,000원'],
  ];
  for (const [amount, text] of cases) assert.equal(readWon(amount), text, String(amount));
});

test('화면의 날짜 꼴', () => {
  assert.equal(showDay('2024-05-08'), '2024. 5. 8.');
  assert.equal(showDay(''), '');
});

test('갚을 돈: 사람마다 남는 것만 더한다', () => {
  const rows = [
    { received: 100000, given: 0 },      // 받기만 한 사람: 100,000
    { received: 100000, given: 30000 },  // 덜 낸 사람: 70,000
    { received: 50000, given: 200000 },  // 더 낸 사람: 0 (남의 몫을 깎지 않는다)
    { received: 0, given: 80000 },       // 낸 것만 있는 사람: 0
    { received: 0, given: 0 },           // 기록 없는 사람
  ];
  assert.deepEqual(repayment(rows), { amount: 170000, receivedOnly: 1 });
  assert.deepEqual(repayment([]), { amount: 0, receivedOnly: 0 });
});

test('갚을 돈은 행사를 섞어 사람별로 따진다', () => {
  // 이두리: 결혼 때 50,000 받고 장례 때 30,000 냄 -> 20,000 / 김하나: 같은 만큼 오감 -> 0
  assert.equal(repayment(summarize(people, records).rows).amount, 20000);
});
