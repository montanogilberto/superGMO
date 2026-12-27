import { createAnimation, type Animation } from '@ionic/react';

/** One slow slide-in with a small bounce for every toast; a plain fade under reduced motion. */
export function toastEnter(base: HTMLElement): Animation {
  const wrapper = base.shadowRoot!.querySelector('.toast-wrapper')! as HTMLElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  wrapper.style.top = 'calc(12px + var(--ion-safe-area-top, 0px))';
  const a = createAnimation().addElement(wrapper);
  return calm
    ? a.duration(200).fromTo('opacity', '0.01', '1')
    : a.duration(1200).easing('cubic-bezier(.2,1.3,.4,1)').keyframes([
      { offset: 0, transform: 'translateY(-140%)', opacity: '0.01' },
      { offset: 0.6, transform: 'translateY(6%)', opacity: '1' },
      { offset: 1, transform: 'translateY(0)', opacity: '1' },
    ]);
}
