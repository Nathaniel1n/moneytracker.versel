# MoneyTrack

Personal and household finance management mobile application built with **Expo**, **React Native**, **TypeScript**, **Expo Router**, and **Supabase**.

## Tech Stack

- **Framework:** Expo SDK 58 (`expo ~58.1.3`), React Native `0.88.2`, React `19.3.0`
- **Navigation:** Expo Router (`expo-router ~58.1.0`) with protected route gating, bottom tabs & modal routes
- **Backend & Auth:** Supabase Auth + PostgreSQL with Row Level Security (`@supabase/supabase-js`)
- **Secure Local Credentials:** `expo-secure-store` (chunked Keychain / Keystore session persistence)
- **Offline & Sync:** `expo-sqlite` local database, `expo-crypto` UUIDs, `expo-network` connectivity monitoring, version-aware conflict detection
- **Notifications:** `expo-notifications` local reminders for scheduled recurring payments (verify delivery on a physical device)
- **Language & Math:** TypeScript (`strict: true`), `decimal.js` + integer minor-unit ledger arithmetic

## Project Structure

```text
src/
├── app/                   # Expo Router routes & navigation layouts
│   ├── _layout.tsx        # Root SafeArea, ThemeProvider, AuthProvider & protected routing
│   ├── add-transaction.tsx# Modal route for new transaction entry
│   ├── (auth)/            # Login, Register, Forgot Password, Reset Password screens
│   └── (tabs)/            # Bottom tab navigation (Home, Transactions, Budgets, Reports, Profile)
├── components/
│   ├── features/          # Feature UI modules (ThemeSelectorCard, SupabaseSetupNotice)
│   ├── layout/            # Shared screen headers & navigation chrome
│   └── ui/                # Reusable design-system primitives (Card, Button, AppText, AppTextInput, etc.)
├── db/                    # SQLite schema, local offline repository & idempotent sync engine
├── features/auth/         # AuthContext & Supabase session/deep-link lifecycle
├── hooks/                 # Custom React hooks
├── services/supabase/     # Config validation, SecureStore adapter, error mapping, profile service
├── theme/                 # Light/dark palettes, spacing/typography tokens & ThemeContext
├── types/                 # Shared TypeScript interfaces
├── utils/                 # Formatting & validation helpers
└── __tests__/             # Automated Jest unit tests
supabase/
├── migrations/            # Versioned PostgreSQL schema & RLS policy migrations
└── tests/                 # SQL RLS isolation verification script
```

Planned module directories for upcoming phases: `src/db/` (SQLite & sync queue), `src/finance/` (exact decimal & currency rules), and additional `src/features/` domain modules.

## Setup Instructions (Windows 11)

### Option A: Local SQL Server (Ready Out of the Box)

MoneyTrack includes a local Node.js + SQLite SQL REST server in `server/` (`node:sqlite`, `scrypt` password hashing, and server-side ownership/group checks):

1. **Install dependencies:**

   ```powershell
   npm install
   ```

2. **Terminal 1 — Start the local SQL backend server:**

   ```powershell
   npm run server
   ```

3. **Terminal 2 — Start the Expo app:**

   ```powershell
   npx expo start -c
   ```

   - **Web preview:** Press `w` in the Expo terminal or run `npm run web`.
   - **Android or iPhone (Expo Go):** Scan the QR code on the same Wi-Fi network (Expo automatically targets your PC's LAN IP on port `4000`, or set `EXPO_PUBLIC_API_URL` in `.env`).
   - **Android Emulator:** Press `a` in the Expo terminal or run `npm run android`.

4. **Create your first account:**
   Tap **Create account** on the login screen and sign up with any email and password.

---

### Option B: Optional Supabase Cloud Backend

1. **Create your Supabase project & configure `.env`:**
   - Create a project at [supabase.com](https://supabase.com).
   - Copy `.env.example` to `.env`:

     ```powershell
     Copy-Item .env.example .env
     ```

   - Fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from **Supabase Dashboard → Project Settings → API**.
   - **Security note:** Never place your Supabase `service_role` or secret key in `.env` or anywhere in the mobile app.
   - In **Supabase Dashboard → Authentication → URL Configuration**, add `moneytrack://reset-password` (and `exp://**` if testing password reset via Expo Go) to **Redirect URLs**.

2. **Apply database migrations & verify RLS:**
   - Run [supabase/migrations/20261214000001_initial_schema.sql](supabase/migrations/20261214000001_initial_schema.sql), [supabase/migrations/20261214000002_rls_policies.sql](supabase/migrations/20261214000002_rls_policies.sql), [supabase/migrations/20261214000003_phase3_ledger_and_defaults.sql](supabase/migrations/20261214000003_phase3_ledger_and_defaults.sql), [supabase/migrations/20261214000004_phase4_multicurrency_transfers.sql](supabase/migrations/20261214000004_phase4_multicurrency_transfers.sql), [supabase/migrations/20261214000005_phase8_groups_security.sql](supabase/migrations/20261214000005_phase8_groups_security.sql), [supabase/migrations/20261214000006_phase9_recurring_and_account_deletion.sql](supabase/migrations/20261214000006_phase9_recurring_and_account_deletion.sql), and [supabase/migrations/20261215000001_account_institution_logos.sql](supabase/migrations/20261215000001_account_institution_logos.sql) in the **Supabase SQL Editor** (or via `supabase db push`).
   - Run [supabase/tests/rls_verification.sql](supabase/tests/rls_verification.sql) and [supabase/tests/group_rls_verification.sql](supabase/tests/group_rls_verification.sql) in the SQL Editor to verify two-user and group RLS isolation inside rolled-back test transactions.

---

### Option C: Deploy to GitHub + Vercel (24/7 Cloud Access)

1. Push this repository to **GitHub** (`.env` and `server/data/` are ignored automatically by `.gitignore`).
2. Import the GitHub repository in **Vercel** (`vercel.json` is pre-configured with `npm run build:web`, output directory `dist`, and SPA rewrites).
3. In **Vercel → Project Settings → Environment Variables**, add:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
4. In **Supabase → Authentication → URL Configuration**, add your Vercel URL (`https://your-app.vercel.app/**`) to **Redirect URLs**.
5. Redeploy on Vercel. Your app will stay online 24/7 even when your computer is turned off, and you can add it to your iPhone Home Screen from Safari (**Share → Add to Home Screen**).

## Verification Commands

```powershell
npm run typecheck
npm run lint
npm test
npx expo-doctor
```

## Implementation Progress

- **Phase 1 — Project Foundation:** Completed
- **Phase 2 — Authentication & Database:** Completed (Supabase Auth + SecureStore session persistence, Login/Register/Forgot/Reset Password flows, protected routing, PostgreSQL schema & RLS migrations, Profile persistence, unit tests)
- **Phase 3 — Core Financial Features:** Completed (Accounts, default & custom Categories with safe reassignment, Income/Expense/Transfer transactions, integer minor-unit ledger engine, SQL balance triggers, search/filter/sort history, edit/delete with confirmation, and live Home Dashboard)
- **Phase 4 — Financial Accuracy & Multi-Currency:** Completed (`decimal.js` exact conversions, manual exchange-rate snapshots preserved historically, cross-currency transfers, refund breakdown, reporting currency switcher, and currency accuracy unit tests)
- **Phase 5 — Budgets & Savings Goals:** Completed (Monthly category budgets with warning/exceeded alerts, remaining amounts, Dashboard budget progress, Savings Goals & non-expense contribution transfers, and unit tests)
- **Phase 6 — Reports & Analytics:** Completed (Weekly/Monthly/Yearly/Custom reports, SVG Bar/Line/Donut charts, Budget performance, Account balances, RFC-4180 CSV export, and report/CSV unit tests)
- **Phase 7 — Offline SQLite & Cloud Sync:** Completed (`expo-sqlite` local persistence, offline add/edit/delete with live balance recomputation, outbox queue `pending`/`synced`/`failed`, stable client UUID duplicate prevention, version conflict detection & resolution UI, and sync unit tests)
- **Phase 8 — Shared Financial Groups:** Completed (Group creation, SHA-256 expiring token invitations, Owner/Admin/Member role enforcement, optional group transaction association, group spending reports, SQL RLS verification script, and unit tests)
- **Phase 9 — Recurring Transactions, Notifications & Hardening:** Completed (Idempotent daily/weekly/monthly/yearly recurring rules, Home upcoming recurring card, `expo-notifications` reminder scheduling, full Settings screen with privacy balance mask, CSV export & confirmed account deletion RPC, and recurring unit tests)
