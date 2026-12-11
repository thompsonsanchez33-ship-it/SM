# Jay's Blaster

High-throughput SMTP mass email dispatcher with plain/HTML multipart support, `{name}` personalization, file attachments, pause/stop/resume, automatic network-loss pause, and persistent subject/body retention.

## Project Structure

- `server.ts` — Express API (`/api/health`, `/api/smtp/verify`, `/api/smtp/send-batch`) + static `dist/` serving in production
- `src/` — React + Vite + Tailwind CSS frontend
- `render.yaml` — Render Blueprint configuration
- `.node-version` — Pins Node.js 22 for native TypeScript server execution

## Deploying on Render

### Option A: Blueprint (`render.yaml`)
1. Push this repository to GitHub or GitLab.
2. In Render, click **New +** → **Blueprint** and select your repository.
3. Render reads `render.yaml`, builds the frontend (`npm install && npm run build`), and starts `npm start` (`node server.ts`) with `/api/health` monitoring.

### Option B: Manual Web Service
1. In Render, click **New +** → **Web Service** and connect your repository.
2. Configure:
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Add Environment Variables:
   - `NODE_ENV` = `production`
   - `NODE_VERSION` = `22.22.0`

> Note: Render automatically provides `PORT`. Use SMTP ports `587` (STARTTLS), `465` (SSL/TLS), or `2525` for reliable cloud outbound delivery.

## Local Development

```bash
npm install
npm run dev
```
