const puppeteer = require('puppeteer-core');
const config = require('./config.json');

const TEST_PROFILE_URL = 'https://www.linkedin.com/in/ayushgoel131/';

const delay = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: config.operaPath,
    headless: false, // Set to false to see the extraction happening
    defaultViewport: null,
    args: ['--start-maximized'],
    userDataDir: './user_data'
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36 OPR/77.0.4054.277');

  console.log('Visiting:', TEST_PROFILE_URL);
  try {
    await page.goto(TEST_PROFILE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch (e) {
    console.log('Page load timeout, continuing...');
  }
  
  // Wait for profile content to load
  try {
    await page.waitForSelector('h1', { timeout: 15000 });
    console.log('Profile loaded (h1 found)');
  } catch (e) {
    console.log('Timeout waiting for h1, might be blocked or different layout.');
  }

  await delay(5000);

  // Extract profile data
  const profileData = await page.evaluate(() => {
    let result = { name: null, designation: null, location: null, about: null, skills: [] };

    // 1. Get Name
    const h1 = document.querySelector('h1');
    if (h1) {
      result.name = h1.textContent.trim().replace(/\s+/g, ' ');
    }
    if (!result.name) {
      const title = document.title || '';
      if (title && title.toLowerCase().includes('linkedin')) {
        const cleaned = title.replace(/\s*\|\s*LinkedIn\s*/i, '').trim();
        const parts = cleaned.split(/\s*[-–]\s*/);
        if (parts[0] && parts[0].length > 1) result.name = parts[0].trim();
      }
    }

    // 2. Get Designation (Headline)
    // The user provided the specific class `_8e4603c7` for the headline
    const headlineEl = document.querySelector('p._8e4603c7, .text-body-medium, .pv-text-details__left-panel-secondary-text');
    if (headlineEl) {
      result.designation = headlineEl.textContent.trim().replace(/\s+/g, ' ');
    }

    // Fallback designation if above fails
    if (!result.designation) {
      const title = document.title || '';
      if (title && title.toLowerCase().includes('linkedin')) {
        const cleaned = title.replace(/\s*\|\s*LinkedIn\s*/i, '').trim();
        const parts = cleaned.split(/\s*[-–]\s*/);
        if (parts[1] && parts[1].length > 1) result.designation = parts[1].trim();
      }
    }

    const locationEl = document.querySelector('[data-testid="location"], .pv-text-details__left-panel-item');
    if (locationEl) result.location = locationEl.textContent.trim();

    return result;
  });

  console.log('\nExtracted Employee Info:');
  console.log(JSON.stringify(profileData, null, 2));

  await browser.close();
  process.exit();
})();
