import {expect, test} from '@playwright/test';

test('isolated administrator can disable and restore a disposable account', async ({page,request}) => {
  const email=process.env.RC_ADMIN_EMAIL;
  const password=process.env.RC_ADMIN_PASSWORD;
  test.skip(process.env.REAL_STACK!=='1' || !email || !password, 'Requires disposable admin credentials');
  const target='rc-admin-subject-'+Date.now()+'@example.org';
  const credentials={email:target,password:crypto.randomUUID()};
  const register=await request.post('/api/v1/auth/register',{data:{...credentials,display_name:'QA Subject'}});
  expect(register.status()).toBe(200);
  const owner=await register.json();
  const headers={Authorization:'Bearer '+owner.access_token};
  expect((await request.get('/api/v1/admin/users',{headers})).status()).toBe(403);
  await page.goto('/#/login');
  await page.locator('#login-email').fill(email!);
  await page.getByLabel(/^Password/i).fill(password!);
  const submit=page.getByRole('button',{name:'Sign in'});
  const signIn=async () => {
    const response=page.waitForResponse(r=>r.url().endsWith('/auth/login'));
    await submit.click();
    return response;
  };
  let session=await signIn();
  if (session.status()===429) {
    await expect(submit).toBeEnabled({timeout:70000});
    session=await signIn();
  }
  expect(session.status()).toBe(200);
  await page.getByRole('link',{name:'Admin',exact:true}).first().click();
  for (const endpoint of ['runs','feedback','models','users']) {
    const res=page.waitForResponse(r=>r.url().includes('/api/v1/admin/'+endpoint));
    await page.getByRole('tab',{name:endpoint,exact:false}).click();
    expect((await res).status()).toBe(200);
  }
  await page.locator('#admin-user-search').fill(target);
  const row=page.getByRole('row').filter({hasText:target});
  for (const action of ['Disable','Enable']) {
    await row.getByRole('button',{name:action,exact:true}).click();
    const change=page.waitForResponse(r=>r.request().method()==='PATCH' && r.url().endsWith('/admin/users/'+owner.user.id));
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    expect((await change).status()).toBe(200);
    expect((await request.get('/api/v1/me',{headers})).status()).toBe(401);
  }
  const authenticate=()=>request.post('/api/v1/auth/login',{data:credentials});
  let login=await authenticate();
  if (login.status()===429) {
    const seconds=Number(login.headers()['retry-after']);
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThanOrEqual(60);
    await new Promise(resolve=>setTimeout(resolve,seconds*1000));
    login=await authenticate();
  }
  expect(login.status()).toBe(200);
  const remove=await request.delete('/api/v1/me',{headers:{Authorization:'Bearer '+(await login.json()).access_token},data:{email:target}});
  expect(remove.status()).toBe(204);
});
