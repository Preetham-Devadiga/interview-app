# AI Interview Platform (Cortex) — PRD

## Original problem statement
Full-stack AI Interview Platform per the detailed problem spec:
- OAuth Google login (Emergent-managed)
- Resume + GitHub + LinkedIn ingestion → merged candidate profile
- Adaptive text-based AI interview loop
- Soft-skill MCQ round
- Weighted final scoring & report
- Basic proctoring signals (tab-switch, window-blur)

## Stack
React + FastAPI + MongoDB. Claude Sonnet 4.5 via Emergent LLM key. Phosphor icons.

## Personas
- Candidate: applies for role, completes profile, takes interview
- Hiring reviewer (future): sees flagged sessions & scores

## Implemented (2026-02)
- Emergent Google Auth (session_token cookie)
- Resume upload (PDF/DOCX/TXT) with rule-based ATS scoring
- LLM-based resume structuring (skills, experience, projects)
- GitHub public API analysis + LLM verdict
- LinkedIn text paste + LLM parsing
- Aggregate profile (verified vs claimed, focus areas, difficulty)
- Adaptive interview: 4 technical Qs + 3 MCQs
- Per-answer LLM scoring (correctness/depth/communication)
- Weighted final score + HIRE/BORDERLINE/NO HIRE verdict
- Basic proctoring: tab-visibility & window-blur flags with trust score penalty
- Dashboard bento grid, session history, editorial-style report

## Deferred (P1)
- Voice interview (STT/TTS)
- Camera-based face detection proctoring
- Follow-up branching within same question
- Recruiter/reviewer dashboard
- Object storage for resume PDFs (currently only extracts text)

## Backlog (P2)
- LinkedIn OAuth (limited data)
- Cheat detection heuristics
- Team/tenant support
