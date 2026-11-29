export const naiveIso = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 19);
