// 장부에 할 수 있는 일. 저장소(store)는 밖에서 받는다.

import { RECEIVED, GIVEN, clean, personKey, parseDate } from './model.js';

export class DuplicatePersonError extends Error {
  constructor() {
    super('이미 등록된 사람입니다. 이름이나 분류를 다르게 해 주세요.');
    this.name = 'DuplicatePersonError';
  }
}

const personFields = (input) => {
  const person = {
    name: clean(input.name),
    category: clean(input.category),
    subcategory: clean(input.subcategory),
  };
  if (!person.name) throw new Error('이름을 적어 주세요.');
  if (!person.category) throw new Error('대분류를 적어 주세요.');
  return person;
};

const recordFields = (input) => {
  const record = {
    event: clean(input.event),
    whose: clean(input.whose), // 그 행사가 누구의 일인지. 비워도 된다
    direction: input.direction,
    amount: input.amount,
    date: parseDate(input.date ?? ''),
    memo: clean(input.memo),
  };
  if (!record.event) throw new Error('행사를 적어 주세요.');
  if (record.direction !== RECEIVED && record.direction !== GIVEN) {
    throw new Error('받은 돈인지 낸 돈인지 골라 주세요.');
  }
  if (!Number.isSafeInteger(record.amount) || record.amount <= 0) {
    throw new Error('금액을 적어 주세요.');
  }
  return record;
};

// 사람·행사·누구·받은 돈/낸 돈·금액·날짜·메모가 모두 같으면 같은 기록이다.
// '누구'가 생기기 전에 저장한 기록에는 그 칸이 없어 빈 값으로 본다.
const recordKey = (person, { event, whose = '', direction, amount, date, memo }) =>
  JSON.stringify([person, event, whose, direction, amount, date, memo]);

export function createLedger(store, {
  newId = () => crypto.randomUUID(),
  now = () => new Date().toISOString(),
} = {}) {
  let state = { people: [], records: [], meta: {} };

  const load = async () => {
    state = await store.read();
    return state;
  };
  const commit = async (changes) => {
    await store.write(changes);
    await load();
  };
  const findPerson = (fields) => {
    const key = personKey(fields);
    return state.people.find((person) => personKey(person) === key);
  };
  const getPerson = (id) => state.people.find((person) => person.id === id);

  // 가져올 기록 중 앱에 없는 것. 똑같은 기록은 개수까지 센다.
  const missingRecords = (records) => {
    const keys = new Map(state.people.map((person) => [person.id, personKey(person)]));
    const left = new Map();
    for (const record of state.records) {
      const key = recordKey(keys.get(record.personId), record);
      left.set(key, (left.get(key) ?? 0) + 1);
    }
    return records.filter((record) => {
      const key = recordKey(record.personKey, record);
      const count = left.get(key) ?? 0;
      if (count > 0) left.set(key, count - 1);
      return count === 0;
    });
  };

  return {
    get state() { return state; },
    load,
    findPerson,
    getPerson,
    getRecord: (id) => state.records.find((record) => record.id === id),
    recordsOf: (personId) => state.records.filter((record) => record.personId === personId),

    // personId 가 없으면 person 으로 찾고, 그래도 없으면 새로 만든다.
    async saveRecord({ id, personId, person, ...input }) {
      const fields = recordFields(input);
      let target = personId ? getPerson(personId) : findPerson(personFields(person));
      const isNew = !target;
      if (isNew) {
        if (personId) throw new Error('없는 사람입니다.');
        target = { id: newId(), ...personFields(person) };
      }
      // createdAt 은 백업 알림용. 고칠 때는 처음 값을 그대로 둔다.
      const createdAt = id ? state.records.find((r) => r.id === id)?.createdAt : now();
      const record = { id: id ?? newId(), personId: target.id, ...fields, ...(createdAt && { createdAt }) };
      await commit({ putPeople: isNew ? [target] : [], putRecords: [record] });
      return { personId: target.id, recordId: record.id };
    },

    async deleteRecord(id) {
      await commit({ deleteRecords: [id] });
    },

    async updatePerson(id, input) {
      const fields = personFields(input);
      const same = findPerson(fields);
      if (same && same.id !== id) throw new DuplicatePersonError();
      await commit({ putPeople: [{ id, ...fields }] });
    },

    async deletePerson(id) {
      await commit({
        deletePeople: [id],
        deleteRecords: state.records.filter((record) => record.personId === id).map((r) => r.id),
      });
    },

    // 가져올 사람 중 이미 등록된 사람 수
    countExisting(people) {
      return people.filter((person) => findPerson(person)).length;
    },

    // 합치면 새로 들어갈 기록 수
    countMissing: (records) => missingRecords(records).length,

    // parsed 는 excel.js 의 fromRows 결과. mode 는 'replace'(복원), 'merge'(합치기),
    // 'append'(그대로 더하기). 넣은 사람·기록 수를 돌려준다.
    async importData(parsed, mode) {
      const replace = mode === 'replace';
      const ids = new Map(replace ? [] : state.people.map((p) => [personKey(p), p.id]));
      const putPeople = [];
      for (const person of parsed.people) {
        const key = personKey(person);
        if (!ids.has(key)) {
          ids.set(key, newId());
          putPeople.push({ id: ids.get(key), ...person });
        }
      }
      // 더한 기록은 새 기록으로 센다. 전부 갈아 끼우면 그 파일이 곧 백업이라 세지 않는다.
      const added = replace ? {} : { createdAt: now() };
      const records = mode === 'merge' ? missingRecords(parsed.records) : parsed.records;
      const putRecords = records.map(({ personKey: key, ...record }) =>
        ({ id: newId(), personId: ids.get(key), ...record, ...added }));
      await commit({ clear: replace, putPeople, putRecords });
      return { people: putPeople.length, records: putRecords.length };
    },

    async markExported(time) {
      await commit({ meta: { lastExportedAt: time } });
    },
  };
}
