// 자료 규칙. 화면도 저장소도 모르는 순수 함수만 둔다.

export const RECEIVED = 'received';
export const GIVEN = 'given';

export const clean = (value) => String(value ?? '').normalize('NFC').trim();

// 이름·대분류·소분류가 모두 같으면 같은 사람이다.
export const personKey = ({ name, category, subcategory }) =>
  JSON.stringify([clean(name), clean(category), clean(subcategory)]);

export const compareKorean = (a, b) => a.localeCompare(b, 'ko');

export const comparePeople = (a, b) =>
  compareKorean(a.name, b.name)
  || compareKorean(a.category, b.category)
  || compareKorean(a.subcategory, b.subcategory);

// 최근 날짜가 위, 날짜 없는 기록은 아래
export const compareRecords = (a, b) =>
  b.date.localeCompare(a.date) || compareKorean(a.event, b.event);

// 원 단위 정수. 비었거나 0 이면 null, 읽지 못하면 던진다.
export function parseAmount(value) {
  const text = typeof value === 'number' ? String(value) : clean(value).replace(/[₩￦,\s]/g, '');
  if (text === '') return null;
  const amount = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(amount)) {
    throw new Error(`금액을 읽지 못함: ${value}`);
  }
  return amount || null;
}

const DAY = 86400000;
const isoDay = (time) => new Date(time).toISOString().slice(0, 10);

// 'YYYY-MM-DD' 를 돌려준다. 비었으면 ''. 숫자는 엑셀의 날짜 값으로 읽는다.
export function parseDate(value, { date1904 = false } = {}) {
  const fail = () => new Error(`날짜를 읽지 못함: ${value}`);
  if (typeof value === 'number') {
    const serial = Math.floor(value) + (date1904 ? 1462 : 0);
    // 1970~2100년 밖이면 날짜가 아니라 연도 같은 다른 숫자로 본다.
    if (!(serial >= 25569 && serial <= 73415)) throw fail();
    return isoDay(Date.UTC(1899, 11, 30) + serial * DAY);
  }
  const text = clean(value);
  if (text === '') return '';
  const match = /^(\d{4})\s*[-.]\s*(\d{1,2})\s*[-.]\s*(\d{1,2})\s*\.?$/.exec(text);
  if (!match) throw fail();
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw fail();
  }
  return isoDay(date);
}

export function totals(records) {
  const sum = { received: 0, given: 0 };
  for (const record of records) sum[record.direction] += record.amount;
  return sum;
}

export function groupByPerson(records) {
  const groups = new Map();
  for (const record of records) {
    if (!groups.has(record.personId)) groups.set(record.personId, []);
    groups.get(record.personId).push(record);
  }
  return groups;
}

// 사람 목록. 걸러 보기는 겹쳐 쓰고, 합계와 '받기만 한 사람'/'낸 적 있는 사람' 판정은 걸러진 기록만으로 한다.
export function summarize(people, records, filter = {}) {
  const { category = '', subcategory = '', event = '', status = '' } = filter;
  const query = clean(filter.query).toLowerCase();
  const groups = groupByPerson(records);
  const result = { rows: [], received: 0, given: 0, byEvent: [] };
  const counted = []; // 합계에 들어간 기록

  for (const person of people) {
    if (query && !person.name.toLowerCase().includes(query)) continue;
    if (category && person.category !== category) continue;
    if (subcategory && person.subcategory !== subcategory) continue;

    let own = groups.get(person.id) ?? [];
    if (event) {
      own = own.filter((record) => record.event === event);
      if (own.length === 0) continue;
    }
    const { received, given } = totals(own);
    if (status === 'given' && given === 0) continue;
    if (status === 'notGiven' && !(received > 0 && given === 0)) continue;

    result.rows.push({ person, received, given });
    counted.push(...own);
    result.received += received;
    result.given += given;
  }
  result.rows.sort((a, b) => comparePeople(a.person, b.person));
  result.byEvent = usedValues(counted, 'event').map((name) =>
    ({ event: name, ...totals(counted.filter((record) => record.event === name)) }));
  return result;
}

// 갚을 돈: 사람마다 (받은 돈 - 낸 돈)이 남는 것만 더한다. 전체에서 빼면 내가 더 낸 사람이
// 남의 몫을 깎아 버린다. rows 는 summarize 의 결과다.
export const repayment = (rows) => ({
  amount: rows.reduce((sum, { received, given }) => sum + Math.max(0, received - given), 0),
  receivedOnly: rows.filter(({ received, given }) => received > 0 && given === 0).length,
});

// 마지막으로 내보낸 뒤에 더한 기록 수. 내보낸 적이 없으면 전부다. 고친 것은 세지 않는다.
export const unsavedCount = (records, lastExportedAt) => (lastExportedAt
  ? records.filter((record) => record.createdAt > lastExportedAt).length
  : records.length);

// 이미 쓴 값 (고르기 목록용)
export const usedValues = (items, field) =>
  [...new Set(items.map((item) => item[field]).filter(Boolean))].sort(compareKorean);
