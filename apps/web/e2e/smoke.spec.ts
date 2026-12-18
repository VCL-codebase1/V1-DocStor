import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const screenshotDir = process.env.PLAYWRIGHT_SCREENSHOT_DIR;

async function captureScreenshot(
  page: import('@playwright/test').Page,
  filename: string,
): Promise<void> {
  if (!screenshotDir) return;
  mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: join(screenshotDir, filename), fullPage: true });
}

test.describe('V1-DocStor Foundation Smoke Tests', () => {
  test('renders dashboard, brand theme, sidebar collapse, document library search, and responsive mobile layout without console errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // 1. Desktop dashboard rendering & brand theme check
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByText('Demonstration Preview Mode')).toBeVisible();
    await expect(page.getByText('Total Documents')).toBeVisible();
    await expect(page.getByText('Recent Document Activity')).toBeVisible();
    await expect(page.getByText('Documents by Category')).toBeVisible();

    // Verify sidebar groups
    const sider = page.getByTestId('desktop-sider');
    await expect(sider.getByText('Workspace', { exact: true })).toBeVisible();
    await expect(sider.getByText('Governance', { exact: true })).toBeVisible();
    await expect(sider.getByText('Administration', { exact: true })).toBeVisible();

    // Verify official primary brand colour (#764E01 -> rgb(118, 78, 1)) is applied on primary CTA
    const primaryButton = page.getByRole('button', { name: /Open Document Library/i });
    await expect(primaryButton).toBeVisible();
    const bgColor = await primaryButton.evaluate(
      (el) => window.getComputedStyle(el).backgroundColor,
    );
    expect(bgColor).toBe('rgb(118, 78, 1)');

    await captureScreenshot(page, 'dashboard-expanded.png');

    // 2. Sidebar collapse
    const toggleBtn = page.getByTestId('sidebar-toggle');
    await toggleBtn.click();
    await expect(sider).toHaveClass(/ant-layout-sider-collapsed/);
    await captureScreenshot(page, 'sidebar-collapsed.png');

    // Re-expand sidebar
    await toggleBtn.click();
    await expect(sider).not.toHaveClass(/ant-layout-sider-collapsed/);

    // 3. Navigate via sidebar to Document Library & verify columns + search
    await page.getByRole('menuitem', { name: /Document Library/i }).click();
    await page.waitForURL('**/documents');
    await expect(page.getByRole('heading', { name: 'Document Library' })).toBeVisible();

    const expectedColumns = [
      'Document Reference',
      'Document Title',
      'Category',
      'Company',
      'Department',
      'Revision',
      'Classification',
      'Status',
      'Last Updated',
    ];
    for (const columnTitle of expectedColumns) {
      await expect(page.getByRole('columnheader', { name: columnTitle })).toBeVisible();
    }

    await captureScreenshot(page, 'document-library.png');

    // Search filtering
    const searchInput = page.getByLabel('Search documents');
    await searchInput.fill('VHL-POL-001');
    await expect(page.getByText('VHL-POL-001')).toBeVisible();
    await expect(page.getByText('VES-SOP-012')).toHaveCount(0);

    // Empty state on unmatched query
    await searchInput.fill('NON-EXISTENT-DOC-999');
    await expect(page.getByText('No matching documents found')).toBeVisible();

    // Reset filters
    await page.getByRole('button', { name: 'Reset Filters' }).click();
    await expect(page.getByText('VES-SOP-012')).toBeVisible();

    // 4. Responsive mobile layout check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await expect(page.getByTestId('desktop-sider')).toHaveCount(0);
    await expect(page.getByTestId('sidebar-toggle')).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    await captureScreenshot(page, 'responsive-mobile.png');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
