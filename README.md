# Mindloom - A Context-Aware AI Platform for Personalized Mental Wellbeing and Behavioral Intelligence

## Problem Statement

Students and individuals experiencing everyday stress, anxiety, low motivation or emotional difficulties may struggle to understand how their wellbeing changes over time. Journals, mood trackers, self-help activities and professional consultations can operate independently, leaving users with fragmented information and little continuity between interactions. A conventional chatbot that responds only to the current conversation may also overlook recurring patterns and the user's previous experiences.

Mindloom addresses this problem by bringing daily self-reflection, longitudinal wellbeing tracking, personalized support and optional professional assistance into a single consent-controlled platform. It is intended to support everyday mental wellbeing, not to diagnose mental health conditions or replace professional care.

## Description

Mindloom is a proposed AI-powered mental wellbeing platform that builds an evolving understanding of a user's self-reported emotional and behavioral patterns. Users complete adaptive daily check-ins containing eight standard questions and five context-aware personalized questions, interact with a supportive AI chatbot, maintain a journal and participate in wellbeing activities. With explicit permission, relevant information from these interactions is used to personalize future conversations and check-ins.

The system aggregates structured check-in responses and activity data into weekly reports covering mood, energy, stress, anxiety and motivation. It combines these measured trends with relevant, consented contextual information to generate reflection prompts and supportive suggestions. Users can optionally share recent reports with therapists or psychiatrists, whose permitted remarks can inform future personalization. An Events Hub discovers relevant wellness events and support groups within 50 km, while offline journaling enables continued self-reflection without internet connectivity.

### Proposed System Architecture

Mindloom will use a modular monolith architecture with a separate AI integration module and background worker. This keeps development and deployment manageable for a six-member student team while maintaining clear boundaries between application features, sensitive data access and AI processing.

```mermaid
flowchart TD
    U[User PWA] --> API[Backend REST API]
    P[Professional Portal] --> API
    U <--> LOCAL[Offline Journal - IndexedDB]
    API --> AUTH[Authentication and Consent Controls]
    AUTH --> MOD[Application Modules]
    MOD --> DB[(PostgreSQL and pgvector)]
    MOD --> AI[AI Context and Safety Pipeline]
    MOD --> JOB[Background Job Queue]
    MOD --> EVT[Event Discovery Module]
    AI --> CTX[Authorized Context Retrieval]
    CTX --> DB
    CTX --> LLM[LLM API]
    LLM --> SAFE[Output Safety Validation]
    SAFE --> AI
    JOB --> WORK[Analytics and Report Worker]
    WORK --> DB
    EVT --> GEO[Geocoding and Event Sources]
```

### Architecture and Data Flow

1. **Presentation layer:** A responsive Progressive Web App provides the user dashboard, journal, chatbot, activities and check-ins. A role-restricted professional portal supports authorized report sharing and remarks.
2. **Application layer:** A Node.js/Express REST API manages authentication, consent, journaling, check-ins, habits, activities, professional sessions and events through independent modules within one backend.
3. **Data layer:** PostgreSQL stores structured user data, consent records, check-in scores, journal entries, conversation history, activities and reports. The pgvector extension supports semantic retrieval of explicitly permitted contextual excerpts. Retrieved data is restricted to the authenticated user and the permitted purpose before it reaches the AI.
4. **AI personalization layer:** A retrieval-augmented generation (RAG) pipeline combines relevant authorized journal excerpts, conversation summaries, previous check-ins, behavioral trends and professionally curated wellbeing guidance. An LLM generates supportive responses and five personalized check-in questions using validated output schemas. The eight standard questions remain consistent for longitudinal tracking. Retrieved personal content is treated as untrusted data, not instructions. Personalization uses retrieval rather than training a model on private user records.
5. **Analytics layer:** A background worker calculates weekly averages, changes and activity summaries from structured observations. Missing responses are not treated as zero; reports communicate insufficient data and distinguish observed trends from AI-generated interpretations. The LLM explains computed results rather than inventing numerical scores or clinical conclusions.
6. **Connectivity layer:** IndexedDB stores offline journal drafts on the device. A service worker supports the application shell offline, and a synchronization queue uploads pending entries after authentication and reconnection. Stable entry identifiers and version checks prevent duplicates and silent overwrites. Sensitive local content is minimized, protected and cleared on explicit sign-out as appropriate; offline access does not require an AI connection.
7. **Professional and community layer:** Professionals can access only explicitly shared reports and add remarks with appropriate permissions. The Events Hub uses optional location access or a manually selected area and geospatial filtering to identify relevant events within 50 km from verified available event sources.
8. **Privacy and safety layer:** Role-based access control, granular revocable consent, HTTPS, protected storage, audit logging, data deletion and context isolation are planned across modules. Revoking consent removes affected material from future retrieval, including derived indexes and caches. AI interactions include safety checks, non-diagnostic language and escalation guidance for potentially urgent situations; crisis support is not dependent on the AI alone. Only minimum necessary data is sent to external AI providers, subject to provider privacy and retention review.

## Key Features

- **Context-aware AI chatbot:** Supportive conversations and reflection prompts informed by permitted historical context rather than only the current message.
- **Adaptive daily check-ins:** Eight consistent wellbeing questions and five AI-generated personalized questions based on relevant previous interactions.
- **Offline-first journaling:** Write and review locally available journal entries without internet access, synchronize changes when online and control whether entries are used for AI personalization.
- **Behavioral analytics dashboard:** Weekly mood, energy, stress, anxiety and motivation trends, activity usage, habit tracking and personalized reflection insights.
- **Guided wellbeing activities:** CBT-oriented mini-games, breathing exercises, relaxing sounds, Guided Discovery and daily introspective exercises.
- **Optional professional support:** Session requests, consent-based report sharing and therapist or psychiatrist remarks that can inform future interactions when permitted.
- **Location-based Events Hub:** Discover relevant community wellness events, mental health initiatives and support groups within a 50 km radius.
- **Privacy-controlled personalization and safety:** Granular consent, restricted data access, revocable context sharing and safety-aware AI responses with guidance to seek human help when appropriate.

## Technologies Used

The following stack is proposed for implementation; specific AI model, event provider and deployment configuration will be finalized during development.

| Component | Proposed technologies | Purpose |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite, Material UI | Responsive user and professional interfaces |
| Offline support | PWA, Service Workers, IndexedDB (Dexie.js) | Offline journaling and synchronization |
| Backend | Node.js, Express.js, TypeScript, REST API, Zod | Modular application services and input validation |
| Database | PostgreSQL, Prisma ORM | Structured application data and relational access controls |
| Semantic retrieval | pgvector, embedding API | Consent-filtered semantic context retrieval |
| AI integration | LLM API, embedding API, RAG, structured outputs | Context-aware conversations, questions and reflection suggestions |
| Analytics | SQL, TypeScript, Recharts | Trend calculations and dashboard visualization |
| Background processing | Redis, BullMQ | Scheduled reports and asynchronous processing |
| Authentication and security | Argon2id, secure HTTP-only session cookies, role-based authorization, HTTPS | Identity, access control and protected communication |
| Location and events | Browser Geolocation API, PostGIS, geocoding API, curated event sources | Permission-based event discovery and distance filtering |
| Deployment | Docker, Docker Compose, AWS EC2, GitHub Actions | Reproducible environments, hosting and CI/CD |

## Tools Used

Planned development and collaboration tools:

- Visual Studio Code - application development
- Git and GitHub - version control, collaboration and issue tracking
- Figma - interface design and prototyping
- Postman - REST API testing
- DBeaver - database inspection and query testing
- Vitest and Supertest - unit and API integration testing
- Playwright - end-to-end browser testing
- Docker and Docker Compose - local environment management
- Mermaid - architecture and workflow diagrams

## Team Members

Team ID: **248**

| Name | Roll Number | Role |
| --- | --- | --- |
| Abinav S | 7376241CS107 | Team lead, project coordination, integration, documentation and presentation |
| Dhanushree M R | 7376242BT118 | Therapy and mental health activities lead |
| Nikizh S | 7376242BT208 | Backend, Events Hub and integration lead |
| Gayathri M S | 7376242BT129 | Journaling and personalization lead |
| Balavinayakam D | 7376242AL111 | AI and chatbot lead |
| Sruthi K | 7376242BT208 | Behavioral analysis and dashboard lead |

## How to Run

### Prerequisites

- Node.js >= 18.x and npm
- Docker and Docker Compose
- PostgreSQL with pgvector extension (provided via Docker)
- Redis (provided via Docker)

### Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   ```bash
   cp .env.example .env
   # Edit .env and add your OpenAI API key and other configuration
   ```

3. **Start database services:**
   ```bash
   docker-compose up -d
   ```

4. **Generate Prisma client and push schema:**
   ```bash
   npm run db:generate
   npm run db:push
   ```

5. **Build the application:**
   ```bash
   npm run build
   ```

### Running the Application

**Development mode:**
```bash
npm run dev
```

**Production mode:**
```bash
npm start
```

**Background worker (for weekly reports):**
```bash
npm run worker
```

The API will be available at `http://localhost:3000`.

### Testing

**Run all tests:**
```bash
npm test
```

**Run tests in watch mode:**
```bash
npm run test:watch
```

**Run tests with coverage:**
```bash
npm run test:coverage
```

### Linting and Formatting

**Run linter:**
```bash
npm run lint
```

**Format code:**
```bash
npm run format
```

### Database Management

**Open Prisma Studio:**
```bash
npm run db:studio
```

**Create migrations:**
```bash
npm run db:migrate
```

### Environment Variables

Required environment variables (see `.env.example`):

- `DATABASE_URL` - PostgreSQL connection string
- `REDIS_URL` - Redis connection string
- `OPENAI_API_KEY` - OpenAI API key for AI features
- `PORT` - Server port (default: 3000)
- `NODE_ENV` - Environment (development/production)
- `CORS_ORIGIN` - Frontend origin for CORS
- `EVENT_RADIUS_KM` - Event search radius (default: 50)

### Architecture Overview

The implemented system follows the modular monolith architecture described in the specification:

- **Backend API**: Node.js/Express REST API with TypeScript
- **Database**: PostgreSQL with pgvector for semantic search
- **Queue**: Redis + BullMQ for background job processing
- **AI Integration**: OpenAI API for chatbot and personalization
- **Testing**: Vitest for unit and integration tests

### API Endpoints

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `GET /api/auth/me` - Get current user
- `GET /api/consent` - List user consents
- `POST /api/consent` - Update consent
- `POST /api/checkins` - Create check-in
- `GET /api/checkins` - Get check-in history
- `GET /api/checkins/questions` - Get daily questions
- `POST /api/journals` - Create journal entry
- `GET /api/journals` - Get journal entries
- `PATCH /api/journals/:id` - Update journal entry
- `DELETE /api/journals/:id` - Delete journal entry
- `POST /api/chat/message` - Send chat message
- `GET /api/chat/conversations` - List conversations
- `GET /api/chat/conversations/:id` - Get conversation
- `POST /api/activities` - Log activity
- `GET /api/activities` - Get activity history
- `GET /api/activities/catalog` - Get activity catalog
- `POST /api/habits` - Create habit
- `GET /api/habits` - List habits
- `POST /api/habits/:id/complete` - Mark habit complete
- `PATCH /api/habits/:id` - Update habit
- `DELETE /api/habits/:id` - Delete habit
- `GET /api/reports` - Get weekly reports
- `GET /api/reports/:id` - Get specific report
- `GET /api/reports/latest/summary` - Get latest report
- `POST /api/sessions` - Create session request
- `GET /api/sessions` - List session requests
- `GET /api/sessions/:id` - Get session request
- `PATCH /api/sessions/:id` - Update session request
- `POST /api/events/location` - Update user location
- `GET /api/events` - Get nearby events
- `GET /api/events/:id` - Get event details

### Security & Privacy

The implementation includes:

- Argon2id password hashing
- HTTP-only secure session cookies
- Role-based access control
- Granular consent management
- Audit logging
- Input validation with Zod
- Error handling and safety checks

No API keys, credentials or real mental health records are committed to the repository.
