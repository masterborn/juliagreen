// Replaces jQuery + webflow.js (~250 KB) with the handful of behaviours this site actually uses:
// collapsible nav, hover dropdowns, tabs, the FAQ accordion (Webflow IX2 "accordin open/close"),
// the academics slider and click-to-play video embeds.

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canHover = matchMedia('(hover: hover) and (pointer: fine)');
const dur = (ms: number) => (reduceMotion ? 0 : ms);
const EASE = 'ease';
const OUT_CUBIC = 'cubic-bezier(0.215, 0.61, 0.355, 1)';
const IN_OUT_CUBIC = 'cubic-bezier(0.645, 0.045, 0.355, 1)';

/* ---------------- Dropdowns (data-hover="true") ---------------- */
type Dd = { el: HTMLElement; toggle: HTMLElement; list: HTMLElement; open: boolean };
const dropdowns: Dd[] = [];
function setDropdown(d: Dd, open: boolean) {
  if (d.open === open) return;
  d.open = open;
  d.el.classList.toggle('w--open', open);
  d.toggle.classList.toggle('w--open', open);
  d.list.classList.toggle('w--open', open);
  d.toggle.setAttribute('aria-expanded', String(open));
  if (open) dropdowns.forEach((o) => o !== d && setDropdown(o, false));
}
document.querySelectorAll<HTMLElement>('.w-dropdown').forEach((el, i) => {
  const toggle = el.querySelector<HTMLElement>('.w-dropdown-toggle');
  const list = el.querySelector<HTMLElement>('.w-dropdown-list');
  if (!toggle || !list) return;
  const d: Dd = { el, toggle, list, open: false };
  dropdowns.push(d);
  list.id ||= `w-dropdown-list-${i}`;
  toggle.setAttribute('role', 'button');
  toggle.setAttribute('tabindex', '0');
  toggle.setAttribute('aria-haspopup', 'menu');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', list.id);
  const hoverable = () => el.dataset.hover === 'true' && canHover.matches && !el.closest('[data-nav-menu-open]');
  // Webflow listens on the toggle, so hovering an empty dropdown's area opens nothing
  toggle.addEventListener('mouseenter', () => hoverable() && setDropdown(d, true));
  el.addEventListener('mouseleave', () => hoverable() && setDropdown(d, false));
  toggle.addEventListener('click', (e) => {
    e.preventDefault();
    setDropdown(d, !d.open);
  });
  toggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setDropdown(d, !d.open);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setDropdown(d, true);
      list.querySelector<HTMLElement>('a')?.focus();
    }
  });
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...list.querySelectorAll<HTMLElement>('a')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const n = i + (e.key === 'ArrowDown' ? 1 : -1);
    if (n < 0) toggle.focus();
    else items[Math.min(n, items.length - 1)]?.focus();
  });
});
document.addEventListener('click', (e) => {
  dropdowns.forEach((d) => d.open && !d.el.contains(e.target as Node) && setDropdown(d, false));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') dropdowns.forEach((d) => setDropdown(d, false));
});

/* ---------------- Nav (data-collapse="medium", data-animation="default") ---------------- */
document.querySelectorAll<HTMLElement>('.w-nav').forEach((nav) => {
  const button = nav.querySelector<HTMLElement>('.w-nav-button');
  const menu = nav.querySelector<HTMLElement>('.w-nav-menu');
  if (!button || !menu) return;
  const home = menu.parentElement!;
  const marker = document.createComment('nav-menu');
  home.insertBefore(marker, menu);
  const overlay = document.createElement('div');
  overlay.className = 'w-nav-overlay';
  overlay.setAttribute('data-wf-ignore', '');
  nav.appendChild(overlay);
  const duration = Number(nav.dataset.duration || 400);
  const collapse = matchMedia('(max-width: 991px)');
  let open = false;
  let anim: Animation | null = null;

  button.setAttribute('role', 'button');
  button.setAttribute('tabindex', '0');
  button.setAttribute('aria-label', 'menu');
  button.setAttribute('aria-expanded', 'false');

  // Webflow marks every item inside the open menu so its CSS stacks them vertically
  const markOpen = (on: boolean) => {
    menu.querySelectorAll('.w-nav-link').forEach((e) => e.classList.toggle('w--nav-link-open', on));
    menu.querySelectorAll('.w-dropdown').forEach((e) => e.classList.toggle('w--nav-dropdown-open', on));
    menu.querySelectorAll('.w-dropdown-toggle').forEach((e) => e.classList.toggle('w--nav-dropdown-toggle-open', on));
    menu.querySelectorAll('.w-dropdown-list').forEach((e) => e.classList.toggle('w--nav-dropdown-list-open', on));
  };
  // Webflow slides the menu in from above the nav content, not just its own height
  const travel = () => {
    const cs = getComputedStyle(nav);
    return nav.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) + menu.offsetHeight;
  };
  const show = () => {
    open = true;
    overlay.appendChild(menu);
    menu.setAttribute('data-nav-menu-open', '');
    markOpen(true);
    overlay.style.display = 'block';
    const h = travel();
    overlay.style.height = nav.dataset.docHeight
      ? `${document.documentElement.scrollHeight - nav.offsetHeight}px`
      : `${menu.offsetHeight}px`;
    button.classList.add('w--open');
    button.setAttribute('aria-expanded', 'true');
    anim?.cancel();
    anim = menu.animate([{ transform: `translateY(${-h}px)` }, { transform: 'translateY(0)' }], {
      duration: dur(duration),
      easing: nav.dataset.easing || EASE,
    });
  };
  const hide = (instant = false) => {
    if (!open) return;
    open = false;
    button.classList.remove('w--open');
    button.setAttribute('aria-expanded', 'false');
    dropdowns.forEach((d) => menu.contains(d.el) && setDropdown(d, false));
    const done = () => {
      menu.removeAttribute('data-nav-menu-open');
      markOpen(false);
      home.insertBefore(menu, marker);
      overlay.style.display = 'none';
      overlay.style.height = '';
    };
    anim?.cancel();
    if (instant) return done();
    anim = menu.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-travel()}px)` }], {
      duration: dur(duration),
      easing: nav.dataset.easing2 || EASE,
    });
    anim.onfinish = done;
  };
  button.addEventListener('click', () => (open ? hide() : show()));
  button.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open ? hide() : show();
    }
  });
  overlay.addEventListener('click', (e) => e.target === overlay && hide());
  document.addEventListener('click', (e) => open && !nav.contains(e.target as Node) && hide());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hide());
  collapse.addEventListener('change', (e) => !e.matches && hide(true));
});

/* ---------------- Tabs ---------------- */
document.querySelectorAll<HTMLElement>('.w-tabs').forEach((tabs, ti) => {
  const links = [...tabs.querySelectorAll<HTMLElement>(':scope > .w-tab-menu > .w-tab-link')];
  const panes = [...tabs.querySelectorAll<HTMLElement>(':scope > .w-tab-content > .w-tab-pane')];
  const inMs = Number(tabs.dataset.durationIn || 300);
  const outMs = Number(tabs.dataset.durationOut || 100);
  const easing = tabs.dataset.easing || EASE;
  tabs.querySelector('.w-tab-menu')?.setAttribute('role', 'tablist');
  links.forEach((l, i) => {
    const pane = panes.find((p) => p.dataset.wTab === l.dataset.wTab);
    l.setAttribute('role', 'tab');
    l.id ||= `w-tabs-${ti}-tab-${i}`;
    if (pane) {
      pane.id ||= `w-tabs-${ti}-pane-${i}`;
      l.setAttribute('aria-controls', pane.id);
      pane.setAttribute('role', 'tabpanel');
      pane.setAttribute('aria-labelledby', l.id);
    }
    const sel = l.classList.contains('w--current');
    l.setAttribute('aria-selected', String(sel));
    l.setAttribute('tabindex', sel ? '0' : '-1');
  });
  let busy: Promise<void> = Promise.resolve();
  const select = (link: HTMLElement) => {
    const name = link.dataset.wTab;
    const cur = panes.find((p) => p.classList.contains('w--tab-active'));
    const next = panes.find((p) => p.dataset.wTab === name);
    if (!next || next === cur) return;
    links.forEach((l) => {
      const on = l === link;
      l.classList.toggle('w--current', on);
      l.setAttribute('aria-selected', String(on));
      l.setAttribute('tabindex', on ? '0' : '-1');
    });
    tabs.dataset.current = name;
    busy = busy.then(async () => {
      if (cur) {
        await cur.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur(outMs), easing }).finished;
        cur.classList.remove('w--tab-active');
      }
      next.classList.add('w--tab-active');
      await next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur(inMs), easing }).finished;
    });
  };
  links.forEach((l, i) => {
    l.addEventListener('click', (e) => {
      e.preventDefault();
      select(l);
    });
    l.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        return select(l);
      }
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const n = links[(i + d + links.length) % links.length];
      n.focus();
      select(n);
    });
  });
});

/* ---------------- FAQ accordion (IX2 a-3 / a-4) ---------------- */
// Initial state (height 0, light-green button, plus icon) lives in CSS to avoid the flash
// Webflow had while IX2 booted.
document.querySelectorAll<HTMLElement>('.faq_accordin-item-trigger').forEach((trigger, i) => {
  const content = trigger.parentElement?.querySelector<HTMLElement>(':scope > .faq_accordin-item-content');
  const btn = trigger.querySelector<HTMLElement>('.faq_accordin-button');
  if (!content) return;
  let open = false;
  content.id ||= `faq-${i}`;
  trigger.setAttribute('role', 'button');
  trigger.setAttribute('tabindex', '0');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', content.id);
  const toggle = () => {
    open = !open;
    trigger.classList.toggle('is-open', open);
    trigger.setAttribute('aria-expanded', String(open));
    const from = content.getBoundingClientRect().height;
    content.style.height = open ? 'auto' : '0px';
    const to = open ? content.getBoundingClientRect().height : 0;
    content.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration: dur(250),
      easing: open ? OUT_CUBIC : IN_OUT_CUBIC,
    });
    btn?.animate(
      [{ backgroundColor: open ? 'rgb(229, 247, 235)' : 'rgb(0, 165, 80)' }, { backgroundColor: open ? 'rgb(0, 165, 80)' : 'rgb(229, 247, 235)' }],
      { duration: dur(200) },
    );
  };
  trigger.addEventListener('click', toggle);
  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle();
    }
  });
});

/* ---------------- Slider (data-animation="slide", infinite) ---------------- */
document.querySelectorAll<HTMLElement>('.w-slider').forEach((slider) => {
  const slides = [...slider.querySelectorAll<HTMLElement>('.w-slide')];
  const n = slides.length;
  if (n < 2) return;
  const ms = Number(slider.dataset.duration || 500);
  const easing = slider.dataset.easing || EASE;
  let index = 0;
  slider.setAttribute('role', 'region');
  slider.setAttribute('aria-label', 'carousel');
  slides.forEach((s, i) => {
    s.setAttribute('aria-label', `${i + 1} of ${n}`);
    s.setAttribute('role', 'group');
  });
  // Slides sit side by side in a nowrap mask (Webflow CSS). Showing slide k = translating every
  // slide by -k*100%. A move animates only the outgoing and incoming slide, so the infinite
  // wrap (last -> first) travels in the same direction as any other step, like Webflow.
  const pos = (k: number) => `translateX(${-k * 100}%)`;
  const setAll = (k: number) =>
    slides.forEach((s, i) => {
      s.style.transform = pos(k);
      s.setAttribute('aria-hidden', String(i !== k));
    });
  setAll(0);
  const go = (dir: number) => {
    const from = index;
    const to = (index + dir + n) % n;
    index = to;
    setAll(to);
    const opts = { duration: dur(ms), easing };
    slides[from].animate([{ transform: pos(from) }, { transform: pos(from + dir) }], opts);
    slides[to].animate([{ transform: pos(to - dir) }, { transform: pos(to) }], opts);
  };
  const left = slider.querySelector<HTMLElement>('.w-slider-arrow-left');
  const right = slider.querySelector<HTMLElement>('.w-slider-arrow-right');
  for (const [el, d, label] of [
    [left, -1, 'previous slide'],
    [right, 1, 'next slide'],
  ] as const) {
    if (!el) continue;
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', label);
    el.addEventListener('click', () => go(d));
    el.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go(d)));
  }
  // swipe
  let x0: number | null = null;
  slider.addEventListener('pointerdown', (e) => (x0 = e.clientX), { passive: true });
  slider.addEventListener('pointerup', (e) => {
    if (x0 !== null && Math.abs(e.clientX - x0) > 40) go(e.clientX < x0 ? 1 : -1);
    x0 = null;
  });
});

/* ---------------- Video facades ---------------- */
document.querySelectorAll<HTMLElement>('.w-video[data-video]').forEach((box) => {
  const btn = box.querySelector<HTMLButtonElement>('.video-facade');
  btn?.addEventListener('click', () => {
    const iframe = document.createElement('iframe');
    iframe.className = 'embedly-embed';
    iframe.src = `https://player.vimeo.com/video/${box.dataset.video}?autoplay=1&dnt=1`;
    iframe.allow = 'autoplay; fullscreen; picture-in-picture';
    iframe.allowFullscreen = true;
    iframe.title = box.dataset.title || 'Video';
    iframe.setAttribute('scrolling', 'no');
    iframe.setAttribute('frameborder', '0');
    box.replaceChildren(iframe);
  });
});
