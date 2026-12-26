import {test,expect} from '@playwright/test';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

test('three workspaces share quiet surfaces and retain their navigation on desktop and mobile',async({browser,request,baseURL})=>{
 for(const [role,phone,screen,title]of [
  ['office','92345678','office-inbox','任務'],
  ['worker','91234567','worker-tasks','我的任務'],
  ['research','93456789','','所選期間暫無服務單交接數據'],
 ]){
  const login=await request.post('/api/auth/sign-in/phone-number',{headers:{Origin:baseURL!},data:{phoneNumber:'+852'+phone,password:process.env.E2E_PASSWORD}});
  expect(login.ok()).toBeTruthy();
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.addInitScript(token=>sessionStorage.setItem('ct-tab-session-v1',token),login.headers()['set-auth-token']);
  const page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(role==='research'?'/research':'/?screen='+screen+'&lang=zh-HK');
  await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible({timeout:30000});
  if(role==='office'){
   const nav=await page.locator('.ux-office-nav').boundingBox(),main=await page.locator('.ux-main').boundingBox();
   expect(nav!.x+nav!.width).toBeLessThanOrEqual(main!.x+1);
   await expect(page.getByRole('button',{name:'登出帳戶',exact:true})).toBeInViewport();
   await expect(page.locator('.ux-grid-scroll').first()).toHaveCSS('border-radius','18px');
  }
  if(role==='research'){
   await expect(page.getByRole('navigation',{name:'研究工作台分頁'}).getByRole('button',{name:'行為觀察'})).toBeVisible();
   await expect(page.getByTestId('research-overview-panel')).toHaveAttribute('data-ui-state','empty');
  }
  await page.screenshot({path:join(tmpdir(),'chittat-ui-'+role+'-desktop.png')});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if(role==='worker'){
   const nav=page.getByRole('navigation',{name:'主要導覽',exact:true});
   await expect(nav).toHaveCSS('position','fixed');
   for(const name of ['草稿','我的','任務']){
    const button=nav.getByRole('button',{name:new RegExp('^'+name+'(?: |$)')});await button.click();
    await expect(button).toHaveAttribute('aria-current','page');
    await expect(button).toHaveCSS('-webkit-tap-highlight-color','rgba(0, 0, 0, 0)');
   }
  }
  await page.screenshot({path:join(tmpdir(),'chittat-ui-'+role+'-mobile.png')});
  expect(errors).toEqual([]);await context.close();
 }
});
