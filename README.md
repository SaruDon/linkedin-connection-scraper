# LinkedIn Connection Scraper

A robust, anti-detection-aware LinkedIn connection automation tool and scraper.

## Features
- Scrapes employee profiles from LinkedIn company pages.
- Sends connection requests with configurable toggles.
- Deep recursive search for connection buttons (direct and "More" dropdown).
- Shadow DOM-aware and anti-detection mechanisms.
- MongoDB integration for storing employee data and tracking statuses.
- Google Sheets integration for application management.

## Setup

1.  **Dependencies**:
    ```bash
    npm install
    ```

2.  **Configuration**:
    - Copy `config.example.json` to `config.json` and fill in your LinkedIn credentials and MongoDB connection string.
    - Copy `credentials.example.json` to `credentials.json` and provide your Google Service Account credentials.

3.  **Usage**:
    ```bash
    node scraper.js
    ```

## Development
Test and debug scripts are located in the `tests/` directory.

## License
MIT
