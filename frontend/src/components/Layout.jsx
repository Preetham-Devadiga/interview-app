import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { SignOut, UserCircle } from "@phosphor-icons/react";

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#F4F4F5]">
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-white/70 border-b border-[#E4E4E7]">
        <div className="max-w-7xl mx-auto px-6 md:px-10 h-16 flex items-center justify-between">
          <button
            data-testid="nav-logo"
            onClick={() => navigate("/dashboard")}
            className="flex items-center gap-3"
          >
            <div className="w-8 h-8 bg-[#0047FF] flex items-center justify-center">
              <span className="font-display font-extrabold text-white text-sm">AI</span>
            </div>
            <div className="text-left">
              <div className="font-display font-extrabold tracking-tight text-lg leading-none">Cortex</div>
              <div className="overline leading-none mt-0.5">Interview Grid</div>
            </div>
          </button>
          <nav className="flex items-center gap-6">
            <Link data-testid="nav-dashboard" to="/dashboard" className="text-sm font-medium hover:text-[#0047FF] transition-colors">Dashboard</Link>
            <Link data-testid="nav-history" to="/history" className="text-sm font-medium hover:text-[#0047FF] transition-colors">Sessions</Link>
            {user && (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 pr-3 border-r border-[#E4E4E7]">
                  <UserCircle size={22} weight="duotone" />
                  <span className="text-sm font-medium">{user.name?.split(" ")[0] || user.email}</span>
                </div>
                <Button
                  data-testid="nav-logout-btn"
                  variant="ghost"
                  size="sm"
                  onClick={logout}
                  className="rounded-none"
                >
                  <SignOut size={16} className="mr-1" /> Sign out
                </Button>
              </div>
            )}
          </nav>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-6 md:px-10 py-10">{children}</main>
    </div>
  );
}
