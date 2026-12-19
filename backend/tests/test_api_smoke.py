import uuid
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def test_health_and_auth_protection(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["app"] == "MEMORA"
    assert body["database_connected"] is True
    assert body["pgvector_enabled"] is True

    # Protected route must reject unauthenticated callers
    unauth = client.get("/api/content")
    assert unauth.status_code == 401


def test_full_persisted_user_workflow(client: TestClient):
    unique_email = f"memora-test-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={
            "email": unique_email,
            "full_name": "Jordan Strategist",
            "password": "StrongPassword123!",
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Verify login & /me
    login = client.post(
        "/api/auth/login",
        json={"email": unique_email, "password": "StrongPassword123!"},
    )
    assert login.status_code == 200
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == unique_email

    # Upsert Brand Voice
    brand_res = client.put(
        "/api/brand",
        headers=headers,
        json={
            "brand_name": "ApexFlow",
            "industry": "Developer Tools",
            "target_audience": "Staff Engineers & CTOs",
            "tone_of_voice": "Direct, technical, evidence-backed",
            "writing_guidelines": "Show benchmarks before opinions.",
            "content_pillars": ["Latency Benchmarks", "Distributed Tracing", "Pricing & Packaging"],
            "avoid_topics": ["Fluff checklists"],
            "sample_copy": "Tail latency hides inside synchronous retries.",
        },
    )
    assert brand_res.status_code == 200, brand_res.text
    assert brand_res.json()["completeness_score"] == 100

    # Create Content pieces with metrics
    c1 = client.post(
        "/api/content",
        headers=headers,
        json={
            "title": "Cutting P99 Latency by 38% in FastAPI Workers",
            "body": "Detailed benchmark across async psycopg pools and pgvector indexes.",
            "summary": "Async pooling cut tail latency by 38%.",
            "platform": "LinkedIn",
            "status": "published",
            "content_type": "case-study",
            "published_at": datetime.now(timezone.utc).isoformat(),
            "topics": ["Latency Benchmarks"],
            "metrics": {
                "views": 10000,
                "likes": 400,
                "comments": 50,
                "shares": 50,
                "clicks": 100,
                "impressions": 12000,
            },
        },
    )
    assert c1.status_code == 201, c1.text
    c1_id = c1.json()["id"]
    assert c1.json()["metrics"]["engagement_rate"] == 5.0  # (400+50+50+100)/12000 * 100

    # Verify Content List & Search Filter
    listed = client.get("/api/content?platform=LinkedIn&search=Latency", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    # Verify Dashboard Analytics reflects DB math
    dash = client.get("/api/analytics/dashboard", headers=headers)
    assert dash.status_code == 200
    dash_data = dash.json()
    assert dash_data["total_published"] == 1
    assert dash_data["total_views"] == 10000
    assert dash_data["avg_engagement"] == 5.0
    assert dash_data["has_brand_profile"] is True

    # Verify Performance Analytics
    perf = client.get("/api/analytics/performance?date_range=all", headers=headers)
    assert perf.status_code == 200
    assert perf.json()["total_records"] == 1

    # Verify Gap Analysis detects missing pillars ("Distributed Tracing", "Pricing & Packaging")
    gaps = client.get("/api/gaps", headers=headers)
    assert gaps.status_code == 200
    missing_names = {t["topic"] for t in gaps.json()["missing_topics"]}
    assert "Distributed Tracing" in missing_names
    assert "Pricing & Packaging" in missing_names

    # Create, Update, Delete Calendar Event
    cal_create = client.post(
        "/api/calendar",
        headers=headers,
        json={
            "title": "Distributed Tracing Deep Dive",
            "description": "Cover OpenTelemetry spans in Python workers.",
            "platform": "Blog",
            "topic_name": "Distributed Tracing",
            "scheduled_for": datetime.now(timezone.utc).isoformat(),
            "status": "planned",
        },
    )
    assert cal_create.status_code == 201
    cal_id = cal_create.json()["id"]

    cal_upd = client.put(
        f"/api/calendar/{cal_id}",
        headers=headers,
        json={"status": "scheduled"},
    )
    assert cal_upd.status_code == 200
    assert cal_upd.json()["status"] == "scheduled"

    cal_del = client.delete(f"/api/calendar/{cal_id}", headers=headers)
    assert cal_del.status_code == 204

    # Verify Settings Status, Hindsight user bank, & Groq guard
    settings_res = client.get("/api/settings/status", headers=headers)
    assert settings_res.status_code == 200
    status_data = settings_res.json()
    assert status_data["database_connected"] is True
    assert status_data["pgvector_enabled"] is True
    expected_bank_id = f"memora_{uuid.UUID(me.json()['id']).hex}"
    assert status_data["hindsight_bank_id"] == expected_bank_id

    # Assistant endpoint: real 200 if Groq configured, or honest 503 with instructions if unset
    chat_res = client.post(
        "/api/assistant/chat",
        headers=headers,
        json={"message": "What topic should I cover next?", "mode": "strategy"},
    )
    if status_data["groq_configured"]:
        assert chat_res.status_code == 200
        trace = chat_res.json()["assistant_message"]["reasoning_trace"]
        assert trace is not None
        assert trace["hindsight_bank_id"] == expected_bank_id
    else:
        assert chat_res.status_code == 503
        assert chat_res.json()["detail"]["code"] == "GROQ_NOT_CONFIGURED"

    # Update & Delete Content
    upd = client.put(
        f"/api/content/{c1_id}",
        headers=headers,
        json={"title": "Cutting P99 Latency by 41% in FastAPI Workers"},
    )
    assert upd.status_code == 200
    assert "41%" in upd.json()["title"]

    delete_res = client.delete(f"/api/content/{c1_id}", headers=headers)
    assert delete_res.status_code == 204
    assert client.get(f"/api/content/{c1_id}", headers=headers).status_code == 404

    # Clean up test user's workspace data
    reset_res = client.delete("/api/settings/workspace-data", headers=headers)
    assert reset_res.status_code == 200
