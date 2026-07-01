import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Layout from "@/components/Layout";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ArrowRight, CheckCircle, XCircle, CircleNotch, Warning } from "@phosphor-icons/react";
import { toast } from "sonner";

function StatBox({ label, value, tone = "default", subtitle }) {
  const tones = {
    default: "border-[#E4E4E7]",
    blue: "border-[#0047FF]",
    green: "border-[#00C251]",
    red: "border-[#FF3B30]",
  };
  return (
    <div className={`bg-white border ${tones[tone]} p-5`}>
      <div className="overline">{label}</div>
      <div className="mt-2 font-display font-extrabold text-4xl leading-none">{value}</div>
      {subtitle && <div className="mt-2 text-xs text-[#52525B]">{subtitle}</div>}
    </div>
  );
}

export default function Report() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [sess, setSess] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/interview/${sessionId}`);
        setSess(data);
      } catch { toast.error("Failed to load report"); }
    })();
  }, [sessionId]);

  if (!sess) return <Layout><div className="text-center py-20"><CircleNotch className="animate-spin mx-auto" size={32} /></div></Layout>;

  const fs = sess.final_score || {};
  const rec = fs.recommendation || "PENDING";
  const recTone = rec === "HIRE" ? "green" : rec === "NO HIRE" ? "red" : "blue";
  const recColor = rec === "HIRE" ? "#00C251" : rec === "NO HIRE" ? "#FF3B30" : "#0047FF";

  return (
    <Layout>
      <div className="max-w-5xl mx-auto">
        <div className="overline">Final report</div>
        <h1 className="mt-1 font-display font-extrabold text-4xl md:text-5xl tracking-tight">Session {sessionId.slice(-6)}</h1>
        <div className="mt-2 text-[#52525B] text-sm font-mono">Started {new Date(sess.started_at).toLocaleString()}</div>

        {/* Big verdict */}
        <div className="mt-10 border border-[#E4E4E7] bg-white p-10 md:p-12" data-testid="report-hire-badge">
          <div className="grid grid-cols-1 md:grid-cols-3 items-center gap-8">
            <div className="md:col-span-2">
              <div className="overline">Verdict</div>
              <div className="mt-3 font-display font-extrabold text-6xl md:text-7xl leading-none tracking-tight" style={{ color: recColor }}>
                {rec}
              </div>
              <p className="mt-4 text-[#52525B] max-w-lg">
                {rec === "HIRE" && "Strong signals across technical, communication and soft-skill dimensions. Recommend advancing to next round."}
                {rec === "BORDERLINE" && "Mixed signals — send to a human reviewer before making a final decision."}
                {rec === "NO HIRE" && "Insufficient signal in this session. Reject or invite for a re-attempt with different focus areas."}
              </p>
            </div>
            <div className="md:text-right">
              <div className="overline">Overall</div>
              <div className="mt-3 font-display font-extrabold text-7xl leading-none" data-testid="report-overall-score">{fs.overall ?? 0}</div>
              <div className="mt-1 font-mono text-sm text-[#52525B]">/ 100</div>
            </div>
          </div>
        </div>

        {/* Sub-scores */}
        <div className="mt-6 grid grid-cols-2 md:grid-cols-5 gap-4">
          <StatBox label="Technical" value={fs.technical ?? 0} tone="blue" subtitle="Correctness × 40%" />
          <StatBox label="Communication" value={fs.communication ?? 0} subtitle="Clarity × 20%" />
          <StatBox label="Soft skills" value={fs.soft_skills ?? 0} subtitle="MCQ × 20%" />
          <StatBox label="Verification" value={fs.verification_match ?? 0} subtitle="Match × 10%" />
          <StatBox label="Trust score" value={fs.trust_score ?? 0} tone={fs.flags_count ? "red" : "green"} subtitle={`${fs.flags_count || 0} flag(s)`} />
        </div>

        {/* Flags */}
        {(sess.flags || []).length > 0 && (
          <div className="mt-6 border border-[#FF3B30] bg-[#FF3B30]/5 p-5">
            <div className="flex items-center gap-2 overline text-[#FF3B30]"><Warning size={14} /> Proctoring flags</div>
            <ul className="mt-3 space-y-1 text-sm">
              {sess.flags.map((f, i) => (
                <li key={i} className="font-mono text-xs">
                  · {new Date(f.at).toLocaleTimeString()} — {f.type} — {f.details}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Technical breakdown */}
        <div className="mt-10">
          <div className="overline">Per-question breakdown</div>
          <h2 className="mt-1 font-display font-extrabold text-3xl">Technical</h2>
          <Accordion type="single" collapsible data-testid="report-question-accordion" className="mt-4 border border-[#E4E4E7] bg-white">
            {(sess.questions || []).map((q, i) => (
              <AccordionItem key={i} value={`q-${i}`} className="border-b border-[#E4E4E7] last:border-0">
                <AccordionTrigger className="px-5 py-4 hover:no-underline">
                  <div className="flex items-center justify-between w-full pr-4">
                    <div className="text-left">
                      <div className="overline">Q0{i + 1} · {q.topic || "topic"}</div>
                      <div className="font-medium mt-1 text-sm">{q.question}</div>
                    </div>
                    <div className="font-display font-extrabold text-2xl" style={{ color: q.score?.overall >= 70 ? "#00C251" : q.score?.overall >= 40 ? "#0047FF" : "#FF3B30" }}>
                      {q.score?.overall ?? "—"}
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-5 pb-5 space-y-3">
                  <div>
                    <div className="overline">Candidate answer</div>
                    <p className="mt-1 text-sm whitespace-pre-wrap">{q.answer || "—"}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="border border-[#E4E4E7] p-3">
                      <div className="overline">Correctness</div>
                      <div className="font-display font-extrabold text-2xl">{q.score?.correctness ?? "—"}<span className="text-sm text-[#52525B]">/10</span></div>
                    </div>
                    <div className="border border-[#E4E4E7] p-3">
                      <div className="overline">Depth</div>
                      <div className="font-display font-extrabold text-2xl">{q.score?.depth ?? "—"}<span className="text-sm text-[#52525B]">/10</span></div>
                    </div>
                    <div className="border border-[#E4E4E7] p-3">
                      <div className="overline">Communication</div>
                      <div className="font-display font-extrabold text-2xl">{q.score?.communication ?? "—"}<span className="text-sm text-[#52525B]">/10</span></div>
                    </div>
                  </div>
                  <div className="bg-[#F4F4F5] p-3 text-sm">
                    <div className="overline">Feedback</div>
                    <p className="mt-1">{q.feedback || "—"}</p>
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>

        {/* MCQ breakdown */}
        {(sess.mcqs || []).length > 0 && (
          <div className="mt-10">
            <div className="overline">Soft-skill MCQ</div>
            <h2 className="mt-1 font-display font-extrabold text-3xl">Situational judgement</h2>
            <div className="mt-4 space-y-3">
              {sess.mcqs.map((m, i) => (
                <div key={i} className="bg-white border border-[#E4E4E7] p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="overline">MCQ 0{i + 1} · {m.competency}</div>
                      <div className="mt-1 font-medium text-sm">{m.question}</div>
                      <div className="mt-3 text-sm">
                        <span className="text-[#52525B]">Chose:</span> {m.options?.[m.chosen_index]}
                      </div>
                      <div className="mt-1 text-sm">
                        <span className="text-[#52525B]">Best:</span> {m.options?.[m.best_option_index]}
                      </div>
                    </div>
                    <div>
                      {m.correct ? <CheckCircle size={28} weight="fill" className="text-[#00C251]" /> : <XCircle size={28} weight="fill" className="text-[#FF3B30]" />}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-10 flex gap-3">
          <Button variant="outline" className="rounded-none border-[#E4E4E7]" onClick={() => navigate("/dashboard")} data-testid="report-back-dashboard-btn">Back to dashboard</Button>
          <Button className="rounded-none bg-[#0047FF] hover:bg-[#0038CC]" onClick={() => navigate("/history")} data-testid="report-view-history-btn">
            View all sessions <ArrowRight className="ml-2" size={16} />
          </Button>
        </div>
      </div>
    </Layout>
  );
}
