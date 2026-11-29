import { test, expect } from '@playwright/test';
import { USERS } from './fixtures';

test('logout revokes the token and closes the second tab', async ({ page, context, request }) => {
  await page.goto('/login');
  await page.getByPlaceholder('Kullanıcı adınızı girin').fill(USERS.student.username);
  await page.getByPlaceholder('••••••••').fill(USERS.student.password);
  await page.getByRole('button', { name: /Giriş Yap/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const token = await page.evaluate(() => localStorage.getItem('token'));
  const second = await context.newPage();
  await second.goto('/dashboard');
  await expect(second.getByRole('button', { name: 'Çıkış Yap' })).toBeVisible();
  await page.getByRole('button', { name: 'Çıkış Yap' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(second).toHaveURL(/\/login$/);
  const response = await request.get('http://localhost:8000/api/me/', {
    headers: { Authorization: `Token ${token}` },
  });
  expect(response.status()).toBe(401);
});
