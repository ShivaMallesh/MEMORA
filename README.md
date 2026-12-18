# MEMORA — AI-Powered Content Strategy Platform

MEMORA is a production-quality, full-stack content strategy platform combining **Next.js (App Router)**, **FastAPI**, **PostgreSQL + pgvector**, **LangGraph**, and the **OpenAI API**.

---

## Architecture Overview

- **Frontend (`frontend/`)**: Next.js App Router, React, TypeScript, Tailwind CSS, Framer Motion, Recharts, Lucide React icons.
- **Backend (`backend/`)**: Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic migrations, JWT + bcrypt auth.
- **Database (`PostgreSQL + pgvector`)**: Persistent relational tables (`users`, `brand_profiles`, `topics`, `contents`, `content_topics`, `content_metrics`, `content_calendar`, `chat_sessions`, `chat_messages`, `memory_embeddings` with HNSW cosine index).
- **AI & Memory (`LangGraph + OpenAI`)**:
  - **Structured Memory**: Historical content records, publication timestamps, metrics, topic counts, and Brand Voice profile.
  - **Semantic Memory**: OpenAI `text-embedding-3-small` vectors stored in PostgreSQL `pgvector` and queried via cosine distance.
  - **6-Node LangGraph Workflow** (`backend/app/agents/strategy_graph.py`):
    1. `understand_request`
    2. `retrieve_memory`
    3. `analyze_performance`
    4. `detect_topic_gaps`
    5. `retrieve_brand_voice`
    6. `generate_recommendations` (with explainable `reasoning_trace`)

---

## Setup & Configuration

### 1. Database Prerequisites (PostgreSQL + pgvector)
Ensure PostgreSQL 15+ is running with the `pgvector` extension available, and create the `memora` database:

```sql
CREATE DATABASE memora;
\c memora
CREATE EXTENSION IF NOT EXISTS vector;
```

### 2. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env`:
- `DATABASE_URL=postgresql+pg8000://postgres:postgres@localhost:5432/memora` (standard `postgresql://...` URLs from Neon or Supabase with `?sslmode=require` are automatically normalized and use the pure-Python `pg8000` driver on Windows when native `psycopg` DLLs are unavailable)
- `JWT_SECRET_KEY=<strong-random-secret>`
- `OPENAI_API_KEY=sk-...` (optional at startup; required for live LangGraph strategy chat, AI gap recommendations, weekly AI planning, and pgvector embeddings — when unset, MEMORA returns clear setup instructions in UI and Settings)

Run Alembic migrations and start FastAPI:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 3. Frontend Setup

```powershell
cd frontend
npm install
copy .env.local.example .env.local
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Running Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests/test_api_smoke.py -v
```

```powershell
cd frontend
npx tsc --noEmit
npm run build
```
