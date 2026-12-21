import { describe, expect, test } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PHONE_QUERY, SIDE_QUERY, chooseShell } from "./shell.ts";

const phone = (query: string) => query === PHONE_QUERY;
const desk = () => false;

describe("chooseShell", () => {
  test("a window the phone query matches gets the phone table", () => {
    expect(chooseShell("", phone)).toBe("phone");
  });

  test("any other window keeps the desktop table", () => {
    expect(chooseShell("", desk)).toBe("desk");
  });

  test("?shell=phone and ?shell=desk override the window", () => {
    expect(chooseShell("?shell=phone", desk)).toBe("phone");
    expect(chooseShell("?shell=desk", phone)).toBe("desk");
    expect(chooseShell("?plain=0&shell=phone", desk)).toBe("phone");
  });

  test("an unknown override is ignored", () => {
    expect(chooseShell("?shell=tablet", desk)).toBe("desk");
    expect(chooseShell("?shell=tablet", phone)).toBe("phone");
  });

  test("the query is a coarse pointer and under 768 px wide or at most 500 px high", () => {
    // A narrow desktop window has a fine pointer and keeps the desktop table.
    expect(PHONE_QUERY).toBe(
      "(pointer: coarse) and (max-width: 767px), (pointer: coarse) and (max-height: 500px)",
    );
  });
});

test("every style sheet for a phone has the query that chooses the phone table", () => {
  const client = join(import.meta.dirname, "..");
  const rules = readdirSync(client, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css"))
    .flatMap((file) =>
      (readFileSync(join(client, file), "utf8").match(/@media[^{]*pointer: coarse[^{]*/g) ?? [])
        .map((rule) =>
          rule
            .replace(/^@media/, "")
            .replace(/\s+/g, " ")
            .trim(),
        )
        // The rules of a phone on its side alone are held to `SIDE_QUERY` below.
        .filter((query) => !query.includes("orientation"))
        .map((query) => ({ file, query })),
    );
  expect(rules).toHaveLength(5);
  expect(rules.filter(({ query }) => query !== PHONE_QUERY)).toEqual([]);
});

test("every style sheet means the same phone on its side as `useOnSide`", () => {
  const client = join(import.meta.dirname, "..");
  const sheets = readdirSync(client, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".css"),
  );
  const width = SIDE_QUERY.replace(/ and \(max-height.*/, "");
  const rules = sheets.flatMap((file) =>
    (
      readFileSync(join(client, file), "utf8").match(/@media[^{]*orientation: landscape[^{]*/g) ??
      []
    )
      // Collapsed: a long query may be written over two lines.
      .map((rule) => `${file}: ${rule.replace(/\s+/g, " ")}`),
  );
  expect(rules.length).toBeGreaterThan(5);
  expect(rules.filter((rule) => !rule.includes(width))).toEqual([]);
});
