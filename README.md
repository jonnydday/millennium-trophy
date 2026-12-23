# Millennium Trophy

The history site for the Millennium Trophy, North against South since 2000.

- `public/` is the site. `public/data/trips.json` holds the record, one line per year.
- `api/` and `lib/` run on Vercel. They read photos from the shared Google Drive folder and save courses added on the site.
- `tools/build-map.mjs` redraws `public/data/map.json`. Run it when a new destination is added.

Run `npm test` for the checks and `npm run dev` for a local copy.

## Adding a year

Add a line to `trips.json` with `year`, `destination`, `country`, `organiser`, `winner` (`North`, `South` or `Halved`) and `at` (latitude, longitude). Everything else is optional. Use `courseNote` for anything still unsure about that year's courses, such as "Two more courses to add." Totals, streaks and the lead chart update themselves. Then redraw the map:

    npm i --no-save world-atlas@2.0.2 topojson-client@3.1.0 d3-geo@3.1.1
    node tools/build-map.mjs .

Courses saved on the site for a year replace the `courses` in `trips.json` for that year.

## Going live on Vercel

The free Hobby plan is enough for a non-commercial site.

1. Import this repository as a new Vercel project. `vercel.json` holds the settings, so change nothing.
2. Under Storage, create a private Blob store and connect it to the project.
3. Under Environment Variables, set:
   - `EDIT_CODE`: the code friends type to add courses. Make it hard to guess.
   - `GOOGLE_SERVICE_ACCOUNT`: the whole contents of the service account's JSON key file (see below)
   - `DRIVE_FOLDER_ID`: the last part of the shared folder's web address
4. Redeploy so the new settings take effect.
5. Under Domains, add the domain and set the records Vercel shows at the registrar.

## The photo folder

The folder stays private. The site reads it with a Google service account, which is a separate identity that can only see what is shared with it.

1. In [Google Cloud](https://console.cloud.google.com), create a project and enable the Google Drive API.
2. Under IAM & Admin > Service Accounts, create one. It needs no roles.
3. Under its Keys tab, add a JSON key. The downloaded file is the value of `GOOGLE_SERVICE_ACCOUNT`. Never commit it.
4. Share the Drive folder with the service account's email address as a Viewer, and with friends as Editors so they can upload.

The folder needs one folder per trip with a name that starts with the year, such as `2004 Cork`. Each one fills the gallery on that year's page.

Pictures are resized copies with the camera details, including any saved location, removed. Videos are the original files, so a location saved in a video can still be read by someone who downloads it. Videos over 150 MB show as a still, to stay within Vercel's free data allowance.
