# 🚀 MLOps Platform

An end-to-end MLOps platform that automates the entire ML lifecycle — from training to deployment to monitoring to self-healing retraining.

![Status](https://img.shields.io/badge/Phase-1%20Foundation-blue)
![Stack](https://img.shields.io/badge/Stack-React%20%2B%20FastAPI%20%2B%20MongoDB-green)

---

## 🏗️ Architecture

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 18 + TypeScript + TailwindCSS v3 + Recharts |
| **Backend** | FastAPI (Python 3.11) + Async/Await |
| **Database** | MongoDB 7.0 (Motor async driver) |
| **Cache** | Redis 7 |
| **Storage** | MinIO (S3-compatible) |
| **Auth** | JWT (python-jose + passlib) |

---

## ⚡ Quick Start

### Prerequisites

- **Docker & Docker Compose** (for MongoDB, Redis, MinIO)
- **Python 3.11+**
- **Node.js 18+** & npm

### 1. Clone & Configure

```bash
cd "major project"
cp .env.example .env
```

### 2. Start Infrastructure

```bash
docker-compose up -d
```

This starts:
- MongoDB on `localhost:27017`
- Redis on `localhost:6379`
- MinIO on `localhost:9000` (Console: `localhost:9001`)

### 3. Start Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate     # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

API Docs: [http://localhost:8000/docs](http://localhost:8000/docs)

### 4. Start Frontend

```bash
cd frontend
npm install
npm run dev
```

App: [http://localhost:5173](http://localhost:5173)

---

## 📁 Project Structure

```
├── frontend/              # React + TypeScript (Vite)
│   ├── src/
│   │   ├── components/    # Reusable UI components
│   │   ├── pages/         # Route-level pages
│   │   ├── services/      # API client
│   │   ├── store/         # Zustand state
│   │   ├── types/         # TypeScript types
│   │   └── utils/         # Helpers
│   └── ...
│
├── backend/               # FastAPI
│   ├── app/
│   │   ├── api/routes/    # API endpoints
│   │   ├── core/          # Config, DB, Auth
│   │   ├── models/        # Pydantic schemas
│   │   └── main.py        # App entrypoint
│   └── ...
│
├── docker-compose.yml     # Infrastructure services
├── .env.example           # Environment template
└── README.md
```

---

## 🔑 Core Features (Phase 1)

| Feature | Description |
|---------|------------|
| **Authentication** | JWT-based auth with role management |
| **Project Workspaces** | Create and manage ML project workspaces |
| **Experiment Tracking** | Log hyperparameters, metrics, and artifacts |
| **Model Registry** | Version models with stage promotion workflow |
| **Model Upload** | Upload model artifacts to MinIO/S3 |
| **Dashboard** | Real-time overview of all ML activities |

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|--------|---------|-------------|
| POST | `/api/v1/auth/register` | Create account |
| POST | `/api/v1/auth/login` | Login |
| GET | `/api/v1/auth/me` | Current user |
| GET/POST | `/api/v1/projects` | List/Create projects |
| GET/POST | `/api/v1/experiments` | List/Create experiments |
| POST | `/api/v1/experiments/{id}/metrics` | Log metrics |
| POST | `/api/v1/experiments/{id}/params` | Log parameters |
| GET/POST | `/api/v1/models` | List/Register models |
| POST | `/api/v1/models/{id}/versions` | Add model version |
| PUT | `/api/v1/models/{id}/versions/{vid}/stage` | Promote stage |
| POST | `/api/v1/upload/model` | Upload model file |
| POST | `/api/v1/upload/artifact` | Upload experiment artifact |

---

## 📊 Roadmap

- [x] **Phase 1**: Foundation & Core Infrastructure
- [ ] **Phase 2**: Experiment Tracking & Model Registry (Advanced)
- [ ] **Phase 3**: Training Engine & Pipeline Orchestration
- [ ] **Phase 4**: Model Deployment & Serving
- [ ] **Phase 5**: Monitoring & Drift Detection
- [ ] **Phase 6**: Self-Healing Automation & CI/CD
- [ ] **Phase 7**: Feature Store, Explainability & Collaboration
- [ ] **Phase 8**: Production Scaling & Cloud Deployment

---

## 🤝 License

MIT
