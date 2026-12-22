import { Bot, User, Pencil } from "lucide-react";
import { ActorRecordFields, resolveActorInfo } from "../lib/provenance";

interface ActorBadgeProps {
  record?: ActorRecordFields | null;
  fallbackUserName?: string;
  variant?: "dark" | "light" | "print";
  size?: "xs" | "sm";
}

export default function ActorBadge({
  record,
  fallbackUserName,
  variant = "dark",
  size = "sm",
}: ActorBadgeProps) {
  const info = resolveActorInfo(record, fallbackUserName);
  const iconSize = size === "xs" ? "w-2.5 h-2.5" : "w-3 h-3";
  const textSize = size === "xs" ? "text-[8px]" : "text-[10px]";

  const isAI = info.role === "ai";
  const primaryTitle = [
    isAI ? `บันทึกโดย AI: ${info.name}` : `บันทึกโดยผู้ใช้: ${info.name}`,
    info.methodLabel ? `ช่องทาง: ${info.methodLabel}` : "",
    info.isLegacy ? "(รายการก่อนเปิดระบบบันทึกชื่อผู้ลง)" : "",
  ]
    .filter(Boolean)
    .join(" • ");

  let badgeClass = "";
  if (variant === "print" || variant === "light") {
    badgeClass = isAI
      ? "bg-cyan-50 text-cyan-800 border border-cyan-200"
      : info.isLegacy
      ? "bg-slate-100 text-slate-600 border border-slate-200"
      : "bg-emerald-50 text-emerald-800 border border-emerald-200";
  } else {
    badgeClass = isAI
      ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
      : info.isLegacy
      ? "bg-white/5 text-slate-300 border border-white/10"
      : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25";
  }

  const editClass =
    variant === "print" || variant === "light"
      ? info.updatedByRole === "ai"
        ? "bg-amber-50 text-amber-800 border border-amber-200"
        : "bg-indigo-50 text-indigo-700 border border-indigo-200"
      : info.updatedByRole === "ai"
      ? "bg-amber-500/10 text-amber-300 border border-amber-500/25"
      : "bg-indigo-500/10 text-indigo-300 border border-indigo-500/25";

  return (
    <span className="inline-flex items-center gap-1 flex-wrap">
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-bold leading-tight ${textSize} ${badgeClass}`}
        title={primaryTitle}
      >
        {isAI ? (
          <Bot className={`${iconSize} shrink-0`} />
        ) : (
          <User className={`${iconSize} shrink-0`} />
        )}
        <span>
          {isAI ? `AI: ${info.name}` : `ผู้ใช้: ${info.name}`}
          {info.methodLabel && !info.isLegacy && size === "sm" && (
            <span className="opacity-70 font-medium"> · {info.methodLabel}</span>
          )}
        </span>
      </span>

      {info.updatedByName && (
        <span
          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-semibold leading-tight ${textSize} ${editClass}`}
          title={`แก้ไขล่าสุดโดย ${info.updatedByRole === "ai" ? "AI" : "ผู้ใช้"}: ${info.updatedByName}${
            info.updatedByMethodLabel ? ` (${info.updatedByMethodLabel})` : ""
          }`}
        >
          <Pencil className="w-2.5 h-2.5 shrink-0" />
          <span>
            แก้ไขโดย {info.updatedByRole === "ai" ? "AI: " : ""}
            {info.updatedByName}
          </span>
        </span>
      )}
    </span>
  );
}
