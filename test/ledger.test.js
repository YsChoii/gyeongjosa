// 이름과 금액은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLedger, DuplicatePersonError } from '../js/ledger.js';
import { createMemoryStore } from '../js/store.js';
import { personKey } from '../js/model.js';
import { fromRows, HEADERS } from '../js/excel.js';

const hana = { name: '김하나', category: '회사', subcategory: 'A사' };
const gift = { event: '결혼', direction: 'received', amount: 100000, date: '', memo: '' };

const makeLedger = (store = createMemoryStore(), now) => {
  let n = 0;
  return createLedger(store, { newId: () => `id${n++}`, ...(now && { now }) });
};

test('새 사람과 기록을 함께 저장하고, 다시 열어도 남는다', async () => {
  const store = createMemoryStore();
  await makeLedger(store).saveRecord({ person: hana, ...gift });
  const reopened = makeLedger(store);
  await reopened.load();
  assert.equal(reopened.state.people.length, 1);
  assert.equal(reopened.state.records.length, 1);
});

test('같은 사람을 새로 적으면 있는 사람에게 붙인다', async () => {
  const ledger = makeLedger();
  const first = await ledger.saveRecord({ person: hana, ...gift });
  const second = await ledger.saveRecord({ person: { ...hana, name: ' 김하나 ' }, ...gift });
  assert.equal(second.personId, first.personId);
  assert.equal(ledger.state.people.length, 1);
  assert.equal(ledger.recordsOf(first.personId).length, 2);
});

test('빠진 칸이 있으면 아무것도 저장하지 않는다', async () => {
  const ledger = makeLedger();
  const cases = [
    { person: { ...hana, name: '' }, ...gift },
    { person: { ...hana, category: ' ' }, ...gift },
    { person: hana, ...gift, event: '' },
    { person: hana, ...gift, direction: undefined },
    { person: hana, ...gift, amount: null },
    { person: hana, ...gift, date: '2025-13-01' },
  ];
  for (const input of cases) await assert.rejects(ledger.saveRecord(input));
  await ledger.load();
  assert.deepEqual(ledger.state.people, []);
});

test('기록 고치기와 지우기', async () => {
  const ledger = makeLedger();
  const { personId, recordId } = await ledger.saveRecord({ person: hana, ...gift });
  await ledger.saveRecord({ id: recordId, personId, ...gift, amount: 50000 });
  assert.equal(ledger.state.records.length, 1);
  assert.equal(ledger.getRecord(recordId).amount, 50000);
  await ledger.deleteRecord(recordId);
  assert.equal(ledger.state.records.length, 0);
  assert.equal(ledger.state.people.length, 1);
});

test('이름·분류를 고쳐 다른 사람과 같아지면 막는다', async () => {
  const ledger = makeLedger();
  const first = await ledger.saveRecord({ person: hana, ...gift });
  const second = await ledger.saveRecord({ person: { ...hana, name: '이두리' }, ...gift });
  await assert.rejects(ledger.updatePerson(second.personId, hana), DuplicatePersonError);
  await ledger.updatePerson(first.personId, hana); // 자기 자신은 괜찮다
  await ledger.updatePerson(second.personId, { ...hana, subcategory: 'B사', name: '김하나' });
  assert.equal(ledger.getPerson(second.personId).subcategory, 'B사');
});

test('사람을 지우면 그 사람의 기록만 같이 지운다', async () => {
  const ledger = makeLedger();
  const first = await ledger.saveRecord({ person: hana, ...gift });
  await ledger.saveRecord({ person: { ...hana, name: '이두리' }, ...gift });
  await ledger.deletePerson(first.personId);
  assert.deepEqual(ledger.state.people.map((p) => p.name), ['이두리']);
  assert.equal(ledger.state.records.length, 1);
});

test('가져오기: 그대로 더하기와 복원', async () => {
  const ledger = makeLedger();
  await ledger.saveRecord({ person: hana, ...gift });
  const parsed = fromRows([
    HEADERS,
    ['김하나', '회사', 'A사', '장례', '', '', 50000],
    ['이두리', '친구', '', '결혼', '', 30000],
  ]);
  assert.equal(ledger.countExisting(parsed.people), 1);

  await ledger.importData(parsed, 'append');
  assert.equal(ledger.state.people.length, 2);
  assert.equal(ledger.state.records.length, 3);

  await ledger.markExported('2026-12-27T00:00:00.000Z');
  await ledger.importData(parsed, 'replace');
  assert.equal(ledger.state.people.length, 2);
  assert.equal(ledger.state.records.length, 2);
  assert.equal(ledger.state.meta.lastExportedAt, '2026-12-27T00:00:00.000Z');
});

test('더한 때는 새로 넣을 때와 덧붙일 때만 남고, 고쳐도 그대로다', async () => {
  let time = '2026-12-27T00:00:00.000Z';
  const ledger = makeLedger(createMemoryStore(), () => time);
  const { personId, recordId } = await ledger.saveRecord({ person: hana, ...gift });
  time = '2026-12-28T00:00:00.000Z';
  await ledger.saveRecord({ id: recordId, personId, ...gift, amount: 50000 });
  assert.equal(ledger.getRecord(recordId).createdAt, '2026-12-27T00:00:00.000Z');

  const parsed = fromRows([HEADERS, ['이두리', '친구', '', '결혼', '', 30000]]);
  await ledger.importData(parsed, 'append');
  assert.equal(ledger.state.records.filter((r) => r.createdAt === time).length, 1);
  await ledger.importData(parsed, 'replace');
  assert.equal(ledger.state.records.filter((r) => r.createdAt).length, 0);
});

// 합치기
const row = (who, fields) => ({ personKey: personKey(who), ...gift, ...fields });
const file = (...records) => ({ people: [hana], records, errors: [] });

test('합치기: 전부 같은 파일은 몇 번을 합쳐도 늘지 않는다', async () => {
  const ledger = makeLedger();
  const parsed = file(row(hana), row(hana, { event: '장례', direction: 'given', date: '2024-05-08' }));
  await ledger.importData(parsed, 'replace');
  for (let i = 0; i < 2; i += 1) {
    assert.equal(ledger.countMissing(parsed.records), 0);
    assert.deepEqual(await ledger.importData(parsed, 'merge'), { people: 0, records: 0 });
  }
  assert.equal(ledger.state.records.length, 2);
  assert.equal(ledger.state.people.length, 1);
});

test('합치기: 앱에 없는 기록만 더하고, 새 사람은 만든다', async () => {
  const ledger = makeLedger(createMemoryStore(), () => '2026-12-27T00:00:00.000Z');
  await ledger.saveRecord({ person: hana, ...gift });
  const duri = { name: '이두리', category: '친구', subcategory: '' };
  const parsed = { people: [hana, duri], records: [row(hana), row(duri, { amount: 50000 })], errors: [] };
  assert.equal(ledger.countMissing(parsed.records), 1);
  assert.deepEqual(await ledger.importData(parsed, 'merge'), { people: 1, records: 1 });
  assert.equal(ledger.state.records.length, 2);
  assert.ok(ledger.state.records.every((record) => record.createdAt));
});

test('합치기: 똑같은 기록은 개수까지 센다', async () => {
  const ledger = makeLedger();
  await ledger.saveRecord({ person: hana, ...gift });
  const parsed = file(row(hana), row(hana));
  assert.equal((await ledger.importData(parsed, 'merge')).records, 1);
  assert.equal((await ledger.importData(parsed, 'merge')).records, 0);
  assert.equal(ledger.state.records.length, 2);
});

test('합치기: 메모·날짜·금액·방향·분류가 다르면 다른 기록이다', async () => {
  const ledger = makeLedger();
  await ledger.saveRecord({ person: hana, ...gift });
  const other = { ...hana, subcategory: 'B사' };
  const records = [
    row(hana, { memo: '두 번째' }), row(hana, { date: '2024-05-08' }),
    row(hana, { amount: 50000 }), row(hana, { direction: 'given' }), row(other),
  ];
  assert.equal(ledger.countMissing(records), records.length);
});

test('누구: 저장하고, 다르면 다른 기록이며, 칸이 없던 기록은 빈 값과 같다', async () => {
  let n = 0;
  const store = createMemoryStore();
  // '누구'가 생기기 전에 저장한 모양: whose 칸이 아예 없다
  await store.write({
    putPeople: [{ id: 'p', name: '김하나', category: '회사', subcategory: '' }],
    putRecords: [{ id: 'r', personId: 'p', event: '장례', direction: 'received', amount: 30000, date: '', memo: '' }],
  });
  const ledger = createLedger(store, { newId: () => `n${n++}` });
  await ledger.load();
  const who = personKey(ledger.state.people[0]);
  const funeral = { personKey: who, event: '장례', direction: 'received', amount: 30000, date: '', memo: '' };

  assert.equal(ledger.countMissing([{ ...funeral, whose: '' }]), 0);
  assert.equal(ledger.countMissing([{ ...funeral, whose: '조부모' }]), 1);

  await ledger.saveRecord({ personId: 'p', event: '장례', whose: ' 부모 ', direction: 'received', amount: 30000 });
  assert.deepEqual(ledger.state.records.map((r) => r.whose ?? '').sort(), ['', '부모']);
  assert.equal(ledger.countMissing([{ ...funeral, whose: '' }, { ...funeral, whose: '부모' }]), 0);
});
