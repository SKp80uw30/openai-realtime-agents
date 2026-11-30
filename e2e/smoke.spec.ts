import { expect, test, type Page } from '@playwright/test';
import { AUTH_STATE_PATH } from './global-setup';

// Fast "is the app usable at all" checks. Each one exists because the thing
// it checks has broken in production before:
//   - a render-time crash froze the orb and killed every control (2026-11-29)
//   - the settings dropdown rendered behind the orb (2026-11-29)
//   - the orb overflowed its row and vanished on short screens (2026-09-12,
//     docs/orb-layout.md)

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test.describe('signed out', () => {
  test('landing renders with a working sign-in button', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Login with Google' })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

// Short window first: that's where layout bugs show up before phones do.
const VIEWPORTS = [
  { width: 1280, height: 540 },
  { width: 430, height: 932 },
  { width: 1440, height: 700 },
];

for (const viewport of VIEWPORTS) {
  test.describe(`signed in @ ${viewport.width}x${viewport.height}`, () => {
    test.use({ storageState: AUTH_STATE_PATH, viewport });

    test('page renders without crashing', async ({ page }) => {
      const errors = collectPageErrors(page);
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
      await expect(page.getByRole('img', { name: /orb/i })).toBeVisible();
      expect(errors).toEqual([]);
    });

    test('orb is animating', async ({ page }) => {
      await page.goto('/');
      const orb = page.getByRole('img', { name: /orb/i });
      await expect(orb).toBeVisible();
      await page.waitForTimeout(1500);
      const first = await orb.screenshot();
      await page.waitForTimeout(1500);
      const second = await orb.screenshot();
      expect(first.equals(second), 'orb looks frozen: two frames 1.5s apart are identical').toBe(false);
    });

    test('orb stays on screen and inside its row', async ({ page }) => {
      await page.goto('/');
      // The skills checklist in the dock loads after first paint, which grows
      // the dock and reflows the orb. Measure until the layout settles (a
      // transient mid-reflow overlap is not a bug; a lasting one is).
      const layoutProblems = async () => {
        const [orb, row, dock] = await Promise.all([
          page.getByRole('img', { name: /orb/i }).boundingBox(),
          page.getByTestId('orb-row').boundingBox(),
          page.getByTestId('action-dock').boundingBox(),
        ]);
        if (!orb || !row || !dock) return ['orb, orb row, or dock not rendered'];
        const problems: string[] = [];
        const orbBottom = Math.round(orb.y + orb.height);
        if (orb.y < 0) problems.push(`orb clipped off the top (top=${Math.round(orb.y)})`);
        if (orbBottom > dock.y + 1) problems.push(`orb overlaps the dock (orb bottom=${orbBottom}, dock top=${Math.round(dock.y)})`);
        if (orb.height <= 40) problems.push(`orb collapsed (height=${Math.round(orb.height)})`);
        if (orb.y < row.y - 1) problems.push(`orb above its row (orb top=${Math.round(orb.y)}, row top=${Math.round(row.y)})`);
        return problems;
      };
      await expect.poll(layoutProblems, { timeout: 10_000 }).toEqual([]);
    });

    test('settings menu opens above the orb and its items are clickable', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Settings' }).click();
      for (const name of [/Connected tools/, /Sign out/]) {
        const item = page.getByRole('menuitem', { name });
        await expect(item).toBeVisible();
        const onTop = await item.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return hit !== null && el.contains(hit);
        });
        expect(onTop, `"${name}" is covered by another element`).toBe(true);
      }
    });

    test('tools panel and Google connect panel open', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('menuitem', { name: /Connected tools/ }).click();
      await expect(page.getByRole('heading', { name: 'Tools' })).toBeVisible();
      await page.getByRole('button', { name: 'Connect a tool' }).click();
      await expect(page.getByRole('button', { name: 'Authorize Google Workspace' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Save Server' })).toBeVisible();
    });
  });
}
