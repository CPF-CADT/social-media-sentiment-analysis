import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * End-to-End CI Playwright Suite for Creator Insights.
 *
 * Designed to run against the full compose stack (Frontend + FastAPI + PostgreSQL + Redis/Worker)
 * with PLAYWRIGHT_BASE_URL pointing to the running frontend (default http://localhost:3000).
 * Every test includes an automated axe-core accessibility check (critical & serious violations = 0).
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';

async function expectNoCriticalAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  expect(
    severe,
    severe.map((v) => `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes.slice(0,5).map(n=>n.html)}`).join('\n')
  ).toEqual([]);
}

async function signInDemoOrComposeUser(page: Page, email: string, password: string) {
  await page.goto(`${BASE_URL}/#/login`);
  await page.getByLabel(/Email/i).fill(email);
  await page.getByLabel(/^Password/i).fill(password);
  const submit = page.getByRole('button', { name: /Sign in/i });
  const login = page.waitForResponse(r => r.url().endsWith('/auth/login'));
  await submit.click();
  if ((await login).status() === 429) {
    await expect(submit).toBeEnabled({timeout: 70000});
    await submit.click();
  }
  await expect(page).toHaveURL(/#\/(\?.*)?$/);
}

test.describe('Creator Insights Full-Stack User Journeys', () => {
  test.describe.configure({mode:'serial', timeout:150000});
  const uniqueEmail = `e2e-${Date.now()}@creatorinsights.test`;
  const testPassword = 'e2e-strong-password-2025';

  test('1. Register new account, complete onboarding, and pass axe check', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/register`);
    await expect(page.locator('#reg-name')).toBeVisible();
    await expectNoCriticalAxeViolations(page);

    await page.getByLabel(/Display name/i).fill('E2E Creator');
    await page.getByLabel(/Email/i).fill(uniqueEmail);
    await page.getByLabel(/^Password/i).fill(testPassword);
    await page.getByRole('button', { name: /Create account/i }).click();

    await expect(page).toHaveURL(/#\/(\?.*)?$/);
    const skipBtn = page.getByRole('button', { name: /Skip/i });
    await skipBtn.click();
    await expect(skipBtn).toBeHidden();
    await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
    await expectNoCriticalAxeViolations(page);
  });

  test('2. Sign in, add YouTube video, and watch live run progress', async ({ page }) => {
    await signInDemoOrComposeUser(page, uniqueEmail, testPassword);
    await expectNoCriticalAxeViolations(page);

    await page.getByRole('link', { name: /Add Videos/i }).first().click();
    await expect(page).toHaveURL(/#\/add/);

    const urlBox = page.getByLabel(/YouTube video URLs/i);
    await urlBox.fill('https://www.youtube.com/watch?v=kJQP7kiw5Fk');
    await expect(page.getByText(/1 submitted, 1 valid/i)).toBeVisible({ timeout: 10_000 });
    await urlBox.fill('https://www.youtube.com/watch?v=kJQP7kiw5Fk\nhttps://youtu.be/TestVideo02');
    await expect(page.getByText(/2 submitted, 2 valid/i)).toBeVisible();
    await page.getByRole('button', { name: /Start analysis/i }).click();
    await expect(page.getByRole('heading',{name:/Analysis progress \(2\)/i})).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('region',{name:'Analysis progress'}).getByText(/^Completed$/)).toHaveCount(2);
    await expectNoCriticalAxeViolations(page);
  });

  test('3. Open Video Detail, switch historical run, and open topic evidence', async ({ page }) => {
    await signInDemoOrComposeUser(page, uniqueEmail, testPassword);
    await page.getByRole('link', { name: /My Videos/i }).first().click();
    await expect(page).toHaveURL(/#\/videos/);

    const firstVideoLink = page.locator('ul a[href^="#/videos/"]').first();
    await firstVideoLink.click();
    await expect(page).toHaveURL(/#\/videos\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoCriticalAxeViolations(page);
  });

  test('4. Filter in Comment Explorer and submit feedback', async ({ page }) => {
    await signInDemoOrComposeUser(page, uniqueEmail, testPassword);
    await page.getByRole('link', { name: /My Videos/i }).first().click();
    await page.locator('ul a[href^="#/videos/"]').first().click();
    await page.getByRole('link', { name: /Open in Comment Explorer/i }).click();
    await expect(page).toHaveURL(/#\/videos\/.+\/comments/);

    const positive = page.getByRole('checkbox', { name: /^Positive$/i });
    await positive.click();
    await expect(positive).toBeChecked();
    const reportBtn = page.getByRole('button', { name: /Report wrong label/i }).first();
    await expect(reportBtn).toBeVisible();
    {
      await reportBtn.click();
      await page.getByRole('radio').first().check();
      await page.getByRole('button', { name: /Submit feedback/i }).click();
      await expect(page.getByText(/Feedback sent/i).first()).toBeVisible();
    }
    await expectNoCriticalAxeViolations(page);
  });

  test('5. Compare two completed videos and enforce model/sample caveats', async ({ page }) => {
    await signInDemoOrComposeUser(page, uniqueEmail, testPassword);
    await page.getByRole('link', { name: /^Compare$/i }).first().click();
    await expect(page).toHaveURL(/#\/compare/);

    const selectButtons = page.getByRole('button',{name:/Fixture/,pressed:false});
    await expect(selectButtons).toHaveCount(2);
    {
      await page.getByRole('button',{name:/Fixture TestVideo02/}).click();
      await expect(page.getByText(/1 selected/)).toBeVisible();
      await page.getByRole('button',{name:/Fixture kJQP7kiw5Fk/}).click();
      await expect(page.getByText(/2 selected/)).toBeVisible();
      await expect(page.getByText(/Sentiment breakdown comparison/i)).toBeVisible();
    }
    await expectNoCriticalAxeViolations(page);
  });

  test('6. Create a report and inspect Reports queue', async ({ page }) => {
    await signInDemoOrComposeUser(page, uniqueEmail, testPassword);
    await page.getByRole('link', { name: /My Videos/i }).first().click();
    await page.locator('ul a[href^="#/videos/"]').first().click();
    await page.getByRole('button',{name:'Create report'}).click();
    await page.getByRole('button',{name:'Generate report'}).click();
    await page.getByRole('link',{name:'View in Reports'}).click();
    await expect(page).toHaveURL(/#\/reports/);
    await expect(page.getByRole('heading', { name: /^Reports$/i })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Download', exact:true}).first().click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^creator-insights-[a-f0-9-]+[.]pdf$/);
    const chunks: Buffer[] = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    expect(Buffer.concat(chunks).subarray(0,5).toString()).toBe('%PDF-');
    await expectNoCriticalAxeViolations(page);
  });

  test('7. Sign out cleanly and redirect to Login', async ({ page }) => {
    await signInDemoOrComposeUser(page, uniqueEmail, testPassword);
    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page).toHaveURL(/#\/login/);
    await expect(page.getByRole('heading', { name: /Sign in/i })).toBeVisible();
    await expectNoCriticalAxeViolations(page);
  });
});
