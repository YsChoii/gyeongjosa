// 이름과 금액은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { HEADERS, fromRows, toRows, readWorkbook, writeWorkbook } from '../js/excel.js';
import { createLedger } from '../js/ledger.js';
import { createMemoryStore } from '../js/store.js';

vm.runInThisContext(readFileSync(new URL('../vendor/xlsx.mini.min.js', import.meta.url), 'utf8'));
const { XLSX } = globalThis;

const sample = [
  HEADERS,
  ['김하나', '회사', 'A사', '결혼', '', 100000, 100000, '', ''],
  ['이두리', '친구', '대학교', '결혼', '', 50000, '', '', ''],
  ['박세찬', '친구', '중학교', '장례', '조부모', '', 50000, '2025-03-02', ''],
];

test('한 줄에 두 금액이 있으면 두 건, 날짜와 메모는 똑같이', () => {
  const parsed = fromRows([HEADERS, ['김하나', '회사', 'A사', '결혼', '', 100000, 70000, 45718, '메모']]);
  assert.equal(parsed.people.length, 1);
  assert.deepEqual(parsed.records.map((r) => [r.direction, r.amount, r.date, r.memo]), [
    ['received', 100000, '2025-03-02', '메모'],
    ['given', 70000, '2025-03-02', '메모'],
  ]);
});

test('빈 줄은 건너뛰고, 금액이 없는 줄은 사람만 만든다', () => {
  const parsed = fromRows([
    HEADERS,
    ['', '', '', '', '', '', '', '', ''],
    ['최네모', '가족', '', '', '', '', '', '', ''],
    [],
  ]);
  assert.deepEqual(parsed.people, [{ name: '최네모', category: '가족', subcategory: '' }]);
  assert.equal(parsed.records.length, 0);
  assert.equal(parsed.errors.length, 0);
});

test('읽지 못한 줄은 줄 번호와 까닭을 남기고 통째로 뺀다', () => {
  const parsed = fromRows([
    HEADERS,
    ['', '친구', '', '결혼', '', 50000],
    ['정다섯', '', '', '결혼', '', 50000],
    ['정다섯', '친구', '', '', '', 50000],
    ['정다섯', '친구', '', '결혼', '', '오만'],
    ['정다섯', '친구', '', '결혼', '', 50000, '', '작년'],
    ['한여섯', '친구', '', '결혼', '', 50000],
  ]);
  assert.deepEqual(parsed.errors.map((e) => e.line), [2, 3, 4, 5, 6]);
  assert.match(parsed.errors[3].reason, /금액.*오만/);
  assert.deepEqual(parsed.people.map((p) => p.name), ['한여섯']);
  assert.equal(parsed.records.length, 1);
});

test('열 순서가 달라도, 모르는 열이 있어도 읽는다', () => {
  const parsed = fromRows([
    ['연번', '준 금액', '받은금액', '행사', '대분류', '이름'],
    [1, '', '30,000', '결혼', '친구', '한여섯'],
  ]);
  assert.equal(parsed.records[0].amount, 30000);
  assert.equal(parsed.records[0].direction, 'received');
  assert.equal(parsed.people[0].name, '한여섯');
});

test('지금까지 쓴 열 이름을 모두 읽는다', () => {
  for (const [received, given] of [
    ['받은 금액', '낸 금액'],
    ['수입 금액', '지출 금액'],
    ['받은 금액', '준 금액'],
  ]) {
    const parsed = fromRows([
      ['이름', '대분류', '행사', received, given],
      ['한여섯', '친구', '결혼', 30000, 20000],
    ]);
    assert.deepEqual(parsed.records.map((r) => [r.direction, r.amount]),
      [['received', 30000], ['given', 20000]], `${received}·${given}`);
  }
});

test('내보내는 열 이름은 받은 금액·낸 금액', () => {
  assert.deepEqual(HEADERS.slice(4, 7), ['누구', '받은 금액', '낸 금액']);
});

test('날짜 열은 괄호 설명이 있어도 없어도 읽는다', () => {
  assert.ok(HEADERS.includes('날짜(2025-03-02)'));
  for (const header of ['날짜(2025-03-02)', '날짜', '날짜 （예: 2025.3.2）']) {
    const parsed = fromRows([
      ['이름', '대분류', '행사', '수입 금액', '지출 금액', header],
      ['한여섯', '친구', '결혼', 30000, '', '2025-03-02'],
    ]);
    assert.equal(parsed.records[0].date, '2025-03-02', header);
  }
});

test('꼭 있어야 하는 열이 없으면 던진다', () => {
  assert.throws(() => fromRows([['이름', '축의']]), /대분류, 행사, 받은 금액, 낸 금액/);
  assert.throws(() => fromRows([]), /이름/);
});

test('내보낸 파일을 그대로 다시 가져오면 같은 자료가 된다', async () => {
  let n = 0;
  const first = createLedger(createMemoryStore(), { newId: () => `a${n++}` });
  await first.importData(fromRows([
    ...sample,
    ['최네모', '가족', '', '', '', '', '', '', ''],
    ['한여섯', '친구', '', '돌잔치', '자녀', '', 100000, '2024.1.5', '=1+1'],
  ]), 'replace');
  const rows = toRows(first.state.people, first.state.records);

  const { rows: read, date1904 } = readWorkbook(XLSX, new Uint8Array(writeWorkbook(XLSX, rows)));
  const parsed = fromRows(read, { date1904 });
  assert.equal(parsed.errors.length, 0);
  const second = createLedger(createMemoryStore(), { newId: () => `b${n++}` });
  await second.importData(parsed, 'replace');

  assert.deepEqual(toRows(second.state.people, second.state.records), rows);
  assert.equal(second.state.people.length, 5);
  assert.equal(second.state.records.length, 5);
});

test('내보낼 때는 기록 한 건이 한 줄이고 금액은 한쪽만', () => {
  const rows = toRows(
    [{ id: 'p', name: '김하나', category: '회사', subcategory: '' }],
    [
      { personId: 'p', event: '결혼', direction: 'received', amount: 1000, date: '', memo: '' },
      { personId: 'p', event: '장례', whose: '부모', direction: 'given', amount: 2000, date: '2025-03-02', memo: '' },
    ],
  );
  assert.deepEqual(rows.slice(1), [
    ['김하나', '회사', '', '장례', '부모', '', 2000, '2025-03-02', ''],
    ['김하나', '회사', '', '결혼', '', 1000, '', '', ''],
  ]);
});

test('첫 줄이 비어 있으면 머리줄이 없다고 알린다', () => {
  const sheet = XLSX.utils.aoa_to_sheet([[], HEADERS], {});
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 's');
  const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
  assert.throws(() => fromRows(readWorkbook(XLSX, new Uint8Array(bytes)).rows), /첫 줄/);
});

test('백업한 파일로 복원하면 같은 기록이 되고, 더하면 또 들어간다 (여러 줄 메모, 빈 날짜 포함)', async () => {
  let n = 0;
  const ledger = createLedger(createMemoryStore(), { newId: () => `id${n++}` });
  const person = { name: '김하나', category: '회사', subcategory: '' };
  const gift = { event: '결혼', direction: 'received', amount: 100000 };
  await ledger.saveRecord({ person, ...gift, date: '2025-03-02', memo: '첫 줄\n둘째 줄 & <기호>' });
  await ledger.saveRecord({ person, ...gift, date: '', memo: '' });
  await ledger.saveRecord({ person, ...gift, date: '', memo: '' });
  const bytes = writeWorkbook(XLSX, toRows(ledger.state.people, ledger.state.records));
  const { rows, date1904 } = readWorkbook(XLSX, new Uint8Array(bytes));
  const parsed = fromRows(rows, { date1904 });
  assert.equal(parsed.records.length, 3);
  const contents = () => ledger.state.records.map((r) => `${r.date}|${r.memo}|${r.amount}`).sort();
  const before = contents();
  await ledger.importData(parsed, 'replace');
  assert.deepEqual(contents(), before);
  assert.deepEqual(await ledger.importData(parsed, 'append'), { people: 0, records: 3 });
});

test('누구 열이 없는 예전 파일도 읽고, 있으면 함께 읽는다', () => {
  const old = fromRows([['이름', '대분류', '행사', '받은 금액', '낸 금액'], ['한여섯', '친구', '장례', 30000, '']]);
  assert.equal(old.errors.length, 0);
  assert.equal(old.records[0].whose, '');
  const now = fromRows([['이름', '대분류', '행사', '누구', '받은 금액', '낸 금액'],
    ['한여섯', '친구', '장례', ' 부모 ', 30000, '']]);
  assert.equal(now.records[0].whose, '부모');
});
