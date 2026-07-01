import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Layout from "@/components/Layout";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ArrowRight, CircleNotch } from "@phosphor-icons/react";

export default function History() {
  const [items, setItems] = useState(null);
  const nav = useNavigate();

  useEffect(() => {
    (async () => {
      const { data } = await api.get("/interviews");
      setItems(data.items);
    })();
  }, []);

  if (items === null) return <Layout><div className="text-center py-20"><CircleNotch className="animate-spin mx-auto" size={32} /></div></Layout>;

  return (
    <Layout>
      <div className="overline">Log</div>
      <h1 className="mt-1 font-display font-extrabold text-4xl md:text-5xl tracking-tight">Sessions.</h1>

      <div className="mt-10 border border-[#E4E4E7] bg-white">
        <div className="grid grid-cols-12 px-5 py-3 border-b border-[#E4E4E7] overline text-[#52525B]">
          <div className="col-span-4">Session</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-2">Overall</div>
          <div className="col-span-2">Verdict</div>
          <div className="col-span-2">Started</div>
        </div>
        {items.length === 0 && (
          <div className="p-10 text-center">
            <div className="text-[#52525B]">No sessions yet.</div>
            <Button onClick={() => nav("/dashboard")} className="mt-4 rounded-none bg-[#0047FF] hover:bg-[#0038CC]">Go to dashboard <ArrowRight className="ml-2" size={16} /></Button>
          </div>
        )}
        {items.map((s) => (
          <button
            key={s.session_id}
            data-testid="history-row"
            onClick={() => nav(s.status === "completed" ? `/report/${s.session_id}` : `/interview/${s.session_id}`)}
            className="w-full grid grid-cols-12 px-5 py-4 border-b border-[#E4E4E7] last:border-0 hover:bg-[#F4F4F5] transition-colors text-left"
          >
            <div className="col-span-4 font-mono text-sm">{s.session_id}</div>
            <div className="col-span-2 text-sm">{s.status}</div>
            <div className="col-span-2 font-display font-extrabold text-xl">{s.final_score?.overall ?? "—"}</div>
            <div className="col-span-2 text-sm">{s.final_score?.recommendation ?? "—"}</div>
            <div className="col-span-2 text-xs text-[#52525B] font-mono">{new Date(s.started_at).toLocaleString()}</div>
          </button>
        ))}
      </div>
    </Layout>
  );
}
