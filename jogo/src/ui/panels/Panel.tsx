import { X } from "lucide-react";
import type { ReactNode } from "react";

export function Panel({ title, onClose, children, wide = false, testId }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; testId?: string }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/25 p-2 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        data-testid={testId}
        className={`glass animate-pop-in relative flex max-h-[94%] w-full flex-col overflow-hidden rounded-[28px] ${wide ? "max-w-3xl" : "max-w-xl"}`}
        style={{ touchAction: "pan-y" }}
      >
        <div className="flex items-center justify-between px-4 pb-1 pt-3">
          <h2 className="text-lg font-black italic tracking-wider text-white text-outline">{title}</h2>
          <button aria-label="Fechar" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/25 text-white ring-1 ring-white/60 active:scale-90">
            <X size={18} />
          </button>
        </div>
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-4" style={{ touchAction: "pan-y" }}>
          {children}
        </div>
      </div>
    </div>
  );
}
