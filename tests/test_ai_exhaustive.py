"""
ARCHESS - Exhaustive Test Suite for Semantic Codex (RAG) & AI Opponents
Covers ArchessCodexRAG, live /api/ai/* endpoints, removal of deprecated
AI Tactical Advisor endpoints, and AI vs AI spectator UI controls.
"""

import pytest
from backend.app import app
from backend.ai_engine import (
    ArchessCodexRAG,
    DEFAULT_CODEX_DOCUMENTS
)


@pytest.fixture
def client():
    app.config["TESTING"] = True
    app.config["SECRET_KEY"] = "test-ai-key-42"
    with app.test_client() as c:
        yield c


# =========================================================================
# 1. RAG & CODEX TESTS
# =========================================================================

def test_rag_tokenization_and_indexing():
    rag = ArchessCodexRAG([])
    assert len(rag.documents) == 0

    assert rag.tokenize("") == []
    assert rag.tokenize(None) == []
    tokens = rag.tokenize("The Pawn and the Knight in 3D Arena!")
    assert "pawn" in tokens
    assert "knight" in tokens
    assert "3d" in tokens
    assert "the" not in tokens

    rag.add_document({
        "id": "custom_tactics",
        "category": "tactics",
        "title": "Quantum Bank Shot",
        "content": "Deflecting a projectile across dual mirrored boundaries.",
        "tags": ["quantum", "bank shot", "mirrored"]
    })
    assert len(rag.documents) == 1

    hits = rag.search("quantum bank shot", top_k=5)
    assert len(hits) == 1
    assert hits[0]["id"] == "custom_tactics"
    assert hits[0]["score"] > 0.0

    assert rag.search("") == []
    assert rag.search("completely_unrelated_gobbledygook_xyz") == []


def test_rag_default_codex_reflects_live_mechanics():
    rag = ArchessCodexRAG()
    assert len(rag.documents) == len(DEFAULT_CODEX_DOCUMENTS)

    # Confirm outdated Action Points (AP) text is gone
    for doc in DEFAULT_CODEX_DOCUMENTS:
        assert "Action Point" not in doc["content"]

    pawn_hits = rag.search("pawn veteran ascension", top_k=2)
    assert len(pawn_hits) > 0
    assert any("Pawn" in h["title"] for h in pawn_hits)

    ricochet_hits = rag.search("ricochet spin coulomb restitution", top_k=2)
    assert len(ricochet_hits) > 0

    deploy_hits = rag.search("walls landmines 10 move", top_k=2)
    assert len(deploy_hits) > 0
    assert any(h["id"] == "tactics_deployables" for h in deploy_hits)


# =========================================================================
# 2. FLASK REST API ENDPOINTS TESTS
# =========================================================================

def test_api_ai_status_and_rag_query(client):
    res = client.get("/api/ai/status")
    assert res.status_code == 200
    assert res.json["success"] is True
    assert res.json["status"] == "online"
    assert res.json["rag_documents_indexed"] == len(DEFAULT_CODEX_DOCUMENTS)

    res_rag = client.post("/api/ai/rag/query", json={"query": "knight vault leap", "top_k": 2})
    assert res_rag.status_code == 200
    assert res_rag.json["success"] is True
    assert res_rag.json["count"] > 0
    assert len(res_rag.json["results"]) <= 2

    res_empty = client.post("/api/ai/rag/query", json={"query": "   "})
    assert res_empty.status_code == 400
    assert res_empty.json["success"] is False


def test_removed_ai_advisor_routes_return_404(client):
    assert client.get("/api/ai/personas").status_code == 404
    assert client.post("/api/ai/coach/recommend", json={"board_state": []}).status_code == 404
    assert client.post("/api/ai/match/debrief", json={"match_data": {}}).status_code == 404
    assert client.post("/api/ai/shoutcast", json={"event": {}}).status_code == 404


def test_ai_vs_ai_watch_mode_and_5_level_controls(client):
    """Verify AI vs AI spectator mode, 5-level difficulty UI, and new v4.8.0 gameplay overlays."""
    res = client.get("/play")
    assert res.status_code == 200
    html = res.data.decode("utf-8")

    assert 'id="modeAiVsAiBtn"' in html
    assert 'data-mode="ai-vs-ai"' in html
    assert 'id="aiStrengthSlider"' in html
    assert 'class="ai-strength-range-slider"' in html
    assert 'id="aiLevelRatingBadge"' in html
    assert 'id="aiSliderLabels"' in html
    assert 'id="botDifficultyToolbarGroup"' in html
    assert 'id="aiVsAiControlsRow"' in html
    assert 'id="btnAiVsAiPause"' in html
    assert 'id="btnAiVsAiStep"' in html
    assert 'id="kineticCalloutBanner"' in html
    assert 'id="shotTelemetryPill"' in html
    assert 'btnAskAiCoach' not in html
    assert 'ai_advisor.js' not in html

    for lvl in range(1, 6):
        assert f'data-level="{lvl}"' in html

    with open("static/css/style.css", "r", encoding="utf-8") as f:
        css = f.read()
    assert ".ai-strength-badge" in css
    assert ".ai-slider-container" in css
    assert ".ai-strength-range-slider" in css
    assert ".scale-step-label" in css
    assert ".ai-vs-ai-controls" in css
    assert ".ai-live-pulse-dot" in css
    assert ".kinetic-callout-banner" in css
    assert ".shot-telemetry-pill" in css

    with open("static/js/game.js", "r", encoding="utf-8") as f:
        game_js = f.read()
    assert "botDifficultyLevel" in game_js
    assert "toggleAiVsAiPause" in game_js
    assert "stepAiVsAi" in game_js
    assert "ai-vs-ai" in game_js
    assert "pausedAiVsAi" in game_js
    assert "computeShotPrediction" in game_js
    assert "triggerHitStop" in game_js
    assert "emitStyleCallout" in game_js

    with open("static/js/main.js", "r", encoding="utf-8") as f:
        main_js = f.read()
    assert "AI_LEVEL_PROFILES" in main_js
    assert "aiStrengthSlider" in main_js
    assert "btnAiVsAiPause" in main_js
    assert "btnAiVsAiStep" in main_js
    assert "ai-vs-ai" in main_js
