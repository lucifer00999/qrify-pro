# QRIFY PRO — Permanent QR Publishing Platform

**One QR. Unlimited updates.**

QRIFY PRO is a business publishing platform for restaurants, cafés, gyms, hotels, clinics, salons, retailers and product brands. An owner uploads a menu, catalogue, price list, brochure or other PDF/image, then publishes it behind a permanent QR destination. Replacing the file updates the same public page; the QR code does not need to be reprinted.

This project is based on the uploaded `qrify-pro` source. Its existing application flows and capabilities are retained while the UI has been restyled with the **Midnight Iris** palette: deep plum navigation, violet primary actions, warm coral accents and soft lavender/white surfaces.

## Included application features

### Public marketing site
- Responsive landing page with interactive 3D tabletop QR standee and product demonstrations.
- Feature explanations, use cases, pricing plans and FAQ.
- Google/email sign-in entry points and live sample QR destination.

### Owner workspace
- Overview dashboard and activity summaries.
- QR code library with search, category/status filters and sorting.
- Five-stage QR publishing wizard: category, business/content details, file upload, QR appearance and publishing.
- QR styling: foreground/background colours, frame style, centre logo option, CTA and error correction settings.
- QR exports: PNG, SVG and print-ready PDF/A4 poster.
- Permanent public IDs; replacing a document keeps the existing QR destination.
- Document replacement, version history, notes and rollback.
- Business profile, logo/contact details, public domain settings and preferences.
- Scan analytics with daily trends, estimated unique visitors, devices, browsers, operating systems and top QR pages.
- Billing screens and Razorpay order/payment verification hooks.
- Help area and administrator tools for user/QR moderation and platform summaries.

### Public customer experience
- Public `/p/:publicId` pages do not require login.
- Custom PDF.js reader with zoom, page navigation, fullscreen and controlled download.
- Responsive image view for JPG, PNG and WEBP.
- Business name/logo, title, category, description and contact links.
- Read-only customer surface; owner management controls stay in the authenticated workspace.

## Technology

- React 19 + TypeScript + Vite 8
- Express API exposed as a Vercel Node.js Function
- Firebase Authentication + Cloud Firestore for Google-authenticated users
- Firebase Admin SDK for durable server-side email/password account data on Vercel
- Vercel Blob client uploads for persistent PDF/image storage without sending file bytes through a Function request
- PDF.js, Recharts, Three.js, Motion, QRCode and jsPDF

## Vercel deployment

### 1. Import the repository

Push the extracted project to GitHub and import it into Vercel.

- Framework preset: **Vite**
- Build command: `npm run build`
- Output directory: `dist`
- Node.js version: **22.x** (also set in `package.json`)

The included `vercel.json` routes `/api/*` to `api/index.ts` and all application routes (including `/p/:publicId`) to the Vite SPA entry point.

### 2. Connect Vercel Blob

In Vercel, open the project **Storage** tab, create a **Blob** store and connect it to this project. Vercel will create `BLOB_READ_WRITE_TOKEN` for the selected environments.

This is required for production uploads. The browser uploads PDFs/images directly to Blob after the API authenticates the owner and issues a short-lived upload token. This avoids the standard Vercel Function request-body limit. Blob files are public because customers must be able to open a published QR page without signing in. Do not publish private or confidential documents.

### 3. Configure Firebase

The client Firebase project configuration is in `firebase-applet-config.json` and is used by the original project for Google sign-in and client Firestore data. In Firebase Console:

1. Enable the Authentication providers used by the app (Google, and any email/password provider you intend to use through Firebase Auth).
2. Add your Vercel deployment domain and custom domain to **Authentication → Settings → Authorized domains**.
3. Deploy the included `firestore.rules` to the named Firestore database identified by `firestoreDatabaseId` in `firebase-applet-config.json`.

**Email/password accounts use a separate server-side store.** For durable Vercel persistence:

1. Create/enable the project's **default Firestore database** in the same Firebase project. The browser app's existing AI Studio database ID remains unchanged; the default database is used only by the Admin SDK for server-managed password accounts, reset codes, and their QR metadata.
2. Create a Firebase service-account key with Firestore access.
3. Add the complete service-account JSON as `FIREBASE_SERVICE_ACCOUNT_JSON` in Vercel. Add `FIREBASE_PROJECT_ID` with the Firebase project ID.
4. Generate a stable secret with `openssl rand -hex 32` and add it as `SESSION_SECRET`.

The service account and session secret are server-only values. Never prefix them with `VITE_`, commit them to Git, or expose them in browser code. If Admin credentials are not configured, Google-authenticated users can still use the client Firebase flows, but server email/password registration/login is intentionally disabled on Vercel rather than storing accounts on the ephemeral function filesystem.

### 4. Set public domain and admin identity

Add these Vercel environment variables:

```env
PUBLIC_APP_URL=https://your-project.vercel.app
VITE_PUBLIC_APP_URL=https://your-project.vercel.app
ADMIN_EMAIL=admin@yourdomain.com
VITE_ADMIN_EMAIL=admin@yourdomain.com
```

Use your actual production or custom domain. The app resolves the production URL from Vercel system variables if these are omitted, but setting the URL explicitly is recommended for QR printing. Set `ADMIN_EMAIL` and `VITE_ADMIN_EMAIL` to the same verified administrator address. Replace the `set-admin-email-before-deploy@example.invalid` placeholder in both `firestore.rules` and `DRAFT_firestore.rules` with that same email before deploying Firestore rules. Only a verified Firebase Auth identity can receive bootstrap administrator access; a newly registered email/password account cannot promote itself by choosing the admin email.

### 5. Optional Razorpay billing

To enable live Razorpay checkout, add:

```env
RAZORPAY_KEY_ID=...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

Configure the Razorpay webhook to call `/api/billing/webhook`. Without valid live credentials, the billing area remains visible but reports that checkout is not configured.

### 6. Deploy and smoke-test

After setting environment variables, redeploy. Then test:

- `https://your-domain/api/health` returns `{ "status": "ok" }`.
- `https://your-domain/api/config` reports Vercel and Blob configuration.
- Create an owner account and publish a small PDF/image.
- Open the QR destination in a private/incognito browser; it should show only the published content and customer-facing viewer controls.
- Replace the uploaded file from the owner dashboard; confirm the public URL/QR is unchanged and the new file is shown.
- Sign in again after a fresh browser session to check account persistence.

## Local development

Requirements: Node.js 22.x and npm.

```bash
cp .env.example .env.local
npm install
npm run dev
```

The local Express + Vite development server runs at `http://localhost:3000`. Local uploads use `storage/uploads`; this is for development only. The distributable ZIP intentionally excludes `storage/store.json` and uploaded test files so private sample accounts, password hashes and business documents are not shipped. A clean local store is initialized on first run. To exercise direct Vercel Blob uploads locally, deploy to Vercel or use a public HTTPS tunnel and configure the Blob token/callback environment as required by Vercel Blob.

Useful checks:

```bash
npm test       # QR and permanent-link logic tests
npm run lint   # TypeScript check
npm run build  # Production Vite build
```

## Environment variables

See `.env.example`. Required in Vercel:

- `BLOB_READ_WRITE_TOKEN` for persistent uploads.
- `PUBLIC_APP_URL` and `VITE_PUBLIC_APP_URL` recommended for correct QR domains.
- `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_PROJECT_ID` and `SESSION_SECRET` for persistent email/password accounts.

Optional:
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` for billing.

## Known implementation boundaries

- Password-reset codes are displayed in the reset flow for the requester; transactional email delivery is not wired in this source.
- Razorpay checkout is conditional on your own live API credentials and a configured webhook.
- Google-authenticated user profiles and QR records use the existing named Firestore database and rules. The bootstrap admin must sign in with a verified Firebase Auth account whose email matches `ADMIN_EMAIL`, `VITE_ADMIN_EMAIL` and the rules allowlist. The Admin SDK's default database is an additional store for the server's email/password account subsystem.
- The application includes starter analytics/admin functionality. For a high-volume multi-region SaaS launch, move the current server-side snapshot adapter to transactional per-record writes or a dedicated database schema and add external rate limiting/observability before opening it to heavy traffic.

## Project layout

```text
api/                  Express API + Vercel serverless entry point
src/components/       Landing, dashboard, wizard, QR reader, analytics, admin UI
src/services/         Firebase and API data services
src/utils/            QR, validation, analytics and export helpers
firestore.rules       Client Firestore security rules
vercel.json           Vercel API and SPA routing
.env.example          Environment variable template
```
