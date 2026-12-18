// All interactive behaviour of the site, no dependencies:
// collapsible nav, hover dropdowns, tabs, the FAQ accordion,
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
  d.el.classList.toggle('is-open', open);
  d.toggle.classList.toggle('is-open', open);
  d.list.classList.toggle('is-open', open);
  d.toggle.setAttribute('aria-expanded', String(open));
  if (open) dropdowns.forEach((o) => o !== d && setDropdown(o, false));
}
document.querySelectorAll<HTMLElement>('.ui-dropdown').forEach((el, i) => {
  const toggle = el.querySelector<HTMLElement>('.ui-dropdown-toggle');
  const list = el.querySelector<HTMLElement>('.ui-dropdown-list');
  if (!toggle || !list) return;
  const d: Dd = { el, toggle, list, open: false };
  dropdowns.push(d);
  list.id ||= `ui-dropdown-list-${i}`;
  toggle.setAttribute('role', 'button');
  toggle.setAttribute('tabindex', '0');
  toggle.setAttribute('aria-haspopup', 'menu');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', list.id);
  const hoverable = () => el.dataset.hover === 'true' && canHover.matches && !el.closest('[data-nav-menu-open]');
  // listen on the toggle, so hovering an empty dropdown's area opens nothing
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
document.querySelectorAll<HTMLElement>('.ui-nav').forEach((nav) => {
  const button = nav.querySelector<HTMLElement>('.ui-nav-button');
  const menu = nav.querySelector<HTMLElement>('.ui-nav-menu');
  if (!button || !menu) return;
  const home = menu.parentElement!;
  const marker = document.createComment('nav-menu');
  home.insertBefore(marker, menu);
  const overlay = document.createElement('div');
  overlay.className = 'ui-nav-overlay';
  nav.appendChild(overlay);
  const duration = Number(nav.dataset.duration || 400);
  const collapse = matchMedia('(max-width: 991px)');
  let open = false;
  let anim: Animation | null = null;

  button.setAttribute('role', 'button');
  button.setAttribute('tabindex', '0');
  button.setAttribute('aria-label', 'menu');
  button.setAttribute('aria-expanded', 'false');

  // mark every item inside the open menu so the CSS stacks them vertically
  const markOpen = (on: boolean) => {
    menu.querySelectorAll('.ui-nav-link').forEach((e) => e.classList.toggle('is-nav-link-open', on));
    menu.querySelectorAll('.ui-dropdown').forEach((e) => e.classList.toggle('is-nav-dropdown-open', on));
    menu.querySelectorAll('.ui-dropdown-toggle').forEach((e) => e.classList.toggle('is-nav-dropdown-toggle-open', on));
    menu.querySelectorAll('.ui-dropdown-list').forEach((e) => e.classList.toggle('is-nav-dropdown-list-open', on));
  };
  // the menu slides in from above the nav content, not just its own height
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
    button.classList.add('is-open');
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
    button.classList.remove('is-open');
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
document.querySelectorAll<HTMLElement>('.ui-tabs').forEach((tabs, ti) => {
  const links = [...tabs.querySelectorAll<HTMLElement>(':scope > .ui-tab-menu > .ui-tab-link')];
  const panes = [...tabs.querySelectorAll<HTMLElement>(':scope > .ui-tab-content > .ui-tab-pane')];
  const inMs = Number(tabs.dataset.durationIn || 300);
  const outMs = Number(tabs.dataset.durationOut || 100);
  const easing = tabs.dataset.easing || EASE;
  tabs.querySelector('.ui-tab-menu')?.setAttribute('role', 'tablist');
  links.forEach((l, i) => {
    const pane = panes.find((p) => p.dataset.tab === l.dataset.tab);
    l.setAttribute('role', 'tab');
    l.id ||= `ui-tabs-${ti}-tab-${i}`;
    if (pane) {
      pane.id ||= `ui-tabs-${ti}-pane-${i}`;
      l.setAttribute('aria-controls', pane.id);
      pane.setAttribute('role', 'tabpanel');
      pane.setAttribute('aria-labelledby', l.id);
    }
    const sel = l.classList.contains('is-current');
    l.setAttribute('aria-selected', String(sel));
    l.setAttribute('tabindex', sel ? '0' : '-1');
  });
  let busy: Promise<void> = Promise.resolve();
  const select = (link: HTMLElement) => {
    const name = link.dataset.tab;
    const cur = panes.find((p) => p.classList.contains('is-tab-active'));
    const next = panes.find((p) => p.dataset.tab === name);
    if (!next || next === cur) return;
    links.forEach((l) => {
      const on = l === link;
      l.classList.toggle('is-current', on);
      l.setAttribute('aria-selected', String(on));
      l.setAttribute('tabindex', on ? '0' : '-1');
    });
    tabs.dataset.current = name;
    busy = busy.then(async () => {
      if (cur) {
        await cur.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur(outMs), easing }).finished;
        cur.classList.remove('is-tab-active');
      }
      next.classList.add('is-tab-active');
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

/* ---------------- FAQ accordion ---------------- */
// Initial state (height 0, light-green button, plus icon) lives in CSS, so nothing flashes on load.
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
    trigger.classList.toggle('is-expanded', open);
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
document.querySelectorAll<HTMLElement>('.ui-slider').forEach((slider) => {
  const slides = [...slider.querySelectorAll<HTMLElement>('.ui-slide')];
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
  // Slides sit side by side in a nowrap mask . Showing slide k = translating every
  // slide by -k*100%. A move animates only the outgoing and incoming slide, so the infinite
  // wrap (last -> first) travels in the same direction as any other step.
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
  const left = slider.querySelector<HTMLElement>('.ui-slider-arrow-left');
  const right = slider.querySelector<HTMLElement>('.ui-slider-arrow-right');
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
document.querySelectorAll<HTMLElement>('.ui-video[data-video]').forEach((box) => {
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

/* ---------------- Scroll reveal ---------------- */
// Sections fade and rise in as they enter the viewport, their blocks one after another.
// Principles (Emil Kowalski): only opacity + translate, a strong ease-out, short distance,
// short stagger, each element once, nothing at all for prefers-reduced-motion.
// Blocks are marked with data-reveal at build time (scripts/postbuild.mjs).
const EASE_OUT_STRONG = 'cubic-bezier(0.23, 1, 0.32, 1)';
if (document.documentElement.classList.contains('reveal-on')) {
  (window as unknown as { __reveal: boolean }).__reveal = true;
  const STEP = 60; // ms between blocks revealed together
  const MAX_STEPS = 8;
  const io = new IntersectionObserver(
    (entries) => {
      const shown = entries
        .filter((e) => e.isIntersecting)
        .map((e) => ({ el: e.target as HTMLElement, r: e.boundingClientRect }))
        // reading order: top to bottom, then left to right
        .sort((a, b) => (Math.abs(a.r.top - b.r.top) > 8 ? a.r.top - b.r.top : a.r.left - b.r.left));
      shown.forEach(({ el }, i) => {
        io.unobserve(el);
        const delay = Math.min(i, MAX_STEPS) * STEP;
        // One keyframe: the end state is implicit, i.e. the element's own style. Nothing is read
        // back (no forced style recalculation), and the element keeps its own opacity/transform.
        el.removeAttribute('data-reveal');
        el.animate(
          [{ opacity: 0, translate: '0 12px', offset: 0 }],
          { duration: 560, delay, easing: EASE_OUT_STRONG, fill: 'backwards' },
        );
      });
    },
    { rootMargin: '0px 0px -6% 0px', threshold: 0 },
  );
  document.querySelectorAll("[data-reveal='']").forEach((el) => io.observe(el));
}
