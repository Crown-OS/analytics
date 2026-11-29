export const usesPageRegex = (path: string) =>
  path.includes("*") || path.includes("|");

export const splitPagePatterns = (expression: string) =>
  expression.split(/(?<!\\)\|/);

const escapeGlob = (pattern: string) =>
  pattern.replace(/[[?]/g, (char) => `[${char}]`);

export const pageGlobs = (expression: string) =>
  splitPagePatterns(expression).map((pattern) =>
    escapeGlob(pattern.replace(/\\\|/g, "|")).replace(/\*\*/g, "*"),
  );

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");

export const pageRegex = (expression: string) =>
  `^(?:${splitPagePatterns(expression)
    .map((pattern) =>
      escapeRegex(pattern.replace(/\\\|/g, "|"))
        .replace(/\\\*\\\*/g, ".*")
        .replace(/\\\*/g, ".*"),
    )
    .join("|")})$`;
