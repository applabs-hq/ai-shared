// Signs in through the real sign-in page in a clean browser and screenshots the
// result. Playwright resolves from the repo's own node_modules.
// Usage: node signin.mjs <app url> <email> <password> <evidence dir>
// EXAMPLE labels and text: match them to the real app.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [appUrl, email, password, out] = process.argv.slice(2);
const errors = [];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${appUrl}/login`);
  await page.getByLabel('Email').waitFor({ timeout: 30000 });
  await page.screenshot({ path: join(out, '01-sign-in.png') });
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('AB Test Cafe').first().waitFor({ timeout: 30000 });
  await page.screenshot({ path: join(out, '02-dashboard.png'), fullPage: true });
} catch (e) {
  // One line, so the kit's Fail message stays readable.
  console.error(String(e.message || e).split('\n')[0]);
  process.exitCode = 1;
} finally {
  writeFileSync(join(out, 'console-errors.txt'), errors.join('\n'));
  await browser.close();
}
