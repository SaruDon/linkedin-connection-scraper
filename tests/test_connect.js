const puppeteer = require('puppeteer-core');
const config = require('./config.json');

// Test profile that has More → Connect (already connected profiles won't work)
// Change this to a profile where you see "Message + Follow + More" buttons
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

  // ── STEP 1: Find and click "More" button ──
  console.log('\n=== Looking for More button ===');
  const moreBtn = await page.evaluateHandle(() => {
    // Search strictly within the main profile content
    const main = document.querySelector('main');
    if (!main) return null;
    const spans = Array.from(main.querySelectorAll('span'));
    const moreSpan = spans.find(s => s.textContent.trim() === 'More' && s.children.length === 0);
    return moreSpan ? moreSpan.closest('button') : null;
  });

  const moreBtnEl = moreBtn.asElement();
  if (!moreBtnEl) {
    console.log('More button NOT FOUND ❌');
    await browser.close();
    process.exit();
  }

  console.log('More button FOUND ✅ — clicking...');
  await moreBtnEl.click();
  await delay(2000); // Important: Wait for dropdown to render

  // ── STEP 2: Find Connect in dropdown ──
  console.log('\n=== Looking for Connect in dropdown ===');
  
  const dropdownConnectBtn = await page.evaluateHandle(() => {
    // 0. Get the profile name from the H1
    const nameEl = document.querySelector('h1');
    const fullName = nameEl ? nameEl.textContent.trim().toLowerCase() : '';
    const firstName = fullName.split(' ')[0];
    console.log('Detected profile name:', fullName);

    // 1. First find the visible dropdown container
    const dropdowns = Array.from(document.querySelectorAll('.artdeco-dropdown__content.artdeco-dropdown--is-open, .artdeco-dropdown__content--is-open, [role="menu"]'));
    const activeDropdown = dropdowns.find(d => {
       const rect = d.getBoundingClientRect();
       return rect.width > 0 && rect.height > 0;
    });

    const searchContext = activeDropdown || document;
    const items = Array.from(searchContext.querySelectorAll('button, div[role="button"], div[tabindex], a'));
    
    // Priority 1: Any item (button or a) with "Invite" AND the profile name in aria-label
    let inviteBtn = items.find(b => {
      const label = (b.getAttribute('aria-label') || b.textContent || '').toLowerCase();
      const isInvite = label.includes('invite') && label.includes('to connect');
      const matchesName = firstName && label.includes(firstName);
      const isVisible = b.getBoundingClientRect().width > 0;
      return isInvite && matchesName && isVisible;
    });
    
    if (inviteBtn) return inviteBtn;

    // Priority 2: Element with exact text "Connect" that matches the profile vanity name if it's a link
    const connectItem = items.find(el => {
      const text = el.textContent.trim();
      const isConnect = text === 'Connect';
      const isSearchLink = el.tagName.toLowerCase() === 'a' && (el.href || '').includes('/search/');
      const isVisible = el.getBoundingClientRect().width > 0;
      return isConnect && !isSearchLink && isVisible;
    });

    if (connectItem) {
        // Return the closest interactive parent if it exists, else return the item itself
        return connectItem.closest('button, a[role="menuitem"], div[role="button"], div[tabindex]') || connectItem;
    }

    return null;
  });

  const connectBtnEl = dropdownConnectBtn.asElement();
  if (connectBtnEl) {
    const targetHtml = await page.evaluate(el => el.outerHTML.substring(0, 400), connectBtnEl);
    console.log('Connect found in dropdown ✅');
    console.log('Target HTML: ' + targetHtml + '\n');
    
    console.log('Clicking "Connect" using multiple strategies...');
    
    // Strategy 1: Native click via evaluate
    await page.evaluate(el => {
      console.log('Attempting native el.click()...');
      el.click();
    }, connectBtnEl);
    
    await delay(2000);
    
    // Strategy 2: Dispatch events if modal still not there
    const modalVisible = await page.evaluate(() => !!document.querySelector('div[data-test-modal], .artdeco-modal'));
    if (!modalVisible) {
        console.log('Modal not visible after el.click(), trying dispatchEvent...');
        await page.evaluate(el => {
          const opts = { bubbles: true, cancelable: true, view: window };
          el.dispatchEvent(new MouseEvent('mousedown', opts));
          el.dispatchEvent(new MouseEvent('mouseup', opts));
          el.click();
        }, connectBtnEl);
    }
    
    await delay(1000);
    await page.screenshot({ path: 'modal_debug.png' });
    console.log('Screenshot saved to modal_debug.png');
  } else {
    console.log('Connect NOT found in dropdown ❌');
    await browser.close();
    process.exit();
  }

  await delay(4000);

  // ── STEP 3: Handle the Modal ──
  console.log('\n=== Looking for "Send without a note" button ===');
  
  try {
    // Wait for the button with aria-label or specific text
    const sendBtn = await page.waitForFunction(() => {
        // Try exact aria-label
        const btn = document.querySelector('button[aria-label="Send without a note"]');
        if (btn) return btn;

        // Try by span text "Send without a note"
        const spans = Array.from(document.querySelectorAll('span.artdeco-button__text, span, button'));
        const found = spans.find(s => {
            const txt = s.textContent.trim();
            return txt === 'Send without a note' || txt === 'Send';
        });
        if (found) {
            return found.tagName === 'BUTTON' ? found : found.closest('button');
        }
        return null;
    }, { timeout: 15000 });

    if (sendBtn) {
      const sendBtnEl = sendBtn.asElement();
      console.log('"Send without a note" button FOUND ✅');
      console.log('Clicking natively...');
      await page.evaluate(el => {
        const opts = { bubbles: true, cancelable: true, view: window };
        el.dispatchEvent(new MouseEvent('mousedown', opts));
        el.dispatchEvent(new MouseEvent('mouseup', opts));
        el.click();
      }, sendBtnEl);
      await delay(2000);
      console.log('Connection request SENT ✅');
    }
  } catch (err) {
    console.log('"Send without a note" button NOT FOUND or timeout ❌');
    // Use evaluate to see what's in the DOM for debugging
    const html = await page.evaluate(() => document.body.innerText.substring(0, 500));
    console.log('Body Text Snippet:', html.replace(/\n/g, ' '));
  }

  console.log('\nTest complete.');
  await browser.close();
  process.exit();
})();
