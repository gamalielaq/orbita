const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validReport } = require('../scripts/workspace-report.cjs');

test('workspace reports reject truncated, partial and failed runs', () => {
  for (const text of ['', '{', 'null', '{}', '{"singleTopSelector":true}', '{"physicalFilesPreserved":false}']) {
    assert.equal(validReport(text), false);
  }
});

test('a complete workspace report passes only when every check succeeds', () => {
  const complete = {
    singleTopSelector: true, nativeEscapeAndFocus: true, nativeOutsideDismiss: true,
    railUsesSameSelector: true, anchoredCompactBounds: true, noProjectRequired: true,
    emptyCanvasAction: true, selectingFromWelcome: true, stableShellAndTerminalNodes: true,
    liveOutputWhileHidden: true, independentCamerasAndGeometry: true, folderRegistrationAndReuse: true,
    persistedActiveAndNewPtysOnRestart: true, selectiveCloseConfirmed: true,
    physicalFilesPreserved: true, darkLightTokens: true,
  };
  assert.equal(validReport(JSON.stringify(complete)), true);
  for (const key of Object.keys(complete)) {
    for (const invalid of [false, undefined, 'true']) {
      assert.equal(validReport(JSON.stringify({ ...complete, [key]: invalid })), false, key);
    }
  }
});
