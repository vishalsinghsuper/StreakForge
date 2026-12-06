# StreakForge — Gamified Productivity Engine (Local-First)

StreakForge is a gamified productivity and discipline management platform featuring an animated "Lamp Theme" UI with glassmorphism styling and ambient glowing effects.

All user data — accounts, habits, events, archived events, field notes (including images & file attachments), profile avatars, theme preferences, and streak stats — is stored **locally on the user's device only** (via browser `IndexedDB` with automatic `localStorage` fallback). No MongoDB or remote database server is required.

---

## Features
- **100% On-Device Storage**: Uses `IndexedDB` (`streakforge_local_db`) and `localStorage` on the user's desktop or mobile browser. Works offline with zero external database dependency.
- **Local Accounts & Quick Start**: Create password-protected local profiles on your device, or jump right in with **Continue on This Device** (no account setup required).
- **The Habit Forge**: Pillar-based habit tracking (Iron, Mind, General) with interactive neon indicators and progress metrics.
- **The Event Board**: Manage tactical tasks and deadlines. Includes timeline schedules, timeless logs, and automatic archival during midnight reset.
- **Field Notes**: Rich masonry-grid thoughts ledger with local image lightbox and file attachment storage/downloads.
- **The Ledger**: Detailed streak analytics tracker (Master Streaks, PB, and Shadow Streaks).
- **Automatic Local Midnight Reset**: Evaluates daily streaks, resets daily habits, and archives completed events automatically when a new local calendar day begins.
- **JSON Backup & Restore**: Export all local data to `streakforge_data.json` and restore backups onto any device from **Settings → Backup**.

---

## Setup & Running Locally

Prerequisite: Node.js (v18+)

```bash
cd frontend
npm install
npm run dev
```

The Vite dev server will start at `http://localhost:5173` (and is also accessible on your local network for phone testing).

To create a production static build (which can be hosted on any static host or opened directly):
```bash
cd frontend
npm run build
```

---

## Repository Structure
- `frontend/` — Active Vite + React application with local-device storage engine (`frontend/src/localDb.js`).
- `backend/`, `backend-python/`, `app.py`, `streakforge.py` — Legacy server/prototype implementations (no longer used by the frontend).
