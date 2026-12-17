import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { aggiornamentiApi, AGGIORNAMENTI_EVENT } from "@/services/aggiornamentiService";

export function AggiornamentiBell({ userId }: { userId: string }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    setCount(0);
    const refresh = async () => {
      try {
        const result = await aggiornamentiApi<{ count: number }>("count");
        if (alive) setCount(result.count);
      } catch { if (alive) setCount(0); }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60000);
    window.addEventListener(AGGIORNAMENTI_EVENT, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false; window.clearInterval(timer);
      window.removeEventListener(AGGIORNAMENTI_EVENT, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [userId]);
  return <Link href="/aggiornamenti" title="Aggiornamenti software" aria-label={"Aggiornamenti software, " + count + " da leggere"}
    className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white hover:bg-white/15">
    <Bell className="h-5 w-5" />
    {count > 0 && <span className="absolute -right-1 -top-1 min-w-[19px] rounded-full bg-red-600 px-1 text-center text-xs font-bold leading-5 text-white">{count > 99 ? "99+" : count}</span>}
  </Link>;
}
