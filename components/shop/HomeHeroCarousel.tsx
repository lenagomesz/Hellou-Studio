'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { isChristmasSlide } from '@/lib/seasonal-catalog';
import type { StoreSettings } from '@/lib/store-settings-schema';

export function HomeHeroCarousel({ settings }: { settings: StoreSettings }) {
  const slides = settings.home.heroSlides.filter((slide) => slide.active && !isChristmasSlide(slide));
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    const interval = window.setInterval(() => {
      setActive((current) => (current + 1) % slides.length);
    }, settings.home.heroAutoplaySeconds * 1000);
    return () => window.clearInterval(interval);
  }, [paused, settings.home.heroAutoplaySeconds, slides.length]);

  if (slides.length === 0) return null;

  function showPrevious() {
    setActive((current) => (current - 1 + slides.length) % slides.length);
  }

  function showNext() {
    setActive((current) => (current + 1) % slides.length);
  }

  return (
    <section
      className="home-hero relative w-full touch-pan-y overflow-hidden bg-[#fffaf7] dark:bg-gray-950"
      aria-roledescription="carrossel"
      aria-label={`Destaques da ${settings.identity.name}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchEnd={(event) => {
        const start = touchStart.current;
        const touch = event.changedTouches[0];
        touchStart.current = null;
        if (!start || !touch) return;

        const distanceX = touch.clientX - start.x;
        const distanceY = touch.clientY - start.y;
        const isHorizontalSwipe = Math.abs(distanceX) > 50 && Math.abs(distanceX) > Math.abs(distanceY) * 1.25;

        if (isHorizontalSwipe) {
          if (distanceX > 0) showPrevious();
          else showNext();
        }
      }}
      onTouchCancel={() => { touchStart.current = null; }}
    >
      <div className="relative h-[min(590px,calc(100svh-5.5rem))] min-h-[500px] w-full overflow-hidden bg-[#fff8f4] dark:bg-gray-900 md:h-[calc(100svh-6.75rem)] md:min-h-[560px] md:max-h-none">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_88%_12%,rgba(249,115,22,0.18),transparent_30%),radial-gradient(circle_at_10%_88%,rgba(236,72,153,0.2),transparent_32%),linear-gradient(135deg,#fffaf7,#fff1f5_52%,#fff7ed)] dark:bg-[radial-gradient(circle_at_88%_12%,rgba(249,115,22,0.18),transparent_30%),radial-gradient(circle_at_10%_88%,rgba(236,72,153,0.2),transparent_32%),linear-gradient(135deg,#111827,#1f1722_52%,#21170f)]" />
        <div
          className="relative flex h-full transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(-${active * 100}%)` }}
        >
          {slides.map((slide, index) => {
            const displayImage = slide.imageUrl;
            return (
            <article
              key={slide.id}
              className="relative flex h-full min-w-full items-end overflow-hidden"
              aria-label={`${index + 1} de ${slides.length}`}
              aria-hidden={index !== active}
            >
              <div className={`relative z-10 mx-auto flex h-full w-full max-w-6xl items-center px-5 pb-14 pt-8 sm:px-10 sm:pb-16 sm:pt-10 ${displayImage ? 'flex-col justify-center gap-6 text-center md:grid md:grid-cols-2 md:text-left' : 'flex-col justify-center text-center'}`}>
                <div className={displayImage ? 'flex flex-col items-center md:items-start' : 'flex flex-col items-center'}>
                <span className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-pink-200/70 bg-white px-3.5 py-2 text-[10px] font-black uppercase tracking-[0.12em] text-pink-700 shadow-sm dark:border-pink-800/60 dark:bg-gray-900 dark:text-pink-300 sm:bg-white/85 sm:text-xs sm:backdrop-blur-md sm:dark:bg-gray-900/80">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-gradient-to-br from-pink-500 to-orange-400" />
                  {slide.badge}
                </span>

                <h1 className="mt-4 max-w-[12ch] text-[2.15rem] font-black leading-[0.98] tracking-[-0.05em] text-gray-950 dark:text-white min-[380px]:text-[2.35rem] sm:mt-5 sm:text-[2.8rem] md:mt-6 md:max-w-[11ch] md:text-5xl lg:text-[4rem]">
                  <span className="bg-gradient-to-r from-pink-500 to-orange-400 bg-clip-text text-transparent">
                    {slide.accent}
                  </span>
                  <span className="block sm:mt-1">{slide.title}</span>
                </h1>

                <p className="mt-4 max-w-md text-[13px] font-medium leading-5 text-gray-600 dark:text-gray-200 sm:text-sm sm:leading-relaxed md:mt-5 md:text-base lg:text-lg">
                  {slide.description}
                </p>

                <Link
                  href={slide.href as Route}
                  tabIndex={index === active ? 0 : -1}
                  className="group mt-5 inline-flex min-h-11 w-fit items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-pink-500/20 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-orange-500/20 active:translate-y-0 md:min-h-12 md:rounded-2xl md:px-6 md:py-3 md:text-sm"
                >
                  {slide.action}
                  <ArrowRight aria-hidden="true" className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Link>
                </div>
                {displayImage && <div className="hidden overflow-hidden rounded-[2rem] border-8 border-white/80 bg-pink-100 shadow-2xl md:block"><img src={displayImage} alt={`${slide.accent} ${slide.title}`} className="aspect-square h-full w-full object-cover" /></div>}
              </div>
            </article>
          )})}
        </div>

        {slides.length > 1 && (
          <>
            <div className="absolute bottom-7 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 md:bottom-5" aria-label="Escolher destaque">
              {slides.map((slide, index) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setActive(index)}
                  aria-label={`Mostrar banner ${index + 1}`}
                  aria-pressed={index === active}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    index === active
                      ? 'w-8 bg-gradient-to-r from-pink-500 to-orange-400'
                      : 'w-2 bg-gray-300 hover:bg-pink-300 dark:bg-gray-600 dark:hover:bg-pink-600'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
