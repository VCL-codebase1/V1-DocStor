import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const screenshotDir = process.env.PLAYWRIGHT_SCREENSHOT_DIR;

async function capture(page: import('@playwright/test').Page, fileName: string): Promise<void> {
  if (!screenshotDir) return;
  mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: join(screenshotDir, fileName), fullPage: true });
}

test.describe('V1-DocStor PROMPT-002A UI/UX Refinement Suite', () => {
  test('verifies shell, dashboard, document library, sign-in, responsive viewports, and zero console errors', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Dashboard — expanded sidebar (1440px)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard', { waitUntil: 'networkidle' });

    const logo = page.getByAltText('Docstor').first();
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    const sider = page.getByTestId('desktop-sider');
    await expect(sider.getByText('Workspace', { exact: true })).toBeVisible();
    await expect(sider.getByText('Governance', { exact: true })).toBeVisible();
    await expect(sider.getByText('Administration', { exact: true })).toBeVisible();
    await expect(sider.getByText('Register Document')).toBeVisible();

    await expect(page.getByText('Total documents')).toBeVisible();
    await expect(page.getByText('Pending approvals')).toBeVisible();
    await expect(page.getByText('Expiring / expired')).toBeVisible();
    await expect(page.getByText('Overdue reviews')).toBeVisible();
    await expect(page.getByText('Documents by company')).toBeVisible();
    await expect(page.getByText('Document lifecycle')).toBeVisible();
    await expect(page.getByText('Effective', { exact: true })).toBeVisible();
    await expect(page.getByText(/Approved \(/)).toBeVisible();

    const newDocBtn = page.getByRole('button', { name: /New document/i });
    await expect(newDocBtn).toBeDisabled();

    // Verify sidebar nav typography (13px / 500)
    const navItem = sider.locator('.ant-menu-item').nth(1);
    const navStyles = await navItem.evaluate((el) => {
      const style = window.getComputedStyle(el);
      return { fontSize: style.fontSize, fontWeight: style.fontWeight };
    });
    expect(navStyles.fontSize).toBe('13px');
    expect(navStyles.fontWeight).toBe('500');

    // Verify mathematical consistency & dynamic company scoping via sidebar dropdown
    await expect(page.getByText('Status distribution across 12 controlled records')).toBeVisible();
    const companySelect = page.getByLabel('Company scope selector (Demo)');
    await companySelect.click();
    await page.getByRole('menuitem', { name: 'Meridian Holdings' }).click();
    await expect(page.getByText('Status distribution across 5 controlled records')).toBeVisible();
    await companySelect.click();
    await page.getByRole('menuitem', { name: 'All companies' }).click();
    await expect(page.getByText('Status distribution across 12 controlled records')).toBeVisible();
    await page.waitForTimeout(250);

    // Verify zero vertical scroll in sidebar at 1440x900 and 1366x768
    const navScroll = page.getByTestId('sidebar-nav-scroll');
    expect(await navScroll.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);

    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, '01-dashboard-expanded.png');

    // Verify no internal engineering terminology leaks into user-facing screens
    await expect(page.getByText(/PROMPT-\d+/i)).toHaveCount(0);

    // 2. Dashboard — collapsed sidebar (zero vertical scroll + symbol-only logo)
    const toggleBtn = page.getByTestId('sidebar-toggle');
    await toggleBtn.click();
    await expect(sider).toHaveClass(/ant-layout-sider-collapsed/);
    expect(await navScroll.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    const collapsedLogo = sider.getByAltText('Docstor');
    await expect(collapsedLogo).toHaveAttribute('src', /docstor-symbol/);
    await expect
      .poll(() => collapsedLogo.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);

    // Check zero vertical scroll at 1366x768 laptop height too
    await page.setViewportSize({ width: 1366, height: 768 });
    expect(await navScroll.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
    await toggleBtn.click();
    await expect(sider).not.toHaveClass(/ant-layout-sider-collapsed/);
    expect(await navScroll.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);

    await page.setViewportSize({ width: 1440, height: 900 });
    await toggleBtn.click();
    await expect(sider).toHaveClass(/ant-layout-sider-collapsed/);
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, '02-dashboard-collapsed.png');
    await toggleBtn.click();
    await expect(sider).not.toHaveClass(/ant-layout-sider-collapsed/);

    // 3. Dashboard — empty state
    await page.goto('/dashboard?state=empty', { waitUntil: 'networkidle' });
    await expect(page.getByText('No dashboard activity yet')).toBeVisible();
    await capture(page, '03-dashboard-empty.png');

    // 4. Document Library — populated
    await page.goto('/documents', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Document Library' })).toBeVisible();
    await expect(page.getByText(/PROMPT-\d+/i)).toHaveCount(0);
    await expect(page.getByText('Recent folders')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'All documents' })).toBeVisible();
    await expect(page.getByText('All files')).toHaveCount(0);
    for (const col of [
      'Document name',
      'Company',
      'Owner',
      'Revision',
      'Status',
      'Classification',
      'Last modified',
      'Actions',
    ]) {
      await expect(page.getByRole('columnheader', { name: col })).toBeVisible();
    }
    const firstRowHeight = await page
      .locator('tbody tr[data-row-key]')
      .first()
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(firstRowHeight).toBeLessThanOrEqual(60);
    await capture(page, '04-document-library-populated.png');

    // Verify nested folder navigation and breadcrumbs
    await page.getByRole('button', { name: /Corporate Policies/i }).click();
    const folderBreadcrumb = page.getByLabel('Folder navigation breadcrumb');
    await expect(folderBreadcrumb.getByRole('button', { name: 'All documents' })).toBeVisible();
    await expect(folderBreadcrumb.getByText('Corporate Policies')).toBeVisible();
    await expect(page.getByRole('button', { name: /Information Security/i })).toBeVisible();
    await expect(page.getByText('MHL-POL-0001')).toBeVisible();
    await expect(page.getByText('CLL-ADM-0002')).toBeVisible();

    await page.getByRole('button', { name: /Information Security/i }).click();
    await expect(
      folderBreadcrumb.getByRole('button', { name: 'Corporate Policies' }),
    ).toBeVisible();
    await expect(folderBreadcrumb.getByText('Information Security')).toBeVisible();
    await expect(page.getByText('NSA-SEC-0005')).toBeVisible();
    await expect(page.getByText('MHL-POL-0018')).toBeVisible();

    await folderBreadcrumb.getByRole('button', { name: 'Corporate Policies' }).click();
    await expect(page.getByRole('button', { name: /Information Security/i })).toBeVisible();

    await folderBreadcrumb.getByRole('button', { name: 'All documents' }).click();
    await expect(page.getByText('Recent folders')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'All documents' })).toBeVisible();

    // Switch to Grid view and back to List view
    await page.getByLabel('Grid view').click();
    await expect(page.getByText('MHL-POL-0001 · Rev. 2.0')).toBeVisible();
    await page.getByLabel('List view').click();

    // 5. Document Library — selected documents + bulk toolbar
    const rowCheckboxes = page.locator('tbody tr[data-row-key] .ant-checkbox-wrapper');
    await rowCheckboxes.nth(0).click();
    await rowCheckboxes.nth(1).click();
    const bulkBar = page.getByTestId('bulk-action-bar');
    await expect(bulkBar).toBeVisible();
    await expect(bulkBar.getByText('2 documents selected')).toBeVisible();
    await capture(page, '05-document-library-selected.png');
    await bulkBar.getByRole('button', { name: 'Clear selection' }).click();
    await expect(bulkBar).toHaveCount(0);

    // 6. Document Library — empty state via search
    const searchInput = page.getByLabel('Search documents');
    await searchInput.fill('NON-EXISTENT-DOC-999');
    await expect(page.getByText('No matching documents found')).toBeVisible();
    await capture(page, '06-document-library-empty.png');
    await page.getByRole('button', { name: 'Reset Library View' }).click();
    await expect(page.getByText('MHL-POL-0001')).toBeVisible();

    // Check unavailable route handling without internal terminology
    await page.goto('/organisation', { waitUntil: 'networkidle' });
    await expect(page.getByText('Organisation is not yet enabled')).toBeVisible();
    await expect(page.getByText(/PROMPT-\d+/i)).toHaveCount(0);

    await page.goto('/documents/register', { waitUntil: 'networkidle' });
    await expect(page.getByText('Register Document is not yet enabled')).toBeVisible();

    // 7. Sign-in — desktop (1440px)
    await page.goto('/login', { waitUntil: 'networkidle' });
    await expect(page.getByText(/PROMPT-\d+/i)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.getByText('Powered by VethanCon Technologies Limited')).toBeVisible();
    await expect(page.getByText('Store. Control. Secure.')).toBeVisible();
    await expect(page.getByText(/VCGL/i)).toHaveCount(0);
    await expect(page.getByText(/company SSO/i)).toHaveCount(0);
    await expect(page.getByText(/Keep me signed in/i)).toHaveCount(0);

    await capture(page, '07-signin-desktop.png');

    // Verify clean single focus ring on email and password inputs
    const emailInput = page.getByPlaceholder('name@company.com');
    await emailInput.focus();
    expect(await emailInput.evaluate((el) => window.getComputedStyle(el).outlineStyle)).toBe(
      'none',
    );

    const passwordInput = page.getByPlaceholder('Enter your password');
    await passwordInput.focus();
    expect(await passwordInput.evaluate((el) => window.getComputedStyle(el).outlineStyle)).toBe(
      'none',
    );
    await capture(page, '10-signin-input-focus.png');

    // 7b. Sign-in — wide desktop (1920px)
    await page.setViewportSize({ width: 1920, height: 1080 });
    await capture(page, '09-signin-desktop-1920.png');

    // 8. Sign-in — mobile (390px)
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    const loginOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(loginOverflow).toBe(false);
    await capture(page, '08-signin-mobile.png');

    // Validate form error & honest pending-auth submission on desktop
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Enter your work email address.')).toBeVisible();

    await page.getByPlaceholder('name@company.com').fill('user@example.com');
    await page.getByPlaceholder('Enter your password').fill('placeholder-check');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Authentication pending integration')).toBeVisible();
    expect(page.url()).toContain('/login');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('verifies zero horizontal overflow and drawer navigation across all viewports (1920 to 390)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    for (const width of [1920, 1440, 1280, 1024, 768, 390]) {
      for (const route of ['/dashboard', '/documents', '/login']) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow).toBe(false);
      }
    }

    // Tablet (768px) & mobile (390px) dashboard captures + drawer toggle
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    await capture(page, '12-dashboard-tablet-768.png');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    await capture(page, '11-dashboard-mobile-390.png');
    await page.getByTestId('sidebar-toggle').click();
    await expect(page.getByRole('dialog').getByText('Document Library')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
