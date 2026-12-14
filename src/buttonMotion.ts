// Sets `data-boing` on whatever button was just activated, so global.css can play its spring.
// An attribute, not a class: React rewrites className on toggles and would cut the spring short.
// One delegated listener covers every button, including ones React mounts later.
const SELECTOR = "button, [role='button']";

document.addEventListener(
  'click',
  (e) => {
    const el = (e.target as Element | null)?.closest<HTMLElement>(SELECTOR);
    if (!el || (el as HTMLButtonElement).disabled) return;
    delete el.dataset.boing;
    void el.offsetWidth; // restart the animation on rapid repeat clicks
    el.dataset.boing = '';
  },
  true,
);

document.addEventListener('animationend', (e) => {
  if (e.animationName === 'btn-boing' || e.animationName === 'btn-heart') {
    delete (e.target as HTMLElement).dataset.boing;
  }
});
