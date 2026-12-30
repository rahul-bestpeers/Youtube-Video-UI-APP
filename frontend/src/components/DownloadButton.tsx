import { useState } from "react";

/** Button that shows "Adding…" and then a short "Added ✓" after a successful click. */
export function DownloadButton({
  onClick,
  children = "Download",
  className = "",
}: {
  onClick: () => Promise<boolean>;
  children?: React.ReactNode;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  return (
    <button
      className={`small ${className}`}
      disabled={state !== "idle"}
      onClick={async () => {
        setState("busy");
        const ok = await onClick();
        setState(ok ? "done" : "idle");
        if (ok) setTimeout(() => setState("idle"), 1500);
      }}
    >
      {state === "busy" ? "Adding…" : state === "done" ? "Added ✓" : children}
    </button>
  );
}
