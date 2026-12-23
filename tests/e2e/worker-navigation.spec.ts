import {test,expect,type Page,type APIRequestContext} from '@playwright/test';
import {completeFields,completeItem} from '../complete-fixture.mjs';

async function openWorker(page:Page,request:APIRequestContext,baseURL:string) {
 const login=await request.post('/api/auth/sign-in/phone-number',{
  headers:{Origin:baseURL},data:{phoneNumber:'+85291234567',password:process.env.E2E_PASSWORD},
 });
 expect(login.ok()).toBeTruthy();
 await page.addInitScript(token=>sessionStorage.setItem('ct-tab-session-v1',token),login.headers()['set-auth-token']);
 await page.goto('/?screen=worker-tasks&lang=zh-HK');
 await expect(page.getByRole('heading',{name:'我的任務',exact:true})).toBeVisible();
 return login.headers()['set-auth-token'];
}

test.describe('touch navigation',()=>{
 test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 test('bottom tabs switch without browser tap overlays or sticky hover',async({page,request,baseURL})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await openWorker(page,request,baseURL!);
  const nav=page.getByRole('navigation',{name:'主要導覽',exact:true});
  for(const [name,screen] of [['草稿','worker-drafts'],['我的','worker-profile'],['任務','worker-tasks']]){
   const button=nav.getByRole('button',{name:new RegExp('^'+name+'(?: |$)')});
   // The icon and text must inherit the same transparent native tap highlight.
   for(const target of [button,button.locator('svg'),button.locator('span').first()])
    await expect(target).toHaveCSS('-webkit-tap-highlight-color','rgba(0, 0, 0, 0)');
   await button.tap();
   await expect(button).toHaveAttribute('aria-current','page');
   await expect(page).toHaveURL(new RegExp('screen='+screen));
   await expect(button).toHaveCSS('filter','none');
   await expect(button).toHaveCSS('outline-style','none');
  }
  expect(errors).toEqual([]);
 });
});

test('keyboard users retain a visible focus ring on bottom tabs',async({page,request,baseURL})=>{
 await openWorker(page,request,baseURL!);
 const nav=page.getByRole('navigation',{name:'主要導覽',exact:true});
 await nav.getByRole('button',{name:/^任務(?: |$)/}).click();
 await page.keyboard.press('Tab');
 const drafts=nav.getByRole('button',{name:/^草稿(?: |$)/});
 await expect(drafts).toBeFocused();
 await expect(drafts).toHaveCSS('outline-style','solid');
 await expect(drafts).toHaveCSS('outline-width','3px');
 await page.keyboard.press('Enter');
 await expect(drafts).toHaveAttribute('aria-current','page');
});

test('task cards show complete addresses, reflow on narrow screens and open with the keyboard', async ({page, request, baseURL}) => {
 const token = await openWorker(page, request, baseURL!);
 const headers = {Origin:baseURL!,Authorization:'Bearer '+token};
 const address = '示範大廈第二座地下機房及後座水泵房專用維修入口';
 const customer = '示範物業管理處';
 const officeLogin = await request.post('/api/auth/sign-in/phone-number', {
  headers:{Origin:baseURL!},data:{phoneNumber:'+85292345678',password:process.env.E2E_PASSWORD},
 });
 expect(officeLogin.ok()).toBeTruthy();
 const officeToken = officeLogin.headers()['set-auth-token'];
 const instruction = '請補充水泵的檢查結果';
 for (const location of [address, '中央冷氣機房']) {
  const created = await request.post('/api/cases', {headers,data:{
   ...completeFields,address:location,customer,items:[{...completeItem,id:'example',preset:0,qty:1}],
  }});
  expect(created.ok()).toBeTruthy();
  const {id,serverVersion} = await created.json();
  const submitted = await request.post('/api/cases/'+id+'/actions', {headers,data:{action:'submit',serverVersion}});
  expect(submitted.ok()).toBeTruthy();
  if (location !== address) {
   const updated = await submitted.json();
   const returned = await request.post('/api/v1/cases/'+id+'/return', {
    headers:{Origin:baseURL!,Authorization:'Bearer '+officeToken,'X-Idempotency-Key':crypto.randomUUID()},
    data:{serverVersion:updated.serverVersion,items:[
     {fieldKey:'notes',itemId:null,photoId:null,reasonCode:'unclearDescription',instruction},
     {fieldKey:'tower',itemId:null,photoId:null,reasonCode:'locationMismatch',instruction:'請核對座數'},
    ]},
   });
   expect(returned.ok()).toBeTruthy();
  }
 }
 await page.reload();
 const main = page.getByRole('main');
 const card = main.getByRole('button',{name:new RegExp(address)});
 const titles = main.locator('.worker-task-location');
 await expect(card).toBeVisible();
 await expect(card).toContainText(customer);
 await expect(card).toContainText('待維修部覆核');
 await expect(card).not.toContainText('已停留');
 const returnedCard = main.getByRole('button',{name:/中央冷氣機房/});
 await expect(returnedCard).toContainText('待改欄位：2 項');
 await expect(returnedCard.locator('.worker-return-summary')).toContainText('維修部要求修改');
 await expect(titles.first()).toHaveCSS('font-size','20px');
 const action = main.getByRole('button',{name:/新增現場記錄/});
 expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(48);
 const nav = page.getByRole('navigation',{name:'主要導覽'});
 for (const size of [390, 320]) {
  await page.setViewportSize({width:size,height:844});
  await expect.poll(() => main.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(0);
  const first = (await titles.nth(0).locator('..').boundingBox())!;
  const second = (await titles.nth(1).locator('..').boundingBox())!;
  expect(second.y - (first.y + first.height)).toBeGreaterThanOrEqual(16);
  for (const tab of await nav.getByRole('button').all()) {
   const bounds = (await tab.boundingBox())!;
   expect(Math.min(bounds.width,bounds.height)).toBeGreaterThanOrEqual(44);
  }
 }
 const textZoom = await page.addStyleTag({content:'html {font-size:200%}'});
 await expect.poll(() => main.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(0);
 await expect(card).toBeVisible();
 await page.setViewportSize({width:390,height:844});
 await textZoom.evaluate(el=>el.remove());
 if(process.env.WORKER_PREVIEW_SCREENSHOT) await page.screenshot({path:process.env.WORKER_PREVIEW_SCREENSHOT});
 await page.keyboard.press('Tab');
 await card.focus();
 await expect(card).toHaveCSS('outline-width','3px');
 await card.press('Enter');
 await expect(page).toHaveURL(/screen=worker-task-detail/);
 await expect(page.getByRole('heading',{name:address,exact:true})).toBeVisible();
 await page.getByRole('button',{name:/返回/}).first().click();
 await returnedCard.click();
 await expect(page).toHaveURL(/screen=worker-needs-info/);
 await expect(page.getByText(instruction,{exact:true}).first()).toBeVisible();

 await page.getByRole('button',{name:/^← 返回$/}).click();
 await expect(page).toHaveURL(/screen=worker-tasks/);
 await returnedCard.click();
 await expect(page).toHaveURL(/screen=worker-needs-info/);
 const taskDetail = page.url();
 await page.getByRole('button',{name:/座數.*請核對座數.*去修改/}).click();
 await expect(page).toHaveURL(/screen=worker-basic/);
 await expect(page.getByRole('textbox',{name:'座數',exact:true})).toBeFocused();

 await page.goto(taskDetail);
 await page.getByRole('button',{name:/現場描述.*去修改/}).click();
 await expect(page).toHaveURL(/screen=worker-photo/);
 await expect(page.getByRole('textbox',{name:'現場描述',exact:true})).toBeFocused();

 const returnList = page.getByRole('region',{name:'退回欄位修復導航'});
 await page.getByRole('button',{name:/返回修改清單/}).click();
 await returnList.getByRole('button',{name:/座數/}).click();
 await expect(page).toHaveURL(/screen=worker-basic/);
 await expect(page.getByRole('textbox',{name:'座數',exact:true})).toBeFocused();
});
