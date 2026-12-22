import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, deleteDoc, doc, getDocs, limit, query } from "firebase/firestore";
import {
  ShieldCheck,
  RefreshCw,
  Trash2,
  Search,
  Bot,
  User,
  KeyRound,
  Lock,
  LogOut,
  CheckCircle2,
  XCircle,
  UserPlus,
} from "lucide-react";
import { db } from "../firebase";
import { AccessLog } from "../types";
import ConfirmDialog from "./ConfirmDialog";

interface AccessLogPanelProps {
  currentUser: string;
}

type AccessFilter = "all" | "success" | "failed" | "user" | "token" | "logout";

function formatThaiDateTime(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("th-TH", {
    day: "numeric",
    month: "short",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getMethodBadge(method: AccessLog["method"]) {
  switch (method) {
    case "pin":
      return {
        label: "PIN",
        icon: <Lock className="w-3 h-3" />,
        cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
      };
    case "password":
      return {
        label: "รหัสผ่าน",
        icon: <KeyRound className="w-3 h-3" />,
        cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      };
    case "token":
    case "api":
      return {
        label: method === "api" ? "API Token" : "AI Token",
        icon: <Bot className="w-3 h-3" />,
        cls: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
      };
    case "register":
      return {
        label: "สมัครใหม่",
        icon: <UserPlus className="w-3 h-3" />,
        cls: "bg-violet-500/15 text-violet-300 border-violet-500/30",
      };
    case "logout":
      return {
        label: "ออกจากระบบ",
        icon: <LogOut className="w-3 h-3" />,
        cls: "bg-slate-500/15 text-slate-300 border-slate-500/30",
      };
    default:
      return {
        label: String(method),
        icon: <User className="w-3 h-3" />,
        cls: "bg-white/10 text-slate-300 border-white/15",
      };
  }
}

export default function AccessLogPanel({ currentUser }: AccessLogPanelProps) {
  const userDocId = (currentUser || "").trim().toLowerCase();
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [filter, setFilter] = useState<AccessFilter>("all");
  const [search, setSearch] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const loadLogs = useCallback(async () => {
    if (!userDocId) return;
    setIsLoading(true);
    setErrorMsg("");
    try {
      const snap = await getDocs(
        query(collection(db, "users", userDocId, "access_logs"), limit(150))
      );
      const list: AccessLog[] = [];
      snap.forEach((d) => list.push(d.data() as AccessLog));
      list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      setLogs(list);
    } catch (err) {
      console.error("Failed to load access logs:", err);
      setErrorMsg("ไม่สามารถโหลดบันทึกการเข้าใช้งานได้");
    } finally {
      setIsLoading(false);
    }
  }, [userDocId]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleClearAll = async () => {
    if (!userDocId || logs.length === 0) return;
    setIsLoading(true);
    try {
      await Promise.all(
        logs.map((item) => deleteDoc(doc(db, "users", userDocId, "access_logs", item.id)))
      );
      setLogs([]);
    } catch (err) {
      console.error("Failed to clear access logs:", err);
      setErrorMsg("ล้างบันทึกการเข้าใช้งานไม่สำเร็จ");
    } finally {
      setIsLoading(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((item) => {
      if (filter === "success" && item.status !== "success") return false;
      if (filter === "failed" && item.status !== "failed") return false;
      if (filter === "user" && (item.actorRole !== "user" || item.method === "logout")) return false;
      if (filter === "token" && item.actorRole !== "ai" && item.method !== "token" && item.method !== "api") return false;
      if (filter === "logout" && item.method !== "logout") return false;
      if (!q) return true;
      return (
        (item.actorName || "").toLowerCase().includes(q) ||
        (item.summary || "").toLowerCase().includes(q) ||
        (item.method || "").toLowerCase().includes(q) ||
        (item.userAgent || "").toLowerCase().includes(q)
      );
    });
  }, [logs, filter, search]);

  const failedCount = useMemo(() => logs.filter((l) => l.status === "failed").length, [logs]);
  const aiCount = useMemo(() => logs.filter((l) => l.actorRole === "ai" || l.method === "token").length, [logs]);

  return (
    <div className="bg-white/5 backdrop-blur-md border border-white/10 rounded-3xl p-6 shadow-xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/15 text-indigo-300 rounded-xl border border-indigo-500/30">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">บันทึกการเข้าใช้งานระบบ (Access Log)</h3>
            <p className="text-[11px] text-slate-400">
              ติดตามทุกครั้งที่มีการเข้า/ออกจากระบบ ไม่ว่าจะใช้ PIN, รหัสผ่าน, สมัครใหม่ หรือ AI Token (ไม่เก็บรหัสลับ)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={loadLogs}
            className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 rounded-xl cursor-pointer transition-colors"
            title="รีเฟรชบันทึก"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            disabled={logs.length === 0 || isLoading}
            className="px-2.5 py-2 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40 border border-rose-500/25 text-rose-300 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>ล้างประวัติ</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
        {(
          [
            { id: "all", label: `ทั้งหมด (${logs.length})` },
            { id: "success", label: "สำเร็จ" },
            { id: "failed", label: `ไม่สำเร็จ (${failedCount})` },
            { id: "user", label: "ผู้ใช้ (PIN/รหัสผ่าน)" },
            { id: "token", label: `AI Token (${aiCount})` },
            { id: "logout", label: "ออกจากระบบ" },
          ] as { id: AccessFilter; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`px-2.5 py-1.5 rounded-xl border transition-colors cursor-pointer ${
              filter === item.id
                ? item.id === "failed"
                  ? "bg-rose-600 text-white border-rose-500"
                  : "bg-indigo-600 text-white border-indigo-500"
                : "bg-white/5 text-slate-400 border-white/10 hover:text-white"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ค้นหาชื่อผู้ใช้, ชื่อ AI Token, วิธีเข้าใช้ หรืออุปกรณ์..."
          className="w-full pl-9 pr-3 py-2 bg-black/30 border border-white/10 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-indigo-500"
        />
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 font-semibold">
          {errorMsg}
        </div>
      )}

      {isLoading && logs.length === 0 ? (
        <div className="text-center py-8 text-xs text-slate-400">กำลังโหลดบันทึกการเข้าใช้งาน...</div>
      ) : filteredLogs.length === 0 ? (
        <div className="text-center py-8 border border-dashed border-white/10 rounded-2xl text-xs text-slate-500">
          ยังไม่มีบันทึกการเข้าใช้งานในตัวกรองนี้
        </div>
      ) : (
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {filteredLogs.map((log) => {
            const methodBadge = getMethodBadge(log.method);
            const isSuccess = log.status === "success";
            const isAI = log.actorRole === "ai";
            return (
              <div
                key={log.id}
                className="p-3 rounded-2xl bg-black/25 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                        isSuccess
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                      }`}
                    >
                      {isSuccess ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      <span>{isSuccess ? "สำเร็จ" : "ไม่สำเร็จ"}</span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-bold border ${methodBadge.cls}`}
                    >
                      {methodBadge.icon}
                      <span>{methodBadge.label}</span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                        isAI ? "text-cyan-300" : "text-white"
                      }`}
                    >
                      {isAI ? <Bot className="w-3 h-3" /> : <User className="w-3 h-3 text-emerald-400" />}
                      <span>{log.actorName}</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-200">{log.summary}</p>
                  {log.userAgent && (
                    <p className="text-[10px] text-slate-500 truncate">อุปกรณ์: {log.userAgent}</p>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 font-mono shrink-0">
                  {formatThaiDateTime(log.createdAt)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmClearOpen}
        title="ยืนยันการล้างบันทึกการเข้าใช้งาน"
        message={`คุณต้องการลบบันทึกการเข้าใช้งานทั้งหมด ${logs.length} รายการใช่หรือไม่?`}
        confirmLabel="ล้างประวัติ"
        onConfirm={() => {
          setConfirmClearOpen(false);
          void handleClearAll();
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
