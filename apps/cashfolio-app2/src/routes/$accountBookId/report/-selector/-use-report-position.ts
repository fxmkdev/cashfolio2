import { useLayoutEffect, useRef } from "react";

type Position = { section: string; offset: number };

function sections(root: HTMLElement) {
  return Array.from(
    root.querySelectorAll<HTMLElement>("[data-report-section]"),
  );
}

// History may be added or removed above the reader when the period changes.
export function useReportPosition(
  period: string,
  onChange: (value: string) => void,
) {
  const shell = useRef<HTMLDivElement>(null);
  const pending = useRef<Position | null>(null);

  function changePeriod(value: string) {
    const root = shell.current;
    const toolbar = root?.querySelector("[data-report-toolbar]");
    pending.current = null;
    if (root && toolbar && window.scrollY > 0 && value !== period) {
      const top = toolbar.getBoundingClientRect().bottom;
      const card = sections(root).find((node) => {
        const rect = node.getBoundingClientRect();
        return rect.bottom > top + 24 && rect.top < window.innerHeight;
      });
      if (card?.dataset.reportSection) {
        pending.current = {
          section: card.dataset.reportSection,
          offset: card.getBoundingClientRect().top - top,
        };
      }
    }
    onChange(value);
  }

  useLayoutEffect(() => {
    const root = shell.current;
    const position = pending.current;
    pending.current = null;
    if (!root || !position) return;
    const toolbar = root.querySelector("[data-report-toolbar]");
    const cards = sections(root);
    const target = cards.find(
      (node) => node.dataset.reportSection === position.section,
    );
    if (!target || !toolbar) {
      window.scrollTo(0, 0);
      return;
    }

    // Charts and comparison rows can settle after navigation. Stop following
    // the card as soon as the reader scrolls away.
    let restoredY: number;
    const restore = () => {
      const rect = target.getBoundingClientRect();
      const offset = rect.height + position.offset > 0 ? position.offset : 0;
      window.scrollBy(
        0,
        rect.top - toolbar.getBoundingClientRect().bottom - offset,
      );
      restoredY = window.scrollY;
    };
    restore();
    const observer = new ResizeObserver(restore);
    observer.observe(root);
    observer.observe(toolbar);
    for (const card of cards) observer.observe(card);
    function stop() {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
    }
    function onScroll() {
      if (window.scrollY !== restoredY) stop();
    }
    window.addEventListener("scroll", onScroll);
    return stop;
  }, [period]);

  return { shell, changePeriod };
}
