const checks = [
  'singleTopSelector', 'nativeEscapeAndFocus', 'nativeOutsideDismiss', 'railUsesSameSelector',
  'anchoredCompactBounds', 'noProjectRequired', 'emptyCanvasAction', 'selectingFromWelcome',
  'stableShellAndTerminalNodes', 'liveOutputWhileHidden', 'independentCamerasAndGeometry',
  'folderRegistrationAndReuse', 'persistedActiveAndNewPtysOnRestart', 'selectiveCloseConfirmed',
  'physicalFilesPreserved', 'darkLightTokens',
];

exports.validReport = text => {
  try {
    const report = JSON.parse(text);
    return checks.every(key => report?.[key] === true);
  } catch {
    return false;
  }
};
