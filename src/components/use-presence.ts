import { useEffect } from "react";
// Tells the server this member has the app open, while the tab is visible.
export function usePresence() {
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === "visible")
        void fetch("/api/presence", { method: "POST" }).catch(() => {});
    };
    ping();
    const timer = setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, []);
}
