import React, { useState, useMemo } from "react";
import {
  Terminal,
  Play,
  Eye,
  EyeOff,
  Copy,
  Check,
  ShieldCheck,
  AlertTriangle,
  Trash2,
  Loader2,
  RotateCcw,
  BookOpen,
} from "lucide-react";
import { getApiUrl } from "../lib/api";

type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";
type AuthHeaderMode = "x-ai-token" | "bearer";

interface ApiPreset {
  id: string;
  group: string;
  label: string;
  method: HttpMethod;
  path: string;
  body?: string;
  safe?: boolean;
}

const TODAY_STR = () => new Date().toISOString().split("T")[0];
const THIS_MONTH = () => new Date().toISOString().slice(0, 7);

const API_PRESETS: ApiPreset[] = [
  {
    id: "me",
    group: "ระบบ & รายการ API",
    label: "เช็คตัวตนและสิทธิ์ของ Token",
    method: "GET",
    path: "/api/external/me",
    safe: true,
  },
  {
    id: "catalog",
    group: "ระบบ & รายการ API",
    label: "อ่านรายการ API ทั้งหมด (read_api_catalog)",
    method: "GET",
    path: "/api/external/catalog",
    safe: true,
  },
  {
    id: "sandbox-get",
    group: "พื้นที่ทดสอบ (Sandbox)",
    label: "ดูรายการทดสอบทั้งหมด",
    method: "GET",
    path: "/api/external/sandbox",
    safe: true,
  },
  {
    id: "sandbox-post",
    group: "พื้นที่ทดสอบ (Sandbox)",
    label: "ทดลองเพิ่มรายการ (ไม่กระทบข้อมูลหลัก)",
    method: "POST",
    path: "/api/external/sandbox/transactions",
    body: JSON.stringify(
      {
        type: "expense",
        amount: 65,
        category: "อาหารและเครื่องดื่ม",
        merchantName: "ลาเต้ (ทดสอบ)",
        date: TODAY_STR(),
        note: "ทดสอบผ่านหน้า API Tester",
      },
      null,
      2
    ),
    safe: true,
  },
  {
    id: "sandbox-put",
    group: "พื้นที่ทดสอบ (Sandbox)",
    label: "ทดลองแก้ไขรายการทดสอบ (แก้ :id)",
    method: "PUT",
    path: "/api/external/sandbox/transactions/:id",
    body: JSON.stringify(
      {
        amount: 75,
        merchantName: "ลาเต้ (แก้ไขทดสอบ)",
      },
      null,
      2
    ),
    safe: true,
  },
  {
    id: "sandbox-delete",
    group: "พื้นที่ทดสอบ (Sandbox)",
    label: "ทดลองลบรายการทดสอบ (แก้ :id)",
    method: "DELETE",
    path: "/api/external/sandbox/transactions/:id",
    safe: true,
  },
  {
    id: "sandbox-reset",
    group: "พื้นที่ทดสอบ (Sandbox)",
    label: "ล้างข้อมูลทดสอบทั้งหมด",
    method: "DELETE",
    path: "/api/external/sandbox/reset",
    safe: true,
  },
  {
    id: "summary",
    group: "ข้อมูลหลัก (อ่าน)",
    label: "สรุปรายรับ-รายจ่ายประจำเดือน",
    method: "GET",
    path: `/api/external/summary?month=${THIS_MONTH()}`,
    safe: true,
  },
  {
    id: "tx-get",
    group: "ข้อมูลหลัก (อ่าน)",
    label: "ดึงรายการธุรกรรม",
    method: "GET",
    path: `/api/external/transactions?month=${THIS_MONTH()}&limit=20`,
    safe: true,
  },
  {
    id: "wallets-get",
    group: "ข้อมูลหลัก (อ่าน)",
    label: "ดูรายชื่อกระเป๋าเงินและยอดคงเหลือ",
    method: "GET",
    path: "/api/external/wallets",
    safe: true,
  },
  {
    id: "debts-get",
    group: "ข้อมูลหลัก (อ่าน)",
    label: "ดูรายการหนี้สินคงค้าง",
    method: "GET",
    path: "/api/external/debts?status=active",
    safe: true,
  },
  {
    id: "goals-get",
    group: "ข้อมูลหลัก (อ่าน)",
    label: "ดูเป้าหมายการออมประจำเดือน",
    method: "GET",
    path: `/api/external/goals?month=${THIS_MONTH()}`,
    safe: true,
  },
  {
    id: "services-get",
    group: "ข้อมูลหลัก (อ่าน)",
    label: "ดูบิลค่าน้ำ/ไฟ รถ และล้างแอร์",
    method: "GET",
    path: "/api/external/services",
    safe: true,
  },
  {
    id: "salary-get",
    group: "ข้อมูลหลัก (อ่าน)",
    label: "ดูข้อมูลเงินเดือนและ OT",
    method: "GET",
    path: `/api/external/salary?month=${THIS_MONTH()}`,
    safe: true,
  },
  {
    id: "tx-post",
    group: "ข้อมูลหลัก (เขียน/แก้/ลบ)",
    label: "เพิ่มรายการธุรกรรมจริง",
    method: "POST",
    path: "/api/external/transactions",
    body: JSON.stringify(
      {
        type: "expense",
        amount: 65,
        category: "อาหารและเครื่องดื่ม",
        merchantName: "ลาเต้",
        date: TODAY_STR(),
        note: "",
      },
      null,
      2
    ),
    safe: false,
  },
  {
    id: "tx-put",
    group: "ข้อมูลหลัก (เขียน/แก้/ลบ)",
    label: "แก้ไขรายการธุรกรรมจริง (แก้ :txId)",
    method: "PUT",
    path: "/api/external/transactions/:txId",
    body: JSON.stringify(
      {
        amount: 70,
        note: "แก้ไขยอด",
      },
      null,
      2
    ),
    safe: false,
  },
  {
    id: "tx-delete",
    group: "ข้อมูลหลัก (เขียน/แก้/ลบ)",
    label: "ลบรายการธุรกรรมจริง (แก้ :txId)",
    method: "DELETE",
    path: "/api/external/transactions/:txId",
    safe: false,
  },
];

const API_DOCS_ROWS: Array<{
  method: string;
  sampleMethod: HttpMethod;
  path: string;
  permission: string;
  description: string;
}> = [
  { method: "GET", sampleMethod: "GET", path: "/api/external/me", permission: "ทุก Token", description: "ตรวจสอบตัวตนและสิทธิ์ของ Token" },
  { method: "GET", sampleMethod: "GET", path: "/api/external/catalog", permission: "read_api_catalog", description: "อ่านรายการ API & หมวดหมู่ทั้งหมด (ไม่รวมรหัสผ่าน/PIN/ตั้งค่า)" },
  { method: "GET", sampleMethod: "GET", path: "/api/external/summary?month=YYYY-MM", permission: "read_summary", description: "สรุปรายรับ รายจ่าย คงเหลือ และสัดส่วนหมวดหมู่" },
  { method: "GET/POST/PUT/DELETE", sampleMethod: "GET", path: "/api/external/transactions", permission: "*_transactions", description: "อ่าน เพิ่ม แก้ไข ลบรายการ (PUT/DELETE ต่อท้าย /:txId)" },
  { method: "GET/POST/PUT/DELETE", sampleMethod: "GET", path: "/api/external/wallets", permission: "read/write_wallets", description: "ดู/สร้าง/แก้/ลบกระเป๋าเงินและกระปุกออมสิน" },
  { method: "GET/POST/PUT/DELETE", sampleMethod: "GET", path: "/api/external/debts", permission: "read/write/edit_debts", description: "ดู/สร้าง/แก้/ลบหนี้สินและประวัติชำระคืน (/:debtId/payments)" },
  { method: "GET/POST/PUT/DELETE", sampleMethod: "GET", path: "/api/external/goals", permission: "read/write_goals", description: "ดู/ตั้ง/แก้ไข/ลบเป้าหมายการออมประจำเดือน" },
  { method: "GET/POST/PUT/DELETE", sampleMethod: "GET", path: "/api/external/services", permission: "read/write_services", description: "บิลน้ำ/ไฟ รถ และล้างแอร์ (/:serviceType เช่น utility | vehicle | ac)" },
  { method: "GET/POST/DELETE", sampleMethod: "GET", path: "/api/external/salary", permission: "read/write_salary", description: "ดู/บันทึก OT รายวัน (/daily-logs) และรายการปรับปรุง (/adjustments)" },
  { method: "GET/POST/PUT/DELETE", sampleMethod: "GET", path: "/api/external/sandbox", permission: "use_sandbox", description: "พื้นที่ทดสอบแยกจากข้อมูลหลัก 100% (/transactions, /reset)" },
];

interface ApiResponseState {
  ok: boolean;
  status: number;
  statusText: string;
  durationMs: number;
  bodyText: string;
  endpointUsed: string;
  methodUsed: HttpMethod;
  headerUsed: string;
}

export default function AIApiTester() {
  const [tokenInput, setTokenInput] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [headerMode, setHeaderMode] = useState<AuthHeaderMode>("x-ai-token");
  const [selectedPresetId, setSelectedPresetId] = useState<string>("me");
  const [method, setMethod] = useState<HttpMethod>("GET");
  const [path, setPath] = useState("/api/external/me");
  const [bodyText, setBodyText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [response, setResponse] = useState<ApiResponseState | null>(null);
  const [copiedResponse, setCopiedResponse] = useState(false);
  const [copiedDocs, setCopiedDocs] = useState(false);

  const apiBaseOrigin =
    typeof window !== "undefined" ? window.location.origin : "";

  const handleCopyApiDocs = async () => {
    const markdown = [
      `# External AI API Reference`,
      `Base URL: ${apiBaseOrigin}`,
      `Auth Header: X-AI-Token: fai_... หรือ Authorization: Bearer fai_...`,
      `Fallback (เมื่อแนบ Header ไม่ได้): JSON body { "token": "fai_..." } หรือ ?token=fai_...`,
      ``,
      `| Method | Endpoint | Permission | Description |`,
      `| --- | --- | --- | --- |`,
      ...API_DOCS_ROWS.map((r) => `| ${r.method} | ${r.path} | ${r.permission} | ${r.description} |`),
      ``,
      `หมายเหตุ: Token ไม่สามารถเข้าถึงการตั้งค่าแอป รหัสผ่าน PIN หรือหน้าจัดการ Token ได้`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedDocs(true);
      setTimeout(() => setCopiedDocs(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  const groupedPresets = useMemo(() => {
    const groups: Record<string, ApiPreset[]> = {};
    for (const p of API_PRESETS) {
      if (!groups[p.group]) groups[p.group] = [];
      groups[p.group].push(p);
    }
    return Object.entries(groups);
  }, []);

  const isMutationOnMainData = useMemo(() => {
    const trimmedPath = path.trim();
    const isSandbox = trimmedPath.startsWith("/api/external/sandbox");
    return method !== "GET" && !isSandbox;
  }, [method, path]);

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = API_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setMethod(preset.method);
    setPath(preset.path);
    setBodyText(preset.body || "");
    setValidationError("");
  };

  const handleClearToken = () => {
    setTokenInput("");
    setShowToken(false);
    setValidationError("");
  };

  const validateAndNormalizePath = (raw: string): { ok: true; value: string } | { ok: false; error: string } => {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("/api/external/")) {
      return {
        ok: false,
        error: "หน้าทดสอบนี้อนุญาตเฉพาะ path ที่ขึ้นต้นด้วย /api/external/ เท่านั้น",
      };
    }
    if (trimmed.includes("://") || trimmed.includes("..")) {
      return {
        ok: false,
        error: "รูปแบบ path ไม่ถูกต้อง",
      };
    }
    if (/[?&]token=/i.test(trimmed)) {
      return {
        ok: false,
        error: "ไม่ต้องใส่ ?token= ใน URL — ระบบจะส่งผ่าน HTTP Header ให้โดยอัตโนมัติ",
      };
    }
    if (trimmed.includes("/:id") || trimmed.includes("/:txId")) {
      return {
        ok: false,
        error: "กรุณาแทนที่ :id หรือ :txId ด้วยรหัสรายการจริงก่อนกดส่ง",
      };
    }
    return { ok: true, value: trimmed };
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setValidationError("");
    setResponse(null);

    const token = tokenInput.trim();
    if (!token) {
      setValidationError("กรุณากรอก Token (เช่น fai_...) ในช่องด้านบนก่อนส่งคำขอ");
      return;
    }

    const pathCheck = validateAndNormalizePath(path);
    if (pathCheck.ok === false) {
      setValidationError(pathCheck.error);
      return;
    }

    let parsedBody: string | undefined;
    if (method === "POST" || method === "PUT") {
      const trimmedBody = bodyText.trim();
      if (trimmedBody) {
        try {
          const obj = JSON.parse(trimmedBody);
          parsedBody = JSON.stringify(obj);
        } catch (err: any) {
          setValidationError(`JSON Body ไม่ถูกต้อง: ${err?.message || "กรุณาตรวจสอบเครื่องหมายปีกกาและเครื่องหมายคำพูด"}`);
          return;
        }
      } else {
        parsedBody = "{}";
      }
    }

    const headerName = headerMode === "x-ai-token" ? "X-AI-Token" : "Authorization";
    const headers: Record<string, string> =
      headerMode === "x-ai-token"
        ? { "X-AI-Token": token }
        : { Authorization: `Bearer ${token}` };

    if (parsedBody !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    setIsSending(true);
    const start = performance.now();
    try {
      const host = typeof window !== "undefined" ? window.location.hostname : "";
      const isHostedWithBackend =
        host === "localhost" ||
        host === "127.0.0.1" ||
        host.endsWith(".run.app") ||
        host.endsWith(".vercel.app");
      const targetUrl = isHostedWithBackend ? pathCheck.value : getApiUrl(pathCheck.value);
      const res = await fetch(targetUrl, {
        method,
        headers,
        body: parsedBody,
      });
      const durationMs = Math.round(performance.now() - start);
      const rawText = await res.text();
      let formatted = rawText;
      try {
        formatted = JSON.stringify(JSON.parse(rawText), null, 2);
      } catch {
        // Keep raw text if not JSON
      }

      setResponse({
        ok: res.ok,
        status: res.status,
        statusText: res.statusText || (res.ok ? "OK" : "Error"),
        durationMs,
        bodyText: formatted,
        endpointUsed: pathCheck.value,
        methodUsed: method,
        headerUsed: headerName,
      });
    } catch (err: any) {
      const durationMs = Math.round(performance.now() - start);
      setResponse({
        ok: false,
        status: 0,
        statusText: "Network Error",
        durationMs,
        bodyText: err?.message || "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ API ได้",
        endpointUsed: pathCheck.value,
        methodUsed: method,
        headerUsed: headerName,
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyResponse = async () => {
    if (!response) return;
    try {
      await navigator.clipboard.writeText(response.bodyText);
      setCopiedResponse(true);
      setTimeout(() => setCopiedResponse(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const methodBadgeColor = (m: HttpMethod) => {
    if (m === "GET") return "text-emerald-400";
    if (m === "POST") return "text-cyan-400";
    if (m === "PUT") return "text-amber-400";
    return "text-rose-400";
  };

  return (
    <div id="ai-api-tester" className="bg-[#090d16] border border-white/10 rounded-3xl p-4 sm:p-5 space-y-4 text-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 shrink-0">
            <Terminal className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2 flex-wrap">
              <span>ทดสอบ API ในเบราว์เซอร์ (Browser API Tester)</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                ส่งผ่าน Header เท่านั้น
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              ใส่ Token ในช่องด้านล่างเพื่อยิงทดสอบ <code className="font-mono text-cyan-300">/api/external/*</code> จากเบราว์เซอร์โดยตรง — ไม่นำ Token ไปต่อท้าย URL และไม่บันทึกลงเครื่อง
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSend} className="space-y-3">
        {/* Token + Header Mode */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2 space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">
              AI Access Token (เก็บไว้ในหน่วยความจำหน้านี้เท่านั้น)
            </label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <input
                  type={showToken ? "text" : "password"}
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="วาง Token เช่น fai_..."
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full pl-3 pr-9 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white text-xs font-mono placeholder-slate-500 focus:outline-hidden focus:border-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white cursor-pointer"
                  title={showToken ? "ซ่อน Token" : "แสดง Token"}
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {tokenInput && (
                <button
                  type="button"
                  onClick={handleClearToken}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/30 text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                  title="ล้าง Token จากหน้านี้"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">
              รูปแบบ Header
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setHeaderMode("x-ai-token")}
                className={`py-2.5 px-2 rounded-xl border text-[11px] font-mono font-bold transition-all cursor-pointer ${
                  headerMode === "x-ai-token"
                    ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-300"
                    : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                }`}
              >
                X-AI-Token
              </button>
              <button
                type="button"
                onClick={() => setHeaderMode("bearer")}
                className={`py-2.5 px-2 rounded-xl border text-[11px] font-mono font-bold transition-all cursor-pointer ${
                  headerMode === "bearer"
                    ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                    : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                }`}
              >
                Bearer
              </button>
            </div>
          </div>
        </div>

        {/* Preset Selector */}
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-300 block">
            เลือก Endpoint สำเร็จรูป
          </label>
          <select
            value={selectedPresetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            className="w-full px-3 py-2.5 bg-[#121927] border border-white/10 rounded-xl text-white text-xs focus:outline-hidden focus:border-cyan-500 cursor-pointer"
          >
            {groupedPresets.map(([groupName, presets]) => (
              <optgroup key={groupName} label={groupName}>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.method}] {p.label} — {p.path}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {/* Method + Path + Send */}
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as HttpMethod)}
            className={`px-3 py-2.5 bg-[#121927] border border-white/10 rounded-xl font-mono font-bold text-xs focus:outline-hidden focus:border-cyan-500 cursor-pointer shrink-0 ${methodBadgeColor(
              method
            )}`}
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
            <option value="DELETE">DELETE</option>
          </select>
          <input
            type="text"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="/api/external/me"
            spellCheck={false}
            className="flex-1 px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white text-xs font-mono placeholder-slate-500 focus:outline-hidden focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={isSending}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-lg shadow-emerald-600/20"
          >
            {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{isSending ? "กำลังส่ง..." : "ส่งคำขอ"}</span>
          </button>
        </div>

        {/* Main data warning for non-sandbox mutations */}
        {isMutationOnMainData && (
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px]">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
            <span>
              คำขอนี้จะ <strong>แก้ไข/เพิ่ม/ลบข้อมูลหลักจริง</strong> หากต้องการทดสอบเฉยๆ แนะนำให้เลือก Endpoint ในกลุ่ม <strong>พื้นที่ทดสอบ (Sandbox)</strong>
            </span>
          </div>
        )}

        {/* JSON Body for POST / PUT */}
        {(method === "POST" || method === "PUT") && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-300">
                JSON Request Body
              </label>
              <button
                type="button"
                onClick={() => {
                  try {
                    setBodyText(JSON.stringify(JSON.parse(bodyText), null, 2));
                    setValidationError("");
                  } catch {
                    setValidationError("ไม่สามารถจัดรูปแบบได้ เพราะ JSON ยังไม่สมบูรณ์");
                  }
                }}
                className="text-[10px] text-cyan-400 hover:text-cyan-300 font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                จัดรูปแบบ JSON
              </button>
            </div>
            <textarea
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              rows={7}
              spellCheck={false}
              placeholder='{"type":"expense","amount":65,"category":"อาหารและเครื่องดื่ม","merchantName":"ลาเต้"}'
              className="w-full p-3 bg-white/5 border border-white/10 rounded-xl text-emerald-200 text-[11px] font-mono leading-relaxed focus:outline-hidden focus:border-cyan-500"
            />
          </div>
        )}

        {validationError && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[11px] font-semibold">
            {validationError}
          </div>
        )}
      </form>

      {/* Response Panel */}
      {response && (
        <div className="space-y-2 pt-3 border-t border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2.5 py-1 rounded-lg font-mono font-extrabold text-[11px] border ${
                  response.ok
                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                    : "bg-rose-500/15 border-rose-500/35 text-rose-300"
                }`}
              >
                HTTP {response.status} {response.statusText}
              </span>
              <span className="text-[11px] text-slate-400 font-mono">
                {response.durationMs} ms
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                {response.methodUsed} {response.endpointUsed} • Header: {response.headerUsed}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyResponse}
              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
            >
              {copiedResponse ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedResponse ? "คัดลอกแล้ว" : "คัดลอกผลลัพธ์"}</span>
            </button>
          </div>

          <pre className="p-3 bg-black/50 border border-white/10 rounded-xl text-[11px] font-mono text-slate-200 overflow-x-auto max-h-96 overflow-y-auto leading-relaxed">
            {response.bodyText}
          </pre>
        </div>
      )}

      {/* Read-only API Reference Table (visible to both Token sessions and Owner) */}
      <div className="space-y-2.5 pt-4 border-t border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-cyan-400" />
            <h4 className="text-xs font-extrabold text-white">
              เอกสาร API ที่เปิดให้ AI ใช้งาน (/api/external/*)
            </h4>
          </div>
          <button
            type="button"
            onClick={handleCopyApiDocs}
            className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
          >
            {copiedDocs ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedDocs ? "คัดลอกเอกสารแล้ว" : "คัดลอกเอกสาร API (Markdown)"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-300">
            Base URL: <code className="text-cyan-400 font-mono select-all">{apiBaseOrigin}</code>
          </span>
          <span className="text-slate-400">
            Header: <code className="text-emerald-300 font-mono">X-AI-Token</code> หรือ{" "}
            <code className="text-emerald-300 font-mono">Authorization: Bearer fai_...</code>
          </span>
        </div>

        <div className="overflow-x-auto border border-white/10 rounded-xl">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-white/5 text-slate-300 border-b border-white/10">
                <th className="py-2 px-3">Method</th>
                <th className="py-2 px-3">Endpoint</th>
                <th className="py-2 px-3">สิทธิ์ที่ต้องมี</th>
                <th className="py-2 px-3">หน้าที่</th>
                <th className="py-2 px-3 text-right">ทดลอง</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-300">
              {API_DOCS_ROWS.map((row) => (
                <tr key={row.path} className="hover:bg-white/[0.03]">
                  <td className="py-1.5 px-3 font-mono text-cyan-400 font-bold whitespace-nowrap">
                    {row.method}
                  </td>
                  <td className="py-1.5 px-3 font-mono text-white whitespace-nowrap">{row.path}</td>
                  <td className="py-1.5 px-3 font-mono text-emerald-300 whitespace-nowrap">{row.permission}</td>
                  <td className="py-1.5 px-3 text-slate-300">{row.description}</td>
                  <td className="py-1.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setMethod(row.sampleMethod);
                        setPath(row.path);
                        setValidationError("");
                        if (row.sampleMethod === "GET" || row.sampleMethod === "DELETE") {
                          setBodyText("");
                        }
                      }}
                      className="px-2 py-0.5 rounded-md bg-white/5 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/30 text-[10px] font-bold text-slate-300 hover:text-emerald-300 cursor-pointer"
                    >
                      ใช้ค่านี้
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-[10px] text-slate-400 leading-relaxed">
          หมายเหตุ: AI Token ไม่สามารถเข้าถึงการตั้งค่าแอป รหัสผ่าน PIN หรือหน้าจัดการ Token ได้ทุกกรณี •
          หากเครื่องมือแนบ Header ไม่ได้ รองรับ{" "}
          <code className="font-mono text-emerald-300">{"{\"token\":\"fai_...\"}"}</code> ใน JSON body หรือ{" "}
          <code className="font-mono text-emerald-300">?token=fai_...</code> บน <code className="font-mono">/api/external/*</code>
        </p>
      </div>
    </div>
  );
}
