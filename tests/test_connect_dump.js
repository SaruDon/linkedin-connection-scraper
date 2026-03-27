const puppeteer = require('puppeteer-core');
const config = require('./config.json');

const TEST_PROFILE_URL = 'https://www.linkedin.com/in/hemanth-gullapalli-75192b83';
const delay = (ms) => new Promise(r => setTimeout(r, ms));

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
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/91.0.4472.124 Safari/537.36 OPR/77.0.4054.277');

  console.log('Visiting:', TEST_PROFILE_URL);
  try {
    await page.goto(TEST_PROFILE_URL, { waitUntil: 'networkidle2', timeout: 45000 });
  } catch (e) {
    console.log('Page load timeout, continuing...');
  }
  await delay(6000);

  console.log('\n=== Looking for More button ===');
  const moreBtn = await page.evaluateHandle(() => {
    const spans = Array.from(document.querySelectorAll('span'));
    const moreSpan = spans.find(s => s.textContent.trim() === 'More' && s.children.length === 0);
    return moreSpan ? moreSpan.closest('button') : null;
  });

  const moreBtnEl = moreBtn.asElement();
  if (!moreBtnEl) {
    console.log('More button NOT FOUND ❌');
    process.exit();
  }

  await moreBtnEl.click();
  await delay(2000);

  console.log('\n=== Dumping Dropdown Connect HTML ===');
  const connectHtml = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('p, span, div'));
    const connectEl = els.find(el => el.textContent.trim() === 'Connect' && el.children.length === 0);
    if (!connectEl) return "Connect text not found";
    
    // Walk up the DOM to find the clickable element
    let el = connectEl;
    let result = '';
    for(let i=0; i<4; i++) {
        if (!el) break;
        result += `\n--- Parent ${i} ---\n` + el.outerHTML.substring(0, 300);
        el = el.parentElement;
    }
    return result;
  });

  console.log(connectHtml);

  await browser.close();
  process.exit();
})();
