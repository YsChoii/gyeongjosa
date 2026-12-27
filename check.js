// SPEC.md 7번을 아이폰에서 확인하는 시험 화면. 앱 화면을 만들 때 걷어 낸다.
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  const show = (id, text) => { $(id).textContent = text; };
  const describe = (error) => `${error.name}: ${error.message}`;

  const formatTime = (iso) => {
    const date = new Date(iso);
    const days = Math.floor((Date.now() - date.getTime()) / 86400000);
    const ago = days >= 1 ? ` (${days}일 전)` : '';
    return date.toLocaleString('ko-KR') + ago;
  };

  // --- 여는 방식, 오프라인 ---

  const standalone = navigator.standalone === true
    || matchMedia('(display-mode: standalone)').matches;
  show('mode', standalone ? '홈 화면 앱' : '브라우저 (홈 화면 앱 아님)');

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then(() => show('offline', '됨 (비행기 모드에서도 열림)'))
      .catch((error) => show('offline', `실패 - ${describe(error)}`));
  } else {
    show('offline', '이 브라우저는 지원하지 않음');
  }

  // --- 가. 저장 ---

  const openDatabase = () => new Promise((resolve, reject) => {
    const request = indexedDB.open('gyeongjosa-check', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('values');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  // 한 트랜잭션 안에서 읽고 고쳐 쓴다. change 가 undefined 를 돌려주면 쓰지 않는다.
  const update = async (change) => {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction('values', 'readwrite');
        const store = transaction.objectStore('values');
        const request = store.get('record');
        let record;
        request.onsuccess = () => {
          record = request.result;
          const next = change(record);
          if (next !== undefined) {
            record = next;
            store.put(next, 'record');
          }
        };
        transaction.oncomplete = () => resolve(record);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  };

  const showRecord = (record) => {
    show('first-saved', record?.firstSavedAt ? formatTime(record.firstSavedAt) : '저장한 적 없음');
    show('last-saved', record?.lastSavedAt ? formatTime(record.lastSavedAt) : '저장한 적 없음');
  };

  const load = async () => {
    let previousOpen;
    const record = await update((old) => {
      previousOpen = old?.lastOpenedAt;
      return { ...old, lastOpenedAt: new Date().toISOString() };
    });
    showRecord(record);
    show('last-opened', previousOpen ? formatTime(previousOpen) : '기록 없음');
  };

  $('save').addEventListener('click', async () => {
    const now = new Date().toISOString();
    try {
      // 처음 저장한 시각은 덮어쓰지 않는다. 며칠 남아 있었는지 재는 기준이다.
      await update((old) => ({ ...old, firstSavedAt: old?.firstSavedAt ?? now, lastSavedAt: now }));
      const record = await update(() => undefined); // 새 연결로 다시 읽어 확인
      showRecord(record);
      show('save-result', record.lastSavedAt === now
        ? '저장하고 다시 읽었음'
        : '다시 읽은 값이 다름');
    } catch (error) {
      show('save-result', `저장 실패 - ${describe(error)}`);
    }
  });

  load().catch((error) => {
    show('first-saved', '읽기 실패');
    show('last-saved', '읽기 실패');
    show('last-opened', describe(error));
  });

  // --- 나. 엑셀 만들기 ---

  const today = () => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  };

  // 이름과 금액은 모두 지어낸 것이다.
  const makeSampleFile = () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['이름', '대분류', '소분류', '행사', '받은 금액', '준 금액', '날짜', '메모'],
      ['김하나', '회사', 'A사', '결혼', 100000, 100000, '', ''],
      ['이두리', '친구', '대학교', '결혼', 50000, '', '', ''],
      ['박세찬', '친구', '중학교', '장례', '', 50000, '2025-03-02', ''],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, '장부');
    const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
    return new File([bytes], `경조사장부_시험_${today()}.xlsx`, { type: XLSX_TYPE });
  };

  $('download').addEventListener('click', () => {
    try {
      const file = makeSampleFile();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = file.name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      show('export-result', `내려받기를 시작함: ${file.name}\n파일 앱에서 보이는지 확인`);
    } catch (error) {
      show('export-result', `내려받기 실패 - ${describe(error)}`);
    }
  });

  // 공유 시트는 누른 직후에만 열 수 있으므로 share 앞에서 await 하지 않는다.
  $('share').addEventListener('click', () => {
    try {
      const file = makeSampleFile();
      if (!navigator.canShare?.({ files: [file] })) {
        show('export-result', '이 브라우저는 .xlsx 파일 공유를 지원하지 않음');
        return;
      }
      navigator.share({ files: [file] })
        .then(() => show('export-result', '공유 시트로 넘김'))
        .catch((error) => show('export-result', error.name === 'AbortError'
          ? '공유 시트를 닫음 (시트는 열렸음)'
          : `공유 실패 - ${describe(error)}`));
    } catch (error) {
      show('export-result', `공유 실패 - ${describe(error)}`);
    }
  });

  // --- 다. 엑셀 읽기 ---

  $('file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const book = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], {
        header: 1,
        blankrows: false,
      });
      show('read-result', `읽었음: 머리줄 빼고 ${Math.max(rows.length - 1, 0)}줄\n머리줄: ${(rows[0] ?? []).join(', ')}`);
    } catch (error) {
      show('read-result', `읽기 실패 - ${describe(error)}`);
    }
    event.target.value = ''; // 같은 파일을 다시 고를 수 있게
  });

  // --- 라. persist ---

  (async () => {
    if (!navigator.storage?.persist) {
      show('persist', '이 브라우저는 지원하지 않음');
      return;
    }
    const granted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    show('persist', granted ? '받아들여짐' : '받아들여지지 않음');
  })().catch((error) => show('persist', `실패 - ${describe(error)}`));
})();
