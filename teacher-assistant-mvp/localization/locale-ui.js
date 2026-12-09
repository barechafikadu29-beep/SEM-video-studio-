'use strict';
(function initializeSemInterfaceLocale() {
  const resolver = window.SEMLocaleResolver;
  if (!resolver) return;
  const names = Object.freeze({ en: 'English', om: 'Afaan Oromoo', am: 'አማርኛ', ti: 'ትግርኛ' });
  const urls = Object.freeze({ en: 'locales/en.json', om: 'locales/om.json', am: 'locales/am.json', ti: 'locales/ti.json' });
  const resources = {};
  const actions = document.querySelector('.top .actions');
  if (!actions) return;
  const label = document.createElement('label');
  label.className = 'locale-control';
  label.htmlFor = 'interfaceLocale';
  label.textContent = 'Interface language ';
  const select = document.createElement('select');
  select.id = 'interfaceLocale';
  select.setAttribute('aria-label', 'Interface language');
  resolver.SUPPORTED_LOCALES.forEach(locale => {
    const option = document.createElement('option');
    option.value = locale;
    option.textContent = names[locale];
    select.appendChild(option);
  });
  label.appendChild(select);
  actions.appendChild(label);
  const status = document.createElement('p');
  status.id = 'localeStatus';
  status.className = 'muted small';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.style.width = '100%';
  actions.appendChild(status);
  let preferenceStorage;
  try {
    preferenceStorage = window.localStorage;
  } catch (_) {
    preferenceStorage = {
      getItem() { throw new Error('Locale preference storage is unavailable'); },
      setItem() { throw new Error('Locale preference storage is unavailable'); }
    };
  }
  let activeLocale = resolver.readLocalePreference(preferenceStorage);
  let resourcesReady = false;
  let preferenceSaveFailed = false;
  select.value = activeLocale;
  select.addEventListener('change', () => {
    activeLocale = resolver.normalizeLocale(select.value);
    preferenceSaveFailed = !resolver.writeLocalePreference(preferenceStorage, activeLocale);
    if (resourcesReady) apply(activeLocale);
  });

  async function loadResources() {
    for (const locale of resolver.SUPPORTED_LOCALES) {
      try {
        const response = await fetch(urls[locale], { cache: 'no-store' });
        if (!response.ok) throw new Error('Unavailable');
        const item = await response.json();
        if (item && item.locale === locale && item.version === 1 &&
            item.messages && typeof item.messages === 'object') resources[locale] = item;
      } catch (_) { /* English fallback keeps the planner usable. */ }
    }
    if (!resources.en) resources.en = { locale: 'en', version: 1, translationStatus: 'source', messages: {} };
  }
  function apply(locale) {
    const translator = resolver.createTranslator(resources, locale);
    document.querySelectorAll('[data-sem-i18n]').forEach(element => {
      const message = translator.t(element.getAttribute('data-sem-i18n'));
      if (message) element.textContent = message;
    });
    const item = resources[translator.locale];
    const pending = translator.locale !== 'en' &&
      (!item || item.translationStatus === 'pending-human-review' || !Object.keys(item.messages || {}).length);
    document.documentElement.lang = pending ? 'en' : translator.locale;
    status.textContent = pending
      ? names[translator.locale] + ' translations are pending human review. English text is shown until approved translations are added.'
      : 'Interface language: ' + names[translator.locale] + '.';
    if (preferenceSaveFailed) {
      status.textContent += ' This choice applies only until you close or reload this page because browser storage could not save it.';
    }
  }
  loadResources().then(() => {
    resourcesReady = true;
    apply(activeLocale);
  });
})();
