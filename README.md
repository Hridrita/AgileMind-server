# AgileMind AI — Backend

Express + MongoDB backend for **AgileMind AI**, an AI-powered Agile project management platform. Handles project/item CRUD, task management, statistics, and Groq-powered AI agents for story generation, estimation, and content writing. Authentication is verified via JWT tokens issued by the Next.js frontend (Better Auth).

---

## Tech Stack

- **Runtime:** Node.js (Express 5)
- **Database:** MongoDB Atlas (native driver)
- **AI:** Groq SDK (`llama-3.3-70b-versatile`)
- **Auth:** JWT verification via JWKS (`jose-cjs`), issued by Better Auth on the frontend
- **Deployment:** Vercel

---

## Project Structure

```
├── index.js               # Main server file — routes, DB connection, AI endpoints
├── middleware/
│   └── verifyAuth.js      # JWT verification middleware (JWKS-based)
├── package.json
└── .env                   # Environment variables (not committed)
```

---

## Getting Started

### Prerequisites

- Node.js 18+
- A MongoDB Atlas cluster
- A Groq API key

### Installation

```bash
git clone <repo-url>
cd agilemind-server
npm install
```

### Environment Variables

Create a `.env` file in the root directory:

```dotenv
MONGODB_URI=your_mongodb_connection_string
PORT=5000
FRONTEND_URL=https://your-frontend-url.com
NODE_ENV=development
GROQ_API_KEY=your_groq_api_key
```


### Run the Server

```bash
npm start
```

Server runs at `http://localhost:5000` by default.

---

## Authentication

All protected routes require a `Bearer` token in the `Authorization` header. Tokens are issued by the frontend (Better Auth) and verified here against the frontend's public JWKS endpoint:

```
${FRONTEND_URL}/api/auth/jwks
```

On successful verification, `req.userId` and `req.userEmail` are populated from the token payload (`sub`, `email`) and available in all downstream route handlers.

**Failure modes:**
- Missing/malformed header → `401 Unauthorized`
- Invalid or expired token → `401 Invalid or expired token`

---

## API Reference

### Health Check

| Method | Endpoint | Description |
|--------|----------|--------------|
| GET | `/` | Server health check |

### Items (Projects)

| Method | Endpoint | Auth | Description |
|--------|----------|------|--------------|
| GET | `/api/items` | No | List items with search, filter, sort, pagination |
| GET | `/api/items/:id` | Yes | Get single item |
| POST | `/api/items` | Yes | Create item |
| PUT | `/api/items/:id` | Yes | Update item |
| DELETE | `/api/items/:id` | Yes | Delete item |
| GET | `/api/items/user/:userId` | Yes | Get items created by a specific user |

**Query params for `GET /api/items`:** `search`, `framework`, `minPoints`, `maxPoints`, `sort` (`newest`, `points-asc`, `points-desc`, `progress`, `members`), `page`, `limit`.

### Tasks

| Method | Endpoint | Auth | Description |
|--------|----------|------|--------------|
| GET | `/api/projects/:projectId/tasks` | Yes | List all tasks for a project |
| POST | `/api/tasks` | Yes | Create a task (auto-updates project progress) |
| PUT | `/api/tasks/:id` | Yes | Update a task (ownership/assignee checks apply) |
| DELETE | `/api/tasks/:id` | Yes | Delete a task (creator-only) |

**Ownership rules:**
- Status-only updates → allowed only by the assigned user
- Full edits → allowed only by the task creator
- Deletes → allowed only by the task creator

### AI Agents (Groq)

| Method | Endpoint | Auth | Description |
|--------|----------|------|--------------|
| POST | `/api/ai/generate-content` | Yes | Generate title/description/tags for a topic |
| POST | `/api/ai/generate-story` | Yes | Convert a feature request into a user story + task breakdown |
| POST | `/api/ai/refine-story` | Yes | Refine a previously generated story based on feedback |
| GET | `/api/ai/story-history/:userId` | Yes | Fetch a user's past generated stories |
| POST | `/api/ai/expand-description` | Yes | Expand a short description into a full one |
| POST | `/api/ai/estimate-points` | Yes | Estimate Fibonacci story points for a description |

### Statistics

| Method | Endpoint | Auth | Description |
|--------|----------|------|--------------|
| GET | `/api/stats` | No | Aggregate item/category counts |

---

## Database Collections

| Collection | Purpose |
|------------|---------|
| `users` | User records (unique index on `email`) |
| `items` | Projects (text index on `title`, `description`) |
| `tasks` | Tasks linked to items via `projectId` |
| `sprints` | Reserved for future sprint tracking |
| `storyHistory` | AI-generated story history per user |

---

## Notes

- Progress on a project (`items.progress`) is automatically recalculated whenever a task is created, updated, or deleted.
- All AI endpoints return strict JSON (`response_format: json_object`) — no markdown or preamble from the model.
- CORS is restricted to `FRONTEND_URL` with credentials enabled.

---

