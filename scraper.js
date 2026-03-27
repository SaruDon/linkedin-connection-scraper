const puppeteer = require('puppeteer-core');
const { connectDB, Employee, Application } = require('./database');
const config = require('./config.json');

// Helper for delays
const delay = (min, max) => new Promise(resolve => setTimeout(resolve, Math.floor(Math.random() * (max - min + 1)) + min));

async function loginLinkedIn(page) {
  console.log('Navigating to LinkedIn...');
  try {
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch (e) {
    console.log("Navigation timeout (Feed), checking if loaded anyway...");
  }

  await delay(3000, 5000);

  const isLoggedIn = (await page.$('.global-nav__me-photo')) || (await page.$('#ember14')) || await page.url().includes('/feed');

  if (!isLoggedIn) {
    console.log("Not logged in. Going to login page...");
    if (!page.url().includes('login')) {
      try {
        await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
      } catch (e) {
        console.log("Navigation timeout (Login), continuing...");
      }
    }

    if (await page.$('#username')) {
      console.log('Logging in...');
      await page.type('#username', config.email, { delay: 100 });
      await page.type('#password', config.password, { delay: 100 });
      await page.click('button[type="submit"]');
      try {
        await page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 });
      } catch (e) {
        console.log("Navigation timeout (Post-Login), continuing...");
      }
    }
  } else {
    console.log('Already logged in. Skipping login step.');
  }

  // Check for verification/captcha
  if ((await page.$('.challenge-dialog')) || await page.title().then(t => t.includes("Security Verification"))) {
    console.log('!!! ALARM TRIGGERED !!! Possible Bot Detection or Captcha. Please solve it manually.');
    // Play a beep sound
    process.stdout.write('\x07');
    await delay(20000, 30000); // Give user time to solve
  }
}

const { exec } = require('child_process');

function triggerBotAlarm() {
  console.log('!!! ALARM TRIGGERED !!! Bot Detection or Captcha Detected');
  exec('spd-say "Warning, Bot verification required. Please check the browser."', (err) => {
    if (err) {
      process.stdout.write('\x07'); // Fallback bell
    }
  });
}

async function searchCompanyOnLinkedIn(page, companyName) {
  console.log(`Searching for company: ${companyName} on LinkedIn (Synchronous Pause)`);
  const query = encodeURIComponent(companyName);
  try {
    await page.goto(`https://www.linkedin.com/search/results/companies/?keywords=${query}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch (e) {
    console.log(`  Navigation timeout for search, checking if loaded anyway...`);
  }

  // Random delay to mimic human behavior
  await delay(3000, 5000);

  // Check if we got redirected to login/authwall
  const currentUrl = page.url();
  if (currentUrl.includes('/login') || currentUrl.includes('/authwall') || currentUrl.includes('/checkpoint')) {
    console.log(`  ⚠ Redirected to login/authwall (${currentUrl}). Re-authenticating...`);
    await loginLinkedIn(page);
    await delay(2000, 3000);
    // Retry the search after re-login
    await page.goto(`https://www.linkedin.com/search/results/companies/?keywords=${query}`, { waitUntil: 'domcontentloaded' });
    await delay(3000, 5000);
  }

  // Check for captcha/challenge page first
  let challengeObj = await page.$('.challenge-dialog, #captcha-internal');
  if (challengeObj || await page.title().then(t => t.toLowerCase().includes("security verification") || t.toLowerCase().includes("captcha"))) {
    triggerBotAlarm();
    console.log("Paused to allow manual captcha solving... Waiting until challenge disappears.");
    while (await page.$('.challenge-dialog') || await page.$('#captcha-internal')) {
      await delay(10000, 15000);
    }
    console.log("Captcha solved. Resuming...");
  }

  // Try to find the first company result link
  try {
    await page.waitForSelector('a[href*="/company/"]', { timeout: 10000 });
    const link = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href*="/company/"]'));
      for (let a of anchors) {
        if (a.href && !a.href.includes('/events/') && !a.href.includes('/jobs/')) {
          return a.href;
        }
      }
      return null;
    });

    if (link) {
      console.log(`Found LinkedIn URL: ${link}`);
      try {
        const urlObj = new URL(link);
        return urlObj.origin + urlObj.pathname;
      } catch (e) {
        return link;
      }
    }
  } catch (e) {
    console.log(`No direct results found for ${companyName} on LinkedIn search.`);
  }

  console.log('Could not find LinkedIn URL.');
  return null;
}


// ──────────────────────────────────────────────────────────
// Send a LinkedIn connection request on the currently open profile page
// Returns true if connection was sent, false otherwise
// ──────────────────────────────────────────────────────────
async function sendConnectionRequest(page, nameForLog) {
  // Step 0: Increment session counter (we count this as an attempt)
  sessionConnectionsAttempted++;
  console.log(`  🤝 Attempting to connect with: ${nameForLog} (Session Attempt: ${sessionConnectionsAttempted}/${MAX_CONNECTIONS_PER_SESSION})`);

  try {
    // ── CASE 1: Check if "Connect" is a direct top-level button
    // It will be alongside Message and More buttons.
    // ── CASE 1: Direct Connect button ──
    const topLevelConnectBtn = await page.evaluateHandle(() => {
      // 0. Get the profile name from the H1
      const nameEl = document.querySelector('h1');
      const fullName = nameEl ? nameEl.textContent.trim().toLowerCase() : '';
      const firstName = fullName.split(' ')[0];

      // 1. Look for a button that says "Connect" directly in the main section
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

    const topConnectEl = topLevelConnectBtn.asElement();

    if (topConnectEl) {
      console.log(`  → Direct Connect button found. Clicking natively...`);
      // Use multi-strategy click
      await page.evaluate(el => {
        el.click(); // Attempt native el.click() first
      }, topConnectEl);

      await new Promise(r => setTimeout(r, 2000));

      const modalVisible = await page.evaluate(() => !!document.querySelector('div[data-test-modal], .artdeco-modal'));
      if (!modalVisible) {
        console.log(`  ℹ Modal not visible after el.click(), trying dispatchEvent...`);
        await page.evaluate(el => {
          const opts = { bubbles: true, cancelable: true, view: window };
          el.dispatchEvent(new MouseEvent('mousedown', opts));
          el.dispatchEvent(new MouseEvent('mouseup', opts));
          el.click();
        }, topConnectEl);
      }
    } else {
      // ── CASE 2: Connect is inside the "More" dropdown
      console.log(`  → No direct Connect button. Looking for More button...`);

      const moreBtn = await page.evaluateHandle(() => {
        const mainTree = document.querySelector('main');
        if (!mainTree) return null;
        const spans = Array.from(mainTree.querySelectorAll('span'));
        const moreSpan = spans.find(s => s.textContent.trim() === 'More' && s.children.length === 0);
        return moreSpan ? moreSpan.closest('button') : null;
      });

      const moreBtnEl = moreBtn.asElement();
      if (!moreBtnEl) {
        console.log(`  ⚠ More button not found. Skipping connection.`);
        return false;
      }

      await moreBtnEl.click();
      await new Promise(r => setTimeout(r, 2000)); // Wait for dropdown to render

      // Find the Connect button inside the dropdown
      const dropdownConnectBtn = await page.evaluateHandle(() => {
        // 0. Get the profile name from the H1
        const nameEl = document.querySelector('h1');
        const fullName = nameEl ? nameEl.textContent.trim().toLowerCase() : '';
        const firstName = fullName.split(' ')[0];

        // 1. First find the visible dropdown container
        const dropdowns = Array.from(document.querySelectorAll('.artdeco-dropdown__content.artdeco-dropdown--is-open, .artdeco-dropdown__content--is-open, [role="menu"]'));
        const activeDropdown = dropdowns.find(d => {
          const rect = d.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });

        const searchContext = activeDropdown || document;

        // 2. Look inside the context for the specific button
        const items = Array.from(searchContext.querySelectorAll('button, div[role="button"], div[tabindex], a'));

        // Priority 1: Button with "Invite" AND the profile name in aria-label
        let inviteBtn = items.find(b => {
          if (b.tagName.toLowerCase() !== 'button') return false;
          const label = (b.getAttribute('aria-label') || '').toLowerCase();
          const isInvite = label.includes('invite') && label.includes('to connect');
          const matchesName = firstName && label.includes(firstName);
          const isVisible = b.getBoundingClientRect().width > 0;
          return isInvite && matchesName && isVisible;
        });

        if (inviteBtn) return inviteBtn;

        // Priority 2: Any button with "Invite" and "to connect"
        inviteBtn = items.find(b => {
          if (b.tagName.toLowerCase() !== 'button') return false;
          const label = (b.getAttribute('aria-label') || '').toLowerCase();
          const isInvite = label.includes('invite') && label.includes('to connect');
          const isVisible = b.getBoundingClientRect().width > 0;
          return isInvite && isVisible;
        });

        if (inviteBtn) return inviteBtn;

        // Priority 3: Any element with "Connect" text that is NOT an <a> tag with search URL
        const connectItemNode = items.find(el => {
          const text = el.textContent.trim();
          if (text !== 'Connect') return false;
          const isLink = el.tagName.toLowerCase() === 'a' && (el.href || '').includes('/search/');
          const isVisible = el.getBoundingClientRect().width > 0;
          return !isLink && isVisible;
        });

        if (connectItemNode) {
          // Return the closest interactive parent if it exists, else return the item itself
          return connectItemNode.closest('button, a[role="menuitem"], div[role="button"], div[tabindex]') || connectItemNode;
        }

        return null;
      });

      const connectBtnEl = dropdownConnectBtn.asElement();
      if (!connectBtnEl) {
        console.log(`  ⚠ Connect option not found in More dropdown. Skipping.`);
        await page.keyboard.press('Escape');
        return false;
      }

      console.log(`  → Connect option found in More dropdown. Clicking natively...`);
      // Use multi-strategy click for <a> tags with preload links
      await page.evaluate(el => {
        el.click(); // Attempt native el.click() first
      }, connectBtnEl);

      await new Promise(r => setTimeout(r, 2000));

      const modalVisible = await page.evaluate(() => !!document.querySelector('div[data-test-modal], .artdeco-modal'));
      if (!modalVisible) {
        console.log(`  ℹ Modal not visible after el.click(), trying dispatchEvent...`);
        await page.evaluate(el => {
          const opts = { bubbles: true, cancelable: true, view: window };
          el.dispatchEvent(new MouseEvent('mousedown', opts));
          el.dispatchEvent(new MouseEvent('mouseup', opts));
          el.click();
        }, connectBtnEl);
      }
    }

    // ── STEP 3: Handle the Modal with Deep Search ──
    console.log(`  → Looking for "Send without a note" button (Deep Search)...`);

    try {
      // 🚨 Precaution: Check for "How do you know this person?" or "Limit reached" modals first (DEEP SEARCH)
      const specialModal = await page.evaluate(() => {
        const checkTextDeep = (root) => {
          const text = root.textContent?.toLowerCase() || "";
          if (text.includes("how do you know") || text.includes("connect with people you know")) return "know_request";
          if (text.includes("reached your weekly") || text.includes("limit for invitations")) return "limit_reached";

          const allElements = Array.from(root.querySelectorAll('*'));
          for (const el of allElements) {
            if (el.shadowRoot) {
              const res = checkTextDeep(el.shadowRoot);
              if (res) return res;
            }
          }
          const iframes = Array.from(root.querySelectorAll('iframe'));
          for (const frame of iframes) {
            try {
              const res = checkTextDeep(frame.contentDocument || frame.contentWindow.document);
              if (res) return res;
            } catch (e) { }
          }
          return null;
        };
        return checkTextDeep(document.body);
      });

      if (specialModal === "limit_reached") {
        console.log(`  🛑 LinkedIn Invitation Limit reached. Terminating this attempt.`);
        await page.keyboard.press('Escape');
        return false;
      }
      if (specialModal === "know_request") {
        console.log(`  ℹ "How do you know" modal popped up. Skipping for safety.`);
        await page.keyboard.press('Escape');
        return false;
      }

      // 1. Wait for the button to appear anywhere in the deep DOM
      await page.waitForFunction(() => {
        const findDeep = (root) => {
          const ariaBtn = root.querySelector('button[aria-label="Send without a note"]');
          if (ariaBtn) return true;
          const allButtons = Array.from(root.querySelectorAll('button'));
          const found = allButtons.some(b => {
            const txt = b.textContent.trim().toLowerCase();
            return txt === 'send without a note' || (txt.includes('send') && !txt.includes('note'));
          });
          if (found) return true;

          const allElements = Array.from(root.querySelectorAll('*'));
          for (const el of allElements) {
            if (el.shadowRoot && findDeep(el.shadowRoot)) return true;
          }
          const iframes = Array.from(root.querySelectorAll('iframe'));
          for (const frame of iframes) {
            try {
              if (findDeep(frame.contentDocument || frame.contentWindow.document)) return true;
            } catch (e) { }
          }
          return false;
        };
        return findDeep(document);
      }, { timeout: 20000 });

      // 2. Perform the actual click natively
      const success = await page.evaluate(() => {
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
            } catch (e) { }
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

      if (success) {
        await new Promise(r => setTimeout(r, 2000));
        console.log(`  ✅ Connection request sent successfully!`);
        return true;
      }
    } catch (err) {
      console.log(`  ⚠ "Send without a note" button NOT FOUND or timeout. Skipping.`);
      await page.keyboard.press('Escape');
      return false;
    }
    return false;
  } catch (err) {
    console.log(`  ⚠ sendConnectionRequest error: ${err.message}`);
    return false;
  }
}

async function scrapeCompanyEmployees(page, companyName, companyUrl) {
  const cleanUrl = companyUrl.replace(/\/+$/, '');
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Scraping employees for: ${companyName}`);
  console.log(`URL: ${cleanUrl}/people/`);
  console.log(`${'='.repeat(60)}`);

  // Random human-like delay before starting
  await delay(4000, 8000);

  try {
    await page.goto(`${cleanUrl}/people/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch (e) {
    console.log(`  Navigation timeout for people page, continuing...`);
  }
  await delay(5000, 10000);

  // Check if we got redirected to login/authwall
  const currentUrl = page.url();
  if (currentUrl.includes('/login') || currentUrl.includes('/authwall') || currentUrl.includes('/checkpoint')) {
    console.log(`  ⚠ Redirected to login/authwall (${currentUrl}). Re-authenticating...`);
    await loginLinkedIn(page);
    await delay(3000, 6000);
    try {
      await page.goto(`${cleanUrl}/people/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    } catch (e) {
      console.log(`  Navigation timeout after re-auth, continuing...`);
    }
    await delay(5000, 10000);
  }

  // Check for captcha/challenge page
  try {
    let challengeObj = await page.$('.challenge-dialog, #captcha-internal');
    if (challengeObj || await page.title().then(t => t.toLowerCase().includes("security verification") || t.toLowerCase().includes("captcha"))) {
      triggerBotAlarm();
      console.log("Paused to allow manual captcha solving...");
      while (await page.$('.challenge-dialog') || await page.$('#captcha-internal')) {
        await delay(10000, 15000);
      }
      console.log("Captcha solved. Resuming...");
    }
  } catch (e) {
    console.log(`  Could not check for captcha: ${e.message}`);
  }

  // ===== PHASE 1: Collect URLs =====
  console.log(`\n--- Phase 1: Collecting profile URLs from people page ---`);
  const targetProfiles = Math.floor(Math.random() * 11) + 20; // 20 to 30
  console.log(`  Targeting ${targetProfiles} profiles for ${companyName}`);

  let profileUrls = new Set();
  let scrollAttempts = 0;

  await delay(3000, 5000);

  // Scroll to load more profiles
  while (profileUrls.size < targetProfiles && scrollAttempts < 15) {
    const urls = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a[href*="/in/"]'));
      return links.map(a => a.href.split('?')[0]).filter(href => href.includes('/in/') && !href.includes('/in/card-'));
    });

    urls.forEach(url => profileUrls.add(url));
    console.log(`  Scroll ${scrollAttempts + 1}: Found ${profileUrls.size} unique profile URLs so far`);

    if (profileUrls.size >= targetProfiles) break;

    scrollAttempts++;
    await page.evaluate(() => window.scrollBy(0, Math.floor(Math.random() * 500) + 400));
    await delay(2000, 4000);

    try {
      const showMoreBtn = await page.$('.scaffold-finite-scroll__load-button');
      if (showMoreBtn) {
        await delay(1000, 2500);
        await showMoreBtn.click();
        await delay(3000, 6000);
      }
    } catch (e) { }
  }

  const urlsArray = Array.from(profileUrls).slice(0, targetProfiles);
  console.log(`\n  Collected ${urlsArray.length} profile URLs to visit.`);

  // ===== PHASE 2: Visit each profile & save to DB =====
  console.log(`\n--- Phase 2: Visiting each profile sequentially & saving to MongoDB ---`);
  const employees = [];

  for (let i = 0; i < urlsArray.length; i++) {
    const profileUrl = urlsArray[i];

    // Check session limit before proceeding
    if (ENABLE_SESSION_LIMIT && sessionConnectionsAttempted >= MAX_CONNECTIONS_PER_SESSION) {
      console.log(`\n  🛑 Session limit reached (${MAX_CONNECTIONS_PER_SESSION} connection attempts). Stopping for now to protect account.`);
      break;
    }

    console.log(`\n  [${i + 1}/${urlsArray.length}] Visiting: ${profileUrl}`);

    // EARLY SKIP: Check if already in DB before waiting
    try {
      const existing = await Employee.findOne({ linkedInUrl: profileUrl });
      if (existing) {
        console.log(`  → Already in DB, skipping visit.`);
        employees.push(existing);
        continue;
      }
    } catch (e) { }

    // Precaution: Increased randomized delays to mimic human behavior
    const preDelay = Math.floor(Math.random() * 15000) + 8000;
    console.log(`  Waiting ${(preDelay / 1000).toFixed(1)}s (anti-detection pause)...`);
    await delay(preDelay, preDelay + 1000);

    try {
      await page.goto(profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    } catch (e) {
      console.log(`  Page load timeout, proceeding...`);
    }
    // Speed optimization: reduced initial wait
    await delay(3000, 5000);

    // Authwall check
    const currentUrl = page.url();
    if (currentUrl.includes('/login') || currentUrl.includes('/authwall') || currentUrl.includes('/checkpoint')) {
      console.log(`  ⚠ Auth wall detected! Re-authenticating...`);
      await loginLinkedIn(page);
      await delay(2000, 4000);
      continue;
    }

    // Speed optimization: faster scrolling
    for (let s = 0; s < 3; s++) {
      await page.evaluate(() => window.scrollBy(0, Math.floor(Math.random() * 400) + 300));
      await delay(500, 1000);
    }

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

      const aboutSection = document.querySelector('#about')?.closest('section');
      if (aboutSection) {
        const spans = aboutSection.querySelectorAll('span[aria-hidden="true"]');
        if (spans.length > 0) {
          result.about = Array.from(spans).map(x => x.textContent.trim()).filter(Boolean).join(' ');
        }
      }
      const skillsSection = document.querySelector('#skills')?.closest('section');
      if (skillsSection) {
        result.skills = Array.from(skillsSection.querySelectorAll('span[aria-hidden="true"]'))
          .map(x => x.textContent.trim())
          .filter(x => x.length > 0 && x.length < 100);
      }
      return result;
    });

    const finalProfileUrl = (await page.url()).split('?')[0];
    console.log(`  ✓ Name: ${profileData.name || 'N/A'}`);

    // Send Connection Request using the same page
    let didConnect = false;
    if (SEND_CONNECTION_REQUEST) {
      try {
        didConnect = await sendConnectionRequest(page, profileData.name || profileUrl);
      } catch (e) {
        console.log(`  ⚠ Connection request error: ${e.message}`);
      }
    } else {
      console.log(`  ⏭ Skipping connection request (SEND_CONNECTION_REQUEST is false)`);
    }

    if (!profileData.name) {
      console.log(`  ⚠ Could not extract name, skipping DB save.`);
      continue;
    }

    const employeeData = {
      name: profileData.name,
      designation: profileData.designation,
      linkedInUrl: finalProfileUrl,
      companyName,
      companyLinkedInUrl: companyUrl,
      about: profileData.about,
      skills: profileData.skills,
      status: 'discovered'
    };

    try {
      const existingRef = await Employee.findOne({ linkedInUrl: finalProfileUrl });
      if (!existingRef) {
        // Update status if connection sent
        if (didConnect) {
          employeeData.status = 'connection_sent';
          employeeData.connectionSent = true;
        }
        const emp = new Employee(employeeData);
        await emp.save();
        employees.push(emp);
        console.log(`  ✓ Saved to MongoDB: ${profileData.name} (Status: ${employeeData.status})`);
      } else {
        const update = {};
        if (didConnect) {
          update.connectionSent = true;
          update.status = 'connection_sent';
          console.log(`  🔗 Connection request sent → status = 'connection_sent' (existing)`);
        }
        const updated = await Employee.findByIdAndUpdate(existingRef._id, { $set: update }, { new: true });
        employees.push(updated);
        console.log(`  → Already in DB after visit: ${profileData.name}`);
      }
    } catch (e) {
      console.error(`  ✗ DB Error: ${e.message}`);
    }

    if ((i + 1) % 5 === 0 && i + 1 < urlsArray.length) {
      const breakTime = Math.floor(Math.random() * 5000) + 3000;
      console.log(`\n  ☕ Taking a break after ${i + 1} profiles... (${(breakTime / 1000).toFixed(1)}s)`);
      await delay(breakTime, breakTime + 1000);
    }
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`Finished ${companyName}: ${employees.length} employees saved to MongoDB`);
  console.log(`${'='.repeat(60)}\n`);

  const companyBreak = Math.floor(Math.random() * 10000) + 5000; // Reduced cooldown
  console.log(`Cooling down before next company... (${(companyBreak / 1000).toFixed(1)}s)`);
  await new Promise(r => setTimeout(r, companyBreak));

  return employees;
}

// Helper to update Application with employees (stores employee _ids)
async function updateApplicationWithEmployees(applicationId, employees) {
  const employeeIds = employees.map(e => e._id);
  console.log(`  📝 Updating application ${applicationId} with ${employeeIds.length} employee IDs...`);
  await Application.findByIdAndUpdate(applicationId, {
    $set: {
      employee: employeeIds,
      status: 'employee_discoirede'
    }
  });
  console.log(`  ✅ Application updated! status → employee_discoirede`);
}

// CONFIGURATION & LIMITS
const SEND_CONNECTION_REQUEST = false; // Set to false to skip sending connection requests
const ENABLE_SESSION_LIMIT = false; // Set to false to send unlimited connections in one run
const MAX_CONNECTIONS_PER_SESSION = 12;
let sessionConnectionsAttempted = 0;

// MAIN SCRIPT
(async () => {
  await connectDB();

  // Get all applications with status 'discovered'
  const applications = await Application.find({ status: 'discovered' });
  console.log(`Found ${applications.length} applications to process.`);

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

  await loginLinkedIn(page);

  for (const app of applications) {
    const company = app.company;
    console.log(`\n>>> Processing: ${company}`);
    const linkedInUrl = await searchCompanyOnLinkedIn(page, company);
    let scrapedEmployees = [];
    if (linkedInUrl) {
      console.log(`  LinkedIn company URL: ${linkedInUrl}`);
      scrapedEmployees = await scrapeCompanyEmployees(page, company, linkedInUrl);
    } else {
      console.log(`  ⚠ Could not find LinkedIn company URL for: ${company}. Skipping employee scrape.`);
    }

    if (scrapedEmployees.length > 0) {
      await updateApplicationWithEmployees(app._id, scrapedEmployees);
      console.log(`✓ Updated application for ${company} with ${scrapedEmployees.length} employees.`);
    } else {
      console.log(`✗ No employees scraped for ${company}. Application status NOT updated.`);
    }
  }

  console.log('Finished scraping operations.');
  await browser.close();
  process.exit();
})();
