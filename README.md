# Pit Stop

A map of washrooms rated by people who work outside: public toilets from OpenStreetMap, plus businesses crews know will let you in. Ratings cover cleanliness, privacy, vibes, quick pee vs. sit-down, and whether they actually let you in.

## The Pit Stop code
New users see a short code of conduct (leave it clean, mind the mud, ask first and say thanks, customers come first, report problems, respect business rules, rate the washroom not the people). It can be reopened from **The code** button, and business spots show a reminder. Edit the wording in the `CODE` list in `app.js`.

## Featured spots and the monthly Top 10
- **Tags:** when rating, people can tag a spot Peaceful, Great view, Cool design or Backcountry. The **Featured** button lists the top-tagged spots in each collection.
- **Your picks:** in Supabase → Table Editor → `spots`, type a short blurb in the `featured` column to make a spot a "Pit Stop pick". Clear it to remove it. People using the app can't set this.
- **Monthly Top 10:** on the 1st of each month, a GitHub Action (`.github/workflows/top10.yml`) runs `scripts/build-top10.mjs`. It writes a fresh page to `top10/` with a rotating theme (overall, most serene, outhouses with a view, cool design), keeps past months as an archive, and updates `sitemap.xml`. Spots on the list get a "Ranked #N in this month's Top 10 for your #2" badge. Run it any time from the repo's **Actions** tab → Monthly Top 10 → **Run workflow**.
- **Search engines:** once the site is live, add it to Google Search Console and submit `sitemap.xml`.

## Where the washrooms come from
- **City of Vancouver open data:** all public park field houses, park washrooms, Portland Loos, automated toilets and community centres, loaded live from the city's [public washrooms dataset](https://opendata.vancouver.ca/explore/dataset/public-washrooms/) (Open Government Licence – Vancouver, credited on the map). Staff-only and events-only washrooms are left out.
- **Vancouver Public Library branches:** loaded live from the city's [libraries dataset](https://opendata.vancouver.ca/explore/dataset/libraries/). Washrooms are open to anyone during library hours.
- **OpenStreetMap:** public toilets everywhere else. Any that duplicate a city entry are hidden.
- **Starter spots and crew spots:** see below.

## Starter spots
`seed.json` holds spots built into the app, so everyone sees them even before anyone adds anything. Add more by copying an entry and giving it a new `id`.

## Put it online (free, about 5 minutes)
1. Unzip the folder.
2. Go to **app.netlify.com/drop** on a computer and drag the folder onto the page.
3. Open the link it gives you on your phone, then use **Share → Add to Home Screen** (iPhone) or **⋮ → Add to Home screen** (Android). It opens full-screen like an app.

GitHub Pages and Cloudflare Pages work too. It must be served over https, or phone GPS won't work.

## Turn on shared ratings (free Supabase)
Without this, spots and ratings stay on each phone.
1. Make a free project at supabase.com.
2. Open **SQL Editor**, paste in `supabase.sql`, and press **Run**.
3. Under **Project Settings → API**, copy the Project URL and the `anon` public key into `config.js`.
4. Upload the folder again.

## Use Google Maps instead (optional)
1. In the Google Cloud console, open your existing project, enable **Maps JavaScript API**, and create a **new API key** under Credentials.
2. Restrict the key: Application restrictions → Websites → add your site, e.g. `https://your-site.netlify.app/*`. API restrictions → Maps JavaScript API only.
3. Under Quotas, cap map loads (e.g. 300 a day) so you stay in the free 10,000 a month.
4. Paste the key into `GOOGLE_MAPS_KEY` in `config.js` and upload the folder again.
If the key is blank or doesn't work, the app falls back to the free OpenStreetMap map.

## Files
- `index.html`: layout and styles
- `app.js`: map, filters, adding and rating spots
- `config.js`: your Supabase keys and the starting map spot
- `supabase.sql`: database tables, scores view, and access rules

## Before a wide launch
- Anyone can add spots and ratings, with no sign-in. Fine for you and your crew; add Supabase sign-in before going public, to stop spam.
- Map tiles come from OpenStreetMap's free servers, which are meant for light use. With real traffic, switch to MapTiler or Stadia Maps (both have free tiers).
- Public toilet data comes live from the Overpass API (OpenStreetMap).
