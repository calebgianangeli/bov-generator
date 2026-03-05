---
name: bov
description: Generate a Broker Opinion of Value presentation from property photos and details
disable-model-invocation: true
argument-hint: <google-drive-folder-url>
allowed-tools: Bash, Read
---

Generate a BOV presentation using the hosted BOV Generator API.

## Steps

1. Parse the Google Drive folder URL from `$ARGUMENTS`
2. Ask the user for property details:
   - Property address
   - City, State, ZIP
   - Asking price
   - Property type (Office, Retail, Industrial, Multifamily, Land, Mixed-Use)
   - Building square footage
   - Lot size
   - Year built
   - Zoning
   - Property highlights
   - Broker notes/opinion
3. Ask if they have a Google Sheet URL with comps data
4. Ask which optional sections to include:
   - Sales Comps
   - Lease Comps
   - Geographic Comp Map
   - Price Recommendation
5. If Price Recommendation is selected, ask for the recommended price and rationale
6. Call the BOV Generator API:

```bash
curl -X POST https://YOUR-SITE.netlify.app/api/generate-bov \
  -H "Content-Type: application/json" \
  -d '{ "templateId": "default-bov", "driveFolderUrl": "...", "sheetUrl": "...", "propertyData": { ... }, "sections": { ... } }'
```

7. Return the Google Slides link from the response to the user

Note: Replace `YOUR-SITE` in the curl URL with the actual deployed Netlify URL.
