import React, { useState, useEffect, useCallback, useMemo } from "react";
import ConfirmDialog from "./ConfirmDialog";
import {
  Bot,
  KeyRound,
  Plus,
  Copy,
  Check,
  Trash2,
  Edit,
  ShieldCheck,
  Power,
  Clock,
  BookOpen,
  AlertTriangle,
  X,
  RefreshCw,
  Terminal,
  Activity,
  Eye,
  Lock,
  History,
  FlaskConical,
  Search,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  collection,
  getDocs,
  doc,
  deleteDoc,
  updateDoc,
  query,
  limit,
} from "firebase/firestore";
import { db } from "../firebase";
import {
  ExternalAIToken,
  AITokenPermission,
  AI_TOKEN_PERMISSIONS,
  AIAuditLog,
  AIAuditAction,
} from "../types";
import { getApiUrl } from "../lib/api";
import AISandboxView from "./AISandboxView";
import AIApiTester from "./AIApiTester";

interface AITokenManagerProps {
  currentUser: string;
}

type ManagerTab = "tokens" | "audit" | "sandbox" | "docs";
type AuditFilter = "all" | "mutations" | AIAuditAction;

const ACTION_BADGE_MAP: Record<
  AIAuditAction,
  { label: string; className: string }
> = {
  read: {
    label: "อ่าน",
    className: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  },
  create: {
    label: "เขียน/เพิ่ม",
    className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  update: {
    label: "แก้ไข",
    className: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  delete: {
    label: "ลบ",
    className: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
  login: {
    label: "ลงชื่อเข้าใช้",
    className: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  sandbox: {
    label: "ทดสอบ",
    className: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
};

export default function AITokenManager({ currentUser }: AITokenManagerProps) {
  const userDocId = currentUser.toLowerCase().trim();

  const [activeTab, setActiveTab] = useState<ManagerTab>("tokens");
  const [tokens, setTokens] = useState<ExternalAIToken[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Create/Edit form states
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingToken, setEditingToken] = useState<ExternalAIToken | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [createPin, setCreatePin] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<AITokenPermission[]>([
    "read_summary",
    "read_transactions",
    "write_transactions",
    "edit_transactions",
    "read_wallets",
    "read_debts",
    "write_debts",
    "read_goals",
    "read_services",
    "read_salary",
    "read_api_catalog",
    "use_sandbox",
  ]);
  const [isSaving, setIsSaving] = useState(false);

  // One-time reveal box right after creation
  const [revealedToken, setRevealedToken] = useState<{
    name: string;
    rawToken: string;
    permissions: AITokenPermission[];
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string>("");

  // PIN Reveal Modal for viewing existing token later
  const [revealModalToken, setRevealModalToken] = useState<ExternalAIToken | null>(null);
  const [revealPin, setRevealPin] = useState("");
  const [revealResult, setRevealResult] = useState<string>("");
  const [revealError, setRevealError] = useState<string>("");
  const [isRevealing, setIsRevealing] = useState(false);
  const [revealSecondsLeft, setRevealSecondsLeft] = useState(0);

  // Audit Log states
  const [auditLogs, setAuditLogs] = useState<AIAuditLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [auditFilter, setAuditFilter] = useState<AuditFilter>("all");
  const [auditAiFilter, setAuditAiFilter] = useState<string>("all");
  const [auditSearch, setAuditSearch] = useState<string>("");
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);



  const apiBaseOrigin = (() => {
    const custom = localStorage.getItem("app_api_base_url")?.trim();
    if (custom) return custom.replace(/\/+$/, "");
    return typeof window !== "undefined" ? window.location.origin : "";
  })();

  const loadTokens = useCallback(async () => {
    if (!userDocId) return;
    setIsLoading(true);
    try {
      const snap = await getDocs(collection(db, "users", userDocId, "ai_tokens"));
      const list: ExternalAIToken[] = [];
      snap.forEach((d) => list.push(d.data() as ExternalAIToken));
      list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      setTokens(list);
    } catch (err) {
      console.error("Failed to load AI tokens:", err);
      setStatusMsg({ type: "error", text: "ไม่สามารถโหลดรายการ AI Token จากฐานข้อมูลได้" });
    } finally {
      setIsLoading(false);
    }
  }, [userDocId]);

  const loadAuditLogs = useCallback(async () => {
    if (!userDocId) return;
    setIsLoadingLogs(true);
    try {
      const snap = await getDocs(
        query(collection(db, "users", userDocId, "ai_audit_logs"), limit(200))
      );
      const list: AIAuditLog[] = [];
      snap.forEach((d) => list.push(d.data() as AIAuditLog));
      list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      setAuditLogs(list);
    } catch (err) {
      console.error("Failed to load AI audit logs:", err);
      setStatusMsg({ type: "error", text: "ไม่สามารถโหลดประวัติการทำงานของ AI ได้" });
    } finally {
      setIsLoadingLogs(false);
    }
  }, [userDocId]);

  useEffect(() => {
    loadTokens();
  }, [loadTokens]);

  useEffect(() => {
    if (activeTab === "audit") {
      loadAuditLogs();
    }
  }, [activeTab, loadAuditLogs]);

  // Auto-hide revealed token after 60 seconds
  useEffect(() => {
    if (!revealResult || revealSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setRevealSecondsLeft((prev) => {
        if (prev <= 1) {
          setRevealResult("");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [revealResult, revealSecondsLeft]);

  const showTempStatus = (type: "success" | "error", text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 4000);
  };

  const resetForm = () => {
    setName("");
    setDescription("");
    setExpiresAt("");
    setCreatePin("");
    setSelectedPermissions([
      "read_summary",
      "read_transactions",
      "write_transactions",
      "edit_transactions",
      "read_wallets",
      "read_debts",
      "write_debts",
      "read_goals",
      "read_services",
      "read_salary",
      "read_api_catalog",
      "use_sandbox",
    ]);
    setEditingToken(null);
    setShowCreateForm(false);
  };

  const togglePermission = (perm: AITokenPermission) => {
    setSelectedPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const applyPreset = (preset: "readonly" | "secretary" | "full" | "sandbox" | "clear") => {
    if (preset === "readonly") {
      setSelectedPermissions(
        AI_TOKEN_PERMISSIONS.filter((p) => p.group === "read").map((p) => p.id)
      );
    } else if (preset === "secretary") {
      setSelectedPermissions([
        "read_summary",
        "read_transactions",
        "write_transactions",
        "edit_transactions",
        "read_wallets",
        "read_debts",
        "write_debts",
        "read_goals",
        "write_goals",
        "read_services",
        "write_services",
        "read_salary",
        "write_salary",
        "read_api_catalog",
        "use_sandbox",
      ]);
    } else if (preset === "full") {
      setSelectedPermissions(AI_TOKEN_PERMISSIONS.map((p) => p.id));
    } else if (preset === "sandbox") {
      setSelectedPermissions(["read_summary", "read_api_catalog", "use_sandbox"]);
    } else {
      setSelectedPermissions([]);
    }
  };

  const permissionsByModule = useMemo(() => {
    const groups: Record<string, typeof AI_TOKEN_PERMISSIONS> = {};
    for (const p of AI_TOKEN_PERMISSIONS) {
      if (!groups[p.module]) groups[p.module] = [];
      groups[p.module].push(p);
    }
    return Object.entries(groups);
  }, []);

  const handleCopy = async (text: string, fieldKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(fieldKey);
      setTimeout(() => setCopiedField(""), 2000);
    } catch {
      showTempStatus("error", "ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาเลือกข้อความและคัดลอกเอง");
    }
  };

  const handleCreateOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      showTempStatus("error", "กรุณาตั้งชื่อ AI / เลขา เช่น Claude, ChatGPT หรือ n8n");
      return;
    }
    if (selectedPermissions.length === 0) {
      showTempStatus("error", "กรุณาเลือกสิทธิ์การเข้าถึงอย่างน้อย 1 รายการ");
      return;
    }

    setIsSaving(true);
    try {
      if (editingToken) {
        const updatedName = trimmedName.slice(0, 80);
        const updatedDescription = description.trim().slice(0, 300);
        const updatedExpiresAt = expiresAt || "";
        await updateDoc(
          doc(db, "users", userDocId, "ai_tokens", editingToken.id),
          {
            name: updatedName,
            description: updatedDescription,
            expiresAt: updatedExpiresAt,
            permissions: selectedPermissions,
          }
        );
        setTokens((prev) =>
          prev.map((t) =>
            t.id === editingToken.id
              ? {
                  ...t,
                  name: updatedName,
                  description: updatedDescription || undefined,
                  expiresAt: updatedExpiresAt || undefined,
                  permissions: selectedPermissions,
                }
              : t
          )
        );
        showTempStatus("success", `อัปเดตสิทธิ์และชื่อของ "${updatedName}" เรียบร้อยแล้ว`);
        resetForm();
      } else {
        if (!createPin.trim()) {
          showTempStatus("error", "กรุณากรอกรหัส PIN เพื่อเข้ารหัสเก็บ Token สำหรับเปิดดูภายหลัง");
          setIsSaving(false);
          return;
        }
        const endpoint = "/api/ai-tokens/create";
        const host = typeof window !== "undefined" ? window.location.hostname : "";
        const isHostedWithBackend =
          host === "localhost" ||
          host === "127.0.0.1" ||
          host.endsWith(".run.app") ||
          host.endsWith(".vercel.app");
        const targetUrl = isHostedWithBackend ? endpoint : getApiUrl(endpoint);

        const res = await fetch(targetUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userDocId,
            name: trimmedName.slice(0, 80),
            description: description.trim().slice(0, 300),
            expiresAt: expiresAt || "",
            permissions: selectedPermissions,
            pin: createPin.trim(),
          }),
        });
        const contentType = res.headers.get("content-type") || "";
        const rawText = await res.text().catch(() => "");
        let json: any = null;
        if (rawText) {
          try {
            json = JSON.parse(rawText);
          } catch {
            json = null;
          }
        }
        if (!res.ok || !json?.success || !json?.data?.rawToken) {
          let errMsg = json?.error;
          if (!errMsg) {
            if (contentType.includes("text/html") || rawText.trim().startsWith("<!")) {
              errMsg = `สร้าง Token ไม่สำเร็จ: เซิร์ฟเวอร์ส่งหน้า HTML แทน JSON (HTTP ${res.status} ที่ ${endpoint}) — กรุณาตรวจสอบว่า deploy/publish เวอร์ชันล่าสุดแล้ว`;
            } else {
              const snippet = rawText.replace(/\s+/g, " ").trim().slice(0, 160);
              errMsg = `สร้าง Token ไม่สำเร็จ: HTTP ${res.status} (${endpoint})${snippet ? ` — ${snippet}` : ""}`;
            }
          }
          showTempStatus("error", errMsg);
          return;
        }

        const createdToken = json.data.token as ExternalAIToken;
        const rawToken = json.data.rawToken as string;
        setTokens((prev) => [createdToken, ...prev]);
        setRevealedToken({
          name: createdToken.name,
          rawToken,
          permissions: selectedPermissions,
        });
        resetForm();
        showTempStatus("success", `สร้าง Token "${createdToken.name}" สำเร็จ! (สามารถดูซ้ำภายหลังได้ด้วยรหัส PIN)`);
      }
    } catch (err: any) {
      console.error("Failed to save AI token:", err);
      showTempStatus("error", `บันทึกไม่สำเร็จ: ${err.message || "เกิดข้อผิดพลาด"}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (token: ExternalAIToken) => {
    const nextActive = !token.isActive;
    try {
      await Promise.all([
        updateDoc(doc(db, "users", userDocId, "ai_tokens", token.id), {
          isActive: nextActive,
        }),
        updateDoc(doc(db, "ai_token_index", token.tokenHash), {
          isActive: nextActive,
        }),
      ]);
      setTokens((prev) =>
        prev.map((t) => (t.id === token.id ? { ...t, isActive: nextActive } : t))
      );
      showTempStatus(
        "success",
        `${nextActive ? "เปิดใช้งาน" : "ปิดใช้งานชั่วคราว"} Token "${token.name}" แล้ว`
      );
    } catch (err) {
      console.error("Toggle token failed:", err);
      showTempStatus("error", "ไม่สามารถเปลี่ยนสถานะ Token ได้");
    }
  };

  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const handleDeleteToken = (token: ExternalAIToken) => {
    setPendingConfirm({
      title: "ยืนยันการลบและเพิกถอน Token",
      message: `ต้องการเพิกถอนและลบ Token ของ "${token.name}" ใช่หรือไม่?\n\nระบบ AI ที่ใช้ Token นี้จะไม่สามารถอ่านหรือบันทึกรายการได้อีกทันที`,
      confirmLabel: "ลบและเพิกถอน",
      onConfirm: async () => {
        try {
          await Promise.all([
            deleteDoc(doc(db, "users", userDocId, "ai_tokens", token.id)),
            deleteDoc(doc(db, "ai_token_index", token.tokenHash)),
          ]);
          setTokens((prev) => prev.filter((t) => t.id !== token.id));
          showTempStatus("success", `ลบและเพิกถอน Token ของ "${token.name}" เรียบร้อยแล้ว`);
        } catch (err) {
          console.error("Delete token failed:", err);
          showTempStatus("error", "ไม่สามารถลบ Token ได้");
        }
      },
    });
  };

  const handleEditClick = (token: ExternalAIToken) => {
    setEditingToken(token);
    setName(token.name);
    setDescription(token.description || "");
    setExpiresAt(token.expiresAt || "");
    setCreatePin("");
    setSelectedPermissions(token.permissions || []);
    setShowCreateForm(true);
    setActiveTab("tokens");
  };

  const openRevealModal = (token: ExternalAIToken) => {
    setRevealModalToken(token);
    setRevealPin("");
    setRevealResult("");
    setRevealError("");
    setRevealSecondsLeft(0);
  };

  const closeRevealModal = () => {
    setRevealModalToken(null);
    setRevealPin("");
    setRevealResult("");
    setRevealError("");
    setRevealSecondsLeft(0);
  };

  const handleRevealSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revealModalToken) return;
    if (!revealPin.trim()) {
      setRevealError("กรุณากรอกรหัส PIN เพื่อยืนยันตัวตน");
      return;
    }

    setIsRevealing(true);
    setRevealError("");
    try {
      const endpoint = "/api/ai-tokens/reveal";
      const host = typeof window !== "undefined" ? window.location.hostname : "";
      const isHostedWithBackend =
        host === "localhost" ||
        host === "127.0.0.1" ||
        host.endsWith(".run.app") ||
        host.endsWith(".vercel.app");
      const targetUrl = isHostedWithBackend ? endpoint : getApiUrl(endpoint);

      const res = await fetch(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userDocId,
          tokenId: revealModalToken.id,
          pin: revealPin.trim(),
        }),
      });
      const contentType = res.headers.get("content-type") || "";
      const rawText = await res.text().catch(() => "");
      let json: any = null;
      if (rawText) {
        try {
          json = JSON.parse(rawText);
        } catch {
          json = null;
        }
      }
      if (!res.ok || !json?.success || !json?.data?.rawToken) {
        let errMsg = json?.error;
        if (!errMsg) {
          if (contentType.includes("text/html") || rawText.trim().startsWith("<!")) {
            errMsg = `ไม่สามารถเปิดดู Token ได้: เซิร์ฟเวอร์ส่งหน้า HTML แทน JSON (HTTP ${res.status} ที่ ${endpoint})`;
          } else {
            const snippet = rawText.replace(/\s+/g, " ").trim().slice(0, 160);
            errMsg = `ไม่สามารถเปิดดู Token ได้: HTTP ${res.status} (${endpoint})${snippet ? ` — ${snippet}` : ""}`;
          }
        }
        setRevealError(errMsg);
        return;
      }
      setRevealResult(json.data.rawToken);
      setRevealPin("");
      setRevealSecondsLeft(60);
    } catch (err) {
      console.error("Reveal token error:", err);
      setRevealError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อตรวจสอบ PIN ได้");
    } finally {
      setIsRevealing(false);
    }
  };

  const handleClearAuditLogs = () => {
    if (auditLogs.length === 0) return;
    setPendingConfirm({
      title: "ยืนยันการล้างประวัติ AI",
      message: `ต้องการล้างประวัติการทำงาน AI ทั้งหมด ${auditLogs.length} รายการใช่หรือไม่?`,
      confirmLabel: "ล้างประวัติ",
      onConfirm: async () => {
        try {
          await Promise.all(
            auditLogs.map((l) => deleteDoc(doc(db, "users", userDocId, "ai_audit_logs", l.id)))
          );
          setAuditLogs([]);
          showTempStatus("success", "ล้างประวัติการทำงานของ AI เรียบร้อยแล้ว");
        } catch (err) {
          console.error("Clear audit logs failed:", err);
          showTempStatus("error", "ไม่สามารถล้างประวัติได้");
        }
      },
    });
  };



  const isExpired = (expiresAtStr?: string) => {
    if (!expiresAtStr) return false;
    const today = new Date().toISOString().split("T")[0];
    return expiresAtStr < today;
  };

  const formatDateTimeThai = (iso?: string) => {
    if (!iso) return "ยังไม่เคยใช้งาน";
    try {
      const d = new Date(iso);
      return d.toLocaleString("th-TH", {
        day: "numeric",
        month: "short",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  const getPermissionLabel = (id: AITokenPermission) => {
    return AI_TOKEN_PERMISSIONS.find((p) => p.id === id)?.label || id;
  };

  const uniqueAuditAiNames = useMemo(() => {
    const set = new Set<string>();
    auditLogs.forEach((l) => {
      if (l.tokenName) set.add(l.tokenName);
    });
    return Array.from(set);
  }, [auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditFilter === "mutations") {
        if (!["create", "update", "delete"].includes(log.action)) return false;
      } else if (auditFilter !== "all" && log.action !== auditFilter) {
        return false;
      }
      if (auditAiFilter !== "all" && log.tokenName !== auditAiFilter) return false;
      if (q) {
        const hay = `${log.summary} ${log.tokenName} ${log.endpoint} ${log.resource} ${log.resourceId || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditLogs, auditFilter, auditAiFilter, auditSearch]);

  const mutationCount = useMemo(
    () => auditLogs.filter((l) => ["create", "update", "delete"].includes(l.action)).length,
    [auditLogs]
  );

  const sampleReadCurl = (tok: string) =>
    `curl -H "Authorization: Bearer ${tok}" \\\n  "${apiBaseOrigin}/api/external/catalog"`;

  const sampleSandboxCurl = (tok: string) =>
    `curl -X POST "${apiBaseOrigin}/api/external/sandbox/transactions" \\\n  -H "Authorization: Bearer ${tok}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"type":"expense","amount":99,"category":"อาหารและเครื่องดื่ม","merchantName":"ทดสอบ"}'`;

  return (
    <div id="external-ai-tokens-section" className="bg-white/5 backdrop-blur-md border border-white/10 rounded-3xl p-6 shadow-xl space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-cyan-500/15 text-cyan-300 rounded-xl border border-cyan-500/25 shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
              ระบบ Token สำหรับ AI ภายนอก (เลขาส่วนตัว)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              จัดการสิทธิ์ครบทุกหมวด (ไม่รวมรหัสผ่าน/ตั้งค่า) • เปิดดูรหัสย้อนหลังได้ด้วย PIN • ตรวจสอบประวัติอ่าน/เขียน/แก้ไข/ลบ และพื้นที่ทดสอบแยกจากข้อมูลหลัก
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab("tokens");
            if (showCreateForm && !editingToken) {
              resetForm();
            } else {
              setEditingToken(null);
              setName("");
              setDescription("");
              setExpiresAt("");
              setCreatePin("");
              applyPreset("secretary");
              setShowCreateForm(true);
            }
          }}
          className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>สร้าง Token ใหม่</span>
        </button>
      </div>

      {/* Sub Navigation Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-black/30 border border-white/10 rounded-2xl text-xs font-bold">
        <button
          type="button"
          onClick={() => setActiveTab("tokens")}
          className={`py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "tokens"
              ? "bg-cyan-600 text-white shadow-sm"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>Token ({tokens.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("audit")}
          className={`py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "audit"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>ประวัติ AI</span>
          {mutationCount > 0 && (
            <span className="px-1.5 py-0.5 text-[9px] rounded-full bg-amber-500/20 text-amber-200 border border-amber-500/30">
              {mutationCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("sandbox")}
          className={`py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "sandbox"
              ? "bg-amber-600 text-white shadow-sm"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5" />
          <span>หน้าทดสอบ AI</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("docs")}
          className={`py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "docs"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-400 hover:text-white"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>คู่มือ & ทดสอบ</span>
        </button>
      </div>

      {/* Status Banner */}
      {statusMsg && (
        <div
          className={`p-3 rounded-2xl text-xs font-bold border text-center ${
            statusMsg.type === "success"
              ? "bg-emerald-500/15 border-emerald-500/25 text-emerald-300"
              : "bg-rose-500/15 border-rose-500/25 text-rose-300"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* TAB 1: TOKENS */}
      {activeTab === "tokens" && (
        <div className="space-y-4">
          {/* Just-created Token Reveal Box */}
          {revealedToken && (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-300 text-xs font-extrabold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Token ของ "{revealedToken.name}" พร้อมใช้งานแล้ว (เปิดดูภายหลังได้ด้วยรหัส PIN)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRevealedToken(null)}
                  className="p-1 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2 bg-[#090d16] border border-amber-500/30 rounded-xl p-2.5">
                <code className="text-[11px] font-mono text-emerald-300 break-all flex-1 select-all">
                  {revealedToken.rawToken}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(revealedToken.rawToken, "raw-token")}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedField === "raw-token" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedField === "raw-token" ? "คัดลอกแล้ว" : "คัดลอก"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px]">
                <div className="bg-black/30 rounded-xl p-2.5 border border-white/10 space-y-1">
                  <div className="flex justify-between items-center text-slate-300 font-bold">
                    <span>ดูรายการ API ที่ไม่เกี่ยวกับรหัสผ่าน (GET Catalog)</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(sampleReadCurl(revealedToken.rawToken), "curl-read")}
                      className="text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copiedField === "curl-read" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      คัดลอก
                    </button>
                  </div>
                  <pre className="font-mono text-[9px] text-slate-400 overflow-x-auto whitespace-pre-wrap break-all">
                    {sampleReadCurl(revealedToken.rawToken)}
                  </pre>
                </div>
                <div className="bg-black/30 rounded-xl p-2.5 border border-white/10 space-y-1">
                  <div className="flex justify-between items-center text-slate-300 font-bold">
                    <span>ทดลองบันทึกใน Sandbox (ไม่กระทบข้อมูลจริง)</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(sampleSandboxCurl(revealedToken.rawToken), "curl-sbx")}
                      className="text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {copiedField === "curl-sbx" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      คัดลอก
                    </button>
                  </div>
                  <pre className="font-mono text-[9px] text-slate-400 overflow-x-auto whitespace-pre-wrap break-all">
                    {sampleSandboxCurl(revealedToken.rawToken)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* Create / Edit Form */}
          {showCreateForm && (
            <form
              onSubmit={handleCreateOrUpdate}
              className="bg-[#0b1120] border border-cyan-500/30 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <h4 className="text-xs font-extrabold text-cyan-300 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4" />
                  {editingToken ? `แก้ไข Token: ${editingToken.name}` : "สร้าง Token AI / เลขาส่วนตัวใหม่"}
                </h4>
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 uppercase mb-1">
                    ชื่อ AI / ผู้ลงข้อมูล *
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="เช่น เลขา Claude, ChatGPT"
                    className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-xs placeholder-slate-500 focus:outline-hidden focus:border-cyan-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 uppercase mb-1">
                    รายละเอียด (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="เช่น จัดการรายรับรายจ่าย & บิล"
                    className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-xs placeholder-slate-500 focus:outline-hidden focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 uppercase mb-1">
                    วันหมดอายุ (เว้นว่าง = ไม่หมดอายุ)
                  </label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-xs focus:outline-hidden focus:border-cyan-500"
                  />
                </div>
                {!editingToken && (
                  <div>
                    <label className="block text-[10px] font-bold text-amber-300 uppercase mb-1 flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      ยืนยัน PIN (เพื่อดูรหัสภายหลัง) *
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={createPin}
                      onChange={(e) => setCreatePin(e.target.value.replace(/\D/g, ""))}
                      placeholder="PIN 5-6 หลัก"
                      autoComplete="off"
                      className="w-full px-3 py-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-white text-xs font-mono placeholder-amber-200/40 focus:outline-hidden focus:border-amber-400"
                      required
                    />
                  </div>
                )}
              </div>

              {/* Expanded Permissions Matrix grouped by Module */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    กำหนดสิทธิ์การเข้าถึง ({selectedPermissions.length}/{AI_TOKEN_PERMISSIONS.length})
                    <span className="text-[10px] text-rose-300 font-normal">
                      • ไม่อนุญาตเข้าถึง ตั้งค่า / รหัสผ่าน / PIN เสมอ
                    </span>
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                    <button
                      type="button"
                      onClick={() => applyPreset("readonly")}
                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 cursor-pointer font-semibold"
                    >
                      อ่านอย่างเดียว
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("secretary")}
                      className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 cursor-pointer font-semibold"
                    >
                      เลขาส่วนตัว (แนะนำ)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("full")}
                      className="px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 cursor-pointer font-semibold"
                    >
                      เต็มสิทธิ์ทุกหมวด
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("sandbox")}
                      className="px-2 py-1 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border border-violet-500/30 cursor-pointer font-semibold"
                    >
                      เฉพาะทดสอบ
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("clear")}
                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-white/10 cursor-pointer font-semibold"
                    >
                      ล้าง
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {permissionsByModule.map(([moduleName, perms]) => (
                    <div key={moduleName} className="bg-white/[0.02] border border-white/5 rounded-2xl p-3 space-y-2">
                      <div className="text-[10px] font-extrabold text-slate-300 uppercase tracking-wider">
                        หมวด: {moduleName}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {perms.map((perm) => {
                          const checked = selectedPermissions.includes(perm.id);
                          const badgeStyle =
                            perm.group === "read"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : perm.group === "write"
                              ? "bg-cyan-500/20 text-cyan-300"
                              : perm.group === "edit"
                              ? "bg-amber-500/20 text-amber-300"
                              : perm.group === "delete"
                              ? "bg-rose-500/20 text-rose-300"
                              : "bg-violet-500/20 text-violet-300";
                          const badgeLabel =
                            perm.group === "read"
                              ? "อ่าน"
                              : perm.group === "write"
                              ? "เขียน"
                              : perm.group === "edit"
                              ? "แก้ไข"
                              : perm.group === "delete"
                              ? "ลบ"
                              : "ทดสอบ";

                          return (
                            <label
                              key={perm.id}
                              className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer select-none ${
                                checked
                                  ? "bg-cyan-500/15 border-cyan-500/40 text-white"
                                  : "bg-white/[0.02] border-white/10 text-slate-400 hover:bg-white/[0.05]"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePermission(perm.id)}
                                className="mt-0.5 accent-cyan-500 cursor-pointer"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[11px] font-bold">{perm.label}</span>
                                  <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${badgeStyle}`}>
                                    {badgeLabel}
                                  </span>
                                </div>
                                <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                                  {perm.description}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 bg-white/5 hover:bg-white/10 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Check className="w-3.5 h-3.5" />
                  {isSaving ? "กำลังบันทึก..." : editingToken ? "บันทึกการแก้ไข" : "สร้าง Token"}
                </button>
              </div>
            </form>
          )}

          {/* Token List Header */}
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400">
              รายการ Token ทั้งหมด ({tokens.length})
            </span>
            <button
              type="button"
              onClick={loadTokens}
              className="p-1.5 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 rounded-lg cursor-pointer"
              title="รีเฟรชรายการ Token"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Token List */}
          {isLoading && tokens.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">กำลังโหลดรายการ Token...</div>
          ) : tokens.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-white/10 rounded-2xl bg-white/[0.02] space-y-1.5">
              <Bot className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-xs font-bold text-slate-300">ยังไม่มี Token สำหรับ AI ภายนอก</p>
              <p className="text-[10px] text-slate-500">
                กดปุ่ม "สร้าง Token ใหม่" เพื่อเชื่อมต่อ AI เลขาส่วนตัวของคุณ
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {tokens.map((tok) => {
                const expired = isExpired(tok.expiresAt);
                const active = tok.isActive && !expired;
                return (
                  <div
                    key={tok.id}
                    className={`p-4 rounded-2xl border transition-all space-y-3 ${
                      active
                        ? "bg-white/[0.04] border-white/10 hover:border-cyan-500/30"
                        : "bg-black/25 border-white/5 opacity-75"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-white flex items-center gap-1.5">
                            <Bot className="w-4 h-4 text-cyan-400 shrink-0" />
                            {tok.name}
                          </span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                              expired
                                ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                                : tok.isActive
                                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                : "bg-slate-600/30 text-slate-400 border border-white/10"
                            }`}
                          >
                            {expired ? "หมดอายุแล้ว" : tok.isActive ? "ใช้งานอยู่" : "ปิดชั่วคราว"}
                          </span>
                          <code className="text-[10px] font-mono text-slate-400 bg-black/40 px-2 py-0.5 rounded-md border border-white/5">
                            {tok.tokenPrefix}
                          </code>
                          {tok.hasEncryptedVault && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25 font-bold flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" />
                              ดูซ้ำได้ (ใช้ PIN)
                            </span>
                          )}
                        </div>
                        {tok.description && <p className="text-[11px] text-slate-400">{tok.description}</p>}
                        <div className="flex items-center gap-3 flex-wrap text-[10px] text-slate-500 pt-0.5">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            ใช้ล่าสุด: {formatDateTimeThai(tok.lastUsedAt)}
                          </span>
                          <span className="flex items-center gap-1">
                            <Activity className="w-3 h-3" />
                            เรียกใช้: {(tok.usageCount || 0).toLocaleString()} ครั้ง
                          </span>
                          {tok.expiresAt && (
                            <span className={expired ? "text-rose-400 font-bold" : ""}>
                              หมดอายุ: {tok.expiresAt}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openRevealModal(tok)}
                          className="px-2.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all"
                          title="เปิดดูรหัส Token ด้วย PIN"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>ดู Token</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(tok)}
                          className={`p-2 rounded-xl border text-xs transition-all cursor-pointer ${
                            tok.isActive
                              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300 hover:bg-amber-500/15 hover:text-amber-300"
                              : "bg-white/5 border-white/10 text-slate-400 hover:bg-emerald-500/15 hover:text-emerald-300"
                          }`}
                          title={tok.isActive ? "ปิดใช้งานชั่วคราว" : "เปิดใช้งาน"}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditClick(tok)}
                          className="p-2 bg-white/5 hover:bg-indigo-500/20 border border-white/10 hover:border-indigo-500/30 text-slate-300 hover:text-indigo-300 rounded-xl transition-all cursor-pointer"
                          title="แก้ไขชื่อและสิทธิ์"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteToken(tok)}
                          className="p-2 bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/30 text-slate-400 hover:text-rose-300 rounded-xl transition-all cursor-pointer"
                          title="ลบและเพิกถอน Token"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/5">
                      {(tok.permissions || []).map((permId) => (
                        <span
                          key={permId}
                          className="text-[10px] px-2 py-0.5 rounded-lg font-semibold border bg-white/5 border-white/10 text-slate-300"
                        >
                          {getPermissionLabel(permId)}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AI AUDIT & MUTATION HISTORY */}
      {activeTab === "audit" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              {(
                [
                  { id: "all", label: `ทั้งหมด (${auditLogs.length})` },
                  { id: "mutations", label: `เขียน/แก้ไข/ลบ (${mutationCount})` },
                  { id: "read", label: "อ่านข้อมูล" },
                  { id: "login", label: "ลงชื่อเข้าใช้" },
                  { id: "sandbox", label: "ทดสอบ" },
                ] as { id: AuditFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAuditFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
                    auditFilter === f.id
                      ? f.id === "mutations"
                        ? "bg-amber-600 text-white border-amber-500"
                        : "bg-indigo-600 text-white border-indigo-500"
                      : "bg-white/5 text-slate-400 border-white/10 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={loadAuditLogs}
                className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 rounded-xl cursor-pointer"
                title="รีเฟรชประวัติ"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLogs ? "animate-spin" : ""}`} />
              </button>
              <button
                type="button"
                onClick={handleClearAuditLogs}
                disabled={auditLogs.length === 0}
                className="px-2.5 py-2 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40 border border-rose-500/25 text-rose-300 rounded-xl text-[11px] font-bold cursor-pointer"
              >
                ล้างประวัติ
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="ค้นหาคำสั่ง รายการ หรือชื่อ AI..."
                className="w-full pl-9 pr-3 py-2 bg-black/30 border border-white/10 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-indigo-500"
              />
            </div>
            <select
              value={auditAiFilter}
              onChange={(e) => setAuditAiFilter(e.target.value)}
              className="px-3 py-2 bg-[#0f1625] border border-white/10 rounded-xl text-xs text-white focus:outline-hidden focus:border-indigo-500"
            >
              <option value="all">AI ทุกตัว</option>
              {uniqueAuditAiNames.map((aiName) => (
                <option key={aiName} value={aiName}>
                  {aiName}
                </option>
              ))}
            </select>
          </div>

          {isLoadingLogs && auditLogs.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">กำลังโหลดประวัติการทำงานของ AI...</div>
          ) : filteredAuditLogs.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-white/10 rounded-2xl text-xs text-slate-500">
              ยังไม่มีประวัติการทำงานของ AI ในตัวกรองนี้
            </div>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {filteredAuditLogs.map((log) => {
                const badge = ACTION_BADGE_MAP[log.action] || ACTION_BADGE_MAP.read;
                const hasDiff = Boolean(log.beforeData || log.afterData);
                const isExpanded = expandedLogId === log.id;
                return (
                  <div
                    key={log.id}
                    className="p-3 rounded-2xl bg-black/25 border border-white/10 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${badge.className}`}>
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-bold text-white flex items-center gap-1">
                            <Bot className="w-3 h-3 text-cyan-400" />
                            {log.tokenName}
                          </span>
                          <code className="text-[9px] font-mono text-slate-400 bg-white/5 px-1.5 py-0.5 rounded">
                            {log.method} {log.endpoint}
                          </code>
                          {log.isSandbox && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-bold">
                              SANDBOX
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-200">{log.summary}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-500">
                        <span>{formatDateTimeThai(log.createdAt)}</span>
                        {hasDiff && (
                          <button
                            type="button"
                            onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                            className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-indigo-300 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <span>รายละเอียด</span>
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && hasDiff && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-white/10 text-[10px]">
                        {log.beforeData && (
                          <div className="bg-rose-500/5 border border-rose-500/20 rounded-xl p-2.5">
                            <div className="font-bold text-rose-300 mb-1">ข้อมูลเดิม (Before)</div>
                            <pre className="font-mono text-[9px] text-slate-300 whitespace-pre-wrap break-all overflow-x-auto max-h-48">
                              {JSON.stringify(log.beforeData, null, 2)}
                            </pre>
                          </div>
                        )}
                        {log.afterData && (
                          <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-2.5">
                            <div className="font-bold text-emerald-300 mb-1">ข้อมูลใหม่ (After)</div>
                            <pre className="font-mono text-[9px] text-slate-300 whitespace-pre-wrap break-all overflow-x-auto max-h-48">
                              {JSON.stringify(log.afterData, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SANDBOX INSPECTOR */}
      {activeTab === "sandbox" && (
        <AISandboxView currentUser={currentUser} compact />
      )}

      {/* TAB 4: API DOCS & LIVE TOKEN TESTER */}
      {activeTab === "docs" && (
        <div className="space-y-4 text-xs">
          <AIApiTester />

          <div className="bg-[#090d16] border border-white/10 rounded-2xl p-4 space-y-4">

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-slate-300">
                Base URL: <code className="text-cyan-400 font-mono select-all">{apiBaseOrigin}</code>
              </span>
              <span className="text-slate-400">
                Header: <code className="text-emerald-300">Authorization: Bearer fai_...</code>
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-[11px] text-cyan-200 leading-relaxed">
              หากเครื่องมือ AI แนบ Header ไม่ได้ สามารถส่ง Token ผ่าน{" "}
              <code className="text-emerald-300 font-mono">?token=fai_...</code> ใน URL หรือ{" "}
              <code className="text-emerald-300 font-mono">{"{\"token\":\"fai_...\"}"}</code> ใน JSON body สำหรับ{" "}
              <code className="font-mono">/api/external/*</code> ได้ (แนะนำให้ใช้ Header เป็นหลักเมื่อรองรับ)
            </div>
            <div className="overflow-x-auto border border-white/10 rounded-xl">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-white/5 text-slate-300 border-b border-white/10">
                    <th className="py-2 px-3">Method</th>
                    <th className="py-2 px-3">Endpoint</th>
                    <th className="py-2 px-3">สิทธิ์</th>
                    <th className="py-2 px-3">หน้าที่</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  <tr>
                    <td className="py-1.5 px-3 font-mono text-emerald-400 font-bold">GET</td>
                    <td className="py-1.5 px-3 font-mono">/api/external/catalog</td>
                    <td className="py-1.5 px-3 text-emerald-300 font-mono">read_api_catalog</td>
                    <td className="py-1.5 px-3">อ่านรายการ API & หมวดหมู่ทั้งหมดที่ไม่เกี่ยวกับรหัสผ่าน/ตั้งค่า</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-mono text-cyan-400 font-bold">GET/POST/PUT/DELETE</td>
                    <td className="py-1.5 px-3 font-mono">/api/external/transactions(/:id)</td>
                    <td className="py-1.5 px-3 text-cyan-300 font-mono">*_transactions</td>
                    <td className="py-1.5 px-3">อ่าน เพิ่ม แก้ไข ลบรายการ (คืนยอดหนี้อัตโนมัติเมื่อลบ)</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-mono text-cyan-400 font-bold">GET/POST/PUT/DELETE</td>
                    <td className="py-1.5 px-3 font-mono">/api/external/wallets(/:id)</td>
                    <td className="py-1.5 px-3 text-cyan-300 font-mono">read/write_wallets</td>
                    <td className="py-1.5 px-3">จัดการกระเป๋าเงินและกระปุกออมสิน</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-mono text-cyan-400 font-bold">GET/POST/PUT/DELETE</td>
                    <td className="py-1.5 px-3 font-mono">/api/external/debts(/:id/payments)</td>
                    <td className="py-1.5 px-3 text-cyan-300 font-mono">read/write/edit_debts</td>
                    <td className="py-1.5 px-3">จัดการหนี้สินและประวัติชำระคืนแยกต้น-ดอก</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-mono text-cyan-400 font-bold">GET/POST/PUT/DELETE</td>
                    <td className="py-1.5 px-3 font-mono">/api/external/goals(/:id)</td>
                    <td className="py-1.5 px-3 text-cyan-300 font-mono">read/write_goals</td>
                    <td className="py-1.5 px-3">จัดการเป้าหมายการออมประจำเดือน</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-mono text-cyan-400 font-bold">GET/POST/PUT/DELETE</td>
                    <td className="py-1.5 px-3 font-mono">/api/external/services/:type(/:id)</td>
                    <td className="py-1.5 px-3 text-cyan-300 font-mono">read/write_services</td>
                    <td className="py-1.5 px-3">จัดการบิลน้ำ/ไฟ รถ และล้างแอร์ (utility/vehicle/ac)</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-mono text-cyan-400 font-bold">GET/POST/DELETE</td>
                    <td className="py-1.5 px-3 font-mono">/api/external/salary/*</td>
                    <td className="py-1.5 px-3 text-cyan-300 font-mono">read/write_salary</td>
                    <td className="py-1.5 px-3">อ่าน/บันทึกตารางงาน OT และรายการปรับปรุงเงินเดือน</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 font-mono text-violet-400 font-bold">GET/POST/PUT/DELETE</td>
                    <td className="py-1.5 px-3 font-mono">/api/external/sandbox/*</td>
                    <td className="py-1.5 px-3 text-violet-300 font-mono">use_sandbox</td>
                    <td className="py-1.5 px-3">พื้นที่ทดสอบแยกจากข้อมูลหลัก 100% (reset ได้)</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-rose-300/80">
              หมายเหตุความปลอดภัย: AI Token ไม่สามารถเข้าถึงการตั้งค่าแอป รหัสผ่าน รหัส PIN หรือ Token ของคุณได้ทุกกรณี
            </p>
          </div>
          </div>
        </div>
      )}

      {/* PIN VERIFICATION MODAL TO RE-VIEW EXISTING TOKEN */}
      {revealModalToken && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0f172a] border border-white/15 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-white">ยืนยัน PIN เพื่อดู Token</h4>
                  <p className="text-[11px] text-slate-400">{revealModalToken.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeRevealModal}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!revealResult ? (
              <form onSubmit={handleRevealSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    กรอกรหัส PIN บัญชีของคุณ (5–6 หลัก)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={revealPin}
                    onChange={(e) => {
                      setRevealPin(e.target.value.replace(/\D/g, ""));
                      setRevealError("");
                    }}
                    placeholder="••••••"
                    autoFocus
                    className="w-full px-4 py-3 bg-black/40 border border-white/15 rounded-2xl text-white text-center text-lg font-mono tracking-[0.4em] focus:outline-hidden focus:border-amber-400"
                    required
                  />
                </div>
                {revealError && (
                  <p className="text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/25 p-2.5 rounded-xl text-center">
                    {revealError}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeRevealModal}
                    className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isRevealing}
                    className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {isRevealing ? "กำลังตรวจสอบ..." : "ยืนยันและแสดง Token"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="text-[11px] font-bold text-emerald-300 flex items-center justify-between">
                  <span>ยืนยัน PIN สำเร็จ</span>
                  <span className="text-amber-300">ซ่อนอัตโนมัติใน {revealSecondsLeft} วิ</span>
                </div>
                <div className="flex items-center gap-2 bg-black/50 border border-emerald-500/35 rounded-xl p-3">
                  <code className="text-xs font-mono text-emerald-300 break-all flex-1 select-all">
                    {revealResult}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(revealResult, "modal-reveal")}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedField === "modal-reveal" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === "modal-reveal" ? "คัดลอกแล้ว" : "คัดลอก"}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={closeRevealModal}
                  className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold cursor-pointer"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ""}
        message={pendingConfirm?.message || ""}
        confirmLabel={pendingConfirm?.confirmLabel || "ยืนยันลบ"}
        onConfirm={() => {
          const action = pendingConfirm?.onConfirm;
          setPendingConfirm(null);
          if (action) void action();
        }}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
