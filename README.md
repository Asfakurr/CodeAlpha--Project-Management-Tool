# Project Management Tool

A full-stack project management application built for my CodeAlpha internship.

[![Release](https://img.shields.io/github/v/release/Asfakurr/CodeAlpha--Project-Management-Tool?display_name=tag&sort=semver)](https://github.com/Asfakurr/CodeAlpha--Project-Management-Tool/releases/tag/v1.0.0)

The application allows users to create projects, manage Kanban boards, assign tasks, add comments, receive notifications, and see updates in real time.

## Highlights

- User registration and login
- Project creation and member management
- Kanban boards and columns
- Task creation, editing, assignment, and movement
- Task comments
- In-app notifications
- Real-time updates with Socket.IO
- Role-based access control
- API and frontend validation
- Automated unit, integration, and end-to-end testing

## Tech Stack

- **Frontend:** React, Vite, React Router, TanStack Query, Tailwind CSS
- **Backend:** Node.js, Express, TypeScript
- **Database:** PostgreSQL, Drizzle ORM
- **Realtime:** Socket.IO
- **Validation:** Zod
- **Testing:** Vitest, Playwright
- **Package Manager:** pnpm

## Architecture

```text
apps/
├── api/                 # Backend API and Socket.IO server
└── web/                 # React frontend

packages/
└── contracts/           # Shared Zod schemas and API types

tests/                   # Integration and end-to-end tests
```

## Requirements

Before running the project, make sure you have:

- Node.js 22+
- pnpm 12+
- Docker

## Setup

Clone the repository and install the dependencies:

```bash
git clone https://github.com/Asfakurr/CodeAlpha--Project-Management-Tool.git
cd CodeAlpha--Project-Management-Tool
pnpm install
```

Create the environment file:

```bash
cp .env.example .env
```

Update the values in `.env` as required.

Start PostgreSQL:

```bash
pnpm db:up
```

Run the database migrations:

```bash
pnpm --filter @apm/api db:migrate
```

The project also includes seed data for local development. If you want to populate the database with demo data:

```bash
pnpm --filter @apm/api exec tsx src/db/seed.ts
```

The seed script creates local demo users and project data. Check the seed file for the current demo credentials rather than storing passwords in this README.

## Running the Application

Start the backend:

```bash
pnpm dev:api
```

Start the frontend in another terminal:

```bash
pnpm dev:web
```

By default:

- Frontend: `http://localhost:5173`
- API: `http://localhost:4001`

## Testing

Run the full automated test suite:

```bash
pnpm test
```

Other verification commands:

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
```

### End-to-End Tests

The Playwright tests currently require the application servers to be running manually.

Start the API:

```bash
pnpm dev:api
```

Start the frontend in another terminal:

```bash
pnpm dev:web
```

Then run:

```bash
pnpm --filter @apm/tests test:e2e
```

The E2E tests use the test PostgreSQL database, so make sure the test database has been created and migrated before running them.

## Real-Time Updates

The application uses Socket.IO for real-time communication.

Real-time updates are used for:

- Task changes
- Task movement
- Comments
- Notifications
- Project membership changes

Authenticated users only receive updates they are authorized to access.

## Database

The backend uses PostgreSQL with Drizzle ORM.

For local development, PostgreSQL is started through Docker:

```bash
pnpm db:up
```

Database migrations are managed through the API workspace:

```bash
pnpm --filter @apm/api db:migrate
```

## Release

**v1.0.0 — CodeAlpha Internship Task 3**

[View the v1.0.0 release](https://github.com/Asfakurr/CodeAlpha--Project-Management-Tool/releases/tag/v1.0.0)

The release includes the completed project management features, real-time updates, notification system, security checks, automated tests, and Playwright end-to-end tests.

## Internship

This project was developed as **Task 3 of the CodeAlpha Full Stack Development Internship**.
