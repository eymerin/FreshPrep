/** Ticked items go after the rest, each in the order it had. An item never crosses a heading, which says what it belongs to. */
export function doneLast<T>(items: T[], isDone: (item: T) => boolean, isHeading: (item: T) => boolean = () => false): T[] {
  const out: T[] = [];
  let done: T[] = [];
  for (const item of items) {
    if (isHeading(item)) { out.push(...done, item); done = []; }
    else if (isDone(item)) done.push(item);
    else out.push(item);
  }
  return [...out, ...done];
}
