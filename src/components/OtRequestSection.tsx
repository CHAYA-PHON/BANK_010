import React, { useMemo, useState } from "react";
import {
  CheckSquare,
  Square,
  Send,
  CheckCircle2,
  Clock,
  AlertCircle,
  Copy,
  Check,
  Edit3,
  Trash2,
  X,
  Layers,
  Filter,
} from "lucide-react";
import { WorkShiftDefinition, DEFAULT_WORK_SHIFTS } from "./salaryRulesDefaults";

export type OtRequestStoredStatus = "approved" | "pending" | "none";

export type OtDisplayStatus =
  | "approved"
  | "pending"
  | "ready_to_submit"
  | "waiting_summary"
  | "waiting_clock"
  | "empty";

export interface OtRowLike {
  day: number;
  dateStr: string;
  status: string;
  isNightShift: boolean;
  shiftCode?: string;
  checkInTime?: string;
  checkOutTime?: string;
  ot15Hours: number;
  ot10Hours: number;
  ot30Hours: number;
  otRequestSubmitted?: boolean;
  otTransactionId?: string;
  otRequestStatus?: OtRequestStoredStatus;
  otStartDateTime?: string;
  otEndDateTime?: string;
  note?: string;
}

export interface OtBatchUpdate {
  dateStr: string;
  otRequestSubmitted: boolean;
  otTransactionId?: string;
  otRequestStatus?: OtRequestStoredStatus;
  otStartDateTime?: string;
  otEndDateTime?: string;
}

interface OtRequestSectionProps {
  selectedMonth: string;
  dailyLogs: OtRowLike[];
  workShifts: WorkShiftDefinition[];
  onApplyOtUpdates: (updates: OtBatchUpdate[], feedbackText: string) => void;
}

const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

const formatThaiShort = (dateStr: string): string => {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const d = parseInt(parts[2], 10);
  const m = parseInt(parts[1], 10) - 1;
  return `${d} ${THAI_SHORT_MONTHS[m] || parts[1]}`;
};

const pad2 = (n: number) => String(n).padStart(2, "0");

const addMinutesToDateTime = (dateStr: string, hhmm: string, addMinutes: number): string => {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  if ([y, m, d, hh, mm].some((n) => !Number.isFinite(n))) return `${dateStr} ${hhmm}`;
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  dt.setMinutes(dt.getMinutes() + Math.round(addMinutes));
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${pad2(
    dt.getHours()
  )}:${pad2(dt.getMinutes())}`;
};

const normalizeOtDateTimeInput = (val?: string): string => {
  if (!val) return "";
  return val.replace("T", " ").slice(0, 16);
};

const toDatetimeLocalValue = (val?: string): string => {
  if (!val) return "";
  const cleaned = val.trim().replace(" ", "T");
  return cleaned.length >= 16 ? cleaned.slice(0, 16) : cleaned;
};

export const getTotalOtHours = (row: OtRowLike): number => {
  const sum = (row.ot15Hours || 0) + (row.ot10Hours || 0) + (row.ot30Hours || 0);
  return Math.round(sum * 100) / 100;
};

export const deriveDefaultOtWindow = (
  row: OtRowLike,
  workShifts: WorkShiftDefinition[]
): { start: string; end: string } => {
  const shifts = workShifts.length > 0 ? workShifts : DEFAULT_WORK_SHIFTS;
  const defaultShift = shifts.find((s) => s.isDefault) || shifts[0];
  const activeShift =
    (row.shiftCode && row.shiftCode !== "OFF"
      ? shifts.find((s) => s.code === row.shiftCode)
      : undefined) ||
    (row.isNightShift ? shifts.find((s) => s.isNightShift) || defaultShift : defaultShift);

  const isHoliday =
    row.status === "off" || row.status === "public_holiday" || row.status === "shifted_holiday";

  if (isHoliday && (row.ot10Hours || 0) + (row.ot30Hours || 0) > 0) {
    const startTime = row.checkInTime || activeShift?.startTime || "08:30";
    const start = `${row.dateStr} ${startTime}`;
    if (row.checkOutTime) {
      const [inH, inM] = startTime.split(":").map(Number);
      const [outH, outM] = row.checkOutTime.split(":").map(Number);
      if ([inH, inM, outH, outM].every(Number.isFinite)) {
        let diff = outH * 60 + outM - (inH * 60 + inM);
        if (diff <= 0) diff += 1440;
        return { start, end: addMinutesToDateTime(row.dateStr, startTime, diff) };
      }
    }
    const totalMin = ((row.ot10Hours || 0) + (row.ot30Hours || 0)) * 60 + (row.ot10Hours > 0 ? 60 : 0);
    return { start, end: addMinutesToDateTime(row.dateStr, startTime, totalMin) };
  }

  const otStartTime = activeShift?.otStartTime || "18:00";
  const hours = row.ot15Hours || row.ot30Hours || row.ot10Hours || 0;
  const baseStart = `${row.dateStr} ${otStartTime}`;
  const isOvernightStart =
    activeShift?.isNightShift && parseInt(otStartTime.split(":")[0], 10) < 12;
  const startDate = isOvernightStart
    ? addMinutesToDateTime(row.dateStr, otStartTime, 1440).slice(0, 10)
    : row.dateStr;
  const start = `${startDate} ${otStartTime}`;
  const end =
    hours > 0
      ? addMinutesToDateTime(startDate, otStartTime, hours * 60)
      : row.checkOutTime
      ? `${startDate} ${row.checkOutTime}`
      : baseStart;
  return { start, end };
};

export const getOtDisplayStatus = (row: OtRowLike): OtDisplayStatus => {
  if (row.otRequestStatus === "approved") return "approved";
  if (row.otRequestStatus === "pending") return "pending";
  if (row.otRequestSubmitted) return "approved";

  const totalOt = getTotalOtHours(row);
  if (totalOt > 0) return "ready_to_submit";

  const isWork = row.status === "work" || row.status === "compensatory_work";
  if (row.checkInTime && !row.checkOutTime) return "waiting_summary";
  if (isWork && !row.checkInTime && !row.checkOutTime) return "waiting_clock";
  return "empty";
};

export const OT_STATUS_META: Record<
  OtDisplayStatus,
  {
    label: string;
    rowClass: string;
    badgeClass: string;
    textClass: string;
  }
> = {
  approved: {
    label: "อนุมัติ",
    rowClass: "bg-emerald-500/15 hover:bg-emerald-500/20",
    badgeClass: "bg-emerald-500/20 text-emerald-200 border-emerald-500/40",
    textClass: "text-emerald-300",
  },
  pending: {
    label: "รอนุมัติ",
    rowClass: "bg-amber-500/15 hover:bg-amber-500/20",
    badgeClass: "bg-amber-500/20 text-amber-200 border-amber-500/40",
    textClass: "text-amber-300",
  },
  ready_to_submit: {
    label: "รอส่งคำขอ",
    rowClass: "bg-rose-500/12 hover:bg-rose-500/18",
    badgeClass: "bg-rose-500/20 text-rose-200 border-rose-500/40",
    textClass: "text-rose-300",
  },
  waiting_summary: {
    label: "รอสรุปเวลา",
    rowClass: "bg-sky-500/10 hover:bg-sky-500/15",
    badgeClass: "bg-sky-500/20 text-sky-200 border-sky-500/35",
    textClass: "text-sky-300",
  },
  waiting_clock: {
    label: "รอลงเวลา",
    rowClass: "bg-slate-700/25 hover:bg-slate-700/35",
    badgeClass: "bg-slate-500/20 text-slate-300 border-slate-500/30",
    textClass: "text-slate-300",
  },
  empty: {
    label: "ว่าง",
    rowClass: "hover:bg-white/5",
    badgeClass: "bg-white/5 text-slate-500 border-white/10",
    textClass: "text-slate-500",
  },
};

export const summarizeOtRequests = (logs: OtRowLike[]) => {
  let approvedCount = 0;
  let pendingCount = 0;
  let readyCount = 0;
  let approvedHours = 0;
  let pendingHours = 0;
  let readyHours = 0;

  logs.forEach((row) => {
    const st = getOtDisplayStatus(row);
    const hrs = getTotalOtHours(row);
    if (st === "approved") {
      approvedCount++;
      approvedHours += hrs;
    } else if (st === "pending") {
      pendingCount++;
      pendingHours += hrs;
    } else if (st === "ready_to_submit") {
      readyCount++;
      readyHours += hrs;
    }
  });

  return {
    approvedCount,
    pendingCount,
    readyCount,
    approvedHours: Math.round(approvedHours * 100) / 100,
    pendingHours: Math.round(pendingHours * 100) / 100,
    readyHours: Math.round(readyHours * 100) / 100,
  };
};

type FilterMode = "all" | "ready_to_submit" | "pending" | "approved" | "waiting";

const OtRequestSection: React.FC<OtRequestSectionProps> = ({
  selectedMonth,
  dailyLogs,
  workShifts,
  onApplyOtUpdates,
}) => {
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);

  // Batch / single submit modal
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [modalTargetDates, setModalTargetDates] = useState<string[]>([]);
  const [modalTxId, setModalTxId] = useState("");
  const [modalStatus, setModalStatus] = useState<"pending" | "approved">("pending");
  const [modalSingleStart, setModalSingleStart] = useState("");
  const [modalSingleEnd, setModalSingleEnd] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);

  // Confirm clear modal (no window.confirm)
  const [clearTarget, setClearTarget] = useState<{ label: string; dates: string[] } | null>(null);

  const summary = useMemo(() => summarizeOtRequests(dailyLogs), [dailyLogs]);

  const filteredLogs = useMemo(() => {
    return dailyLogs.filter((row) => {
      const st = getOtDisplayStatus(row);
      if (filterMode === "all") return true;
      if (filterMode === "waiting") return st === "waiting_summary" || st === "waiting_clock";
      return st === filterMode;
    });
  }, [dailyLogs, filterMode]);

  // Grouped batches by transaction ID
  const txGroups = useMemo(() => {
    const map = new Map<
      string,
      { txId: string; dates: string[]; totalHours: number; statuses: Set<OtDisplayStatus> }
    >();
    dailyLogs.forEach((row) => {
      const txId = (row.otTransactionId || "").trim();
      if (!txId) return;
      const existing = map.get(txId) || {
        txId,
        dates: [],
        totalHours: 0,
        statuses: new Set<OtDisplayStatus>(),
      };
      existing.dates.push(row.dateStr);
      existing.totalHours = Math.round((existing.totalHours + getTotalOtHours(row)) * 100) / 100;
      existing.statuses.add(getOtDisplayStatus(row));
      map.set(txId, existing);
    });
    return Array.from(map.values()).sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
  }, [dailyLogs]);

  const toggleSelectDate = (dateStr: string) => {
    setSelectedDates((prev) =>
      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr]
    );
  };

  const selectAllReady = () => {
    const readyDates = dailyLogs
      .filter((r) => getOtDisplayStatus(r) === "ready_to_submit")
      .map((r) => r.dateStr);
    setSelectedDates(readyDates);
  };

  const clearSelection = () => setSelectedDates([]);

  const openModalForDates = (dates: string[], presetStatus?: "pending" | "approved") => {
    if (dates.length === 0) return;
    const sorted = [...dates].sort();
    setModalTargetDates(sorted);
    setModalError(null);

    const firstRow = dailyLogs.find((r) => r.dateStr === sorted[0]);
    const existingTx = sorted
      .map((d) => dailyLogs.find((r) => r.dateStr === d)?.otTransactionId || "")
      .find((t) => t.trim().length > 0);
    setModalTxId(existingTx || "");

    const existingStatus = firstRow?.otRequestStatus;
    setModalStatus(
      presetStatus ||
        (existingStatus === "approved" || existingStatus === "pending"
          ? existingStatus
          : "pending")
    );

    if (sorted.length === 1 && firstRow) {
      const def = deriveDefaultOtWindow(firstRow, workShifts);
      setModalSingleStart(toDatetimeLocalValue(firstRow.otStartDateTime || def.start));
      setModalSingleEnd(toDatetimeLocalValue(firstRow.otEndDateTime || def.end));
    } else {
      setModalSingleStart("");
      setModalSingleEnd("");
    }
    setIsSubmitModalOpen(true);
  };

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTx = modalTxId.trim();
    if (!cleanedTx) {
      setModalError("กรุณากรอกเลขที่ธุรกรรม (Transaction ID)");
      return;
    }

    const updates: OtBatchUpdate[] = modalTargetDates.map((dateStr) => {
      const row = dailyLogs.find((r) => r.dateStr === dateStr);
      const def = row ? deriveDefaultOtWindow(row, workShifts) : { start: "", end: "" };
      const startDT =
        modalTargetDates.length === 1 && modalSingleStart
          ? normalizeOtDateTimeInput(modalSingleStart)
          : row?.otStartDateTime || def.start;
      const endDT =
        modalTargetDates.length === 1 && modalSingleEnd
          ? normalizeOtDateTimeInput(modalSingleEnd)
          : row?.otEndDateTime || def.end;

      return {
        dateStr,
        otRequestSubmitted: true,
        otTransactionId: cleanedTx,
        otRequestStatus: modalStatus,
        otStartDateTime: startDT,
        otEndDateTime: endDT,
      };
    });

    const statusLabel = modalStatus === "approved" ? "อนุมัติ" : "รอนุมัติ";
    onApplyOtUpdates(
      updates,
      `บันทึกคำขอ OT จำนวน ${updates.length} วัน (${statusLabel}) เลขที่ ${cleanedTx} เรียบร้อยแล้ว`
    );
    setIsSubmitModalOpen(false);
    setSelectedDates((prev) => prev.filter((d) => !modalTargetDates.includes(d)));
  };

  const handleQuickStatusChange = (dates: string[], status: "approved" | "pending") => {
    const updates: OtBatchUpdate[] = dates.map((dateStr) => {
      const row = dailyLogs.find((r) => r.dateStr === dateStr);
      const def = row ? deriveDefaultOtWindow(row, workShifts) : { start: "", end: "" };
      return {
        dateStr,
        otRequestSubmitted: true,
        otTransactionId: row?.otTransactionId || "",
        otRequestStatus: status,
        otStartDateTime: row?.otStartDateTime || def.start,
        otEndDateTime: row?.otEndDateTime || def.end,
      };
    });
    const label = status === "approved" ? "อนุมัติ" : "รอนุมัติ";
    onApplyOtUpdates(updates, `อัปเดตสถานะ OT เป็น "${label}" จำนวน ${dates.length} รายการแล้ว`);
  };

  const handleConfirmClear = () => {
    if (!clearTarget) return;
    const updates: OtBatchUpdate[] = clearTarget.dates.map((dateStr) => ({
      dateStr,
      otRequestSubmitted: false,
      otTransactionId: undefined,
      otRequestStatus: "none",
      otStartDateTime: undefined,
      otEndDateTime: undefined,
    }));
    onApplyOtUpdates(updates, `ล้างข้อมูลยื่นขอ OT (${clearTarget.label}) เรียบร้อยแล้ว`);
    setClearTarget(null);
  };

  const handleCopyTx = async (txId: string) => {
    try {
      await navigator.clipboard.writeText(txId);
      setCopiedTxId(txId);
      setTimeout(() => setCopiedTxId((prev) => (prev === txId ? null : prev)), 1500);
    } catch {
      // Fallback ignored if clipboard blocked in iframe
    }
  };

  const generateTxHint = () => {
    const now = new Date();
    const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}${pad2(
      now.getHours()
    )}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
    setModalTxId(stamp);
  };

  return (
    <div className="bg-[#111827] border border-white/10 rounded-3xl p-6 shadow-xl space-y-5">
      {/* Header + Summary Counters (Matching user sheet) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Send className="w-5 h-5 text-emerald-400" />
            <span>ระบบยื่นขอ OT ({selectedMonth})</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            ติดตามเลขที่ธุรกรรม สถานะอนุมัติ ช่วงเวลาเริ่ม–สิ้นสุด OT และยื่นคำขอแบบกลุ่มได้
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-3 py-1.5 bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 rounded-xl font-bold whitespace-nowrap">
            อนุมัติแล้ว : {summary.approvedCount} รายการ
            {summary.approvedHours > 0 && (
              <span className="text-emerald-200/80 font-semibold ml-1.5">
                ({summary.approvedHours} ชม.)
              </span>
            )}
          </div>
          <div className="px-3 py-1.5 bg-amber-500/15 border border-amber-500/35 text-amber-300 rounded-xl font-bold whitespace-nowrap">
            รอนุมัติ : {summary.pendingCount} รายการ
            {summary.pendingHours > 0 && (
              <span className="text-amber-200/80 font-semibold ml-1.5">
                ({summary.pendingHours} ชม.)
              </span>
            )}
          </div>
          <div className="px-3 py-1.5 bg-rose-500/15 border border-rose-500/35 text-rose-300 rounded-xl font-bold whitespace-nowrap">
            รอส่งคำขอ : {summary.readyCount} รายการ
            {summary.readyHours > 0 && (
              <span className="text-rose-200/80 font-semibold ml-1.5">
                ({summary.readyHours} ชม.)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Action Toolbar: Filters + Batch Submit */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1 mr-1">
            <Filter className="w-3.5 h-3.5" />
            กรอง:
          </span>
          {(
            [
              { id: "all", label: `ทั้งหมด (${dailyLogs.length})` },
              { id: "ready_to_submit", label: `รอส่งคำขอ (${summary.readyCount})` },
              { id: "pending", label: `รอนุมัติ (${summary.pendingCount})` },
              { id: "approved", label: `อนุมัติแล้ว (${summary.approvedCount})` },
              { id: "waiting", label: "รอสรุป/รอลงเวลา" },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === tab.id
                  ? "bg-indigo-600 text-white"
                  : "bg-white/5 text-slate-400 hover:text-white hover:bg-white/10"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {summary.readyCount > 0 && (
            <button
              type="button"
              onClick={selectAllReady}
              className="px-3 py-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              เลือกวันที่รอส่งทั้งหมด ({summary.readyCount})
            </button>
          )}
          {selectedDates.length > 0 && (
            <>
              <button
                type="button"
                onClick={clearSelection}
                className="px-2.5 py-1.5 bg-white/5 hover:bg-white/10 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                ล้างที่เลือก ({selectedDates.length})
              </button>
              <button
                type="button"
                onClick={() => openModalForDates(selectedDates, "pending")}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                ยื่นขอ OT ที่เลือก ({selectedDates.length} วัน)
              </button>
            </>
          )}
        </div>
      </div>

      {/* Grouped Transactions Overview */}
      {txGroups.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-indigo-400" />
            สรุปชุดคำขอตามเลขที่ธุรกรรม ({txGroups.length} ชุด)
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {txGroups.map((g) => {
              const allApproved = g.statuses.size === 1 && g.statuses.has("approved");
              const hasPending = g.statuses.has("pending");
              return (
                <div
                  key={g.txId}
                  className={`rounded-2xl border p-3 flex flex-col gap-2 ${
                    allApproved
                      ? "bg-emerald-500/10 border-emerald-500/30"
                      : "bg-amber-500/10 border-amber-500/30"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-white truncate">
                          {g.txId}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyTx(g.txId)}
                          title="คัดลอกเลขที่ธุรกรรม"
                          className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                        >
                          {copiedTxId === g.txId ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        {g.dates.length} วัน • รวม OT <strong>{g.totalHours} ชม.</strong>
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border whitespace-nowrap ${
                        allApproved
                          ? "bg-emerald-500/20 text-emerald-200 border-emerald-500/40"
                          : "bg-amber-500/20 text-amber-200 border-amber-500/40"
                      }`}
                    >
                      {allApproved ? "อนุมัติแล้ว" : hasPending ? "รอนุมัติ" : "บางส่วน"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!allApproved && (
                      <button
                        type="button"
                        onClick={() => handleQuickStatusChange(g.dates, "approved")}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                      >
                        อนุมัติทั้งชุด
                      </button>
                    )}
                    {allApproved && (
                      <button
                        type="button"
                        onClick={() => handleQuickStatusChange(g.dates, "pending")}
                        className="px-2.5 py-1 bg-amber-600/80 hover:bg-amber-500 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                      >
                        เปลี่ยนเป็นรอนุมัติ
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openModalForDates(g.dates)}
                      className="px-2.5 py-1 bg-white/10 hover:bg-white/15 text-slate-200 rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      แก้ไขเลขที่
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setClearTarget({
                          label: `ชุดเลขที่ ${g.txId.slice(0, 12)}... (${g.dates.length} วัน)`,
                          dates: g.dates,
                        })
                      }
                      className="px-2 py-1 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      ล้างชุดนี้
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main OT Request Table (matching Columns N-R) */}
      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full text-left border-collapse min-w-[980px]">
          <thead>
            <tr className="bg-[#1e293b]/80 border-b border-white/10 text-[11px] text-slate-300 font-bold uppercase tracking-wider">
              <th className="py-2.5 px-3 w-[88px] text-center">ยื่นขอ OT</th>
              <th className="py-2.5 px-3 w-[125px]">วันที่ / OT</th>
              <th className="py-2.5 px-3 min-w-[260px]">เลขที่ธุรกรรม</th>
              <th className="py-2.5 px-3 w-[130px]">สถานะ</th>
              <th className="py-2.5 px-3 w-[155px]">เริ่ม OT</th>
              <th className="py-2.5 px-3 w-[155px]">สิ้นสุด OT</th>
              <th className="py-2.5 px-3 w-[135px] text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-xs">
            {filteredLogs.map((row) => {
              const displayStatus = getOtDisplayStatus(row);
              const meta = OT_STATUS_META[displayStatus];
              const totalOt = getTotalOtHours(row);
              const isSelected = selectedDates.includes(row.dateStr);
              const isSubmitted =
                displayStatus === "approved" || displayStatus === "pending";
              const otWindow =
                row.otStartDateTime || row.otEndDateTime
                  ? { start: row.otStartDateTime || "", end: row.otEndDateTime || "" }
                  : totalOt > 0
                  ? deriveDefaultOtWindow(row, workShifts)
                  : { start: "", end: "" };

              return (
                <tr key={row.dateStr} className={`transition-colors ${meta.rowClass}`}>
                  <td className="py-2.5 px-3 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        if (isSubmitted) {
                          openModalForDates([row.dateStr]);
                        } else {
                          toggleSelectDate(row.dateStr);
                        }
                      }}
                      title={
                        isSubmitted
                          ? "คลิกเพื่อแก้ไขรายการยื่นขอ OT"
                          : "ติ๊กเพื่อเลือกยื่นคำขอแบบกลุ่ม"
                      }
                      className="inline-flex items-center justify-center cursor-pointer"
                    >
                      {isSubmitted ? (
                        <CheckSquare
                          className={`w-5 h-5 ${
                            displayStatus === "approved"
                              ? "text-emerald-400"
                              : "text-amber-400"
                          }`}
                        />
                      ) : isSelected ? (
                        <CheckSquare className="w-5 h-5 text-indigo-400" />
                      ) : (
                        <Square
                          className={`w-5 h-5 ${
                            displayStatus === "ready_to_submit"
                              ? "text-rose-400"
                              : displayStatus === "waiting_summary"
                              ? "text-sky-400"
                              : "text-slate-500"
                          }`}
                        />
                      )}
                    </button>
                  </td>

                  <td className="py-2.5 px-3">
                    <div className="font-bold text-white whitespace-nowrap">
                      วันที่ {row.day}{" "}
                      <span className="text-[11px] font-normal text-slate-400">
                        ({formatThaiShort(row.dateStr)})
                      </span>
                    </div>
                    {totalOt > 0 ? (
                      <div className="text-[10px] font-bold text-amber-200 mt-0.5 whitespace-nowrap">
                        OT {totalOt} ชม.
                        {row.ot15Hours > 0 ? ` (1.5:${row.ot15Hours})` : ""}
                        {row.ot10Hours > 0 ? ` (1.0:${row.ot10Hours})` : ""}
                        {row.ot30Hours > 0 ? ` (3.0:${row.ot30Hours})` : ""}
                      </div>
                    ) : (
                      <div className="text-[10px] text-slate-500 mt-0.5">ไม่มี OT</div>
                    )}
                  </td>

                  <td className="py-2.5 px-3">
                    {row.otTransactionId ? (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-white break-all">
                          {row.otTransactionId}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyTx(row.otTransactionId || "")}
                          className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                          title="คัดลอกเลขที่ธุรกรรม"
                        >
                          {copiedTxId === row.otTransactionId ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-500 text-[11px]">-</span>
                    )}
                  </td>

                  <td className="py-2.5 px-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap ${meta.badgeClass}`}
                    >
                      {displayStatus === "approved" && <CheckCircle2 className="w-3 h-3" />}
                      {displayStatus === "pending" && <Clock className="w-3 h-3" />}
                      {displayStatus === "ready_to_submit" && <AlertCircle className="w-3 h-3" />}
                      {meta.label}
                    </span>
                  </td>

                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-200 whitespace-nowrap">
                    {otWindow.start ? (
                      <span className={isSubmitted ? "text-white font-semibold" : "text-slate-400"}>
                        {otWindow.start}
                        {!isSubmitted && (
                          <span className="text-[9px] text-slate-500 ml-1">(แนะนำ)</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-slate-600">-</span>
                    )}
                  </td>

                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-200 whitespace-nowrap">
                    {otWindow.end ? (
                      <span className={isSubmitted ? "text-white font-semibold" : "text-slate-400"}>
                        {otWindow.end}
                      </span>
                    ) : (
                      <span className="text-slate-600">-</span>
                    )}
                  </td>

                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {displayStatus === "pending" && (
                        <button
                          type="button"
                          onClick={() => handleQuickStatusChange([row.dateStr], "approved")}
                          className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          อนุมัติ
                        </button>
                      )}
                      {displayStatus === "ready_to_submit" && (
                        <button
                          type="button"
                          onClick={() => openModalForDates([row.dateStr], "pending")}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-[10px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          ยื่นขอ
                        </button>
                      )}
                      {(isSubmitted || totalOt > 0) && (
                        <button
                          type="button"
                          onClick={() => openModalForDates([row.dateStr])}
                          title="แก้ไขเลขที่ธุรกรรม / เวลา OT"
                          className="p-1.5 bg-white/10 hover:bg-white/20 text-slate-200 rounded-lg cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isSubmitted && (
                        <button
                          type="button"
                          onClick={() =>
                            setClearTarget({
                              label: `วันที่ ${row.day} (${formatThaiShort(row.dateStr)})`,
                              dates: [row.dateStr],
                            })
                          }
                          title="ล้างข้อมูลการยื่นขอ OT"
                          className="p-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredLogs.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500 text-xs">
                  ไม่พบรายการตามตัวกรองที่เลือก
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Submit / Edit OT Request Modal */}
      {isSubmitModalOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsSubmitModalOpen(false)}
        >
          <form
            onSubmit={handleConfirmSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#162032] border border-white/15 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-emerald-400" />
                {modalTargetDates.length > 1
                  ? `ยื่นขอ OT แบบกลุ่ม (${modalTargetDates.length} วัน)`
                  : `บันทึกคำขอ OT (${formatThaiShort(modalTargetDates[0] || "")})`}
              </h4>
              <button
                type="button"
                onClick={() => setIsSubmitModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="p-2.5 bg-rose-500/15 border border-rose-500/30 rounded-xl text-rose-200 text-xs"
              >
                {modalError}
              </div>
            )}

            <div className="bg-white/5 border border-white/10 rounded-xl p-3 text-xs text-slate-300 space-y-1">
              <div className="font-bold text-white">วันที่ที่เลือก ({modalTargetDates.length} วัน):</div>
              <div className="flex flex-wrap gap-1.5">
                {modalTargetDates.map((d) => {
                  const row = dailyLogs.find((r) => r.dateStr === d);
                  return (
                    <span
                      key={d}
                      className="px-2 py-0.5 bg-indigo-500/20 text-indigo-200 border border-indigo-500/35 rounded-md text-[10px] font-bold"
                    >
                      {formatThaiShort(d)} ({row ? getTotalOtHours(row) : 0} ชม.)
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-300">
                    เลขที่ธุรกรรม (Transaction ID)
                  </label>
                  <button
                    type="button"
                    onClick={generateTxHint}
                    className="text-[10px] text-sky-300 hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    สร้างเลขอ้างอิงอัตโนมัติ
                  </button>
                </div>
                <input
                  type="text"
                  value={modalTxId}
                  onChange={(e) => {
                    setModalTxId(e.target.value);
                    setModalError(null);
                  }}
                  placeholder="เช่น 20261214173756793808001549957009"
                  className="w-full px-3 py-2 bg-[#0f172a] border border-white/15 rounded-xl text-white font-mono text-xs focus:border-emerald-400 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">สถานะคำขอ</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setModalStatus("pending")}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      modalStatus === "pending"
                        ? "bg-amber-500/25 border-amber-400 text-amber-200"
                        : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    รอนุมัติ
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalStatus("approved")}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      modalStatus === "approved"
                        ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                        : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    อนุมัติแล้ว
                  </button>
                </div>
              </div>

              {modalTargetDates.length === 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">เริ่ม OT</label>
                    <input
                      type="datetime-local"
                      value={modalSingleStart}
                      onChange={(e) => setModalSingleStart(e.target.value)}
                      className="w-full px-2.5 py-2 bg-[#0f172a] border border-white/15 rounded-xl text-white text-xs focus:border-emerald-400 focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">สิ้นสุด OT</label>
                    <input
                      type="datetime-local"
                      value={modalSingleEnd}
                      onChange={(e) => setModalSingleEnd(e.target.value)}
                      className="w-full px-2.5 py-2 bg-[#0f172a] border border-white/15 rounded-xl text-white text-xs focus:border-emerald-400 focus:outline-hidden"
                    />
                  </div>
                </div>
              )}

              {modalTargetDates.length > 1 && (
                <p className="text-[11px] text-slate-400">
                  ระบบจะกำหนดเวลาเริ่ม–สิ้นสุด OT ของแต่ละวันให้อัตโนมัติตามกะการทำงานและชั่วโมง OT (แก้ไขรายวันภายหลังได้)
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsSubmitModalOpen(false)}
                className="px-4 py-2 bg-white/10 hover:bg-white/15 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                บันทึกคำขอ OT
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Clear Modal */}
      {clearTarget && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setClearTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#162032] border border-white/15 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-400" />
              ยืนยันการล้างข้อมูลยื่นขอ OT
            </h4>
            <p className="text-xs text-slate-300">
              ต้องการล้างเลขที่ธุรกรรมและสถานะการยื่นขอ OT สำหรับ{" "}
              <strong className="text-white">{clearTarget.label}</strong> ใช่หรือไม่?
              (ชั่วโมง OT ในตารางลงเวลายังอยู่ครบ)
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setClearTarget(null)}
                className="px-4 py-2 bg-white/10 hover:bg-white/15 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                ยืนยันล้างข้อมูล
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OtRequestSection;
