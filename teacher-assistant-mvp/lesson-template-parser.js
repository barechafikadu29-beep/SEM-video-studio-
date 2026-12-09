(function () {
'use strict';

const MAX_FILE_BYTES = 1024 * 1024;
const MIME_BY_EXTENSION = Object.freeze({
  '.txt': ['text/plain'],
  '.md': ['text/markdown', 'text/plain'],
  '.csv': ['text/csv', 'application/csv', 'text/plain'],
  '.tsv': ['text/tab-separated-values', 'text/plain'],
  '.json': ['application/json', 'text/json']
});
const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function fail(message) {
  const error = new Error(message);
  error.name = 'TemplateImportError';
  throw error;
}
function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  fail('The selected file could not be read as bytes.');
}
function decodeUtf8(input) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(asBytes(input)).replace(/^\uFEFF/, ''); }
  catch (error) {
    if (error && error.name === 'TemplateImportError') throw error;
    fail('The file is not valid UTF-8 text. Save it as UTF-8 and try again.');
  }
}
function extensionOf(fileName) {
  const name = String(fileName || '').trim().toLowerCase();
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot) : '';
}
function validateMime(extension, mimeType) {
  const mime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (!mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream') return;
  if (!MIME_BY_EXTENSION[extension].includes(mime)) {
    fail('The file type reported by the browser does not match its .' + extension.slice(1) + ' extension.');
  }
}
function textSections(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const sections = [];
  let current = null;
  for (const line of lines) {
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) {
      if (current) sections.push(current);
      current = { label: heading[1].trim(), value: '', sourceKey: heading[1].trim() };
    } else if (current) current.value += (current.value ? '\n' : '') + line;
  }
  if (current) sections.push(current);
  if (!sections.length) {
    const value = text.replace(/\r\n?/g, '\n');
    return value.trim() ? [{ label: 'Imported text', value, sourceKey: null }] : [];
  }
  return sections.map(section => ({ ...section, value: section.value.replace(/^\n+|\n+$/g, '') }))
    .filter(section => section.label && section.value.length);
}
function parseDelimited(text, delimiter) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 1; }
        else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell.length === 0) quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (quoted) fail('The delimited file has an unclosed quoted field.');
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  while (rows.length && rows[rows.length - 1].every(value => value === '')) rows.pop();
  if (rows.length < 2) fail('The delimited file needs a header row and one data row.');
  const headers = rows[0].map(value => value.trim());
  if (!headers.length || headers.some(value => !value)) fail('Every column needs a non-empty header.');
  if (new Set(headers.map(value => value.toLowerCase())).size !== headers.length) fail('Column headers must be unique.');
  if (rows.length !== 2) fail('The first version accepts one template record per file. Remove extra data rows or import them separately.');
  if (rows[1].length !== headers.length) fail('The data row must have the same number of cells as the header row.');
  return headers.map((label, index) => ({ label, sourceKey: label, value: rows[1][index] }))
    .filter(section => section.value.length);
}
function parseJson(text) {
  let value;
  try { value = JSON.parse(text); }
  catch (_error) { fail('The JSON file is malformed. Check its punctuation and try again.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('JSON must be an object with string fields or a sections array.');
  if (Array.isArray(value.sections)) {
    if (Object.keys(value).some(key => key !== 'sections')) fail('A JSON sections file may contain only the sections property.');
    if (!value.sections.length || value.sections.length > 100) fail('The JSON sections array must contain between 1 and 100 sections.');
    return value.sections.map((section, index) => {
      if (!section || typeof section !== 'object' || Array.isArray(section) ||
          Object.keys(section).some(key => !['title', 'content'].includes(key)) ||
          typeof section.title !== 'string' || typeof section.content !== 'string' || !section.title.trim()) {
        fail('JSON section ' + (index + 1) + ' must contain only a non-empty string title and string content.');
      }
      return { label: section.title, sourceKey: section.title, value: section.content };
    });
  }
  const keys = Object.keys(value);
  if (!keys.length || keys.length > 100) fail('The JSON object must contain between 1 and 100 string fields.');
  return keys.map(key => {
    if (DANGEROUS_KEYS.has(key) || typeof value[key] !== 'string') fail('JSON field "' + key + '" must have a safe name and a string value.');
    return { label: key, sourceKey: key, value: value[key] };
  });
}
function parseLessonTemplate(options) {
  if (!options || typeof options !== 'object') fail('Choose a local lesson-template file first.');
  const fileName = String(options.fileName || '');
  const extension = extensionOf(fileName);
  if (!Object.prototype.hasOwnProperty.call(MIME_BY_EXTENSION, extension)) fail('Unsupported file type. Choose a UTF-8 TXT, Markdown, CSV, TSV or JSON file.');
  const bytes = asBytes(options.bytes);
  if (bytes.byteLength > MAX_FILE_BYTES) fail('The file exceeds the 1 MiB limit. Choose a smaller file.');
  validateMime(extension, options.mimeType);
  const text = decodeUtf8(bytes);
  let sections;
  if (extension === '.json') sections = parseJson(text);
  else if (extension === '.csv' || extension === '.tsv') sections = parseDelimited(text, extension === '.csv' ? ',' : '\t');
  else sections = textSections(text);
  if (!sections.length) fail('No readable lesson-template sections were found in this file.');
  return Object.freeze({
    fileName: fileName.slice(0, 255),
    format: extension.slice(1),
    sections: Object.freeze(sections.map((section, index) => Object.freeze({
      id: 'source-' + (index + 1), label: section.label, sourceKey: section.sourceKey, value: section.value
    }))),
    warnings: Object.freeze([])
  });
}
const api = Object.freeze({ MAX_FILE_BYTES, parseLessonTemplate });
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.SEMLessonTemplateParser = api;
else if (typeof globalThis !== 'undefined') globalThis.SEMLessonTemplateParser = api;

})();
