"""
ARCHESS - Zero-Cost Semantic Codex (RAG) Engine
Pure-Python TF-IDF / token overlap search backing the Arsenal Tactical Codex.
All documents reflect the live ArChess kinetic combat physics and rules.
"""

import math
import re
from typing import Dict, List, Optional, Any, Tuple


DEFAULT_CODEX_DOCUMENTS: List[Dict[str, Any]] = [
    {
        "id": "piece_pawn",
        "category": "pieces",
        "title": "Pawn - The Vanguard & Veteran Ascension",
        "content": (
            "Pawns have 50 HP, mass 1.0, bounce 0.65, and speed multiplier 0.72. "
            "Stationary pawns adjacent to friendly allies enter a Phalanx Braced stance (-25% incoming damage), "
            "and pawns near their King receive Bastion Aura (-35% damage). "
            "A Pawn that eliminates a non-pawn officer earns Veteran status and ascends to a Queen "
            "upon striking the opponent's back cushion outside the King's fortress wall."
        ),
        "tags": ["pawn", "phalanx", "bastion", "veteran", "promotion", "queen", "hp:50"]
    },
    {
        "id": "piece_knight",
        "category": "pieces",
        "title": "Knight - The Vaulting Cavalier",
        "content": (
            "Knights have 80 HP, mass 1.4, bounce 0.85, and speed multiplier 0.86. "
            "Upon launch, a Knight executes an aerial Vault Leap that clears the first obstacle piece, "
            "enemy wall, or landmine along its path. On impact, Knights release a radial Shockwave "
            "that knocks back nearby enemy units."
        ),
        "tags": ["knight", "vault", "leap", "shockwave", "ricochet", "cavalry", "hp:80"]
    },
    {
        "id": "piece_bishop",
        "category": "pieces",
        "title": "Bishop - Prism Bank-Shot Striker",
        "content": (
            "Bishops have 70 HP, mass 1.1, bounce 0.88, and speed multiplier 0.88. "
            "They glide with lower drag along diagonal corridors and gain +15% Prism Surge "
            "velocity reflection whenever bouncing off arena perimeter cushions."
        ),
        "tags": ["bishop", "diagonal", "prism", "bank shot", "ricochet", "hp:70"]
    },
    {
        "id": "piece_rook",
        "category": "pieces",
        "title": "Rook - The Siege Breaker",
        "content": (
            "Rooks have 110 HP, mass 2.8, bounce 0.48, and speed multiplier 0.65. "
            "Along straight horizontal or vertical corridors they preserve heavy linear momentum, "
            "and their Siege Breaker passive deals 2.5x damage when smashing into lighter pieces."
        ),
        "tags": ["rook", "siege", "heavy", "mass", "corridor", "hp:110"]
    },
    {
        "id": "piece_queen",
        "category": "pieces",
        "title": "Queen - Supernova Striker",
        "content": (
            "Queens have 130 HP, mass 1.9, bounce 0.75, and the highest speed multiplier (0.94). "
            "High-velocity strikes trigger a Supernova Discharge (+35 bonus damage), brief hit-stop "
            "freeze frames, and dramatic slow-motion impact zoom."
        ),
        "tags": ["queen", "supernova", "velocity", "critical", "hp:130"]
    },
    {
        "id": "piece_king",
        "category": "pieces",
        "title": "King - The Citadel Sovereign",
        "content": (
            "Kings have 600 HP and mass 6.0, anchored behind a 280 HP square Citadel Fortress Wall "
            "that absorbs enemy strikes and inflicts recoil damage on attackers. Once the fortress "
            "is breached or eligible endgame triggers occur, the King awakens for mobile combat "
            "with crushing Sovereign Strike momentum."
        ),
        "tags": ["king", "citadel", "fortress", "sovereign", "awakening", "hp:600"]
    },
    {
        "id": "physics_ricochet",
        "category": "physics",
        "title": "Rigid-Body Physics, Spin & Restitution",
        "content": (
            "All pieces support universal 360-degree slingshot launches with adaptive anti-tunneling "
            "sub-stepping and mass-weighted separation. Glancing impacts and cushion rebounds transfer "
            "angular spin via Coulomb tangential friction, adding billiard rail english and subtle "
            "Magnus lateral curve on fast launches."
        ),
        "tags": ["physics", "ricochet", "angles", "restitution", "spin", "coulomb", "magnus"]
    },
    {
        "id": "physics_damage",
        "category": "physics",
        "title": "Impact Attribution & Recoil Mechanics",
        "content": (
            "Damage and recoil are computed from pre-impact relative velocity and piece mass, "
            "ensuring the actual moving attacker is credited for damage and eliminations. "
            "Glancing flank strikes reduce attacker recoil self-damage by up to 70% compared to head-on slams."
        ),
        "tags": ["physics", "damage", "recoil", "glancing", "momentum", "critical"]
    },
    {
        "id": "tactics_aim_predictor",
        "category": "tactics",
        "title": "Ghost-Ball & Bank-Shot Aim Predictor",
        "content": (
            "Pulling back a piece activates the real-time aim predictor in both 3D Realistic and 2D Arena modes. "
            "Aiming at a cushion previews the reflected bank-shot rebound path; aiming at a piece displays "
            "a ghost-ball contact ring, target deflection arrow, and shot telemetry tag "
            "(DIRECT HIT, BANK SHOT, PRISM BANK, SIEGE CRUSH, SUPERNOVA, or VAULT STRIKE)."
        ),
        "tags": ["tactics", "aim", "predictor", "ghost ball", "bank shot", "combo"]
    },
    {
        "id": "tactics_deployables",
        "category": "tactics",
        "title": "Tactical Reserves: Walls & Landmines",
        "content": (
            "Each team holds 2 Indestructible Walls and 2 Explosive Landmines per match, unlocked "
            "under the 10-move rule. Friendly pieces pass freely through their own walls while enemy "
            "pieces bounce off (Knights vault over). Landmines detonate immediately in a radial AoE blast "
            "(up to 55 damage and mass-scaled knockback); Kings and King Citadel Walls are immune."
        ),
        "tags": ["tactics", "walls", "landmines", "mines", "deployables", "defense"]
    }
]


class ArchessCodexRAG:
    """
    Zero-Cost Retrieval-Augmented Generation (RAG) engine.
    Uses normalized token frequency overlap with title/tag weighting.
    """
    STOP_WORDS = {
        "the", "a", "an", "and", "or", "in", "on", "at", "to", "for",
        "of", "with", "by", "is", "are", "was", "were", "it", "this", "that"
    }

    def __init__(self, documents: Optional[List[Dict[str, Any]]] = None):
        self.documents: List[Dict[str, Any]] = []
        docs = documents if documents is not None else DEFAULT_CODEX_DOCUMENTS
        for doc in docs:
            self.add_document(doc)

    @classmethod
    def tokenize(cls, text: str) -> List[str]:
        """Convert string into normalized token stream."""
        if not text:
            return []
        cleaned = re.sub(r"[^\w\s]", " ", text.lower())
        tokens = [t.strip() for t in cleaned.split() if len(t.strip()) > 1]
        return [t for t in tokens if t not in cls.STOP_WORDS]

    def add_document(self, doc: Dict[str, Any]):
        """Index a codex document with token frequencies."""
        doc_id = doc.get("id", f"doc_{len(self.documents)}")
        title = doc.get("title", "")
        content = doc.get("content", "")
        tags = doc.get("tags", [])
        combined_text = f"{title} {content} {' '.join(tags)}"
        tokens = self.tokenize(combined_text)

        tf: Dict[str, float] = {}
        for token in tokens:
            tf[token] = tf.get(token, 0.0) + 1.0

        self.documents.append({
            "id": doc_id,
            "category": doc.get("category", "general"),
            "title": title,
            "content": content,
            "tags": tags,
            "tokens": set(tokens),
            "tf": tf,
            "length": len(tokens)
        })

    def search(self, query: str, top_k: int = 3) -> List[Dict[str, Any]]:
        """Search indexed documents by query relevance."""
        q_tokens = self.tokenize(query)
        if not q_tokens or not self.documents:
            return []

        scores: List[Tuple[float, Dict[str, Any]]] = []
        q_set = set(q_tokens)

        for doc in self.documents:
            overlap = q_set.intersection(doc["tokens"])
            if not overlap:
                continue

            raw_score = sum(doc["tf"].get(token, 1.0) for token in overlap)
            norm_score = raw_score / max(1.0, math.sqrt(doc["length"]))
            for token in overlap:
                if token in doc["tags"]:
                    norm_score += 1.5
                if token in doc["title"].lower():
                    norm_score += 1.0

            scores.append((norm_score, {
                "id": doc["id"],
                "category": doc["category"],
                "title": doc["title"],
                "content": doc["content"],
                "score": round(norm_score, 4)
            }))

        scores.sort(key=lambda x: x[0], reverse=True)
        return [doc for _, doc in scores[:top_k]]


# Global singleton instance powering /api/ai/rag/query (Arsenal Codex search)
global_rag_engine = ArchessCodexRAG()
