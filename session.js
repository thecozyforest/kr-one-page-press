/* Protect temporary classroom entries when a browser restores a history page. */
(() => {
  'use strict';
  const fields = 'input, textarea, form, [contenteditable="true"]';
  function configure(element) {
    if (element.matches('input,textarea,form')) element.setAttribute('autocomplete', 'off');
    if (!element.matches('form')) element.spellcheck = false;
  }
  document.querySelectorAll(fields).forEach(configure);
  new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(fields)) configure(node);
        node.querySelectorAll(fields).forEach(configure);
      }
    }
  }).observe(document.body, {childList:true, subtree:true});
  window.addEventListener('pagehide', () => {
    document.documentElement.style.visibility = 'hidden';
    for (const input of document.querySelectorAll('input:not([type=button]):not([type=submit]), textarea')) {
      if (input.type === 'checkbox' || input.type === 'radio') input.checked = false;
      else if (input.type !== 'color' && input.type !== 'range') input.value = '';
    }
  });
  window.addEventListener('pageshow', event => {
    const navigation = performance.getEntriesByType('navigation')[0];
    if (event.persisted || (navigation && navigation.type === 'back_forward')) {
      document.documentElement.style.visibility = 'hidden';
      location.reload();
    }
  });
})();