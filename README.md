# Expense Organizer

Open index.html in desktop Edge or Chrome. Add expenses directly or import a workbook with Date, Reason, Paid and Received columns. Use Link Excel workbook for write access to the Organizer Ledger tab.

The public version uses generic categories. Use Transfer in the description to offset money sent and received. Personal presets and workbooks stay local. Browser storage is specific to the browser and location. Reconnect the linked workbook to restore saved entries after moving the app.

## Source files

- index.html and styles.css define the page and its appearance.
- js/shared.js provides shared helpers and category labels.
- js/categories.js suggests categories and identifies people.
- js/ledger.js stores entries and calculates balances.
- js/excel-read.js imports workbooks. js/excel-sync.js writes the ledger.
- js/dashboard.js renders the views. js/editor.js handles transaction forms.
- js/app.js connects the controls and starts the app.

Keep the js folder beside index.html. The scripts load in order so the app works directly from disk.
