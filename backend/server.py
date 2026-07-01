"""
AI Interview Platform — FastAPI backend.

Handles:
- Emergent Google Auth (session_token cookie)
- Resume upload + ATS score
- GitHub public profile analysis
- LinkedIn text ingestion
- LLM-driven candidate profile aggregation
- Adaptive text-based interview loop (question → answer → score → next)
- MCQ soft-skills round
- Final report with weighted scoring
- Proctoring flag logging
"""

from fastapi import FastAPI, APIRouter, HTTPException, UploadFile, File, Header, Cookie, Response, Request
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os, io, re, json, uuid, logging, asyncio, httpx
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta

import pdfplumber
from docx import Document as DocxDocument

from emergentintegrations.llm.chat import LlmChat, UserMessage

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY')
LLM_MODEL = ("anthropic", "claude-sonnet-4-5-20250929")

app = FastAPI(title="AI Interview Platform")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("interview")


# ============================================================
# HELPERS
# ============================================================
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def llm_json(system: str, user_text: str) -> Dict[str, Any]:
    """Ask LLM for JSON and parse it robustly."""
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"job-{uuid.uuid4().hex[:8]}",
        system_message=system + "\n\nRespond ONLY with valid JSON. No markdown, no code fences.",
    ).with_model(*LLM_MODEL)
    try:
        raw = await chat.send_message(UserMessage(text=user_text))
    except Exception as e:
        logger.exception("LLM call failed")
        raise HTTPException(status_code=502, detail=f"LLM error: {e}")
    text = raw.strip() if isinstance(raw, str) else str(raw)
    # strip code fences if any
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.IGNORECASE | re.MULTILINE)
    # find first { .. last }
    m = re.search(r"\{.*\}", text, flags=re.DOTALL)
    if m:
        text = m.group(0)
    try:
        return json.loads(text)
    except Exception:
        logger.warning("LLM returned non-JSON: %s", text[:300])
        return {}


async def get_current_user(request: Request) -> Dict[str, Any]:
    """Auth dependency: reads session_token from cookie or Authorization header."""
    token = request.cookies.get("session_token")
    if not token:
        auth = request.headers.get("authorization") or ""
        if auth.lower().startswith("bearer "):
            token = auth.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")
    exp = session.get("expires_at")
    if isinstance(exp, str):
        exp = datetime.fromisoformat(exp)
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


# ============================================================
# AUTH
# ============================================================
class SessionRequest(BaseModel):
    session_id: str


@api_router.post("/auth/session")
async def create_session(payload: SessionRequest, response: Response):
    """Exchange Emergent session_id for a persistent session_token."""
    async with httpx.AsyncClient(timeout=15) as hx:
        r = await hx.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": payload.session_id},
        )
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid session_id")
    data = r.json()
    email = data["email"]
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": data.get("name"), "picture": data.get("picture")}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": data.get("name"),
            "picture": data.get("picture"),
            "created_at": now_iso(),
        })
    session_token = data["session_token"]
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": expires_at.isoformat(),
        "created_at": now_iso(),
    })
    response.set_cookie(
        "session_token", session_token,
        httponly=True, secure=True, samesite="none",
        path="/", max_age=7 * 24 * 3600,
    )
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    return {"user": user, "session_token": session_token}


@api_router.get("/auth/me")
async def me(request: Request):
    user = await get_current_user(request)
    profile = await db.candidate_profiles.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return {"user": user, "has_profile": profile is not None}


@api_router.post("/auth/logout")
async def logout(request: Request, response: Response):
    token = request.cookies.get("session_token")
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


# ============================================================
# RESUME + ATS
# ============================================================
def extract_text_from_upload(filename: str, data: bytes) -> str:
    ext = filename.lower().rsplit(".", 1)[-1]
    if ext == "pdf":
        text_parts = []
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            for page in pdf.pages:
                t = page.extract_text() or ""
                text_parts.append(t)
        return "\n".join(text_parts)
    if ext in ("docx",):
        doc = DocxDocument(io.BytesIO(data))
        return "\n".join(p.text for p in doc.paragraphs)
    if ext == "txt":
        return data.decode("utf-8", errors="ignore")
    raise HTTPException(status_code=400, detail="Unsupported file type. Use PDF, DOCX or TXT.")


def ats_check(text: str, has_images_only: bool) -> Dict[str, Any]:
    issues: List[str] = []
    passes: List[str] = []
    score = 100

    if not text or len(text.strip()) < 100:
        issues.append("Extracted text is very short — likely scanned image resume (ATS cannot parse).")
        score -= 40
    else:
        passes.append("Text is selectable and machine-readable.")

    section_hdrs = ["experience", "education", "skills"]
    found = [h for h in section_hdrs if re.search(rf"\b{h}\b", text, re.I)]
    if len(found) >= 2:
        passes.append(f"Standard section headers found: {', '.join(found)}.")
    else:
        issues.append("Missing standard section headers (Experience, Education, Skills).")
        score -= 15

    if re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", text):
        passes.append("Contact email detected in body.")
    else:
        issues.append("No email address found in the resume body.")
        score -= 10

    if re.search(r"(\+?\d[\d\s\-().]{7,}\d)", text):
        passes.append("Phone number detected.")
    else:
        issues.append("No phone number detected.")
        score -= 5

    lines = [ln for ln in text.split("\n") if ln.strip()]
    long_lines = sum(1 for ln in lines if len(ln) > 200)
    if long_lines > 5:
        issues.append("Very long unbroken lines — possible multi-column layout that confuses ATS.")
        score -= 10
    else:
        passes.append("Line lengths look ATS-friendly (single column likely).")

    if has_images_only:
        issues.append("Resume appears to be an image-only PDF. Re-export as text PDF.")
        score -= 25

    # bullets
    if re.search(r"[•·●▪]", text) or re.search(r"^\s*[-*]\s", text, re.M):
        passes.append("Uses standard bullet formatting.")
    else:
        issues.append("No bullet points detected — consider using bullets for readability.")
        score -= 5

    score = max(0, min(100, score))
    return {"ats_score": score, "issues": issues, "passes": passes}


@api_router.post("/profile/resume")
async def upload_resume(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (5 MB max).")
    text = extract_text_from_upload(file.filename, raw)
    ats = ats_check(text, has_images_only=(len(text.strip()) < 50))

    system = (
        "You extract structured candidate data from resume text. "
        "Return JSON with keys: name (string), headline (string), skills (array of strings), "
        "experience (array of {company, role, duration, highlights[]}), "
        "projects (array of {name, description}), education (array of {school, degree, year}), "
        "soft_skills_claimed (array of strings)."
    )
    parsed = await llm_json(system, f"Resume text:\n\n{text[:12000]}")

    resume_doc = {
        "user_id": user["user_id"],
        "filename": file.filename,
        "raw_text": text[:20000],
        "ats": ats,
        "parsed": parsed,
        "created_at": now_iso(),
    }
    await db.resumes.replace_one({"user_id": user["user_id"]}, resume_doc, upsert=True)
    return {"ats": ats, "parsed": parsed}


# ============================================================
# GITHUB
# ============================================================
@api_router.post("/profile/github")
async def analyze_github(request: Request, payload: Dict[str, str]):
    user = await get_current_user(request)
    username = (payload.get("username") or "").strip()
    if not username:
        raise HTTPException(status_code=400, detail="username required")

    async with httpx.AsyncClient(timeout=15, headers={"Accept": "application/vnd.github+json"}) as hx:
        u = await hx.get(f"https://api.github.com/users/{username}")
        if u.status_code == 404:
            raise HTTPException(status_code=404, detail="GitHub user not found")
        if u.status_code != 200:
            raise HTTPException(status_code=502, detail="GitHub API error")
        user_data = u.json()
        r = await hx.get(f"https://api.github.com/users/{username}/repos?per_page=100&sort=updated")
        repos = r.json() if r.status_code == 200 else []

    top_repos = sorted(repos, key=lambda x: x.get("stargazers_count", 0), reverse=True)[:5]
    lang_counts: Dict[str, int] = {}
    for r_ in repos:
        lang = r_.get("language")
        if lang:
            lang_counts[lang] = lang_counts.get(lang, 0) + 1

    summary_input = {
        "username": username,
        "public_repos": user_data.get("public_repos"),
        "followers": user_data.get("followers"),
        "bio": user_data.get("bio"),
        "languages": lang_counts,
        "top_repos": [
            {"name": r_.get("name"), "stars": r_.get("stargazers_count"),
             "description": r_.get("description"), "language": r_.get("language")}
            for r_ in top_repos
        ],
    }
    system = (
        "You analyze a developer's GitHub profile and return a JSON object with keys: "
        "summary (string, 2-3 sentences), verified_skills (array of strings), "
        "strengths (array of strings), gaps (array of strings), score (integer 0-100)."
    )
    analysis = await llm_json(system, json.dumps(summary_input))

    doc = {
        "user_id": user["user_id"],
        "username": username,
        "raw": summary_input,
        "analysis": analysis,
        "created_at": now_iso(),
    }
    await db.github_profiles.replace_one({"user_id": user["user_id"]}, doc, upsert=True)
    return {"raw": summary_input, "analysis": analysis}


# ============================================================
# LINKEDIN (text paste)
# ============================================================
@api_router.post("/profile/linkedin")
async def analyze_linkedin(request: Request, payload: Dict[str, str]):
    user = await get_current_user(request)
    text = (payload.get("text") or "").strip()
    if len(text) < 20:
        raise HTTPException(status_code=400, detail="Please paste your LinkedIn About/Experience text (min 20 chars).")
    system = (
        "You analyze a candidate's pasted LinkedIn About/Experience text and return JSON with keys: "
        "career_narrative (string), claimed_skills (array), soft_skill_signals (array), endorsements_mentioned (array)."
    )
    parsed = await llm_json(system, text[:6000])
    await db.linkedin_profiles.replace_one(
        {"user_id": user["user_id"]},
        {"user_id": user["user_id"], "raw_text": text, "parsed": parsed, "created_at": now_iso()},
        upsert=True,
    )
    return {"parsed": parsed}


# ============================================================
# AGGREGATE PROFILE
# ============================================================
@api_router.post("/profile/aggregate")
async def aggregate_profile(request: Request):
    user = await get_current_user(request)
    uid = user["user_id"]
    resume = await db.resumes.find_one({"user_id": uid}, {"_id": 0})
    if not resume:
        raise HTTPException(status_code=400, detail="Upload a resume first.")
    gh = await db.github_profiles.find_one({"user_id": uid}, {"_id": 0})
    li = await db.linkedin_profiles.find_one({"user_id": uid}, {"_id": 0})

    payload = {
        "resume": resume.get("parsed", {}),
        "github": gh.get("analysis") if gh else None,
        "linkedin": li.get("parsed") if li else None,
    }
    system = (
        "You are a hiring analyst. Given resume, GitHub and LinkedIn data, return JSON with keys: "
        "verified_skills (array — appear in resume AND github), claimed_only_skills (array — resume/linkedin but not github), "
        "top_strengths (array of 5), soft_signals (array of 3), "
        "interview_focus_areas (array of 4 short topics to grill the candidate on), "
        "recommended_difficulty ('junior'|'mid'|'senior')."
    )
    merged = await llm_json(system, json.dumps(payload))

    doc = {
        "user_id": uid,
        "resume_summary": resume.get("parsed", {}),
        "github_summary": gh.get("analysis") if gh else None,
        "linkedin_summary": li.get("parsed") if li else None,
        "ats_score": resume.get("ats", {}).get("ats_score"),
        "merged": merged,
        "created_at": now_iso(),
    }
    await db.candidate_profiles.replace_one({"user_id": uid}, doc, upsert=True)
    return doc


@api_router.get("/profile/me")
async def get_profile(request: Request):
    user = await get_current_user(request)
    profile = await db.candidate_profiles.find_one({"user_id": user["user_id"]}, {"_id": 0})
    resume = await db.resumes.find_one({"user_id": user["user_id"]}, {"_id": 0})
    gh = await db.github_profiles.find_one({"user_id": user["user_id"]}, {"_id": 0})
    li = await db.linkedin_profiles.find_one({"user_id": user["user_id"]}, {"_id": 0})
    return {
        "profile": profile,
        "resume": resume,
        "github": gh,
        "linkedin": li,
    }


# ============================================================
# INTERVIEW ENGINE
# ============================================================
TECH_QUESTION_COUNT = 4
MCQ_QUESTION_COUNT = 3


@api_router.post("/interview/start")
async def interview_start(request: Request):
    user = await get_current_user(request)
    profile = await db.candidate_profiles.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not profile:
        raise HTTPException(status_code=400, detail="Complete profile aggregation first.")

    system = (
        "You are an expert interviewer. Generate the FIRST technical interview question tailored to the candidate. "
        "Return JSON: {question: string, topic: string, rubric: string (what a good answer covers)}."
    )
    q = await llm_json(system, json.dumps({
        "focus_areas": profile["merged"].get("interview_focus_areas", []),
        "difficulty": profile["merged"].get("recommended_difficulty", "mid"),
        "verified_skills": profile["merged"].get("verified_skills", []),
    }))

    session_id = f"iv_{uuid.uuid4().hex[:12]}"
    doc = {
        "session_id": session_id,
        "user_id": user["user_id"],
        "status": "in_progress",
        "phase": "technical",
        "started_at": now_iso(),
        "ended_at": None,
        "questions": [{"idx": 0, **q, "answer": None, "score": None, "feedback": None}],
        "mcqs": [],
        "flags": [],
        "final_score": None,
    }
    await db.interview_sessions.insert_one(doc)
    return {"session_id": session_id, "phase": "technical", "index": 0, "total_technical": TECH_QUESTION_COUNT,
            "total_mcq": MCQ_QUESTION_COUNT, "question": q}


@api_router.post("/interview/{session_id}/answer")
async def interview_answer(session_id: str, request: Request, payload: Dict[str, Any]):
    user = await get_current_user(request)
    sess = await db.interview_sessions.find_one({"session_id": session_id, "user_id": user["user_id"]}, {"_id": 0})
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    if sess["status"] != "in_progress":
        raise HTTPException(status_code=400, detail="Session already finished")

    answer = (payload.get("answer") or "").strip()
    if sess["phase"] == "technical":
        idx = len(sess["questions"]) - 1
        current = sess["questions"][idx]
        # Score the answer
        system = (
            "You score a technical interview answer. Return JSON: "
            "{correctness: int 0-10, depth: int 0-10, communication: int 0-10, "
            "feedback: string (2-3 sentences), overall: int 0-100}."
        )
        score = await llm_json(system, json.dumps({
            "question": current["question"], "rubric": current.get("rubric"), "answer": answer,
        }))
        current["answer"] = answer
        current["score"] = score
        current["feedback"] = score.get("feedback")
        sess["questions"][idx] = current

        if len(sess["questions"]) < TECH_QUESTION_COUNT:
            # Generate next question - can be follow-up or new topic
            profile = await db.candidate_profiles.find_one({"user_id": user["user_id"]}, {"_id": 0})
            system2 = (
                "Generate the NEXT technical interview question. Consider prior Q&A. "
                "Occasionally ask a follow-up if the last answer was weak. "
                "Return JSON: {question, topic, rubric, is_followup: bool}."
            )
            asked = [{"q": q["question"], "score": q.get("score", {}).get("overall")} for q in sess["questions"]]
            nxt = await llm_json(system2, json.dumps({
                "focus_areas": profile["merged"].get("interview_focus_areas", []),
                "difficulty": profile["merged"].get("recommended_difficulty", "mid"),
                "prior_qas": asked,
            }))
            sess["questions"].append({"idx": len(sess["questions"]), **nxt, "answer": None, "score": None, "feedback": None})
            await db.interview_sessions.replace_one({"session_id": session_id}, sess)
            return {"phase": "technical", "index": len(sess["questions"]) - 1,
                    "total_technical": TECH_QUESTION_COUNT, "total_mcq": MCQ_QUESTION_COUNT,
                    "question": nxt, "last_score": score}
        else:
            # Move to MCQ phase — generate MCQs
            profile = await db.candidate_profiles.find_one({"user_id": user["user_id"]}, {"_id": 0})
            system3 = (
                f"Generate {MCQ_QUESTION_COUNT} situational-judgment MCQ questions to assess soft skills "
                "(leadership, teamwork, conflict resolution, communication). "
                "Return JSON: {mcqs: [{question, options: [4 strings], best_option_index: int, competency: string}]}"
            )
            mcq_out = await llm_json(system3, json.dumps({
                "soft_signals": profile["merged"].get("soft_signals", []),
            }))
            mcqs = mcq_out.get("mcqs", [])[:MCQ_QUESTION_COUNT]
            sess["mcqs"] = [{"idx": i, **m, "chosen_index": None, "correct": None} for i, m in enumerate(mcqs)]
            sess["phase"] = "mcq"
            await db.interview_sessions.replace_one({"session_id": session_id}, sess)
            first_mcq = sess["mcqs"][0] if sess["mcqs"] else None
            return {"phase": "mcq", "index": 0, "total_mcq": len(sess["mcqs"]),
                    "total_technical": TECH_QUESTION_COUNT, "mcq": first_mcq, "last_score": score}

    if sess["phase"] == "mcq":
        chosen = payload.get("chosen_index")
        if chosen is None:
            raise HTTPException(status_code=400, detail="chosen_index required")
        idx = next((i for i, m in enumerate(sess["mcqs"]) if m.get("chosen_index") is None), None)
        if idx is None:
            raise HTTPException(status_code=400, detail="All MCQs answered")
        m = sess["mcqs"][idx]
        m["chosen_index"] = int(chosen)
        m["correct"] = int(chosen) == int(m.get("best_option_index", -1))
        sess["mcqs"][idx] = m

        next_idx = idx + 1
        if next_idx < len(sess["mcqs"]):
            await db.interview_sessions.replace_one({"session_id": session_id}, sess)
            return {"phase": "mcq", "index": next_idx, "total_mcq": len(sess["mcqs"]),
                    "total_technical": TECH_QUESTION_COUNT, "mcq": sess["mcqs"][next_idx]}
        else:
            # Finish interview and compute final score
            sess["phase"] = "done"
            sess["status"] = "completed"
            sess["ended_at"] = now_iso()
            sess["final_score"] = compute_final_score(sess)
            await db.interview_sessions.replace_one({"session_id": session_id}, sess)
            return {"phase": "done", "final_score": sess["final_score"], "session_id": session_id}

    raise HTTPException(status_code=400, detail="Unknown phase")


def compute_final_score(sess: Dict[str, Any]) -> Dict[str, Any]:
    qs = sess.get("questions", [])
    tech_scores = [q.get("score", {}) for q in qs if q.get("score")]
    if tech_scores:
        correctness = sum(s.get("correctness", 0) for s in tech_scores) / len(tech_scores) * 10
        communication = sum(s.get("communication", 0) for s in tech_scores) / len(tech_scores) * 10
    else:
        correctness = communication = 0
    mcqs = sess.get("mcqs", [])
    mcq_correct = sum(1 for m in mcqs if m.get("correct"))
    mcq_pct = (mcq_correct / len(mcqs) * 100) if mcqs else 0

    flags = sess.get("flags", [])
    trust = max(0, 100 - len(flags) * 15)

    # placeholder for verification match — use ATS/profile presence signal
    verification_match = 80

    overall = round(
        correctness * 0.40 +
        communication * 0.20 +
        mcq_pct * 0.20 +
        verification_match * 0.10 +
        trust * 0.10
    )
    if overall >= 75:
        rec = "HIRE"
    elif overall >= 55:
        rec = "BORDERLINE"
    else:
        rec = "NO HIRE"
    return {
        "overall": overall,
        "technical": round(correctness),
        "communication": round(communication),
        "soft_skills": round(mcq_pct),
        "verification_match": verification_match,
        "trust_score": trust,
        "flags_count": len(flags),
        "recommendation": rec,
    }


@api_router.get("/interview/{session_id}")
async def get_interview(session_id: str, request: Request):
    user = await get_current_user(request)
    sess = await db.interview_sessions.find_one({"session_id": session_id, "user_id": user["user_id"]}, {"_id": 0})
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    return sess


@api_router.get("/interviews")
async def list_interviews(request: Request):
    user = await get_current_user(request)
    cursor = db.interview_sessions.find({"user_id": user["user_id"]}, {"_id": 0}).sort("started_at", -1)
    items = await cursor.to_list(50)
    return {"items": items}


@api_router.post("/interview/{session_id}/flag")
async def flag_event(session_id: str, request: Request, payload: Dict[str, Any]):
    user = await get_current_user(request)
    sess = await db.interview_sessions.find_one({"session_id": session_id, "user_id": user["user_id"]}, {"_id": 0})
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    flag = {"type": payload.get("type", "unknown"), "details": payload.get("details", ""), "at": now_iso()}
    await db.interview_sessions.update_one({"session_id": session_id}, {"$push": {"flags": flag}})
    return {"ok": True}


# ============================================================
# APP WIRING
# ============================================================
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown():
    client.close()
