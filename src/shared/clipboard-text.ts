export const MAX_CLIPBOARD_TEXT = 64 * 1024;
export const hasUnsafePasteControls = (text: string): boolean => /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u2028\u2029]/.test(text);
export const normalizePasteNewlines = (text: string): string => text.replace(/\r\n?/g, '\n');
