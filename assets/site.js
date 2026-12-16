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

  const CALLBOX_ORIGIN = 'https://call.swab.party';
  const HEALTH_URL = `${CALLBOX_ORIGIN}/healthz`;
  const WS_URL = `${CALLBOX_ORIGIN.replace(/^http/i, 'ws')}/ws`;

  let socket = null;
  let retryTimer = null;
  let attempt = 0;
  let liveConnected = false;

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

  const applySnapshot = (snapshot) => {
    if (snapshot && typeof snapshot.hostOnline === 'boolean') {
      setStatus(snapshot.hostOnline);
    }
  };

  async function refreshCallboxStatus() {
    try {
      const response = await fetch(HEALTH_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const data = await response.json();
      setStatus(Boolean(data.hostOnline));
    } catch {
      setStatus(false);
    }
  }

  function scheduleLiveReconnect() {
    if (retryTimer) return;
    attempt += 1;
    const delay = Math.min(15000, 800 * 2 ** Math.min(attempt - 1, 4));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connectLiveStatus();
    }, delay);
  }

  function connectLiveStatus() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      return;
    }
    try {
      socket = new WebSocket(WS_URL);
    } catch {
      scheduleLiveReconnect();
      return;
    }

    socket.addEventListener('open', () => {
      attempt = 0;
      liveConnected = true;
      try {
        socket.send(JSON.stringify({ type: 'hello', role: 'visitor', name: 'Status probe' }));
      } catch {
        /* ignore */
      }
      refreshCallboxStatus();
    });

    socket.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'welcome') {
        applySnapshot(message.snapshot);
      } else if (message.type === 'snapshot') {
        applySnapshot(message);
      }
    });

    socket.addEventListener('close', () => {
      socket = null;
      liveConnected = false;
      setStatus(false);
      scheduleLiveReconnect();
    });

    socket.addEventListener('error', () => {
      /* close follows */
    });
  }

  connectLiveStatus();
  setInterval(() => {
    if (!liveConnected) refreshCallboxStatus();
  }, 20000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    refreshCallboxStatus();
    connectLiveStatus();
  });
  window.addEventListener('focus', () => {
    refreshCallboxStatus();
    connectLiveStatus();
  });
  window.addEventListener('online', connectLiveStatus);
})();

/* Blink the favicon in sync with the main-page logo wink */
(() => {
  const icon = document.querySelector('link[rel="icon"]');
  const mark = document.querySelector('.brand-mark');
  if (!icon || !mark) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const openHref = icon.getAttribute('href') || '/assets/img/logo-mark.webp';
  const winkHref = '/assets/img/logo-mark-wink.webp';
  const CYCLE_MS = 12000;
  const WINK_START_MS = 0.925 * CYCLE_MS;
  const WINK_END_MS = 0.96 * CYCLE_MS;

  // Warm the wink icon so the first swap is instant.
  const warm = new Image();
  warm.src = winkHref;

  function winkAnimationPhase() {
    if (typeof mark.getAnimations === 'function') {
      const animation = mark
        .getAnimations({ subtree: true })
        .find((item) => item.animationName === 'brand-blink-wink');
      if (animation && Number.isFinite(Number(animation.currentTime))) {
        return Number(animation.currentTime) % CYCLE_MS;
      }
    }
    return performance.now() % CYCLE_MS;
  }

  function syncFavicon() {
    const phase = winkAnimationPhase();
    const winking = phase >= WINK_START_MS && phase < WINK_END_MS;
    const desired = winking ? winkHref : openHref;
    if (icon.getAttribute('href') !== desired) {
      icon.setAttribute('href', desired);
    }
    const nextBoundary = winking
      ? WINK_END_MS
      : phase < WINK_START_MS
        ? WINK_START_MS
        : CYCLE_MS + WINK_START_MS;
    const delay = Math.max(16, Math.ceil(nextBoundary - phase) + 16);
    window.setTimeout(syncFavicon, delay);
  }

  syncFavicon();
})();
