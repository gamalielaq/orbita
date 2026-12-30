import assert from 'node:assert/strict';
import test from 'node:test';
import { terminalDirectoryName } from '../src/renderer/app/features/terminal/terminal-name.js';

test('el nombre visible usa la última carpeta y conserva la unidad en la raíz', () => {
  assert.equal(terminalDirectoryName('C:\\'), 'C:\\');
  assert.equal(terminalDirectoryName('D:/'), 'D:\\');
  assert.equal(terminalDirectoryName('C:\\repo\\packages\\'), 'packages');
  assert.equal(terminalDirectoryName('D:/otro/packages'), 'packages');
});
