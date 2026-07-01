import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Layout from "@/components/Layout";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { UploadSimple, GithubLogo, LinkedinLogo, CheckCircle, CircleNotch, ArrowRight } from "@phosphor-icons/react";

const Step = ({ n, title, done, active }) => (
  <div className="flex items-center gap-3">
    <div className={`w-8 h-8 flex items-center justify-center border ${done ? "bg-[#0047FF] border-[#0047FF] text-white" : active ? "border-[#09090B] text-[#09090B]" : "border-[#E4E4E7] text-[#52525B]"}`}>
      {done ? <CheckCircle weight="fill" size={18} /> : <span className="font-display font-extrabold">{n}</span>}
    </div>
    <div>
      <div className="overline">Step 0{n}</div>
      <div className="font-medium text-sm">{title}</div>
    </div>
  </div>
);

export default function Onboarding() {
  const navigate = useNavigate();
  const { checkAuth } = useAuth();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [resumeDone, setResumeDone] = useState(false);
  const [ghDone, setGhDone] = useState(false);
  const [liDone, setLiDone] = useState(false);
  const [ghUser, setGhUser] = useState("");
  const [liText, setLiText] = useState("");
  const fileRef = useRef(null);

  const onResume = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const { data } = await api.post("/profile/resume", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success(`Resume parsed · ATS ${data.ats.ats_score}/100`);
      setResumeDone(true);
      setStep(2);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Resume upload failed");
    } finally { setBusy(false); }
  };

  const submitGithub = async () => {
    if (!ghUser.trim()) return toast.error("Enter your GitHub username");
    setBusy(true);
    try {
      await api.post("/profile/github", { username: ghUser.trim() });
      toast.success("GitHub profile analyzed");
      setGhDone(true);
      setStep(3);
    } catch (e) {
      toast.error(e.response?.data?.detail || "GitHub analysis failed");
    } finally { setBusy(false); }
  };

  const submitLinkedin = async () => {
    if (liText.trim().length < 20) return toast.error("Paste at least 20 characters");
    setBusy(true);
    try {
      await api.post("/profile/linkedin", { text: liText.trim() });
      setLiDone(true);
      toast.success("LinkedIn summary saved");
      setStep(4);
    } catch (e) {
      toast.error(e.response?.data?.detail || "LinkedIn save failed");
    } finally { setBusy(false); }
  };

  const finalize = async () => {
    setBusy(true);
    try {
      await api.post("/profile/aggregate");
      await checkAuth();
      toast.success("Profile ready");
      navigate("/dashboard");
    } catch (e) {
      toast.error(e.response?.data?.detail || "Aggregation failed");
    } finally { setBusy(false); }
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto">
        <div className="overline">Setup</div>
        <h1 className="mt-1 font-display font-extrabold text-4xl md:text-5xl tracking-tight">Build your candidate profile.</h1>
        <p className="mt-3 text-[#52525B] max-w-xl">We fuse your resume, GitHub activity and self-reported LinkedIn text into a single interviewer briefing.</p>

        <div className="mt-10 grid grid-cols-4 gap-4 border-y border-[#E4E4E7] py-6">
          <Step n={1} title="Resume · ATS" done={resumeDone} active={step === 1} />
          <Step n={2} title="GitHub" done={ghDone} active={step === 2} />
          <Step n={3} title="LinkedIn" done={liDone} active={step === 3} />
          <Step n={4} title="Aggregate" done={false} active={step === 4} />
        </div>

        <div className="mt-10 space-y-10">
          {/* Step 1: Resume */}
          <section className={step === 1 ? "" : "opacity-60"}>
            <div className="overline">01 · Resume</div>
            <h2 className="mt-1 font-display font-extrabold text-2xl">Upload your resume</h2>
            <div
              onClick={() => step === 1 && fileRef.current?.click()}
              className={`mt-4 border-2 border-dashed ${resumeDone ? "border-[#00C251] bg-[#00C251]/5" : "border-[#E4E4E7] hover:border-[#0047FF] cursor-pointer"} p-10 text-center transition-colors`}
              data-testid="onboarding-resume-upload"
            >
              {resumeDone ? (
                <div>
                  <CheckCircle size={32} className="mx-auto text-[#00C251]" weight="fill" />
                  <div className="mt-2 font-medium">Resume uploaded & scored.</div>
                </div>
              ) : (
                <>
                  <UploadSimple size={32} className="mx-auto text-[#52525B]" />
                  <div className="mt-3 font-medium">Drop your PDF, DOCX or TXT · or click to browse</div>
                  <div className="mt-1 text-xs text-[#52525B]">Max 5MB. ATS parsers prefer text-based single-column resumes.</div>
                </>
              )}
              <input ref={fileRef} type="file" className="hidden" accept=".pdf,.docx,.txt" onChange={onResume} />
            </div>
          </section>

          {/* Step 2: GitHub */}
          <section className={step === 2 ? "" : step > 2 ? "opacity-60" : "opacity-40 pointer-events-none"}>
            <div className="overline">02 · GitHub</div>
            <h2 className="mt-1 font-display font-extrabold text-2xl">Connect your GitHub</h2>
            <div className="mt-4 border border-[#E4E4E7] p-6 bg-white flex items-center gap-3">
              <GithubLogo size={22} />
              <Input
                data-testid="onboarding-github-input"
                placeholder="github username · e.g. torvalds"
                value={ghUser}
                onChange={(e) => setGhUser(e.target.value)}
                className="rounded-none border-[#E4E4E7]"
              />
              <Button
                data-testid="onboarding-github-btn"
                onClick={submitGithub}
                disabled={busy || ghDone}
                className="rounded-none bg-[#09090B] hover:bg-[#27272A] text-white"
              >
                {ghDone ? <CheckCircle weight="fill" /> : busy ? <CircleNotch className="animate-spin" /> : "Analyze"}
              </Button>
            </div>
          </section>

          {/* Step 3: LinkedIn */}
          <section className={step === 3 ? "" : step > 3 ? "opacity-60" : "opacity-40 pointer-events-none"}>
            <div className="overline">03 · LinkedIn</div>
            <h2 className="mt-1 font-display font-extrabold text-2xl">Paste your LinkedIn about / experience</h2>
            <div className="mt-4 border border-[#E4E4E7] p-6 bg-white">
              <div className="flex items-center gap-2 mb-2 text-[#52525B] text-sm"><LinkedinLogo size={20} /> LinkedIn scraping is not permitted — paste text directly.</div>
              <Textarea
                data-testid="onboarding-linkedin-input"
                rows={6}
                placeholder="Paste your LinkedIn About and top Experience sections here..."
                value={liText}
                onChange={(e) => setLiText(e.target.value)}
                className="rounded-none border-[#E4E4E7]"
              />
              <div className="mt-4 flex justify-between items-center">
                <span className="text-xs text-[#52525B]">{liText.length} chars</span>
                <Button
                  data-testid="onboarding-linkedin-btn"
                  onClick={submitLinkedin}
                  disabled={busy || liDone}
                  className="rounded-none bg-[#09090B] hover:bg-[#27272A] text-white"
                >
                  {liDone ? <CheckCircle weight="fill" /> : busy ? <CircleNotch className="animate-spin" /> : "Save"}
                </Button>
              </div>
            </div>
          </section>

          {/* Step 4: Aggregate */}
          <section className={step === 4 ? "" : "opacity-40 pointer-events-none"}>
            <div className="overline">04 · Aggregate</div>
            <h2 className="mt-1 font-display font-extrabold text-2xl">Fuse signals into your interviewer briefing</h2>
            <p className="mt-2 text-[#52525B]">We reconcile claimed vs verified skills, pick focus areas and calibrate difficulty.</p>
            <Button
              data-testid="onboarding-submit-btn"
              onClick={finalize}
              disabled={busy}
              className="mt-4 rounded-none h-12 px-8 bg-[#0047FF] hover:bg-[#0038CC] text-white font-medium"
            >
              {busy ? <CircleNotch className="animate-spin mr-2" /> : null}
              Build my profile <ArrowRight size={18} className="ml-2" />
            </Button>
          </section>
        </div>
      </div>
    </Layout>
  );
}
