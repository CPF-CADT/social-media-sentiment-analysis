import {test,expect} from '@playwright/test';

for (const role of ['Demo User','Demo Administrator']) {
  test(role + ' explicit preview login', async ({page}) => {
    let calls=0;
    page.on('request',r=>{ if(r.url().includes('/api/v1/')) calls++; });
    await page.goto('/#/login');
    await page.getByRole('button',{name:role,exact:true}).click();
    await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
    await page.goto('/#/admin');
    if(role==='Demo Administrator') await expect(page.getByRole('heading',{level:1})).toContainText(/admin/i);
    else await expect(page.getByText(/Administrator role is required/)).toBeVisible();
    expect(calls).toBe(0);
  });
}
