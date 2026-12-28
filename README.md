# Ledger AssetTrack

A MERN fixed-asset register with JWT administrator access, QR asset tags, custody and maintenance history, audit verification, and server-calculated depreciation.

## Requirements

- Node.js 20.19 or newer and npm
- MongoDB 6 or newer, local or hosted

## Setup

1. Copy `.env.example` to `server/.env` and configure `MONGO_URI`, `JWT_SECRET` (at least 32 characters), `ADMIN_EMAIL`, and `ADMIN_PASSWORD`. The example seeds `admin@gmail.com` / `Admin@125`; use a unique password for any deployment beyond local development. Copy `client/.env.example` to `client/.env` only if you need to change the client API URL.
2. Install all workspace dependencies from the project root: `npm install`.
3. Start MongoDB.
4. Start the API and web client together: `npm run dev`.
5. Open `http://localhost:5173` and sign in with the configured administrator credentials.

The first server startup creates the configured admin account only when that email does not already exist. Later startups do not overwrite its password.

## Commands

- `npm run dev` — start Express and Vite in development mode.
- `npm run build` — create the production client bundle in `client/dist`.
- `npm start` — start the API server.

The API listens on port `4000` by default. The client uses `VITE_API_URL` or `http://localhost:4000/api`. Set `CLIENT_URL` to the deployed client origin to configure CORS and QR tag links.

## Included workflows

- Bearer-token administrator authentication; login is rate limited and routes validate inputs with Zod.
- Searchable, filterable asset register, unique annual `LAT-YYYY-NNNN` tags, printable/downloadable QR PNGs, and camera/manual tag lookup.
- Custody transfer history, maintenance logs, lifecycle statuses, audit notes and audit report.
- Straight-line and declining-balance schedules, recomputed book values in API responses, and UTF-8-BOM CSV exports for assets and depreciation.

## Production notes

Serve the client bundle using a static host and run the API behind HTTPS. Use a strong, unique JWT secret and administrator password, restrict database network access, and configure the allowed client origin. QR scanner camera access requires HTTPS (except on localhost).
