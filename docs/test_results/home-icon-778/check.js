const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const out = {};
  for (const path of ['/participate/', '/e/K7Q2MX', '/login']) {
    const ctx = await b.newContext(); const page = await ctx.newPage();
    await page.goto('http://localhost:4173' + path, { waitUntil: 'networkidle' }).catch(()=>{});
    await page.waitForTimeout(1500);
    const links = await page.$$eval('head link', ls => ls.map(l => ({ rel: l.rel, href: l.getAttribute('href'), sizes: l.getAttribute('sizes') })));
    const cdp = await ctx.newCDPSession(page);
    const m = await cdp.send('Page.getAppManifest').catch(e => ({ error: String(e) }));
    const inst = await cdp.send('Page.getInstallabilityErrors').catch(e => ({ error: String(e) }));
    const iconStatus = {};
    for (const l of links.filter(l => /icon/.test(l.rel))) {
      const r = await page.request.get(new URL(l.href, page.url()).href);
      iconStatus[l.href] = { status: r.status(), type: r.headers()['content-type'] };
    }
    out[path] = { finalUrl: page.url(), links, iconStatus, manifestUrl: m.url, manifestErrors: m.errors, manifestName: (()=>{try{return JSON.parse(m.data).name}catch{return null}})(), installabilityErrors: inst.installabilityErrors ?? inst };
    await ctx.close();
  }
  await b.close();
  console.log(JSON.stringify(out, null, 2));
})();
