import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Layout from "@/components/Layout";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ArrowRight, GithubLogo, LinkedinLogo, FileText, Target, CircleNotch, ArrowsClockwise } from "@phosphor-icons/react";

function RadialScore({ value = 0, label }) {
  const size = 180;
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (value / 100) * c;
  const color = value >= 80 ? "#00C251" : value >= 60 ? "#0047FF" : "#FF3B30";
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#E4E4E7" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2} cy={size / 2} r={r}
          stroke={color} strokeWidth={stroke} fill="none"
          strokeDasharray={c} strokeDashoffset={offset}
          strokeLinecap="butt" transform={`rotate(-90 ${size/2} ${size/2})`}
          style={{ transition: "stroke-dashoffset 0.7s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="font-display font-extrabold text-5xl">{value}</div>
        <div className="overline">{label}</div>
      </div>
    </div>
  );
}

const Tag = ({ children, tone = "default" }) => {
  const tones = {
    default: "bg-[#F4F4F5] text-[#09090B]",
    blue: "bg-[#0047FF] text-white",
    green: "bg-[#00C251] text-white",
    warn: "bg-[#FF3B30] text-white",
    outline: "border border-[#E4E4E7] text-[#09090B]",
  };
  return <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium ${tones[tone]}`}>{children}</span>;
};

export default function Dashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/profile/me");
      setData(data);
    } catch (e) {
      toast.error("Failed to load profile");
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);

  const startInterview = async () => {
    setStarting(true);
    try {
      const { data } = await api.post("/interview/start");
      navigate(`/interview/${data.session_id}`);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Could not start interview");
    } finally { setStarting(false); }
  };

  if (loading) return <Layout><div className="text-center py-20"><CircleNotch className="animate-spin mx-auto" size={32} /></div></Layout>;

  if (!data?.profile) {
    return (
      <Layout>
        <div className="max-w-2xl mx-auto text-center py-20">
          <div className="overline">Empty state</div>
          <h1 className="mt-2 font-display font-extrabold text-4xl">Build your profile first.</h1>
          <p className="mt-3 text-[#52525B]">Upload your resume, connect GitHub, and paste your LinkedIn text to unlock interviews.</p>
          <Button data-testid="dashboard-goto-onboarding-btn" onClick={() => navigate("/onboarding")} className="mt-6 rounded-none h-12 px-8 bg-[#0047FF] hover:bg-[#0038CC]">
            Start onboarding <ArrowRight className="ml-2" size={18} />
          </Button>
        </div>
      </Layout>
    );
  }

  const p = data.profile;
  const merged = p.merged || {};
  const ats = p.ats_score ?? 0;

  return (
    <Layout>
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="overline">Candidate briefing</div>
          <h1 className="mt-1 font-display font-extrabold text-4xl md:text-5xl tracking-tight">Profile analysis.</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => navigate("/onboarding")} className="rounded-none border-[#E4E4E7]" data-testid="dashboard-redo-btn">
            <ArrowsClockwise size={16} className="mr-1" /> Redo onboarding
          </Button>
          <Button data-testid="dashboard-start-interview-btn" onClick={startInterview} disabled={starting} className="rounded-none h-11 px-6 bg-[#0047FF] hover:bg-[#0038CC] text-white">
            {starting ? <CircleNotch className="animate-spin mr-2" /> : null}
            Start interview <ArrowRight size={18} className="ml-2" />
          </Button>
        </div>
      </div>

      {/* Bento grid */}
      <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* ATS Radial - col-4 */}
        <div className="lg:col-span-4 bg-white border border-[#E4E4E7] p-6" data-testid="dashboard-ats-score">
          <div className="overline">ATS Score</div>
          <div className="mt-6 flex items-center justify-center">
            <RadialScore value={ats} label="/ 100" />
          </div>
          <div className="mt-4 text-sm text-[#52525B] text-center">
            {ats >= 80 ? "Machine-readable & well-structured." : ats >= 60 ? "Passable — some fixes recommended." : "Needs work before mass applications."}
          </div>
        </div>

        {/* Verified vs claimed - col-8 */}
        <div className="lg:col-span-8 bg-white border border-[#E4E4E7] p-6" data-testid="dashboard-skills-list">
          <div className="flex items-center justify-between">
            <div className="overline">Verified · Claimed</div>
            <Tag tone="outline">{merged.recommended_difficulty || "mid"} level</Tag>
          </div>
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="font-display font-extrabold text-lg mb-3 flex items-center gap-2"><span className="w-2 h-2 bg-[#00C251]" /> Verified skills</div>
              <div className="flex flex-wrap gap-2">
                {(merged.verified_skills || []).map((s) => <Tag key={s} tone="green">{s}</Tag>)}
                {(merged.verified_skills || []).length === 0 && <span className="text-sm text-[#52525B]">—</span>}
              </div>
            </div>
            <div>
              <div className="font-display font-extrabold text-lg mb-3 flex items-center gap-2"><span className="w-2 h-2 bg-[#FF3B30]" /> Claimed only</div>
              <div className="flex flex-wrap gap-2">
                {(merged.claimed_only_skills || []).map((s) => <Tag key={s} tone="warn">{s}</Tag>)}
                {(merged.claimed_only_skills || []).length === 0 && <span className="text-sm text-[#52525B]">—</span>}
              </div>
            </div>
          </div>
        </div>

        {/* Strengths - col-6 */}
        <div className="lg:col-span-6 bg-white border border-[#E4E4E7] p-6">
          <div className="overline">Top strengths</div>
          <ul className="mt-4 space-y-3">
            {(merged.top_strengths || []).map((s, i) => (
              <li key={i} className="flex gap-3 items-start">
                <span className="font-mono text-xs text-[#52525B] mt-1">0{i + 1}</span>
                <span className="text-sm">{s}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Focus areas - col-6 */}
        <div className="lg:col-span-6 bg-white border border-[#E4E4E7] p-6">
          <div className="overline">Interview focus areas</div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {(merged.interview_focus_areas || []).map((f, i) => (
              <div key={i} className="border border-[#E4E4E7] p-3 flex items-center gap-2">
                <Target size={18} className="text-[#0047FF]" />
                <span className="text-sm font-medium">{f}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Sources */}
        <div className="lg:col-span-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-[#E4E4E7] p-5">
            <div className="flex items-center gap-2"><FileText size={20} /> <span className="overline">Resume</span></div>
            <div className="mt-3 text-sm">{data.resume?.filename || "—"}</div>
            <div className="mt-1 text-xs text-[#52525B]">{(data.resume?.parsed?.skills || []).length} skills extracted</div>
          </div>
          <div className="bg-white border border-[#E4E4E7] p-5">
            <div className="flex items-center gap-2"><GithubLogo size={20} /> <span className="overline">GitHub</span></div>
            <div className="mt-3 text-sm">@{data.github?.username || "—"}</div>
            <div className="mt-1 text-xs text-[#52525B]">Analysis score: {data.github?.analysis?.score ?? "—"}</div>
          </div>
          <div className="bg-white border border-[#E4E4E7] p-5">
            <div className="flex items-center gap-2"><LinkedinLogo size={20} /> <span className="overline">LinkedIn</span></div>
            <div className="mt-3 text-sm">{data.linkedin ? "Text ingested" : "—"}</div>
            <div className="mt-1 text-xs text-[#52525B]">{(data.linkedin?.parsed?.claimed_skills || []).length} claimed skills</div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
