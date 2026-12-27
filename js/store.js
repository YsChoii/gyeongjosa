// 저장하는 부분. 다른 곳에 저장하려면 read() 와 write() 를 가진 것으로 갈아 끼운다.
//
// read()  -> { people, records, meta }
// write({ clear, putPeople, putRecords, deletePeople, deleteRecords, meta })
//   한 번의 write 는 모두 반영되거나 모두 안 된다. clear 는 사람과 기록을 먼저 비운다.

export function createMemoryStore() {
  const people = new Map();
  const records = new Map();
  const meta = {};
  return {
    async read() {
      return structuredClone({ people: [...people.values()], records: [...records.values()], meta });
    },
    async write(changes) {
      const copy = structuredClone(changes);
      if (copy.clear) {
        people.clear();
        records.clear();
      }
      for (const person of copy.putPeople ?? []) people.set(person.id, person);
      for (const record of copy.putRecords ?? []) records.set(record.id, record);
      for (const id of copy.deletePeople ?? []) people.delete(id);
      for (const id of copy.deleteRecords ?? []) records.delete(id);
      Object.assign(meta, copy.meta);
    },
  };
}

export function createIndexedDBStore(name = 'gyeongjosa') {
  const open = () => new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      database.createObjectStore('people', { keyPath: 'id' });
      database.createObjectStore('records', { keyPath: 'id' });
      database.createObjectStore('meta');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  // 작업마다 열고 닫는다. 아이폰은 뒤로 간 앱의 연결을 끊는 일이 있다.
  const transact = async (mode, work) => {
    const database = await open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(['people', 'records', 'meta'], mode);
        const result = work(transaction);
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  };

  return {
    async read() {
      const requests = await transact('readonly', (transaction) => ({
        people: transaction.objectStore('people').getAll(),
        records: transaction.objectStore('records').getAll(),
        metaKeys: transaction.objectStore('meta').getAllKeys(),
        metaValues: transaction.objectStore('meta').getAll(),
      }));
      return {
        people: requests.people.result,
        records: requests.records.result,
        meta: Object.fromEntries(
          requests.metaKeys.result.map((key, i) => [key, requests.metaValues.result[i]]),
        ),
      };
    },
    async write(changes) {
      await transact('readwrite', (transaction) => {
        const people = transaction.objectStore('people');
        const records = transaction.objectStore('records');
        if (changes.clear) {
          people.clear();
          records.clear();
        }
        for (const person of changes.putPeople ?? []) people.put(person);
        for (const record of changes.putRecords ?? []) records.put(record);
        for (const id of changes.deletePeople ?? []) people.delete(id);
        for (const id of changes.deleteRecords ?? []) records.delete(id);
        for (const [key, value] of Object.entries(changes.meta ?? {})) {
          transaction.objectStore('meta').put(value, key);
        }
      });
    },
  };
}
