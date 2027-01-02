const listeners = new Map<string, (item: string, i: number) => void>();

/**
 * Used to store the ItemSelect component's `handleItemSelect` function.
 * 
 * # Options
 * - key: the identifier (`itemSelectMapKey` component property) given to the component.
 * - fn: the `handleItemSelect` function.
 */
export const storeItemSelect = (options: { key: string, fn: (item: string, i: number) => void }) => {
  listeners.set(options.key, options.fn);

  return () => listeners.delete(options.key);
};

/**
 * Used to call the stored ItemSelect component's `handleItemSelect` function.
 * 
 * # Options
 * - key: the identifier (`itemSelectMapKey` component property) given to the component.
 * - listItem: the value of the list item you want to select when this function is called.
 * - i: the index of the value to be selected in the list.
 */
export const callItemSelect = (options: { key: string, listItem: string, i: number }) => {
  const fn = listeners.get(options.key);
  if (!fn) return;

  fn(options.listItem, options.i);
};