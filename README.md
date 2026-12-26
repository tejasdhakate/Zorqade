# Zorqade App Store

**Zorqade** is a fast, clean, zero-login App Store powered entirely by **GitHub** and **Vercel**. Visitors can browse, search, filter, and download apps directly with no accounts or databases required.

**Live Store:** https://zorqade.vercel.app

## Features

- **No Login Required:** Visitors open the store and download apps directly in one click.
- **Featured Hero Carousel:** Auto-scrolling horizontal carousel showcasing featured apps (with arrows, dots, hover-pause, and mobile swipe support).
- **Search & Filters:** Instant live search (`/` shortcut), platform filter pills (`Android`, `Windows`, `macOS`, `Linux`, `Web`), category dropdown, and sorting.
- **Rich App Details Modal:** Displays icon, version, file size, update date, full description, changelog, screenshot gallery with lightbox zoom, direct download button, and copy-link button.
- **Apple Modern UI:** Clean light interface built around `#F5F5F7`, `#1D1D1F`, `#AAAAAA`, and `#007AFF`, responsive across desktop and mobile.
- **Zero-Backend Admin Panel (`admin.html`):** Hidden from public navigation and search engines. Connects directly to GitHub via a Fine-Grained Personal Access Token to add, edit, or delete entries in `apps.json` and upload icons/screenshots to `assets/`.
- **Free Large File Hosting:** App binaries (`.apk`, `.exe`, `.zip`) are hosted via **GitHub Releases** (up to 2 GB per file).

## Published Apps

- **Diet Plan App** — Android (`v1.0.0`)
- **Scanpay** — Android (`v1.0.0`)
- **Invoix** — Android (`v1.0.0`)

## Tech Stack

- **Frontend:** HTML, CSS, Vanilla JavaScript
- **Data & Asset Storage:** GitHub Repository (`apps.json` + `assets/`)
- **App Downloads:** GitHub Releases
- **Hosting & Auto-Deploy:** Vercel

## Project Structure

```text
Zorqade/
├── index.html       # Public App Store
├── app.js           # Catalog, search/filter, hero carousel, and app detail modal
├── styles.css       # Apple Modern light theme styles
├── apps.json        # App catalog metadata (auto-updated by Admin Panel)
├── config.js        # GitHub repository configuration
├── admin.html       # Hidden Admin Panel (bookmark to access)
├── admin.js         # GitHub API integration for publishing apps & uploading assets
├── admin.css        # Admin Panel styles
├── assets/          # App icons and screenshots uploaded via Admin Panel
├── about.html       # About page
├── privacy.html     # Privacy Policy
├── terms.html       # Terms of Service
└── contact.html     # Contact page
```

## How to Publish a New App

1. Upload your `.apk`, `.exe`, or `.zip` file as a **Release** in a **public** GitHub repository and copy the download link.
2. Open your bookmarked `admin.html` and connect using your Fine-Grained GitHub Token (`Contents: Read and write` for this repository).
3. Fill in the app details, paste the download URL, upload icon/screenshots, and click **Publish App**.
4. Vercel automatically deploys the updated store within ~20–30 seconds.
