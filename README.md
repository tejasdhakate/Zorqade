# Zorqade — Upload & Play Games Portal

**Zorqade** is a self-hosted, English HTML5 game portal featuring a Login / Sign Up page, an open Developer Portal, game uploading, a sandboxed fullscreen game player, favorites, and comments.

No build step or server runtime is required—just upload this folder to any web server and point your domain to it.

## Files Included

- `index.html` — Login/Sign Up page, main game portal, player modal, and upload modal
- `styles.css` — Responsive dark-mode arcade UI
- `games-data.js` — 3 built-in playable HTML5 games (**Neon Snake**, **Prism Brick Breaker**, **Star Defender**)
- `app.js` — Authentication, game uploads, IndexedDB file storage, search/filtering, likes, comments, and sandboxed player logic

## Quick Start

1. Open `index.html` directly in any modern browser, **or**
2. Upload the entire `zorqade` folder to your web host (cPanel `public_html`, Nginx, Apache, Cloudflare Pages, Netlify, Vercel, etc.).

## Default Demo Account

- **Email:** `demo@zorqade.gg`
- **Password:** `demo1234`

You can also register a new account from the **Create Account** tab on the login page.

## Features

- **Login & Sign Up Page:** Email/username login, account creation, password show/hide toggle, Remember Me session option, and hashed passwords (SHA-256 via Web Crypto API).
- **Upload Games:** Drag & drop any single-file `.html` / `.htm` HTML5 game, or paste an external embed URL. Optionally upload a custom cover image or let Zorqade generate one automatically.
- **Sandboxed Game Player:** Plays games safely inside an isolated `<iframe>` (`sandbox="allow-scripts allow-pointer-lock allow-forms"`) with Restart and Fullscreen controls.
- **Discover & Organize:** Live search, category filters, sorting (Most Played, Most Liked, Newest, A–Z), Favorites tab, **My Uploads** creator studio (Edit/Delete), likes, play counts, and comments.

## Going Live for FREE (All Users & Devices)

Zorqade supports a **100% free** cloud setup using **Supabase Free Tier** (Auth + Database + 1 GB Storage) and **Cloudflare Pages** (Free hosting + SSL + `.pages.dev` URL):

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in Supabase and run the entire contents of `supabase-schema.sql`.
3. Copy your **Project URL** and **Publishable / Anon Key** from **Project Settings → API**.
4. Paste them into `config.js`:
   ```js
   window.ZORQADE_CONFIG = {
     SUPABASE_URL: "https://your-project.supabase.co",
     SUPABASE_ANON_KEY: "your-anon-key",
   };
   ```
5. Push this folder to GitHub and deploy it on **Cloudflare Pages** (or Netlify / Vercel / GitHub Pages). Your site will be live at a free HTTPS URL like `https://zorqade.pages.dev`!

> **Tip:** To keep your free storage roomy as your platform grows, encourage developers to host large games on GitHub Pages / Cloudflare Pages and publish them via **External Game URL**.

## Local Mode (No Setup)

If `config.js` is left blank, Zorqade automatically runs in **local mode** using the visitor's browser storage (`localStorage` + `IndexedDB`).
