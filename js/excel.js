// 엑셀 줄 ↔ 기록 변환. SheetJS(XLSX)는 인자로 받는다.

import {
  RECEIVED, GIVEN, clean, personKey, comparePeople, compareRecords,
  groupByPerson, parseAmount, parseDate,
} from './model.js';

export const HEADERS = ['이름', '대분류', '소분류', '행사', '누구', '받은 금액', '낸 금액', '날짜(2025-03-02)', '메모'];
const REQUIRED = ['이름', '대분류', '행사', '받은 금액', '낸 금액'];
// 전에 쓰던 이름의 열도 읽는다.
const OLD_HEADERS = { '받은 금액': ['수입 금액'], '낸 금액': ['지출 금액', '준 금액'] };

// 머리줄을 포함한 줄 목록. 기록 한 건이 한 줄, 기록 없는 사람은 금액이 빈 한 줄.
export function toRows(people, records) {
  const groups = groupByPerson(records);
  const rows = [HEADERS];
  for (const person of [...people].sort(comparePeople)) {
    const who = [person.name, person.category, person.subcategory];
    const own = [...(groups.get(person.id) ?? [])].sort(compareRecords);
    if (own.length === 0) rows.push([...who, '', '', '', '', '', '']);
    for (const record of own) {
      rows.push([
        ...who,
        record.event,
        record.whose ?? '',
        record.direction === RECEIVED ? record.amount : '',
        record.direction === GIVEN ? record.amount : '',
        record.date,
        record.memo,
      ]);
    }
  }
  return rows;
}

// 머리줄의 괄호 속 설명과 빈칸은 빼고 견준다.
const headerName = (text) => clean(text).replace(/[(（][^)）]*[)）]/g, '').replace(/\s/g, '');

// rows[0] 이 머리줄. 읽지 못한 줄은 errors 에 줄 번호와 까닭을 남기고 통째로 건너뛴다.
export function fromRows(rows, options = {}) {
  const columns = (rows[0] ?? []).map(headerName);
  const indexOf = (header) => [header, ...(OLD_HEADERS[header] ?? [])]
    .map((name) => columns.indexOf(headerName(name)))
    .find((index) => index >= 0) ?? -1;
  const missing = REQUIRED.filter((header) => indexOf(header) < 0);
  if (missing.length > 0) {
    throw new Error(`첫 줄에 다음 열이 없음: ${missing.join(', ')}`);
  }

  const people = new Map();
  const records = [];
  const errors = [];

  rows.slice(1).forEach((row, offset) => {
    if (row.every((cell) => clean(cell) === '')) return;
    const line = offset + 2; // 엑셀에서 보이는 줄 번호
    const cell = (header) => row[indexOf(header)] ?? '';
    try {
      const person = {
        name: clean(cell('이름')),
        category: clean(cell('대분류')),
        subcategory: clean(cell('소분류')),
      };
      if (!person.name) throw new Error('이름이 비었음');
      if (!person.category) throw new Error('대분류가 비었음');

      const amounts = [
        [RECEIVED, parseAmount(cell('받은 금액'))],
        [GIVEN, parseAmount(cell('낸 금액'))],
      ].filter(([, amount]) => amount !== null);

      const key = personKey(person);
      if (amounts.length > 0) {
        const event = clean(cell('행사'));
        if (!event) throw new Error('행사가 비었음');
        const whose = clean(cell('누구')); // 없는 열이면 빈 값
        const date = parseDate(cell('날짜'), options);
        const memo = clean(cell('메모'));
        for (const [direction, amount] of amounts) {
          records.push({ personKey: key, event, whose, direction, amount, date, memo });
        }
      }
      people.set(key, person);
    } catch (error) {
      errors.push({ line, reason: error.message });
    }
  });

  return { people: [...people.values()], records, errors };
}

export function writeWorkbook(XLSX, rows) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [10, 10, 12, 8, 8, 12, 12, 18, 24].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, '장부');
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' });
}

// 첫 시트를 읽는다. 날짜 칸은 숫자 그대로 받아 parseDate 가 바꾼다 (시간대를 타지 않게).
export function readWorkbook(XLSX, bytes) {
  const book = XLSX.read(bytes, { type: 'array' });
  const sheet = book.Sheets[book.SheetNames[0]];
  let rows = [];
  if (sheet['!ref']) {
    const range = XLSX.utils.decode_range(sheet['!ref']);
    range.s = { r: 0, c: 0 }; // 줄 번호가 엑셀과 같도록
    rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1, raw: true, defval: '', blankrows: true, range,
    });
  }
  return { rows, date1904: Boolean(book.Workbook?.WBProps?.date1904) };
}
