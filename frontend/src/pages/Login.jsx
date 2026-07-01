import { Button } from "@/components/ui/button";
import { GoogleLogo, ArrowRight } from "@phosphor-icons/react";

export default function Login() {
  // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
  const handleGoogle = () => {
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2">
      {/* Left: architecture image */}
      <div className="relative hidden lg:block bg-black">
        <img
          src="https://images.unsplash.com/photo-1531591022136-eb8b0da1e6d0?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjAxODF8MHwxfHNlYXJjaHwxfHxtb2Rlcm4lMjBhYnN0cmFjdCUyMGFyY2hpdGVjdHVyZSUyMG1pbmltYWx8ZW58MHx8fHwxNzgyOTI5NjU0fDA&ixlib=rb-4.1.0&q=85"
          alt="Modern architecture"
          className="absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-black/20" />
        <div className="relative z-10 h-full flex flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-[#0047FF] flex items-center justify-center">
              <span className="font-display font-extrabold text-white">AI</span>
            </div>
            <div>
              <div className="font-display font-extrabold text-xl leading-none">Cortex</div>
              <div className="overline leading-none mt-1 text-white/70">Interview Grid</div>
            </div>
          </div>
          <div>
            <div className="overline text-white/60">Cohort · Q1 2026</div>
            <h1 className="mt-2 font-display font-extrabold text-4xl lg:text-5xl leading-tight tracking-tight">
              Objective, structured<br />candidate evaluation.
            </h1>
            <p className="mt-4 text-white/80 max-w-md">
              Resume, GitHub and profile signals fused with an adaptive AI interviewer — every answer scored against a rubric, every session monitored.
            </p>
          </div>
        </div>
      </div>

      {/* Right: login card */}
      <div className="flex items-center justify-center px-8 py-12 bg-white">
        <div className="w-full max-w-md">
          <div className="overline">Access</div>
          <h2 className="mt-2 font-display font-extrabold text-4xl tracking-tight">Sign in.</h2>
          <p className="mt-3 text-[#52525B]">Continue with your Google account. Sessions are logged and analyzed for hiring signals.</p>

          <div className="mt-10 space-y-4">
            <Button
              data-testid="login-google-btn"
              onClick={handleGoogle}
              className="w-full h-12 rounded-none bg-[#0047FF] hover:bg-[#0038CC] text-white font-medium"
            >
              <GoogleLogo size={20} weight="bold" className="mr-3" />
              Continue with Google
              <ArrowRight size={18} className="ml-auto" />
            </Button>
            <div className="border border-[#E4E4E7] p-4">
              <div className="overline">Notice</div>
              <p className="mt-1 text-sm text-[#52525B]">
                By continuing you agree that interview sessions may include proctoring signals (tab focus, fullscreen state) used solely for review.
              </p>
            </div>
          </div>

          <div className="mt-16 pt-6 border-t border-[#E4E4E7] flex justify-between text-xs text-[#52525B]">
            <span className="overline">v0.1 · MVP</span>
            <span className="font-mono">/ auth · google</span>
          </div>
        </div>
      </div>
    </div>
  );
}
