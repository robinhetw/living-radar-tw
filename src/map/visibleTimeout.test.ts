import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createVisibleTimeout, type VisibilitySource } from './visibleTimeout.ts';

function setup(t: TestContext, initial: DocumentVisibilityState) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = Object.assign(new EventTarget(), { visibilityState: initial });
  const onTimeout = t.mock.fn();
  const timeout = createVisibleTimeout(onTimeout, 100, page as unknown as VisibilitySource);
  return {
    timeout,
    tick: (ms: number) => t.mock.timers.tick(ms),
    count: () => onTimeout.mock.callCount(),
    show(state: DocumentVisibilityState) {
      page.visibilityState = state;
      page.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

test('可見時照常逾時，且只觸發一次', (t) => {
  const { timeout, tick, count, show } = setup(t, 'visible');
  timeout.restart();
  tick(99);
  assert.equal(count(), 0);
  tick(1);
  assert.equal(count(), 1);
  show('hidden');
  show('visible');
  tick(1000);
  assert.equal(count(), 1);
});

test('在背景開啟時不計時，顯示後才開始', (t) => {
  const { timeout, tick, count, show } = setup(t, 'hidden');
  timeout.restart();
  tick(10_000);
  assert.equal(count(), 0);
  show('visible');
  tick(99);
  assert.equal(count(), 0);
  tick(1);
  assert.equal(count(), 1);
});

test('途中切到背景會暫停，回來後重新計滿', (t) => {
  const { timeout, tick, count, show } = setup(t, 'visible');
  timeout.restart();
  tick(90);
  show('hidden');
  tick(10_000);
  show('visible');
  tick(99);
  assert.equal(count(), 0);
  tick(1);
  assert.equal(count(), 1);
});

test('stop 與 destroy 之後，切換分頁不會重新計時', (t) => {
  const { timeout, tick, count, show } = setup(t, 'visible');
  for (const end of [timeout.stop, timeout.destroy]) {
    timeout.restart();
    end();
    show('hidden');
    show('visible');
    tick(10_000);
    assert.equal(count(), 0);
  }
});
