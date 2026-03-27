const puppeteer = require('puppeteer-core');
const config = require('./config.json');
const fs = require('fs');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: config.operaPath,
    headless: false,
    defaultViewport: null,
    args: ['--start-maximized'],
    userDataDir: './user_data'
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36 OPR/77.0.4054.277');

  // Visit a known LinkedIn profile
  const testUrl = 'https://www.linkedin.com/in/ankitpathania';
  console.log('Visiting:', testUrl);
  await page.goto(testUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise(r => setTimeout(r, 5000));

  // Scroll a bit
  await page.evaluate(() => window.scrollBy(0, 400));
  await new Promise(r => setTimeout(r, 2000));

  const result = await page.evaluate(() => {
    // Try many selectors
    const selectors = [
      'h1.text-heading-xlarge',
      'h1',
      '.pv-text-details__left-panel h1',
      '.ph5 h1',
      'div.mt2 h1',
      '.artdeco-entity-lockup__title',
      '[data-generated-suggestion-target] h1',
    ];

    const found = {};
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      found[sel] = el ? el.textContent.trim().replace(/\s+/g, ' ') : null;
    }

    // Also get all h1 tags
    const allH1s = Array.from(document.querySelectorAll('h1')).map(el => ({
      text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 80),
      className: el.className.slice(0, 100)
    }));

    return { found, allH1s };
  });

  console.log('\n=== Selector Results ===');
  for (const [sel, val] of Object.entries(result.found)) {
    console.log(`  ${sel}: ${val || 'NOT FOUND'}`);
  }
  console.log('\n=== All H1 tags on page ===');
  result.allH1s.forEach(h => console.log(`  class="${h.className}" => "${h.text}"`));

  // Save DOM for manual inspection
  const html = await page.evaluate(() => document.body.innerHTML.slice(0, 50000));
  fs.writeFileSync('/tmp/profile_dom.html', html);
  console.log('\nFirst 50k chars of DOM saved to /tmp/profile_dom.html');

  await browser.close();
  process.exit();
})();
