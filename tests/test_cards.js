const puppeteer = require('puppeteer-core');
const config = require('./config.json');
const fs = require('fs');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: config.operaPath,
    headless: false,
    defaultViewport: null,
    args: ['--start-maximized'],
    userDataDir: './user_data' // use exist session
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36 OPR/77.0.4054.277');

  console.log("Navigating to VE3 people page...");
  await page.goto("https://www.linkedin.com/company/ve3global/people/", { waitUntil: 'domcontentloaded', timeout: 60000 });

  await new Promise(r => setTimeout(r, 6000));

  // scroll once
  await page.evaluate(() => window.scrollBy(0, 500));
  await new Promise(r => setTimeout(r, 3000));

  const h2s = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('h2')).map(el => ({ text: el.textContent.trim(), class: el.className }));
  });

  const links = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('a[href*="/in/"]')).map(el => el.href).slice(0, 10);
  });

  console.log("H2s:", h2s.slice(0, 5));
  console.log("Links:", links);

  const inner = await page.evaluate(() => document.body.innerHTML);
  fs.writeFileSync('dom_dump.html', inner);
  console.log('Saved to dom_dump.html');

  await browser.close();
  process.exit();
})();
