/* Swab portfolio — lightbox gallery */
'use strict';

(() => {
  const lightbox = document.querySelector('#lightbox');
  if (!lightbox) return;
  const image = document.querySelector('#lightboxImage');
  const caption = document.querySelector('#lightboxCaption');
  const count = document.querySelector('#lightboxCount');
  const closeBtn = document.querySelector('#lightboxClose');
  const prevBtn = document.querySelector('#lightboxPrev');
  const nextBtn = document.querySelector('#lightboxNext');

  const groups = new Map();
  for (const button of document.querySelectorAll('[data-gallery]')) {
    const name = button.dataset.gallery;
    const img = button.querySelector('img');
    if (!img) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push({
      src: img.getAttribute('src'),
      alt: img.getAttribute('alt') || '',
      caption: button.dataset.caption || img.getAttribute('alt') || ''
    });
  }

  let activeGroup = '';
  let activeIndex = 0;
  let restoreFocus = null;

  function show(groupName, index) {
    const items = groups.get(groupName);
    if (!items || !items.length) return;
    activeGroup = groupName;
    activeIndex = (index + items.length) % items.length;
    const item = items[activeIndex];
    image.src = item.src;
    image.alt = item.alt;
    caption.textContent = item.caption;
    count.textContent = `${String(activeIndex + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
  }

  function open(groupName, index, trigger) {
    restoreFocus = trigger || document.activeElement;
    lightbox.hidden = false;
    document.body.classList.add('lightbox-open');
    show(groupName, index);
    closeBtn.focus();
  }

  function close() {
    lightbox.hidden = true;
    document.body.classList.remove('lightbox-open');
    image.removeAttribute('src');
    if (restoreFocus && typeof restoreFocus.focus === 'function') {
      restoreFocus.focus();
    }
    restoreFocus = null;
  }

  function step(delta) {
    show(activeGroup, activeIndex + delta);
  }

  for (const button of document.querySelectorAll('[data-gallery]')) {
    button.addEventListener('click', () => {
      const groupName = button.dataset.gallery;
      const items = groups.get(groupName) || [];
      const buttons = [...document.querySelectorAll(`[data-gallery="${CSS.escape(groupName)}"]`)];
      open(groupName, Math.max(0, buttons.indexOf(button)), button);
    });
  }

  closeBtn.addEventListener('click', close);
  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox || event.target.classList.contains('lightbox-stage')) close();
  });
  document.addEventListener('keydown', (event) => {
    if (lightbox.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'Tab') {
      const focusable = [closeBtn, prevBtn, nextBtn];
      const index = focusable.indexOf(document.activeElement);
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1].focus();
      } else if (!event.shiftKey && index === focusable.length - 1) {
        event.preventDefault();
        focusable[0].focus();
      }
    }
  });
})();

/* Callbox online indicator in the header navigation */
(() => {
  const dots = [...document.querySelectorAll('.callbox-status')];
  if (!dots.length) return;

  const setStatus = (online, checking = false) => {
    const label = checking
      ? 'Callbox status: checking'
      : online
        ? 'Callbox: online'
        : 'Callbox: offline';
    for (const dot of dots) {
      dot.classList.toggle('is-online', online === true);
      dot.classList.toggle('is-offline', online === false);
      dot.setAttribute('aria-label', label);
      dot.title = label;
    }
  };

  async function refreshCallboxStatus() {
    try {
      const response = await fetch('https://call.swab.party/healthz', { cache: 'no-store' });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const data = await response.json();
      setStatus(Boolean(data.hostOnline));
    } catch {
      setStatus(false);
    }
  }

  refreshCallboxStatus();
  setInterval(refreshCallboxStatus, 20000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshCallboxStatus();
  });
  window.addEventListener('focus', refreshCallboxStatus);
})();
