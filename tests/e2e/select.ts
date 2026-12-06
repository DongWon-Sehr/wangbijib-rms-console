import { expect, type Locator } from '@playwright/test';

/** Open a shared `<Select>` (by its trigger) and click the option with `value` or `{ label }`. */
export async function chooseOption(trigger: Locator, option: string | { label: string }) {
  await trigger.click();
  const list = openList(trigger);
  await (typeof option === 'string'
    ? list.locator(`[role="option"][data-value="${option}"]`)
    : list.getByRole('option', { name: option.label, exact: true })
  ).click();
  await expect(list).toHaveCount(0);
  if (typeof option === 'string') await expect(trigger).toHaveAttribute('data-value', option);
}

/** The listbox of an open `<Select>` (only one is ever open). */
export function openList(trigger: Locator) {
  return trigger.page().getByRole('listbox');
}
