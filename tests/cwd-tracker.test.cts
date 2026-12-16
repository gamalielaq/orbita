import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CwdTracker } from '../src/core/terminal/cwd-tracker.cjs';

test('cwd shell metadata survives every chunk boundary, Unicode, BEL and ST', () => {
  for (const end of ['\x07', '\x1b\\']) {
    const message = 'ordinary output\x1b]9;9;C:\\repos\\niño; (a)' + end + 'tail';
    for (let split = 0; split <= message.length; split++) {
      const tracker = new CwdTracker();
      const first = tracker.accept(message.slice(0, split));
      const second = tracker.accept(message.slice(split));
      assert.equal(second ?? first, 'C:\\repos\\niño; (a)');
    }
  }
});
test('cwd parser rejects remote, relative, control and oversized metadata, then recovers', () => {
  const tracker = new CwdTracker();
  for (const path of ['relative', '\\\\server\\share', 'C:\\bad\x00', 'C:\\' + 'a'.repeat(5000)]) {
    assert.equal(tracker.accept('\x1b]9;9;' + path + '\x07'), undefined);
  }
  assert.equal(tracker.accept('\x1b]9;9;' + 'a'.repeat(10000)), undefined);
  assert.equal(tracker.accept('\x1b]9;9;D:\\valid\x07'), 'D:\\valid');
});
