// 새 판을 올리면 열려 있는 앱도 스스로 바뀐다. 새 서비스 워커가 자리를 잡으면 화면을 새로 고친다.

// 지금 새로 고치면 하던 것이 날아가는가: 기록 입력·고치기, 사람 고치기,
// 백업·복원(파일 미리 보기), 그리고 어디서든 칸에 커서가 있을 때.
export function isBusy(hash, focused) {
  const [first, , third] = hash.replace(/^#\/?/, '').split('?')[0].split('/');
  return first === 'record' || first === 'data' || third === 'edit'
    || /^(INPUT|TEXTAREA|SELECT)$/.test(focused?.tagName ?? '');
}

// 돌려주는 함수는 화면이 바뀔 때마다 부른다. 미뤄 둔 새로 고침을 그때 한다.
export function watchUpdates({ serviceWorker, document, reload, busy }) {
  let controlled = Boolean(serviceWorker.controller);
  let stale = false;
  let reloaded = false;
  const apply = () => {
    if (!stale || reloaded || busy()) return;
    reloaded = true;
    reload();
  };
  serviceWorker.addEventListener('controllerchange', () => {
    // 처음 설치할 때도 이 일이 일어난다. 그때는 화면이 이미 새 것이다.
    if (controlled) stale = true;
    controlled = true;
    apply();
  });
  const registered = serviceWorker.register('sw.js');
  registered.catch(() => {});
  // 홈 화면 앱은 뒤에 있다 나올 때 페이지를 새로 열지 않아, 직접 새 판을 물어본다.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    apply();
    registered.then((registration) => registration.update()).catch(() => {}); // 오프라인이면 다음에
  });
  return apply;
}
