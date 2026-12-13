# CampusForge

**Your Campus. Your Ideas. Your Innovation.**  
*Discover Opportunities. Build Ideas. Create Impact.*

CampusForge is a production-ready, multi-college digital student ecosystem platform uniting **CampusConnect** (multi-college events, QR check-in, clubs, notices), **IdeaForge AI** (Gemini-powered structured project blueprints + persistent idea library), **Volunteer Operations** (opportunities, task assignments, verified service hours), **Official PDF Certificates & Public Verification** (`/verify`), **TeamUp**, **Project Showcase**, **StudyHub**, and **Multi-Role Governance**.

## Core Roles (5-Role Server-Enforced RBAC)

1. `student` — Discover multi-college events, register, QR check-in, apply as volunteer, submit tasks, download verified PDF certificates, use IdeaForge AI, collaborate in TeamUp, upload StudyHub notes.
2. `college_organizer` — Create and manage events for their verified college, mark attendance, manage volunteer assignments/tasks/hours, issue or revoke PDF certificates, export attendee/volunteer CSVs.
3. `club_coordinator` — Coordinate college clubs and approve/reject pending club memberships.
4. `college_admin` — Manage verified institutional profile and approve/reject organizer & coordinator affiliation requests for their college.
5. `platform_admin` — Review college verification applications & private proof documents, assign platform roles, suspend/reactivate accounts, moderate reports, and audit system actions.

## Strict Real-Data & Demo Mode Architecture

- **Zero Dummy Data in Live PostgreSQL**: `src/db/seed.ts` seeds only static lookup taxonomies (`roles` and 14 `event_categories`). No synthetic colleges, students, events, volunteers, or certificates are ever written to the database.
- **Isolated Demo Mode (`DEMO`)**: Visitors can explore interactive sample screens via the **Explore Demo** toggle (`DemoContext` + `src/data/demoSampleData.ts`). Demo Mode is visibly badged `DEMO` across the UI and never mixes with live PostgreSQL data or certificates.

## Project Structure

- `server.ts` — Express API + HTTP server + Vite middleware attached on the same port (`3000`, `hmr: false`)
- `src/db/schema.ts` — PostgreSQL Drizzle ORM schema (38 tables across multi-college auth, events, clubs, volunteers, certificates, AI ideas, projects, files, and audit logs)
- `src/db/index.ts` — Lazy `pg.Pool` PostgreSQL connection (Cloud SQL / Supabase / Postgres compatible)
- `src/db/seed.ts` — Static taxonomy initialization (`roles`, `event_categories`)
- `src/middleware/auth.ts` — Server-side Firebase ID token verification & multi-role RBAC helpers (`requireAuth`, `requireAdmin`, `isCollegeOrganizerFor`, `isCollegeAdminFor`)
- `src/services/certificates.ts` — Server-side PDF certificate generator (`pdf-lib` + embedded `qrcode` linking to `/verify?code=...`) and strict eligibility validation
- `src/services/email.ts`, `notifications.ts`, `audit.ts` — Optional SMTP delivery, in-app notification logs, and immutable audit trail
- `src/routes/` — Modular API routers (`colleges.ts`, `eventsAndOperations.ts`, `volunteersAndCertificates.ts`, `workspace.ts`, `admin.ts`)
- `src/lib/gemini.ts` — Server-side `@google/genai` integration (`gemini-4-hydrogen`)
- `supabase/migrations/001_campusforge_schema.sql` — PostgreSQL / Supabase SQL reference migration with Row Level Security

## Environment Variables

Configure via `.env` or AI Studio Secrets (see `.env.example`):

- `GEMINI_API_KEY` — Server-side Gemini API key for IdeaForge AI
- `APP_URL` — Public application origin URL (used inside QR verification URLs)
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` (or `DATABASE_URL`) — PostgreSQL connection configuration
- `ADMIN_EMAILS` — Comma-separated initial Platform Admin email addresses (includes `naiknandhini3599@gmail.com`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — Optional SMTP credentials for transactional email notifications

## Commands & Embarko Deployment Readiness

```bash
npm install
npm run dev      # Starts Express + Vite on port 3000
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production Vite bundle in dist/
npm run start    # Runs production server (tsx server.ts) serving dist/
```

The production build (`npm run build`) and server entry point (`npm run start`) are configured for container or Embarko deployment once your target environment secrets (`DATABASE_URL` / SQL vars, `GEMINI_API_KEY`, `APP_URL`, optional `SMTP_*`) are supplied.
