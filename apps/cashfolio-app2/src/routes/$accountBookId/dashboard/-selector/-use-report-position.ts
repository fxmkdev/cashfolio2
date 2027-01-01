import type { ComparisonMode } from "@/shared/reporting/comparison-calendar";
import { useCallback, useLayoutEffect, useRef } from "react";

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

function restorePosition(
  root: HTMLElement,
  position: Pick<Position, "section" | "offset">,
) {
  const toolbar = root.querySelector("[data-report-toolbar]");
  const cards = sections(root);
  const target = cards.find(
    (node) => node.dataset.reportSection === position.section,
  );
  if (!target || !toolbar) {
    window.scrollTo(0, 0);
    return;
  }

  // Avoid competing with native scroll anchoring. Keep the card in place while
  // charts and comparison rows settle, until the reader scrolls away.
  root.dataset.restoringPosition = "";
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
    delete root.dataset.restoringPosition;
    observer.disconnect();
    window.removeEventListener("scroll", onScroll);
  }
  function onScroll() {
    if (window.scrollY !== restoredY) stop();
  }
  window.addEventListener("scroll", onScroll);
  return stop;
}

function revealFocusedControl(event: FocusEvent) {
  const { currentTarget, target } = event;
  if (
    !(currentTarget instanceof HTMLElement) ||
    !(target instanceof HTMLElement) ||
    !target.matches(":focus-visible")
  )
    return;
  const toolbar = currentTarget.querySelector("[data-report-toolbar]");
  if (
    !toolbar ||
    toolbar.contains(target) ||
    target.hasAttribute("data-history-heading")
  )
    return;
  // Mantine's segmented controls focus a visually hidden radio beside its label.
  const control =
    target instanceof HTMLInputElement && target.type === "radio"
      ? (target.labels?.[0] ?? target)
      : target;
  const gap =
    control.getBoundingClientRect().top -
    toolbar.getBoundingClientRect().bottom;
  if (gap < 0) window.scrollBy(0, gap - 8);
}

export function useReportPosition(
  period: string,
  onChange: (value: string) => void,
  comparison: ComparisonMode,
  setComparison: (mode: ComparisonMode) => void,
) {
  const shell = useRef<HTMLDivElement>(null);
  const pending = useRef<Position | null>(null);
  const stopRestoring = useRef<(() => void) | undefined>(undefined);

  const revealHistory = useCallback(() => {
    const root = shell.current;
    const heading = root?.querySelector<HTMLElement>("[data-history-heading]");
    if (!root || !heading) return;
    pending.current = null;
    stopRestoring.current?.();
    heading.focus({ preventScroll: true });
    stopRestoring.current = restorePosition(root, {
      section: "history",
      offset: 8,
    });
  }, []);

  function changeComparison(mode: ComparisonMode) {
    if (mode === comparison) return;
    pending.current = shell.current && capturePosition(shell.current, period);
    setComparison(mode);
  }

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
    const report = shell.current;
    report?.addEventListener("focusin", revealFocusedControl);
    return () => {
      window.removeEventListener("scroll", cancelPending);
      report?.removeEventListener("focusin", revealFocusedControl);
    };
  }, []);

  useLayoutEffect(() => {
    const position = pending.current;
    pending.current = null;
    if (shell.current && position?.period === period) {
      stopRestoring.current = restorePosition(shell.current, position);
    }
    return () => stopRestoring.current?.();
  }, [period, comparison]);

  return { shell, changePeriod, changeComparison, revealHistory };
}
