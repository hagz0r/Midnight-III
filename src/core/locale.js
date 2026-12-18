'use strict';

const english = (() => {
  const hash = globalThis.location?.hash;
  if (hash === '#en' || hash === '#ru') return hash === '#en';
  try {
    return globalThis.localStorage?.getItem('midnight.language') === 'en';
  } catch {
    return false;
  }
})();

function localize(ru, en) {
  return english ? en : ru;
}

function switchLanguage() {
  const language = english ? 'ru' : 'en';
  try {
    localStorage.setItem('midnight.language', language);
  } catch {
    // The URL also carries the selection when storage is disabled.
  }
  location.hash = language;
  location.reload();
}
