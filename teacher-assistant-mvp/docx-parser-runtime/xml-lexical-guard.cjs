'use strict';

// Small lexical pre-pass for the XML subset accepted by the DOCX pilot.
// It masks comments, CDATA and processing instructions before checking
// declaration/entity tokens. The standards parser remains responsible for
// complete well-formedness validation.
function maskCommentsCdataAndProcessingInstructions(source) {
  const chars = Array.from(source);
  let i = 0;
  while (i < source.length) {
    let opener = null;
    let closer = null;
    if (source.startsWith('<!--', i)) {
      opener = '<!--';
      closer = '-->';
    } else if (source.startsWith('<![CDATA[', i)) {
      opener = '<![CDATA[';
      closer = ']]>';
    } else if (source.startsWith('<?', i)) {
      opener = '<?';
      closer = '?>';
    }
    if (!opener) {
      i += 1;
      continue;
    }
    const end = source.indexOf(closer, i + opener.length);
    if (end === -1) {
      // Leave an unterminated construct visible to the strict parser.
      i += opener.length;
      continue;
    }
    const stop = end + closer.length;
    for (let j = i; j < stop; j += 1) {
      if (chars[j] !== '\\n' && chars[j] !== '\\r') chars[j] = ' ';
    }
    i = stop;
  }
  return chars.join('');
}

function assertNoDoctypeDeclaration(source) {
  const visible = maskCommentsCdataAndProcessingInstructions(source);
  if (visible.includes('<!DOCTYPE')) {
    const error = new Error('DOCTYPE declarations are not permitted in DOCX XML parts.');
    error.code = 'XML_DOCTYPE_FORBIDDEN';
    throw error;
  }
}

function validateEntityReferences(source, isXml10Character) {
  const visible = maskCommentsCdataAndProcessingInstructions(source);
  const allowedNames = new Set(['amp', 'apos', 'gt', 'lt', 'quot']);
  const references = /&([^;\\s<&]+);/g;
  let match;
  while ((match = references.exec(visible)) !== null) {
    const name = match[1];
    if (name[0] !== '#') {
      if (!allowedNames.has(name)) {
        const error = new Error('Only predefined XML entities are permitted.');
        error.code = 'XML_ENTITY_FORBIDDEN';
        throw error;
      }
      continue;
    }
    const numeric = name[1] === 'x' || name[1] === 'X'
      ? Number.parseInt(name.slice(2), 16)
      : Number.parseInt(name.slice(1), 10);
    const syntaxValid = name[1] === 'x' || name[1] === 'X'
      ? /^#x[0-9a-fA-F]+$/i.test(name)
      : /^#[0-9]+$/.test(name);
    if (!syntaxValid || !Number.isInteger(numeric) || !isXml10Character(numeric)) {
      const error = new Error('XML character reference is outside the XML 1.0 Char production.');
      error.code = 'XML_INVALID_CHARACTER_REFERENCE';
      throw error;
    }
  }
}

module.exports = {
  maskCommentsCdataAndProcessingInstructions,
  assertNoDoctypeDeclaration,
  validateEntityReferences
};
