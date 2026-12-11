'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateInterfaceLocaleCatalogue } = require('../interface-locale-catalogue-validator.cjs');

function completeCatalogue() {
  return {
    en: { save: 'Save', count: '{count} plans', warning: 'Keep {item} safe' },
    om: { save: 'Olkaa’i', count: 'Karoora {count}', warning: '{item} eegaa' },
    am: { save: 'አስቀምጥ', count: '{count} ዕቅዶች', warning: '{item} ይጠብቁ' },
    ti: { save: 'ኣቐምጥ', count: '{count} መደባት', warning: '{item} ሓልዉ' }
  };
}

test('accepts complete synthetic catalogues and preserves Unicode without mutating input', () => {
  const catalogues = completeCatalogue();
  const before = structuredClone(catalogues);
  assert.deepEqual(validateInterfaceLocaleCatalogue(catalogues), { valid: true, errors: [] });
  assert.deepEqual(catalogues, before);
});

test('reports missing locales and missing or unexpected keys', () => {
  const catalogues = completeCatalogue();
  delete catalogues.ti;
  delete catalogues.om.warning;
  catalogues.am.extra = 'extra';
  const result = validateInterfaceLocaleCatalogue(catalogues);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes('missing locale: ti'));
  assert.ok(result.errors.includes('om missing key: warning'));
  assert.ok(result.errors.includes('am has unexpected key: extra'));
});

test('rejects empty and non-string values in every locale', () => {
  const catalogues = completeCatalogue();
  catalogues.en.save = ' ';
  catalogues.om.save = '';
  catalogues.am.save = 42;
  const result = validateInterfaceLocaleCatalogue(catalogues);
  assert.ok(result.errors.includes('en.save must be a non-empty string'));
  assert.ok(result.errors.includes('om.save must be a non-empty string'));
  assert.ok(result.errors.includes('am.save must be a non-empty string'));
});

test('requires exact interpolation placeholder names and multiplicity', () => {
  const catalogues = completeCatalogue();
  catalogues.om.count = 'Karoora {total}';
  catalogues.am.warning = '{item} {item} ይጠብቁ';
  const result = validateInterfaceLocaleCatalogue(catalogues);
  assert.ok(result.errors.includes('om.count placeholders must match en.count'));
  assert.ok(result.errors.includes('am.warning placeholders must match en.warning'));
});

test('rejects unsupported locales and malformed catalogue inputs', () => {
  const catalogues = completeCatalogue();
  catalogues.fr = { save: 'Enregistrer' };
  assert.ok(validateInterfaceLocaleCatalogue(catalogues).errors.includes('unsupported locale: fr'));
  assert.deepEqual(validateInterfaceLocaleCatalogue(null), {
    valid: false, errors: ['catalogues must be a plain object keyed by locale']
  });
  assert.deepEqual(validateInterfaceLocaleCatalogue(completeCatalogue(), ['en', 'en']), {
    valid: false, errors: ['requiredLocales must be a non-empty array of unique lowercase language codes']
  });
  assert.deepEqual(validateInterfaceLocaleCatalogue(completeCatalogue(), ['om', 'am', 'ti']), {
    valid: false, errors: ['requiredLocales must include English (en) as the baseline locale']
  });
});
