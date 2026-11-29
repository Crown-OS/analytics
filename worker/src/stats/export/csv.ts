type Cell = string | number | null | undefined;

const escapeCell = (cell: Cell) => {
  if (cell === null || cell === undefined) return "";
  const text = String(cell);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows: Cell[][]) =>
  rows.map((row) => `${row.map(escapeCell).join(",")}\r\n`).join("");
