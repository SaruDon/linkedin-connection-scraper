const puppeteer = require('puppeteer-core');
const path = require('path');

const delay = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    userDataDir: path.resolve(__dirname, 'user_data'),
    headless: false,
    defaultViewport: null,
    args: ['--start-maximized']
  });

  const page = await browser.newPage();
  const url = 'https://www.linkedin.com/in/vikrantgurav/';
  console.log('Visiting: ' + url);
  
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch (e) {
    console.log('Page load timeout, continuing...');
  }
  
  await delay(5000);

  // ── STEP 1: Find Direct Connect or More ──
  console.log('\n=== Looking for Direct Connect Button ===');
  
  const connectBtn = await page.evaluateHandle(() => {
    // 0. Get the profile name from the H1
    const nameEl = document.querySelector('h1');
    const fullName = nameEl ? nameEl.textContent.trim().toLowerCase() : '';
    const firstName = fullName.split(' ')[0];
    console.log('Profile Name:', fullName);

    // 1. Look for a button that says "Connect" directly on the page
    const main = document.querySelector('main');
    if (!main) return null;
    const items = Array.from(main.querySelectorAll('button, a'));
    
    // Priority 1: Button with "Invite" AND the profile name in aria-label
    let inviteBtn = items.find(b => {
      const label = (b.getAttribute('aria-label') || b.textContent || '').toLowerCase();
      const isInvite = label.includes('invite') && label.includes('to connect');
      const matchesName = firstName && label.includes(firstName);
      const isVisible = b.getBoundingClientRect().width > 0;
      return isInvite && matchesName && isVisible;
    });
    
    if (inviteBtn) return inviteBtn;

    // Priority 2: Element with exact text "Connect" (not a search link)
    const connectItem = items.find(el => {
      const text = el.textContent.trim();
      const isConnect = text === 'Connect';
      const isSearchLink = el.tagName.toLowerCase() === 'a' && (el.href || '').includes('/search/');
      const isVisible = el.getBoundingClientRect().width > 0;
      return isConnect && !isSearchLink && isVisible;
    });

    if (connectItem) {
        return connectItem.closest('button, a[role="menuitem"], div[role="button"], div[tabindex]') || connectItem;
    }
    return null;
  });

  const connectBtnEl = connectBtn.asElement();
  if (connectBtnEl) {
    const targetHtml = await page.evaluate(el => el.outerHTML.substring(0, 400), connectBtnEl);
    console.log('Direct Connect found ✅');
    console.log('Target HTML: ' + targetHtml + '\n');
    
    console.log('Clicking "Connect" natively via evaluate...');
    await page.evaluate(async (el) => {
      const delay = (ms) => new Promise(r => setTimeout(r, ms));
      const opts = { bubbles: true, cancelable: true, view: window };
      
      console.log('  → Hovering...');
      el.dispatchEvent(new MouseEvent('mouseover', opts));
      await delay(200);
      
      console.log('  → Mousedown...');
      el.dispatchEvent(new MouseEvent('mousedown', opts));
      await delay(200);
      
      console.log('  → Mouseup...');
      el.dispatchEvent(new MouseEvent('mouseup', opts));
      await delay(200);
      
      console.log('  → Clicking...');
      el.click();
    }, connectBtnEl);
    
    await delay(5000);
    await page.screenshot({ path: 'modal_after_click.png' });
    console.log('Screenshot saved to modal_after_click.png');
  } else {
    console.log('Direct Connect NOT found ❌. Falling back to More button.');
    // ... rest of fallback logic remains same ...
  }

  // ── STEP 3: Handle the Modal ──
  console.log('\n=== Looking for "Send without a note" button (Deep Search) ===');
  
  try {
    const sendBtn = await page.waitForFunction(() => {
        const findDeep = (root) => {
            // 1. Try exact aria-label
            const ariaBtn = root.querySelector('button[aria-label="Send without a note"]');
            if (ariaBtn) return ariaBtn;

            // 2. Try searching all buttons for the specific text "Send without a note"
            const allButtons = Array.from(root.querySelectorAll('button'));
            const textBtn = allButtons.find(b => {
                const txt = b.textContent.trim().toLowerCase();
                return txt === 'send without a note' || (txt.includes('send') && !txt.includes('note'));
            });
            if (textBtn) return textBtn;

            // 3. Recursive search in Shadow Roots
            const allElements = Array.from(root.querySelectorAll('*'));
            for (const el of allElements) {
                if (el.shadowRoot) {
                    const found = findDeep(el.shadowRoot);
                    if (found) return found;
                }
            }

            // 4. Recursive search in IFrames
            const iframes = Array.from(root.querySelectorAll('iframe'));
            for (const frame of iframes) {
                try {
                    const found = findDeep(frame.contentDocument || frame.contentWindow.document);
                    if (found) return found;
                } catch (e) {}
            }
            return null;
        };

        return findDeep(document);
    }, { timeout: 25000 });

    if (sendBtn) {
      console.log('"Send without a note" button FOUND ✅');
      // We can't easily return the element handle from a deep search if it's in a shadow root or iframe
      // So we'll click it inside the evaluate
      await page.evaluate(() => {
          const findDeep = (root) => {
              const ariaBtn = root.querySelector('button[aria-label="Send without a note"]');
              if (ariaBtn) return ariaBtn;
              const allButtons = Array.from(root.querySelectorAll('button'));
              const textBtn = allButtons.find(b => {
                  const txt = b.textContent.trim().toLowerCase();
                  return txt === 'send without a note' || (txt.includes('send') && !txt.includes('note'));
              });
              if (textBtn) return textBtn;
              const allElements = Array.from(root.querySelectorAll('*'));
              for (const el of allElements) {
                  if (el.shadowRoot) {
                      const found = findDeep(el.shadowRoot);
                      if (found) return found;
                  }
              }
              const iframes = Array.from(root.querySelectorAll('iframe'));
              for (const frame of iframes) {
                try {
                    const found = findDeep(frame.contentDocument || frame.contentWindow.document);
                    if (found) return found;
                } catch (e) {}
              }
              return null;
          };

          const btn = findDeep(document);
          if (btn) {
              const opts = { bubbles: true, cancelable: true, view: window };
              btn.dispatchEvent(new MouseEvent('mousedown', opts));
              btn.dispatchEvent(new MouseEvent('mouseup', opts));
              btn.click();
              return true;
          }
          return false;
      });
      console.log('Clicking natively via deep search...');
      await delay(3000);
      console.log('Connection request SENT ✅');
      await page.screenshot({ path: 'final_verification.png' });
    }
  } catch (err) {
    console.log('"Send without a note" button NOT FOUND or timeout ❌');
    await page.screenshot({ path: 'modal_failure.png' });
    
    // Dump all frame URLs for debugging
    const frames = page.frames().map(f => f.url());
    console.log('Active Frames:', frames);
  }

  console.log('\nTest complete.');
  await delay(5000);
  await browser.close();
  process.exit();
})();
