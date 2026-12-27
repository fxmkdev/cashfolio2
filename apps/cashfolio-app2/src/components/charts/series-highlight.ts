// Keep the pre-v15 hover contrast without adding a glow to the active item.
const highlightedItem = { glow: { enabled: false } };
const unhighlightedSeries = { opacity: 0.2 };

export const seriesHighlight = {
  marker: { highlightedItem, unhighlightedSeries },
  bar: {
    highlightedItem,
    unhighlightedItem: { opacity: 0.6 },
    unhighlightedSeries,
  },
  donut: {
    highlightedItem,
    unhighlightedItem: { opacity: 0.2 },
    unhighlightedSeries,
  },
  waterfall: { highlightedItem, unhighlightedItem: { opacity: 0.2 } },
  sankey: { highlightedItem, unhighlightedItem: { opacity: 0.5 } },
};
