# Misstpeek's Vault — starter project

A static website starter for a public music catalogue with private, single-administrator management.

## Included

- Public catalogue page (`index.html`)
- Private administrator sign-in and draft album uploader (`admin.html`)
- Supabase PostgreSQL schema and RLS policies
- Private Storage bucket with signed playback URLs for published assets
- Individual audio file uploads and album artwork upload
- Basic persistent audio player

## 1. Create a Supabase project

Create a project at https://supabase.com/dashboard.

In Project Settings / API, copy:
- Project URL
- Publishable key (or legacy anon key)

Put both in `assets/js/supabase.js`.

**Never put a `service_role` or secret key in browser JavaScript.**

## 2. Apply the database migration

Open the Supabase SQL Editor and run:

`supabase/migrations/001_initial.sql`

The migration creates the tables, RLS policies, private schema and private `vault-media` bucket.

## 3. Create your administrator

In Supabase Dashboard > Authentication > Users, create your own user.
Do not enable public sign-ups for the website.

Copy the user's UUID, then run this separately in the SQL Editor:

```sql
insert into private.vault_admins (user_id)
values ('YOUR-AUTH-USER-UUID');
```

Replace the placeholder with your actual Auth user UUID.

The administrator page checks the database-backed `is_vault_admin()` function after sign-in. Being signed in alone does not grant admin access.

## 4. Run locally

Because the project uses JavaScript modules, serve the folder through a local web server rather than opening the HTML files directly.

For example, with Python installed:

```bash
python -m http.server 8000
```

Then visit:
- http://localhost:8000
- http://localhost:8000/admin.html

## 5. Upload and publish

1. Sign in at `/admin.html`.
2. Create a draft album.
3. Select artwork and individual audio files.
4. Files are uploaded to the private `vault-media` bucket.
5. Tracks and album metadata are saved in the database.
6. Publish the album from the admin list.

The public page queries published albums only. Signed URLs are requested for public playback and expire after one hour.

## Important implementation notes

- The initial uploader creates draft albums and uploads files one by one.
- If an upload fails part-way through, the album remains a draft. Inspect it in Supabase before retrying; this starter does not yet include a cleanup/retry interface.
- The first version does not automatically read audio duration, edit track order, edit album metadata, or delete releases. Those are planned admin features.
- Browser support for FLAC, AIFF, Opus and other formats varies. The original file is preserved; playback should be tested in target browsers. A transcoding pipeline can be added later if needed.
- The public catalogue currently shows albums and their tracks. Playlist editing and display are database foundations for a later iteration.
- Before a public launch, add upload progress, stronger file validation, rate limiting, automated security tests, and a full review of RLS policies.
