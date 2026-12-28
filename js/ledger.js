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

    // parsed 는 excel.js 의 fromRows 결과. mode 는 'replace'(복원), 'append'(더하기).
    // 넣은 사람·기록 수를 돌려준다.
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
      const putRecords = parsed.records.map(({ personKey: key, ...record }) =>
        ({ id: newId(), personId: ids.get(key), ...record, ...added }));
      await commit({ clear: replace, putPeople, putRecords });
      return { people: putPeople.length, records: putRecords.length };
    },

    async markExported(time) {
      await commit({ meta: { lastExportedAt: time } });
    },
  };
}
