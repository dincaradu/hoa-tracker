# HOA Tracker

Full-stack web application for tracking monthly HOA fees, utility meter readings, consumption reconciliations, statements, and payment proofs across one or more homes.

## Features

- **Multi-Home & Role-Based Access**: Admin, User, and Guest roles per home with session-based authentication.
- **Customizable Ledger Columns**: Define `number`, `currency`, and `text` columns per home with configurable payable/non-payable rules and cross-month utility consumption reconciliation.
- **Statements & Payment Proofs**: Upload, preview, and manage monthly PDFs and images (JPEG, PNG, WEBP, GIF, HEIC) per month or per payment.
- **Theming**: Supports light, dark, and system themes.

## Tech Stack

- **Runtime & Backend**: Bun, ElysiaJS, Drizzle ORM, PostgreSQL 16
- **Frontend**: React 19, Vite, Tailwind CSS v4, Lucide icons

## Quick Start

1. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
2. **Start PostgreSQL**:
   ```bash
   docker compose up -d
   ```
3. **Install dependencies**:
   ```bash
   bun install
   ```
4. **Push schema and seed demo data**:
   ```bash
   bun run db:push
   bun run db:seed
   ```
5. **Run the development server** (API on `:3001`, Vite web on `:5173`):
   ```bash
   bun run dev
   ```

## Available Scripts

- `bun run dev` — Start both API and Vite dev servers
- `bun run dev:api` — Start API server with watch mode
- `bun run dev:web` — Start Vite frontend dev server
- `bun run build` — Build frontend bundle to `dist/client`
- `bun run start` — Start production API server (serves `dist/client` if built)
- `bun run db:generate` — Generate Drizzle migrations
- `bun run db:push` — Push Drizzle schema to PostgreSQL
- `bun run db:seed` — Seed demo users, sample home, columns, and months
- `bun run typecheck` — Run TypeScript type checking
- `bun test` — Run test suite

## Seeded Demo Accounts

Running `bun run db:seed` creates three local demo accounts:

- **Admin**: `admin@hoa.local` / `admin123`
- **User**: `user@hoa.local` / `user123`
- **Guest**: `guest@hoa.local` / `guest123`

> **Note:** Change or remove seeded demo accounts and default database credentials in `.env` before deploying to production.
