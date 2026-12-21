# ZAVTEK Job Log: setup guide

You do this once. It takes about ten minutes. Do it on a computer, not the phone.

## Part 1: Put the helper inside the workbook

1. Open the **ZAVTEK 2027** workbook in Google Sheets.
2. In the top menu choose **Extensions**, then **Apps Script**. A new tab opens with a code editor.
3. Click inside the editor, select everything that is there (Ctrl+A, or Cmd+A on a Mac) and delete it.
4. Open the file `script/Code.gs` from this project, copy all of it, and paste it into the editor.
5. Click the **Save** icon (the floppy disk).
6. Go back to the workbook tab and reload the page. After a few seconds a new menu named **ZAVTEK** appears at the top, to the right of Help.

## Part 2: Create the tabs and choose a passcode

7. Choose **ZAVTEK**, then **Set up tabs**.
   - The first time, Google asks for permission. Click **Continue**, pick your Google account, then **Advanced**, then **Go to (project name)**, then **Allow**.
   - Why the warning: Google shows it for every script it has not reviewed, including ones you wrote yourself. This script only reads and writes this one workbook.
   - Choose **ZAVTEK**, then **Set up tabs** again. The five tabs were already made for you on Dec 21, 2026, so it should say: `All tabs are already here. Nothing changed.` If it says it created a tab, stop and tell me, because that means a tab was renamed.
8. Choose **ZAVTEK**, then **Set passcode**. Type a passcode of at least 8 characters and click OK. Write it down. The phone needs it once.

## Part 3: Give the helper a web address

9. Go back to the Apps Script tab. Top right, click **Deploy**, then **New deployment**.
10. Click the gear next to "Select type" and choose **Web app**.
11. Set **Execute as** to **Me**. Set **Who has access** to **Anyone**.
    - "Anyone" means anyone who has the address can reach the helper. It still refuses every request that does not carry your passcode.
12. Click **Deploy**. Copy the **Web app URL**. It starts with `https://script.google.com/` and ends with `/exec`.
13. Paste that address into a browser tab. You should see: `ZAVTEK Job Log helper is running.`

## Part 4: Put the app on the iPhone

14. On the iPhone, open **Safari** and go to `https://zavtek-joblog.netlify.app`. It must be Safari, not Chrome, or the home screen version will not work offline.
15. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
16. Open **Job Log** from the home screen.
17. Paste the Web app URL, type the passcode, and tap **Connect**. Your client list appears.

## If you change the helper code later

Deploy, then **Manage deployments**, the pencil icon, **Version: New version**, **Deploy**. The web address stays the same.

## Verified on

The ZAVTEK 2027 workbook was created and filled on Dec 21, 2026, and every tab was read back and compared. The helper script has not yet run inside it, and nothing has been tried on a real iPhone. See the walkthrough list in the Phase 1 plan, Task 8.
