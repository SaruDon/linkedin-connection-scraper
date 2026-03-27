const puppeteer = require('puppeteer-core');
const config = require('./config.json');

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

  console.log("Navigating to profile...");
  await page.goto("https://www.linkedin.com/in/krushna-gayke-317500234", { waitUntil: 'domcontentloaded', timeout: 60000 });

  await new Promise(r => setTimeout(r, 5000));

  const h1s = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('h1')).map(el => ({ text: el.textContent.trim(), class: el.className }));
  });

  const h2s = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('h2')).map(el => ({ text: el.textContent.trim(), class: el.className }));
  });

  const pTagsInTopCard = await page.evaluate(() => {
    const card = document.querySelector('.ph5.pb5'); // top card usually has this class
    if (!card) return "No top card found under .ph5.pb5";
    return Array.from(card.querySelectorAll('p, div.text-body-medium, div.text-body-small, span.text-body-small')).map(el => ({ text: el.textContent.trim(), class: el.className }));
  });

  console.log("H1s:", h1s);
  console.log("H2s:", h2s);
  console.log("Top card subtext:", pTagsInTopCard);

  await browser.close();
  process.exit();
})();
