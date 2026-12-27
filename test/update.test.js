import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBusy, watchUpdates } from '../js/update.js';

function setup({ installed = true } = {}) {
  const seen = { reloads: 0, updates: 0, busy: false };
  const serviceWorker = Object.assign(new EventTarget(), {
    controller: installed ? {} : null,
    register: async () => ({ update: async () => { seen.updates += 1; } }),
  });
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const apply = watchUpdates({
    serviceWorker, document, reload: () => { seen.reloads += 1; }, busy: () => seen.busy,
  });
  return {
    seen,
    apply,
    takeOver: () => serviceWorker.dispatchEvent(new Event('controllerchange')),
    show: async (state = 'visible') => {
      document.visibilityState = state;
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((done) => setImmediate(done));
    },
  };
}

test('새 판: 자리를 잡으면 한 번만 새로 고친다', async () => {
  const app = setup();
  app.apply();
  assert.equal(app.seen.reloads, 0);
  app.takeOver();
  app.takeOver();
  app.apply();
  await app.show();
  assert.equal(app.seen.reloads, 1);
});

test('새 판: 처음 설치는 새로 고치지 않고, 그다음 판부터 고친다', async () => {
  const app = setup({ installed: false });
  app.takeOver();
  app.apply();
  await app.show();
  assert.equal(app.seen.reloads, 0);
  app.takeOver();
  assert.equal(app.seen.reloads, 1);
});

test('새 판: 입력 중이면 미뤘다가 끝난 뒤에 고친다', async () => {
  const app = setup();
  app.seen.busy = true;
  app.takeOver();
  app.apply();
  await app.show();
  assert.equal(app.seen.reloads, 0);
  app.seen.busy = false;
  app.apply();
  assert.equal(app.seen.reloads, 1);
});

test('새 판: 앱이 앞으로 나올 때만 새 판을 물어본다', async () => {
  const app = setup();
  await app.show('hidden');
  assert.equal(app.seen.updates, 0);
  await app.show();
  assert.equal(app.seen.updates, 1);
});

test('새 판: 미뤄야 하는 화면', () => {
  for (const hash of ['#/record/new', '#/record/new?person=a', '#/record/a', '#/data', '#/person/a/edit']) {
    assert.equal(isBusy(hash, null), true, hash);
  }
  for (const hash of ['', '#/', '#/totals', '#/person/a']) {
    assert.equal(isBusy(hash, { tagName: 'BODY' }), false, hash);
  }
  assert.equal(isBusy('#/', { tagName: 'INPUT' }), true);
});
