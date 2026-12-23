/** Copies text; resolves false instead of rejecting when the clipboard is denied (no permission, unfocused page, plain http). */
export const copyText = (text: string): Promise<boolean> =>
  navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false);
