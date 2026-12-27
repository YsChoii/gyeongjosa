// 가져오기 · 내보내기 · 빈 양식

import { HEADERS, toRows, fromRows, readWorkbook, writeWorkbook } from '../excel.js';
import { h, localDay, showDay, topBar } from '../dom.js';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const makeFile = (rows, name) =>
  new File([writeWorkbook(globalThis.XLSX, rows)], name, { type: XLSX_TYPE });

// 아이폰은 공유 창('파일에 저장'), PC 는 내려받기. 공유 창을 그냥 닫으면 false.
// 공유 창은 누른 직후에만 열리므로 share 앞에서 await 하지 않는다.
async function deliver(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error.name === 'AbortError') return false;
      throw error;
    }
  }
  const link = h('a', { href: URL.createObjectURL(file), download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return true;
}

export function dataScreen({ ledger }) {
  const lastExported = h('p', { class: 'sub' });
  const exportMessage = h('p', { role: 'status' });
  const showLastExported = () => {
    const time = ledger.state.meta.lastExportedAt;
    lastExported.textContent = time
      ? `마지막으로 내보낸 날: ${showDay(localDay(new Date(time)))}`
      : '아직 내보낸 적이 없습니다.';
  };
  showLastExported();

  const send = async (rows, name) => {
    exportMessage.textContent = '';
    try {
      return await deliver(makeFile(rows, name));
    } catch (error) {
      exportMessage.textContent = `파일을 만들지 못했습니다. ${error.message}`;
      return false;
    }
  };

  const exportButton = h('button', {
    type: 'button', class: 'button',
    disabled: ledger.state.people.length === 0,
    onclick: async () => {
      const { people, records } = ledger.state;
      if (await send(toRows(people, records), `경조사장부_${localDay()}.xlsx`)) {
        await ledger.markExported(new Date().toISOString());
        showLastExported();
      }
    },
  }, '엑셀 내보내기');

  const preview = h('div', { role: 'status' });
  const file = h('input', { type: 'file', accept: `.xlsx,${XLSX_TYPE}` });

  const showPreview = (parsed, fileName) => {
    const { people, records } = ledger.state;
    const hasData = people.length > 0;
    const existing = ledger.countExisting(parsed.people);
    let mode = hasData ? '' : 'append';

    const error = h('p', { class: 'error', role: 'alert' });
    const confirmButton = h('button', {
      type: 'button', class: 'button',
      disabled: !mode || parsed.people.length === 0,
      onclick: async () => {
        if (mode === 'replace'
          && !confirm(`지금 있는 사람 ${people.length}명, 기록 ${records.length}건을 지우고 가져올까요? 되돌릴 수 없습니다.`)) return;
        confirmButton.disabled = true;
        try {
          await ledger.importData(parsed, mode);
          exportButton.disabled = false;
          preview.replaceChildren(h('p', null,
            `가져왔습니다. 사람 ${parsed.people.length}명, 기록 ${parsed.records.length}건`),
          h('a', { class: 'button', href: '#/' }, '목록 보기'));
        } catch (failure) {
          error.textContent = `가져오지 못했습니다. ${failure.message}`;
          confirmButton.disabled = false;
        }
      },
    }, '가져오기');

    const choice = (value, text, detail) => h('label', { class: 'choice' },
      h('input', {
        type: 'radio', name: 'mode', value,
        onchange: () => {
          mode = value;
          confirmButton.disabled = parsed.people.length === 0;
        },
      }),
      h('span', null, h('strong', null, text), h('span', { class: 'sub' }, detail)));

    preview.replaceChildren(
      h('p', { class: 'sub' }, fileName),
      h('p', null, h('strong', null, `사람 ${parsed.people.length}명, 기록 ${parsed.records.length}건`)),
      ...(existing ? [h('p', { class: 'warning' }, `이미 등록된 사람 ${existing}명이 들어 있습니다.`)] : []),
      ...(parsed.errors.length
        ? [h('p', { class: 'error' }, `읽지 못해 빼는 줄 ${parsed.errors.length}개`),
          h('ul', { class: 'errors' }, parsed.errors.map(({ line, reason }) =>
            h('li', null, `${line}번째 줄: ${reason}`)))]
        : []),
      ...(hasData
        ? [choice('append', '덧붙이기', '있는 자료에 더합니다. 같은 기록이 있어도 또 들어갑니다.'),
          choice('replace', '모두 지우고 가져오기', `지금 있는 사람 ${people.length}명, 기록 ${records.length}건을 지웁니다.`)]
        : []),
      error,
      confirmButton,
      h('button', { type: 'button', class: 'button secondary', onclick: () => preview.replaceChildren() }, '취소'),
    );
  };

  file.addEventListener('change', async () => {
    const picked = file.files[0];
    if (!picked) return;
    try {
      const { rows, date1904 } = readWorkbook(globalThis.XLSX, await picked.arrayBuffer());
      showPreview(fromRows(rows, { date1904 }), picked.name);
    } catch (error) {
      preview.replaceChildren(h('p', { class: 'error' }, `파일을 읽지 못했습니다. ${error.message}`));
    }
    file.value = ''; // 같은 파일을 다시 고를 수 있게
  });

  return [
    topBar(h('a', { href: '#/' }, '‹ 목록')),
    h('h1', null, '가져오기·내보내기'),
    h('section', { class: 'card' },
      h('h2', null, '내보내기 (백업)'),
      h('p', null, '아이폰에서는 뜨는 창에서 "파일에 저장"을 누르세요.'),
      lastExported,
      exportButton,
      exportMessage),
    h('section', { class: 'card' },
      h('h2', null, '가져오기'),
      h('p', null, '양식에 맞춘 .xlsx 파일을 고르면 먼저 미리 보여 줍니다.'),
      file,
      preview),
    h('section', { class: 'card' },
      h('h2', null, '빈 양식'),
      h('p', null, `첫 줄에 ${HEADERS.join(', ')} 열이 있는 파일입니다.`),
      h('button', {
        type: 'button', class: 'button secondary',
        onclick: () => send([HEADERS], '경조사장부_양식.xlsx'),
      }, '빈 양식 받기')),
  ];
}
