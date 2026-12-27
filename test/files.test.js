import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const listed = [...readFileSync(new URL('sw.js', root), 'utf8')
  .match(/const FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('앱 파일은 모두 오프라인 목록(sw.js)에 있다', () => {
  const scripts = readdirSync(new URL('js/', root), { recursive: true })
    .filter((name) => name.endsWith('.js'))
    .map((name) => `js/${name}`);
  const needed = [...scripts, 'index.html', 'check.html', 'check.js', 'style.css',
    'manifest.webmanifest', 'vendor/xlsx.mini.min.js'];
  assert.deepEqual(needed.filter((file) => !listed.includes(file)), []);
});

test('오프라인 목록의 파일은 모두 있다', () => {
  // 하나라도 없으면 서비스 워커 설치가 통째로 실패한다.
  assert.deepEqual(listed.filter((file) => file !== './' && !existsSync(new URL(file, root))), []);
});
