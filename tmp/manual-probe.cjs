const { chromium } = require('playwright');
(async () => {
 const browser = await chromium.launch({headless:true, executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 const page = await browser.newPage();
 page.on('console', m => console.log('CONSOLE', m.type(), m.text()));
 page.on('pageerror', e => console.log('PAGEERROR', e.stack || e.message));
 page.on('requestfailed', r => console.log('REQUESTFAILED', r.url(), r.failure()?.errorText));
 const response = await page.goto('http://127.0.0.1:4173/overview', {waitUntil:'domcontentloaded', timeout:90000});
 console.log('RESPONSE', response && response.status());
 await new Promise(r => setTimeout(r, 30000));
 console.log('URL', page.url());
 console.log('READY', await page.locator('.app-shell').count(), await page.locator('.app-shell[data-app-ready="true"]').count());
 console.log('BODY', (await page.locator('body').innerText()).slice(0,1200));
 await page.screenshot({path:'tmp/manual-overview.png'});
 await browser.close();
})().catch(e => { console.error('SCRIPTERROR', e.stack || e.message); process.exitCode=1; });
