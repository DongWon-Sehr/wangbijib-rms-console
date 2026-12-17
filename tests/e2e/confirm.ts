import { expect, type Page } from '@playwright/test';

/** Answers the shared confirm dialog (ConfirmDialog) and waits for it to close. */
export async function answerConfirm(page: Page, ok: boolean, contains?: string) {
  const dialog = page.getByTestId('confirm-dialog');
  await expect(dialog).toBeVisible();
  if (contains) await expect(dialog).toContainText(contains);
  await dialog.getByTestId(ok ? 'confirm-dialog-ok' : 'confirm-dialog-cancel').click();
  await expect(dialog).toHaveCount(0);
}
