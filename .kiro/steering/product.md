---
inclusion: always
---

# Product — Haunted Gallery

A gallery platform for Kiroween 2026 where artists exhibit works grouped into series. It pairs a quiet editorial
layout and typography with cinematic motion and sound, and adds a haunted mode that arrives at midnight.

## Users

| User | Needs |
|---|---|
| Artists (admins) | Sign in, create series, upload works with title, description, author, year, tags and order; see changes live without a redeploy. |
| Visitors | Walk the 3D hall, browse a series on the clothesline, read about a work, search with Ctrl K, choose sound or silence, use it on any device (2D fallback, reduced motion, keyboard). |
| Hackathon judges | A public URL that works with zero setup, a short demo that shows the whole story, and visible use of Kiro specs, hooks and steering. |

## Key features

- 3D curved gallery hall on `/`: scroll or drag to walk, click to look closer, click again to open; series overlay with
  `ENTER THE COLLECTION →`.
- Series clothesline: catenary rope, clips, swaying prints, drag with inertia, SWAY slider, GALLERY/LIST toggle.
- Artwork page with series title, artwork title, description with `Read more +`, author, year, tags.
- ASCII preloader, sound gate (`ENTER WITH SOUND` / `ENTER IN SILENCE`), wireframe → solid reveal, layered
  synthesized sound with mute and ducking.
- Haunted mode: rich-black theme, midnight auto-switch, flashlight, 7 catchable Kiro ghosts, watching eyes, blinking
  portraits, haunted sound, secret artwork on `/secret`.
- Admin: Supabase login, CRUD for series and artworks, client-side WebP resize (2048 + 512, optional blink image).
- Runs without any backend (static seed); Supabase is optional.

## Demo story (≈ 2 min)

1. Open `/`: glitching ASCII preloader → `ENTER WITH SOUND`.
2. The hall reveals itself (white wireframe → solid, counting lattice); scroll round, click a painting, open it.
3. Artwork page: `Read more +`, author, tags; back to the series; drag the clothesline, change SWAY.
4. Ctrl K → jump to another series; LIST view.
5. `/?haunt=midnight`: the lights flicker out, flashlight follows the cursor, eyes watch, a portrait blinks, a ghost peeks
   and flees; catch ghosts → `SPIRITS 07 —— 07` → `/secret` reveals `the-last-spirit`.
6. Admin: upload a new work, see it appear in the hall.

## Non-goals

- Payments, shop, editions or prints sales.
- Multi-tenant artist accounts, public sign-up, comments, likes or social features.
- Rich text editing, video or 3D model uploads.
- Server-side image processing or a CDN beyond Vercel/Supabase free tiers.
- Native apps, offline PWA, i18n (English only).
- Protecting the secret artwork as confidential data (it is an easter egg).
