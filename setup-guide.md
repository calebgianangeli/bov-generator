# BOV Generator — Setup Guide

## 1. Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project (or use an existing one)
3. Enable these APIs (APIs & Services > Library):
   - **Google Drive API**
   - **Google Sheets API**
   - **Google Slides API**

## 2. Service Account

1. Go to **APIs & Services > Credentials**
2. Click **Create Credentials > Service account**
3. Name it something like `bov-generator`
4. Click through to finish (no special roles needed)
5. Click on the service account > **Keys** tab > **Add Key > Create new key > JSON**
6. Download the JSON file — you'll need these values:
   - `client_email` (this is your `GOOGLE_SERVICE_ACCOUNT_EMAIL`)
   - `private_key` (this is your `GOOGLE_PRIVATE_KEY`)
   - `project_id` (this is your `GOOGLE_PROJECT_ID`)

## 3. Share Your Google Slides Template

1. Open your BOV template in Google Slides
2. Click **Share** and add the service account email (from step 2) as an **Editor**
3. Copy the Slides ID from the URL: `https://docs.google.com/presentation/d/[THIS_PART]/edit`

## 4. Prepare Your Template

Add these placeholders in your Google Slides template wherever you want data inserted:

### Text Placeholders
Put these literally in text boxes — they'll be replaced with actual values:
- `{{ADDRESS}}`, `{{CITY_STATE_ZIP}}`, `{{PRICE}}`, etc.
- Configure your exact placeholders in the app's Settings page

### Photo Placeholders
1. Insert any placeholder image (or a colored rectangle) where you want property photos
2. Right-click the shape > **Alt text**
3. Set the **Title** to: `PHOTO_1`, `PHOTO_2`, `PHOTO_3`, etc.
4. Photos from the Drive folder are inserted in filename-sorted order

### Comp Table Placeholders
1. Insert a table with the right number of columns for your comp data
2. Right-click the table > **Alt text**
3. Set the **Title** to: `SALES_COMPS_TABLE` or `LEASE_COMPS_TABLE`

### Individual Comp Breakdown Template Slide
This slide is duplicated once per comp when "Individual Comp Breakdown Slides" is checked.

1. Create a slide that represents **one comp** — this is your template
2. Add a small text box with `COMP_BREAKDOWN_TEMPLATE` (this tags the slide)
3. Use these text placeholders (the column headers from your Sheet, uppercased with `COMP_` prefix):
   - `{{COMP_ADDRESS}}`, `{{COMP_SALE_PRICE}}`, `{{COMP_SALE_DATE}}`, etc.
   - `{{COMP_NUMBER}}` — auto-filled with the comp's position (1, 2, 3...)
   - The exact tags depend on your Sheet column headers: a column named "Cap Rate" becomes `{{COMP_CAP_RATE}}`
4. Add up to **3 photo placeholders** per comp slide:
   - Insert placeholder images/rectangles
   - Right-click > **Alt text** > set **Title** to: `COMP_PHOTO_1`, `COMP_PHOTO_2`, `COMP_PHOTO_3`
5. You can also add a table on this slide for detailed comp info — it will be filled from the Sheet data

**How comp photos work**: In your Google Sheet, add a **"Photo Folder"** column with a Google Drive folder URL for each comp. Each folder should contain up to 3 photos for that comp. Share each folder with the service account (Viewer access).

### Map Placeholder
1. Insert a rectangle or image where the comp map should go
2. Right-click > **Alt text** > set **Title** to: `COMP_MAP`

### Slide Tags (for optional sections)
For slides that should be removed when a section is unchecked:
1. Add a small text box (can be tiny/hidden) on the slide
2. Type the tag: `SALES_COMPS_SLIDE`, `LEASE_COMPS_SLIDE`, `COMP_BREAKDOWN_TEMPLATE`, `MAP_SLIDE`, or `RECOMMENDATION_SLIDE`

## 5. Google Sheet for Comps

Create a Google Sheet with these tabs:
- **Sales Comps** — header row + data rows (any columns you want)
- **Lease Comps** — header row + data rows (any columns you want)

If using **Individual Comp Breakdown Slides**, add a **"Photo Folder"** column to your comps tabs. Each cell should contain a Google Drive folder URL with up to 3 photos for that specific comp. Share each folder with the service account (Viewer access).

Share the sheet with the service account email (Viewer access).

The app reads whatever columns exist — column headers become table headers in the presentation.

## 6. CoStar Screenshot Parsing (optional)

The app can automatically extract property data from CoStar screenshots using AI vision (Claude).

### Setup
1. Get an Anthropic API key from [console.anthropic.com](https://console.anthropic.com/)
2. Add `ANTHROPIC_API_KEY` as an environment variable in Netlify

### How to use it
**For the subject property:**
1. In your Google Drive property folder, create a subfolder named **"CoStar"**
2. Put CoStar property detail screenshots in that subfolder (up to 5)
3. On the app, enter the Drive folder URL and click **"Auto-fill from CoStar Screenshots"**
4. The app scans the screenshots, extracts property data (address, sqft, price, etc.), and auto-fills the form

**For comparable properties:**
1. In the CoStar subfolder, create a subfolder per comp (e.g., "Comp 1", "123 Main St")
2. Put each comp's CoStar screenshots in its own subfolder
3. The app parses each comp's screenshots separately

### Tips
- Screenshots should clearly show the property details page from CoStar
- The AI extracts whatever data is visible — review and adjust the auto-filled values
- Share the CoStar subfolders with the service account (Viewer access)

## 7. Mapbox (for comp maps)

1. Go to [mapbox.com](https://www.mapbox.com/) and create a free account
2. Go to your account page and copy your **Default public token**
3. This becomes your `MAPBOX_ACCESS_TOKEN`

## 8. Deploy to Netlify

### Option A: Deploy via GitHub
1. Push this repo to GitHub
2. Go to [app.netlify.com](https://app.netlify.com/) > **Add new site > Import from Git**
3. Select the repo and the `bov-generator` directory as the base directory
4. Deploy

### Option B: Deploy via CLI
```bash
npm install -g netlify-cli
cd bov-generator
npm install
netlify deploy --prod
```

### Set Environment Variables
In Netlify dashboard > **Site settings > Environment variables**, add:

| Variable | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `bov-generator@your-project.iam.gserviceaccount.com` |
| `GOOGLE_PRIVATE_KEY` | The full private key from the JSON file (including `-----BEGIN...END-----`) |
| `GOOGLE_PROJECT_ID` | Your Google Cloud project ID |
| `MAPBOX_ACCESS_TOKEN` | Your Mapbox public token |
| `ANTHROPIC_API_KEY` | (Optional) Anthropic API key for CoStar screenshot parsing |
| `OUTPUT_FOLDER_ID` | (Optional) Drive folder ID where finished BOVs should be saved |

## 9. Configure Templates

### Option A: Auto-Templatize (recommended)
1. Open your deployed site and go to **Settings**
2. In the **Quick Setup** section, paste the URL of an existing BOV presentation
3. Click **Auto-Templatize** — the app will:
   - Read your presentation's structure
   - Use AI to identify where property data, photos, comps, and maps appear
   - Create a copy of your presentation with `{{PLACEHOLDER}}` tags and alt text inserted
   - Auto-configure all the template settings (placeholders, photo slots, sections)
4. Review the generated template (click the link to open it)
5. Click **Save Settings**

### Option B: Manual setup
1. Go to **Settings** and click **+ Add Template Manually**
2. Paste the Google Slides URL
3. Define your text placeholders (tags + labels)
4. Set photo placeholder alt text tags
5. Save

## 10. Share Drive Folders

Whoever uses the app needs to **share their property photo Drive folder** with the service account email (Viewer access). The service account needs read access to:
- Property photo folders
- Comp data Google Sheets
- The Slides template (Editor access)

## 11. Test It

1. Create a test Drive folder with 2-3 property photos, share with service account
2. Create a test Google Sheet with a "Sales Comps" tab, share with service account
3. Go to the app, fill in the form, submit
4. Verify the generated Slides presentation has everything populated correctly

## Local Development

```bash
cd bov-generator
npm install
npx netlify dev
```
This starts a local server at `http://localhost:8888` with the Netlify Functions available.
