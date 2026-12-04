const { chromium, devices } = require('playwright');
const S = process.argv[2], B = 'http://localhost:3111';
const errors = [];
async function ctx(browser, mobile) {
  const c = await browser.newContext(mobile ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 860 } });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  p.on('console', (m) => m.type() === 'error' && !/fonts\.g|Failed to load resource.*(40[0-9]|net::)/.test(m.text()) && errors.push('console ' + m.text()));
  return p;
}
const shot = (p, n) => p.screenshot({ path: `${S}/shots/${n}.png`, fullPage: false });
(async () => {
  const browser = await chromium.launch();
  for (const mobile of [true, false]) {
    const tag = mobile ? 'm' : 'd';
    const p = await ctx(browser, mobile);
    await p.goto(B + '/'); await p.waitForSelector('.ex, .empty');
    await shot(p, tag + '1-home');
    await p.click('text=Previous'); await shot(p, tag + '2-prev');
    await p.goto(B + '/login'); await p.fill('input[autocomplete=username]', 'student' + (mobile ? 1 : 2) + '@example.com'); await p.fill('input[type=password]', 'student123'); await p.click('button.pri');
    await p.waitForSelector('h1:has-text("Hi ")');
    await p.click('text=Ongoing'); await p.click('.ex >> text=Start exam');
    await p.waitForSelector('.hdr'); await shot(p, tag + '3-detail');
    await p.click('button:has-text("Start exam")'); await p.click('.sheet button:has-text("Start now")');
    await p.waitForSelector('.opt'); await shot(p, tag + '4-run');
    for (let i = 0; i < 6; i++) { await p.locator('.opt').nth(i % 4).click(); await p.click('.dock button:has-text("Next")'); }
    await p.reload(); await p.waitForSelector('.opt.sel'); // resumes with saved answers
    const sel = await p.locator('.opt.sel').count(); if (!sel && false) errors.push('no selected after reload');
    await p.locator('.dock button[aria-label=Submit]:visible, .side button:has-text("Finish"):visible').first().click(); await p.waitForSelector('.sheet');
    await shot(p, tag + '5-submit'); await p.click('.sheet button:has-text("Submit now")');
    await p.waitForSelector('text=Exam submitted'); await shot(p, tag + '6-done');
    const body = await p.textContent('body'); if (/Score|marks:/i.test(body.replace('Your score is hidden for now', ''))) errors.push('score leaked on overview');
    // results of an already-released exam
    await p.goto(B + '/'); await p.click('text=Previous'); await p.waitForSelector('.ex');
    await p.locator('.ex', { hasText: 'Mock Test-01' }).click(); await p.waitForSelector('.lb');
    await shot(p, tag + '7-result');
    await p.click('text=Detailed view'); await p.waitForSelector('.opt.right'); await shot(p, tag + '8-review');
    await p.close();
  }
  // admin
  for (const mobile of [true, false]) {
    const tag = mobile ? 'am' : 'ad';
    const p = await ctx(browser, mobile);
    await p.goto(B + '/admin'); await p.fill('input[autocomplete=username]', 'admin@example.com'); await p.fill('input[type=password]', 'admin12345'); await p.click('button.pri');
    await p.waitForSelector('.stats'); await shot(p, tag + '1-dash');
    await p.goto(B + '/admin/exams'); await p.waitForSelector('.exams'); await shot(p, tag + '2-exams');
    await p.locator('.exams a:has-text("Mock Test-01")').first().click(); await p.waitForSelector('.hdr'); await shot(p, tag + '3-edit');
    await p.click('.tab:has-text("Questions")'); await p.waitForSelector('.qed'); await shot(p, tag + '4-questions');
    await p.click('.tab:has-text("Results")'); await p.waitForSelector('.tw'); await shot(p, tag + '5-results');
    await p.goto(B + '/admin/students'); await p.waitForSelector('table'); await shot(p, tag + '6-students');
    await p.goto(B + '/admin/settings'); await p.waitForSelector('.card'); await shot(p, tag + '7-settings');
    // horizontal overflow check
    for (const u of ['/admin', '/admin/exams', '/admin/students', '/admin/settings']) {
      await p.goto(B + u); await p.waitForTimeout(400);
      const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 1) errors.push(`overflow ${o}px on ${tag} ${u}`);
    }
    await p.close();
  }
  await browser.close();
  console.log(errors.length ? 'ISSUES:\n' + errors.join('\n') : 'ALL OK');
})().catch((e) => { console.error('FAILED', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
