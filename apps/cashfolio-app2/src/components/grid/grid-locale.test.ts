import { expect, it } from "vitest";
import { getGridLocaleText, getGridUserLocale } from "./grid-locale";

it("keeps page overrides local while switching filter and keyboard prompts", () => {
  const de = getGridLocaleText("de", { ariaRowSelect: "Zeile einbeziehen" });
  expect(de.ariaRowSelect).toBe("Zeile einbeziehen");
  expect(de.contains).toBe("Enthält");
  expect(de.ariaFilterColumn).toContain("Filter");
  expect(getGridLocaleText("de").ariaRowSelect).not.toBe(de.ariaRowSelect);
  const es = getGridLocaleText("es");
  expect(es.contains).toBe("Contiene");
  expect(es.ariaFilterColumn).toContain("filtro");
  expect(es.ariaSelectAllRowCells).toContain("Presiona");
  expect(getGridLocaleText("en").notEqual).toBe("Does Not Equal");
  expect(getGridUserLocale({ userLocale: "en-CH" })).toBe("en-CH");
  expect(getGridUserLocale(null)).toBe("en-US");
});
