const { GoogleSpreadsheet } = require('google-spreadsheet');
const config = require('./config.json');

// You'll need to generate a service account key and save it as credentials.json
// Or provide the values directly if preferred
let doc;

async function initGoogleSheet() {
  try {
    const creds = require('./credentials.json');
    // Initialize auth - see https://theoephraim.github.io/node-google-spreadsheet/#/getting-started/authentication
    const { JWT } = require('google-auth-library');
    const serviceAccountAuth = new JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: [
        'https://www.googleapis.com/auth/spreadsheets',
      ],
    });

    doc = new GoogleSpreadsheet(config.googleSheetId, serviceAccountAuth);
    await doc.loadInfo();
    console.log(`Connected to Google Doc: ${doc.title}`);
  } catch (err) {
    console.error('Failed to connect to Google Sheets. Make sure credentials.json exists and has correct permissions.', err);
    process.exit(1);
  }
}

async function getCompaniesToScrape() {
  const sheet = doc.sheetsByIndex[0]; // Assuming first sheet
  const rows = await sheet.getRows();

  // Create a set of unique companies to avoid duplicates
  const companies = new Set();
  for (let row of rows) {
    if (row.get('Company Name') && (!row.get('Employee Name') || row.get('Employee Name').toLowerCase() === 'null')) {
      // Only scrape if employee isn't filled yet
      companies.add(row.get('Company Name'));
    }
  }
  return Array.from(companies);
}

async function updateSheetWithEmployee(companyName, employeeData) {
  const sheet = doc.sheetsByIndex[0];
  const rows = await sheet.getRows();

  // Find an empty row for this company (where Employee Name is null/empty)
  let targetRow = null;
  for (let row of rows) {
    if (row.get('Company Name') === companyName && (!row.get('Employee Name') || row.get('Employee Name').toLowerCase() === 'null')) {
      targetRow = row;
      break;
    }
  }

  if (targetRow) {
    // We found an existing empty slot for this company, update it
    targetRow.assign({
      'Employee Name': employeeData.name,
      'LinkedInURL': employeeData.linkedInUrl,
      'Email': employeeData.emails.length > 0 ? employeeData.emails.join(', ') : '',
      'Status': employeeData.status,
      'Company LinkedInURL': employeeData.companyLinkedInUrl // Make sure column exists
    });

    await targetRow.save();
    console.log(`Updated sheet row for ${employeeData.name} at ${companyName}`);
  } else {
    // If no empty slot, we could append a new row, but based on the snapshot, 
    // it looks like rows are pre-populated with company names and empty employee fields.
    console.log(`No empty slot found in sheet for company: ${companyName} to add ${employeeData.name}`);
  }
}

module.exports = {
  initGoogleSheet,
  getCompaniesToScrape,
  updateSheetWithEmployee
};
