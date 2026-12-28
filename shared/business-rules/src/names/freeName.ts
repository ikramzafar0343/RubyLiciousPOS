/** "Cola", then "Cola (2)", "Cola (3)" and so on, for when two devices add the same name. Never too long. */
export function numberedName(name: string, copy: number, maxLength: number): string {
  if (copy === 1) return name;
  const ending = ` (${copy})`;
  // By characters, not by code units, so an emoji is never cut in half.
  let start = Array.from(name);
  while (start.join('').length + ending.length > maxLength) start = start.slice(0, -1);
  return `${start.join('').trimEnd()}${ending}`;
}
