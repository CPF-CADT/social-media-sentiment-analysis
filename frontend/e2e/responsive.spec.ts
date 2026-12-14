import AxeBuilder from '@axe-core/playwright';
import {test,expect} from '@playwright/test';

test('responsive sign-in and private dashboard',async({page})=>{
  test.skip(!process.env.FT_CREATOR_EMAIL || !process.env.FT_CREATOR_PASSWORD,'Local acceptance only');
  test.setTimeout(150000);
  await page.goto('/#/login');
  for(const view of ['login','dashboard']){
    if(view==='dashboard'){
      await page.locator('#login-email').fill(process.env.FT_CREATOR_EMAIL!);
      await page.getByLabel(/^Password/i).fill(process.env.FT_CREATOR_PASSWORD!);
      await page.getByRole('button',{name:'Sign in'}).click();
      await expect(page.getByText(/Provisional FastText · Private test only/)).toBeVisible();
      await expect(page.getByRole('heading',{level:1})).toBeVisible();
    }
    for(const width of [375,768,1440]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>document.fonts.ready);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
      const severe=result.violations.filter(v=>['critical','serious'].includes(v.impact??'')).map(v=>[v.id,v.nodes.map(n=>n.target)]);
      console.log(view,width,overflow,JSON.stringify(severe));
      expect.soft(overflow).toBeLessThanOrEqual(0);
      expect.soft(severe).toEqual([]);
    }
  }
});
