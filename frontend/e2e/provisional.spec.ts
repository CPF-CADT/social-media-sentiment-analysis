import {test,expect} from '@playwright/test';

test('private FastText creator reads genuine results', async ({page})=>{
  test.skip(!process.env.FT_CREATOR_EMAIL || !process.env.FT_CREATOR_PASSWORD || !process.env.FT_VIDEO_ID,'Needs private seeded creator');
  test.setTimeout(180000);
  await page.goto('/#/login');
  await page.locator('#login-email').fill(process.env.FT_CREATOR_EMAIL!);
  await page.getByLabel(/^Password/i).fill(process.env.FT_CREATOR_PASSWORD!);
  const submit=page.getByRole('button',{name:'Sign in'});
  const signIn=async()=>{
    const login=page.waitForResponse(r=>r.url().endsWith('/auth/login'));
    await submit.click();
    return login;
  };
  let session=await signIn();
  if(session.status()===429){
    await expect(submit).toBeEnabled({timeout:70000});
    session=await signIn();
  }
  expect(session.status()).toBe(200);
  await expect(page.getByText(/Provisional FastText · Private test only/)).toBeVisible();
  await page.goto('/#/try');
  await page.locator('textarea').first().fill('I really enjoyed this video.');
  const predicted=page.waitForResponse(r=>r.url().endsWith('/predict'));
  await page.getByRole('button',{name:'Analyze',exact:true}).click();
  const response=await predicted;
  expect(response.status()).toBe(200);
  const result=await response.json();
  expect(result.model_version).toMatch(/^provisional-fasttext-/);
  expect(result.prediction.status).toBe('scored');
  await expect(page.getByText(new RegExp(result.prediction.label,'i')).first()).toBeVisible();
  await page.goto('/#/videos/'+process.env.FT_VIDEO_ID);
  await page.getByRole('link',{name:/Open in Comment Explorer/i}).click();
  await expect(page.getByRole('button',{name:/Report wrong label/i}).first()).toBeVisible();
  await page.goto('/#/compare');
  for (const name of [/Music and editing/i,/Sound quality/i]) {
    await page.getByRole('button',{name,pressed:false}).first().click();
  }
  await expect(page.getByText(/Sentiment breakdown comparison/i)).toBeVisible();
  await page.goto('/#/reports');
  await expect(page.getByText(/PDF/i).first()).toBeVisible();
  await expect(page.getByText(/CSV/i).first()).toBeVisible();
});
