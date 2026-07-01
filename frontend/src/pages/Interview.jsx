import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Layout from "@/components/Layout";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import { ArrowRight, CircleNotch, Warning, Eye, Clock, Robot, User } from "@phosphor-icons/react";

const TECH_TOTAL = 4;

export default function Interview() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState(null); // { phase, index, question|mcq, ... }
  const [messages, setMessages] = useState([]); // {role, text, meta}
  const [answer, setAnswer] = useState("");
  const [chosen, setChosen] = useState(null);
  const [sending, setSending] = useState(false);
  const [flags, setFlags] = useState([]);
  const [elapsed, setElapsed] = useState(0);
  const chatRef = useRef(null);
  const startedAt = useRef(Date.now());

  // Load initial session
  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/interview/${sessionId}`);
        // Find current unanswered technical q or unanswered mcq
        if (data.phase === "technical" || data.status === "in_progress") {
          const idx = (data.questions || []).findIndex((q) => q.answer === null);
          const current = data.questions?.[idx >= 0 ? idx : data.questions.length - 1];
          setMessages(buildMessagesFromSession(data));
          setState({
            phase: "technical", index: idx >= 0 ? idx : data.questions.length - 1,
            total_technical: TECH_TOTAL, total_mcq: 3, question: current
          });
        }
      } catch {
        // start fresh
      }
    })();
  }, [sessionId]);

  // Timer
  useEffect(() => {
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  // Proctoring: tab visibility
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        pushFlag("tab_hidden", "Candidate switched away from tab");
      }
    };
    const onBlur = () => pushFlag("window_blur", "Window lost focus");
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
    };
  }, []); // eslint-disable-line

  const pushFlag = (type, details) => {
    setFlags((f) => [...f, { type, details, at: new Date().toISOString() }]);
    api.post(`/interview/${sessionId}/flag`, { type, details }).catch(() => {});
    toast.warning(`Proctoring flag: ${details}`, { duration: 3000 });
  };

  // Push current question into chat when state changes
  useEffect(() => {
    if (!state) return;
    if (state.phase === "technical" && state.question) {
      const q = state.question;
      setMessages((prev) => {
        // avoid dup if last message is same question
        if (prev.length && prev[prev.length - 1].text === q.question && prev[prev.length - 1].role === "ai") return prev;
        return [...prev, { role: "ai", text: q.question, meta: q.topic }];
      });
    }
    if (state.phase === "mcq" && state.mcq) {
      const m = state.mcq;
      setMessages((prev) => {
        if (prev.length && prev[prev.length - 1].text === m.question && prev[prev.length - 1].role === "ai") return prev;
        return [...prev, { role: "ai", text: m.question, meta: `MCQ · ${m.competency || "soft-skill"}` }];
      });
    }
    setTimeout(() => chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" }), 50);
  }, [state]);

  const submitAnswer = async () => {
    if (!answer.trim()) return;
    setSending(true);
    const userAns = answer;
    setMessages((prev) => [...prev, { role: "user", text: userAns }]);
    setAnswer("");
    try {
      const { data } = await api.post(`/interview/${sessionId}/answer`, { answer: userAns });
      if (data.last_score) {
        setMessages((prev) => [...prev, { role: "system", text: `Scored: ${data.last_score.overall}/100 · ${data.last_score.feedback || ""}` }]);
      }
      if (data.phase === "done") {
        navigate(`/report/${sessionId}`);
        return;
      }
      setState(data);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Failed to submit");
    } finally { setSending(false); }
  };

  const submitMcq = async () => {
    if (chosen === null) return toast.error("Select an option");
    setSending(true);
    const idxChosen = chosen;
    const selectedText = state.mcq.options[idxChosen];
    setMessages((prev) => [...prev, { role: "user", text: selectedText }]);
    try {
      const { data } = await api.post(`/interview/${sessionId}/answer`, { chosen_index: idxChosen });
      setChosen(null);
      if (data.phase === "done") {
        navigate(`/report/${sessionId}`);
        return;
      }
      setState(data);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Failed to submit");
    } finally { setSending(false); }
  };

  if (!state) return <Layout><div className="text-center py-20"><CircleNotch className="animate-spin mx-auto" size={32} /></div></Layout>;

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");
  const totalSteps = TECH_TOTAL + (state.total_mcq || 3);
  const currentStep = (state.phase === "mcq" ? TECH_TOTAL : 0) + (state.index || 0) + 1;
  const progressPct = (currentStep / totalSteps) * 100;

  return (
    <Layout>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left proctor panel */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-white border border-[#E4E4E7] p-5">
            <div className="overline">Session</div>
            <div className="mt-3 flex items-center gap-2">
              <Clock size={18} />
              <span data-testid="interview-timer" className="font-mono text-2xl font-medium">{mm}:{ss}</span>
            </div>
            <div className="mt-4">
              <div className="flex justify-between text-xs mb-1">
                <span className="overline">Progress</span>
                <span className="font-mono">{currentStep} / {totalSteps}</span>
              </div>
              <Progress value={progressPct} className="h-1 rounded-none" />
            </div>
          </div>

          <div className="bg-white border border-[#E4E4E7] p-5">
            <div className="flex items-center gap-2 overline"><Eye size={14} /> Proctoring</div>
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><span>Tab visible</span><span className={document.hidden ? "text-[#FF3B30]" : "text-[#00C251]"}>{document.hidden ? "No" : "Yes"}</span></div>
              <div className="flex justify-between"><span>Flags</span><span className="font-mono">{flags.length}</span></div>
            </div>
            {flags.length > 0 && (
              <Alert data-testid="interview-warning-alert" className="mt-4 rounded-none border-[#FF3B30]">
                <Warning className="text-[#FF3B30]" />
                <AlertDescription className="text-xs">{flags.length} suspicious event(s) logged this session.</AlertDescription>
              </Alert>
            )}
          </div>

          <div className="bg-white border border-[#E4E4E7] p-5">
            <div className="overline">Phase</div>
            <div className="mt-2 font-display font-extrabold text-2xl">
              {state.phase === "technical" ? "Technical" : state.phase === "mcq" ? "Soft-skill MCQ" : "Done"}
            </div>
            <div className="mt-1 text-xs text-[#52525B]">
              {state.phase === "technical" ? `Q${(state.index || 0) + 1} of ${TECH_TOTAL}` : `MCQ ${(state.index || 0) + 1} of ${state.total_mcq}`}
            </div>
          </div>
        </aside>

        {/* Chat area */}
        <section className="lg:col-span-9">
          <div className="bg-white border border-[#E4E4E7] flex flex-col" style={{ minHeight: "70vh" }}>
            <div ref={chatRef} className="flex-1 p-6 space-y-4 overflow-y-auto" style={{ maxHeight: "60vh" }}>
              {messages.map((m, i) => (
                <div key={i} className={`flex gap-3 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
                  <div className={`w-8 h-8 flex-shrink-0 flex items-center justify-center ${m.role === "user" ? "bg-[#0047FF] text-white" : m.role === "system" ? "bg-[#F4F4F5]" : "bg-[#09090B] text-white"}`}>
                    {m.role === "user" ? <User size={16} /> : m.role === "system" ? <Warning size={16} /> : <Robot size={16} />}
                  </div>
                  <div className={`max-w-[75%] p-4 ${m.role === "user" ? "bg-[#0047FF] text-white" : m.role === "system" ? "bg-[#F4F4F5] text-[#52525B] text-sm italic" : "bg-[#F4F4F5]"}`}>
                    {m.meta && <div className="overline mb-1 opacity-80">{m.meta}</div>}
                    <div className="whitespace-pre-wrap text-sm leading-relaxed">{m.text}</div>
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex gap-3">
                  <div className="w-8 h-8 bg-[#09090B] text-white flex items-center justify-center"><Robot size={16} /></div>
                  <div className="p-4 bg-[#F4F4F5] flex items-center gap-2"><CircleNotch className="animate-spin" size={14} /><span className="text-sm text-[#52525B]">Thinking…</span></div>
                </div>
              )}
            </div>

            {/* Input */}
            <div className="border-t border-[#E4E4E7] p-5">
              {state.phase === "technical" && (
                <div className="space-y-3">
                  <Textarea
                    data-testid="interview-chat-input"
                    rows={3}
                    placeholder="Type your answer… be specific."
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    disabled={sending}
                    className="rounded-none border-[#E4E4E7]"
                  />
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-[#52525B]">{answer.length} chars · Shift+Enter for newline</span>
                    <Button
                      data-testid="interview-send-btn"
                      onClick={submitAnswer}
                      disabled={sending || !answer.trim()}
                      className="rounded-none bg-[#0047FF] hover:bg-[#0038CC] text-white"
                    >
                      {sending ? <CircleNotch className="animate-spin mr-2" /> : null} Submit answer <ArrowRight className="ml-2" size={16} />
                    </Button>
                  </div>
                </div>
              )}

              {state.phase === "mcq" && state.mcq && (
                <div className="space-y-3">
                  <RadioGroup value={chosen?.toString() ?? ""} onValueChange={(v) => setChosen(parseInt(v))} className="space-y-2">
                    {(state.mcq.options || []).map((opt, i) => (
                      <label
                        key={i}
                        data-testid="mcq-option-radio"
                        htmlFor={`opt-${i}`}
                        className={`flex items-start gap-3 p-4 border cursor-pointer transition-colors ${chosen === i ? "border-[#0047FF] bg-[#0047FF]/5" : "border-[#E4E4E7] hover:border-[#09090B]"}`}
                      >
                        <RadioGroupItem value={i.toString()} id={`opt-${i}`} className="mt-0.5" />
                        <span className="text-sm">{opt}</span>
                      </label>
                    ))}
                  </RadioGroup>
                  <div className="flex justify-end">
                    <Button
                      data-testid="mcq-submit-btn"
                      onClick={submitMcq}
                      disabled={sending || chosen === null}
                      className="rounded-none bg-[#0047FF] hover:bg-[#0038CC] text-white"
                    >
                      {sending ? <CircleNotch className="animate-spin mr-2" /> : null} Submit choice <ArrowRight className="ml-2" size={16} />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </Layout>
  );
}

function buildMessagesFromSession(sess) {
  const msgs = [];
  for (const q of sess.questions || []) {
    msgs.push({ role: "ai", text: q.question, meta: q.topic });
    if (q.answer) {
      msgs.push({ role: "user", text: q.answer });
      if (q.score) msgs.push({ role: "system", text: `Scored: ${q.score.overall}/100 · ${q.feedback || ""}` });
    }
  }
  return msgs;
}
