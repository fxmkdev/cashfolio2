import { useLayoutEffect, useRef } from "react";

type Position = {
  period: string;
  section: string;
  offset: number;
  scrollY: number;
};

function sections(root: HTMLElement) {
  return Array.from(
    root.querySelectorAll<HTMLElement>("[data-report-section]"),
  );
}

function capturePosition(root: HTMLElement, period: string): Position | null {
  const toolbar = root.querySelector("[data-report-toolbar]");
  if (!toolbar || !window.scrollY) return null;
  const top = toolbar.getBoundingClientRect().bottom;
  for (const card of sections(root)) {
    const rect = card.getBoundingClientRect();
    // Ignore a sliver of the preceding card under the sticky toolbar.
    if (rect.bottom <= top + 24 || rect.top >= window.innerHeight) continue;
    return {
      period,
      section: card.dataset.reportSection!,
      offset: rect.top - top,
      scrollY: window.scrollY,
    };
  }
  return null;
}

function restorePosition(root: HTMLElement, position: Position) {
  const toolbar = root.querySelector("[data-report-toolbar]");
  const cards = sections(root);
  const target = cards.find(
    (node) => node.dataset.reportSection === position.section,
  );
  if (!target || !toolbar) {
    window.scrollTo(0, 0);
    return;
  }

  // History can appear above the reader. Keep the card in place while
  // charts and comparison rows settle, until the reader scrolls away.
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
}

export function useReportPosition(
  period: string,
  onChange: (value: string) => void,
) {
  const shell = useRef<HTMLDivElement>(null);
  const pending = useRef<Position | null>(null);

  function changePeriod(value: string) {
    pending.current =
      shell.current && value !== period
        ? capturePosition(shell.current, value)
        : null;
    onChange(value);
  }

  useLayoutEffect(() => {
    // A slow route load must not undo a newer scroll by the reader.
    function cancelPending() {
      if (pending.current && window.scrollY !== pending.current.scrollY)
        pending.current = null;
    }
    window.addEventListener("scroll", cancelPending);
    return () => window.removeEventListener("scroll", cancelPending);
  }, []);

  useLayoutEffect(() => {
    const position = pending.current;
    pending.current = null;
    if (shell.current && position?.period === period) {
      return restorePosition(shell.current, position);
    }
  }, [period]);

  return { shell, changePeriod };
}
