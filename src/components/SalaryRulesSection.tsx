import React, { useState } from "react";
import {
  Clock,
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  X,
  Coffee,
  ShieldCheck,
  CalendarClock,
  Star,
  RotateCcw,
  AlertCircle,
  BookOpen,
  Sparkles,
  Check,
} from "lucide-react";
import {
  WorkShiftDefinition,
  ShiftBreak,
  LeaveQuotaItem,
  LeaveQuotaLinkStatus,
  LeaveRequestItem,
  PermanentRuleItem,
  PermanentRuleCategory,
  DEFAULT_WORK_SHIFTS,
  DEFAULT_LEAVE_QUOTAS,
  DEFAULT_PERMANENT_RULES,
  RULE_CATEGORY_META,
  LEAVE_LINK_LABELS,
  formatThaiDateWithYear,
} from "./salaryRulesDefaults";

interface SalaryRulesSectionProps {
  workShifts: WorkShiftDefinition[];
  leaveQuotas: LeaveQuotaItem[];
  leaveRequests: LeaveRequestItem[];
  permanentRules: PermanentRuleItem[];
  mealAllowanceDaily: number;
  travelAllowanceDaily: number;
  otMealAllowanceDaily: number;
  monthLeaveDaysByStatus: {
    shifted_holiday: number;
    vacation_leave: number;
    personal_leave: number;
    sick_leave: number;
  };
  onSaveShifts: (next: WorkShiftDefinition[]) => void;
  onSaveLeaveQuotas: (next: LeaveQuotaItem[]) => void;
  onSavePermanentRules: (next: PermanentRuleItem[]) => void;
  onApplyStandardAllowances: () => void;
  onOpenLeaveRequest: () => void;
  onCancelLeaveRequest: (req: LeaveRequestItem) => void;
}

type ConfirmState = {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
};

export default function SalaryRulesSection({
  workShifts,
  leaveQuotas,
  leaveRequests,
  permanentRules,
  mealAllowanceDaily,
  travelAllowanceDaily,
  otMealAllowanceDaily,
  monthLeaveDaysByStatus,
  onSaveShifts,
  onSaveLeaveQuotas,
  onSavePermanentRules,
  onApplyStandardAllowances,
  onOpenLeaveRequest,
  onCancelLeaveRequest,
}: SalaryRulesSectionProps) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmState | null>(null);

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // --- Shift modal state ---
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [shiftForm, setShiftForm] = useState<WorkShiftDefinition>({
    id: "",
    code: "",
    name: "",
    startTime: "08:30",
    endTime: "17:30",
    otStartTime: "18:00",
    breaks: [{ id: "b_init", start: "12:00", end: "13:00", label: "พักเที่ยง" }],
    isNightShift: false,
    isDefault: false,
    note: "",
  });
  const [shiftError, setShiftError] = useState<string | null>(null);

  const openAddShift = () => {
    setEditingShiftId(null);
    setShiftError(null);
    setShiftForm({
      id: `shift_${Date.now()}`,
      code: "",
      name: "",
      startTime: "08:30",
      endTime: "17:30",
      otStartTime: "18:00",
      breaks: [
        { id: `b_${Date.now()}_1`, start: "12:00", end: "13:00", label: "พักเที่ยง" },
        { id: `b_${Date.now()}_2`, start: "17:30", end: "18:00", label: "พักก่อน OT" },
      ],
      isNightShift: false,
      isDefault: false,
      note: "",
    });
    setShiftModalOpen(true);
  };

  const openEditShift = (shift: WorkShiftDefinition) => {
    setEditingShiftId(shift.id);
    setShiftError(null);
    setShiftForm({
      ...shift,
      breaks: (shift.breaks || []).map((b) => ({ ...b })),
    });
    setShiftModalOpen(true);
  };

  const handleSaveShiftForm = (e: React.FormEvent) => {
    e.preventDefault();
    const code = shiftForm.code.trim().toUpperCase();
    const name = shiftForm.name.trim() || `กะ ${code}`;
    if (!code) {
      setShiftError("กรุณาระบุรหัสกะ (เช่น D1, D2, N1)");
      return;
    }
    if (!shiftForm.startTime || !shiftForm.endTime || !shiftForm.otStartTime) {
      setShiftError("กรุณาระบุเวลาเข้างาน เลิกงาน และเวลาเริ่มนับ OT ให้ครบ");
      return;
    }
    const cleanBreaks: ShiftBreak[] = shiftForm.breaks
      .filter((b) => b.start && b.end)
      .map((b, i) => ({
        id: b.id || `b_${Date.now()}_${i}`,
        start: b.start,
        end: b.end,
        label: b.label?.trim() || undefined,
      }));

    const item: WorkShiftDefinition = {
      ...shiftForm,
      code,
      name,
      breaks: cleanBreaks,
      note: shiftForm.note?.trim() || undefined,
    };

    let next: WorkShiftDefinition[];
    if (editingShiftId) {
      next = workShifts.map((s) => (s.id === editingShiftId ? item : s));
    } else {
      if (workShifts.some((s) => s.code.toUpperCase() === code)) {
        setShiftError(`มีรหัสกะ ${code} อยู่แล้ว`);
        return;
      }
      next = [...workShifts, item];
    }

    if (item.isDefault) {
      next = next.map((s) => ({ ...s, isDefault: s.id === item.id }));
    }
    onSaveShifts(next);
    setShiftModalOpen(false);
    flash(editingShiftId ? `แก้ไขกะ ${code} เรียบร้อยแล้ว` : `เพิ่มกะ ${code} เรียบร้อยแล้ว`);
  };

  const handleSetDefaultShift = (id: string, code: string) => {
    const next = workShifts.map((s) => ({ ...s, isDefault: s.id === id }));
    onSaveShifts(next);
    flash(`ตั้งกะ ${code} เป็นกะทำงานปกติแล้ว`);
  };

  const handleDeleteShift = (shift: WorkShiftDefinition) => {
    setConfirmModal({
      title: `ลบกะ ${shift.code}?`,
      description: `ต้องการลบ "${shift.name}" (${shift.startTime}–${shift.endTime}) ออกจากรายการหรือไม่?`,
      confirmLabel: "ลบกะนี้",
      onConfirm: () => {
        const next = workShifts.filter((s) => s.id !== shift.id);
        onSaveShifts(next);
        setConfirmModal(null);
        flash(`ลบกะ ${shift.code} แล้ว`);
      },
    });
  };

  // --- Leave Quota modal state ---
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [editingLeaveId, setEditingLeaveId] = useState<string | null>(null);
  const [leaveForm, setLeaveForm] = useState<LeaveQuotaItem>({
    id: "",
    name: "",
    linkedStatus: "none",
    asOfDate: "2026-12-20",
    validFrom: "2026-11-01",
    validTo: "2027-11-30",
    initialHours: 0,
    usedHours: 0,
    note: "",
  });
  const [leaveError, setLeaveError] = useState<string | null>(null);

  const openAddLeave = () => {
    setEditingLeaveId(null);
    setLeaveError(null);
    setLeaveForm({
      id: `lq_${Date.now()}`,
      name: "",
      linkedStatus: "none",
      asOfDate: "2026-12-20",
      validFrom: "2026-11-01",
      validTo: "2027-11-30",
      initialHours: 0,
      usedHours: 0,
      note: "",
    });
    setLeaveModalOpen(true);
  };

  const openEditLeave = (item: LeaveQuotaItem) => {
    setEditingLeaveId(item.id);
    setLeaveError(null);
    setLeaveForm({ ...item });
    setLeaveModalOpen(true);
  };

  const handleSaveLeaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const name = leaveForm.name.trim();
    if (!name) {
      setLeaveError("กรุณาระบุชื่อประเภทวันลา");
      return;
    }
    const cleanItem: LeaveQuotaItem = {
      ...leaveForm,
      name,
      initialHours: Math.max(0, Number(leaveForm.initialHours) || 0),
      usedHours: Math.max(0, Number(leaveForm.usedHours) || 0),
      note: leaveForm.note?.trim() || undefined,
    };

    const next = editingLeaveId
      ? leaveQuotas.map((q) => (q.id === editingLeaveId ? cleanItem : q))
      : [...leaveQuotas, cleanItem];

    onSaveLeaveQuotas(next);
    setLeaveModalOpen(false);
    flash(editingLeaveId ? `อัปเดตสิทธิ์ "${name}" เรียบร้อยแล้ว` : `เพิ่มสิทธิ์ "${name}" เรียบร้อยแล้ว`);
  };

  const handleDeleteLeave = (item: LeaveQuotaItem) => {
    setConfirmModal({
      title: "ลบสิทธิ์วันลานี้?",
      description: `ต้องการลบ "${item.name}" ออกจากตารางสิทธิ์วันลาคงเหลือหรือไม่?`,
      confirmLabel: "ลบรายการ",
      onConfirm: () => {
        onSaveLeaveQuotas(leaveQuotas.filter((q) => q.id !== item.id));
        setConfirmModal(null);
        flash(`ลบสิทธิ์ "${item.name}" แล้ว`);
      },
    });
  };

  // --- Permanent Rule modal state ---
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleForm, setRuleForm] = useState<PermanentRuleItem>({
    id: "",
    title: "",
    category: "other",
    active: true,
    note: "",
  });
  const [ruleError, setRuleError] = useState<string | null>(null);

  const openAddRule = () => {
    setEditingRuleId(null);
    setRuleError(null);
    setRuleForm({
      id: `rule_${Date.now()}`,
      title: "",
      category: "other",
      active: true,
      note: "",
    });
    setRuleModalOpen(true);
  };

  const openEditRule = (rule: PermanentRuleItem) => {
    setEditingRuleId(rule.id);
    setRuleError(null);
    setRuleForm({ ...rule });
    setRuleModalOpen(true);
  };

  const handleSaveRuleForm = (e: React.FormEvent) => {
    e.preventDefault();
    const title = ruleForm.title.trim();
    if (!title) {
      setRuleError("กรุณาระบุรายละเอียดกฎถาวร");
      return;
    }
    const cleanRule: PermanentRuleItem = {
      ...ruleForm,
      title,
      note: ruleForm.note?.trim() || undefined,
    };
    const next = editingRuleId
      ? permanentRules.map((r) => (r.id === editingRuleId ? cleanRule : r))
      : [...permanentRules, cleanRule];
    onSavePermanentRules(next);
    setRuleModalOpen(false);
    flash(editingRuleId ? "แก้ไขกฎถาวรเรียบร้อยแล้ว" : "เพิ่มกฎถาวรเรียบร้อยแล้ว");
  };

  const handleToggleRule = (id: string) => {
    onSavePermanentRules(
      permanentRules.map((r) => (r.id === id ? { ...r, active: !r.active } : r))
    );
  };

  const handleDeleteRule = (rule: PermanentRuleItem) => {
    setConfirmModal({
      title: "ลบกฎถาวรนี้?",
      description: `ต้องการลบกฎ "${rule.title}" หรือไม่?`,
      confirmLabel: "ลบกฎ",
      onConfirm: () => {
        onSavePermanentRules(permanentRules.filter((r) => r.id !== rule.id));
        setConfirmModal(null);
        flash("ลบกฎถาวรแล้ว");
      },
    });
  };

  const allowancesDifferFromRule =
    mealAllowanceDaily !== 50 || travelAllowanceDaily !== 50 || otMealAllowanceDaily !== 35;

  const getMonthLoggedHours = (linked: LeaveQuotaLinkStatus): number => {
    if (linked === "none") return 0;
    return (monthLeaveDaysByStatus[linked] || 0) * 8;
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className="p-3 bg-emerald-500/15 border border-emerald-500/30 rounded-2xl text-emerald-200 text-xs font-semibold flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-300/70 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SECTION 1: กะการทำงาน & เวลาเบรค */}
      <div className="bg-[#111827] border border-white/10 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-sky-400" />
              <span>กะการทำงาน & เวลาเบรค</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              ใช้เลือกกะในตารางลงเวลาและช่วยคำนวณเวลา OT อัตโนมัติหลังเวลาเลิกงาน/เบรค (เพิ่ม ลบ แก้ไขได้ตลอด)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setConfirmModal({
                  title: "รีเซ็ตกะการทำงานเป็นค่าเริ่มต้น?",
                  description: "จะคืนค่า D1, D2, N1, N2, N3 และเวลาพักเบรคมาตรฐาน",
                  confirmLabel: "รีเซ็ตค่าเริ่มต้น",
                  onConfirm: () => {
                    onSaveShifts(DEFAULT_WORK_SHIFTS);
                    setConfirmModal(null);
                    flash("รีเซ็ตกะการทำงานเป็นค่าเริ่มต้นแล้ว");
                  },
                })
              }
              className="px-3 py-2 bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>ค่าเริ่มต้น</span>
            </button>
            <button
              type="button"
              onClick={openAddShift}
              className="px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มกะการทำงาน</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {workShifts.map((shift) => (
            <div
              key={shift.id}
              className={`rounded-2xl p-4 border space-y-3 transition-all ${
                shift.isDefault
                  ? "bg-emerald-500/10 border-emerald-500/40"
                  : shift.isNightShift
                    ? "bg-purple-500/5 border-purple-500/25"
                    : "bg-white/5 border-white/10"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 bg-black/40 border border-white/15 rounded-lg text-sm font-black text-white">
                      {shift.code}
                    </span>
                    <span className="text-xs font-bold text-slate-200">{shift.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${
                        shift.isNightShift
                          ? "bg-purple-500/20 text-purple-300 border-purple-500/30"
                          : "bg-sky-500/15 text-sky-300 border-sky-500/30"
                      }`}
                    >
                      {shift.isNightShift ? "🌙 กะดึก" : "☀️ กะกลางวัน"}
                    </span>
                    {shift.isDefault && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded border font-bold bg-emerald-500/20 text-emerald-300 border-emerald-500/40 flex items-center gap-1">
                        <Star className="w-2.5 h-2.5" /> กะปกติ
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditShift(shift)}
                    title="แก้ไขกะนี้"
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteShift(shift)}
                    title="ลบกะนี้"
                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] bg-black/25 rounded-xl p-2.5 border border-white/5">
                <div>
                  <span className="text-slate-400 block text-[10px]">เข้างาน</span>
                  <strong className="text-emerald-300">{shift.startTime}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">เลิกงาน</span>
                  <strong className="text-amber-300">{shift.endTime}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">OT หลัง</span>
                  <strong className="text-sky-300">{shift.otStartTime}</strong>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                  <Coffee className="w-3 h-3 text-amber-400" />
                  เวลาพักเบรค
                </span>
                {shift.breaks && shift.breaks.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {shift.breaks.map((b) => (
                      <span
                        key={b.id}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-slate-200 whitespace-nowrap"
                      >
                        {b.start}–{b.end}
                        {b.label ? ` (${b.label})` : ""}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-[10px] text-slate-500 italic">ยังไม่ได้กำหนดเวลาเบรค</span>
                )}
              </div>

              {!shift.isDefault && (
                <button
                  type="button"
                  onClick={() => handleSetDefaultShift(shift.id, shift.code)}
                  className="w-full py-1.5 text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 rounded-xl cursor-pointer transition-colors"
                >
                  ตั้งเป็นกะทำงานปกติ
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 2: สิทธิ์วันลาคงเหลือ (ตามระบบ HR บริษัท) */}
      <div className="bg-[#111827] border border-white/10 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-purple-400" />
              <span>สิทธิ์วันลาคงเหลือ (ตามระบบ HR บริษัท)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              ติดตามโควตาชั่วโมงวันลาเริ่มต้น ใช้ไป และคงเหลือ พร้อมวันหมดอายุ (เพิ่ม ลบ แก้ไขได้ตลอด)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenLeaveRequest}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
            >
              <CalendarClock className="w-4 h-4" />
              <span>ขอใช้ลา</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setConfirmModal({
                  title: "รีเซ็ตสิทธิ์วันลาเป็นค่าเริ่มต้น?",
                  description: "จะคืนค่ารายการสิทธิ์วันลา 4 ประเภทตามข้อมูล HR (20 ธ.ค. 2026)",
                  confirmLabel: "รีเซ็ตค่าเริ่มต้น",
                  onConfirm: () => {
                    onSaveLeaveQuotas(DEFAULT_LEAVE_QUOTAS);
                    setConfirmModal(null);
                    flash("รีเซ็ตสิทธิ์วันลาเป็นค่าเริ่มต้นแล้ว");
                  },
                })
              }
              className="px-3 py-2 bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>ค่าเริ่มต้น</span>
            </button>
            <button
              type="button"
              onClick={openAddLeave}
              className="px-3.5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มสิทธิ์วันลา</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-white/10 text-[11px] text-slate-400 font-bold">
                <th className="py-2.5 px-3">ประเภทวันลา</th>
                <th className="py-2.5 px-3 whitespace-nowrap">ข้อมูล ณ วันที่</th>
                <th className="py-2.5 px-3 whitespace-nowrap">ช่วงที่ใช้ได้</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">เริ่มต้น (ชม.)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">ใช้ไป (ชม.)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">คงเหลือ (ชม.)</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {leaveQuotas.map((q) => {
                const remaining = Math.max(0, Number(q.initialHours || 0) - Number(q.usedHours || 0));
                const pct = q.initialHours > 0 ? Math.min(100, (remaining / q.initialHours) * 100) : 0;
                const monthLoggedHrs = getMonthLoggedHours(q.linkedStatus);
                return (
                  <tr key={q.id} className="hover:bg-white/5 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-bold text-white">{q.name}</div>
                      <div className="flex items-center gap-2 flex-wrap mt-0.5">
                        <span className="text-[10px] text-slate-400">
                          {LEAVE_LINK_LABELS[q.linkedStatus]}
                        </span>
                        {monthLoggedHrs > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-purple-500/15 text-purple-300 border border-purple-500/30 rounded whitespace-nowrap">
                            งวดนี้ลงไว้ {monthLoggedHrs} ชม. ({monthLoggedHrs / 8} วัน)
                          </span>
                        )}
                      </div>
                      {q.note && (
                        <div className="text-[10px] text-slate-400 mt-0.5">{q.note}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                      {formatThaiDateWithYear(q.asOfDate)}
                    </td>
                    <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                      {formatThaiDateWithYear(q.validFrom)} – {formatThaiDateWithYear(q.validTo)}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-slate-200 whitespace-nowrap">
                      {q.initialHours}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-rose-300 whitespace-nowrap">
                      {q.usedHours}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`font-black text-sm ${
                            remaining > 0 ? "text-emerald-300" : "text-slate-400"
                          }`}
                        >
                          {remaining} ชม.
                        </span>
                        {q.initialHours > 0 && (
                          <div className="w-20 h-1.5 bg-white/10 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                pct > 40 ? "bg-emerald-400" : pct > 15 ? "bg-amber-400" : "bg-rose-400"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditLeave(q)}
                          title="แก้ไขสิทธิ์วันลา"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLeave(q)}
                          title="ลบสิทธิ์วันลา"
                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Leave Request History */}
        <div className="pt-4 border-t border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>ประวัติการขอใช้ลา ({leaveRequests.length} รายการ)</span>
            </h4>
            <span className="text-[10px] text-slate-400">
              ลาป่วย/กิจไม่รับค่าจ้างจะไม่หักจากสิทธิ์วันลาคงเหลือ
            </span>
          </div>
          {leaveRequests.length > 0 ? (
            <div className="space-y-2">
              {[...leaveRequests]
                .sort((a, b) => b.dateStr.localeCompare(a.dateStr) || b.createdAt.localeCompare(a.createdAt))
                .map((req) => (
                  <div
                    key={req.id}
                    className="p-3 bg-white/5 border border-white/10 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white whitespace-nowrap">
                          {formatThaiDateWithYear(req.dateStr)}
                        </span>
                        <span className="font-semibold text-indigo-200">{req.leaveTypeName}</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30 whitespace-nowrap">
                          {req.hours} ชม.
                        </span>
                        {req.deductFromQuota ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30 whitespace-nowrap">
                            หักสิทธิ์ -{req.hours} ชม.
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-500/20 text-slate-300 border border-white/15 whitespace-nowrap">
                            ไม่รับค่าจ้าง • ไม่หักสิทธิ์
                          </span>
                        )}
                      </div>
                      {req.reason && (
                        <p className="text-[11px] text-slate-400">เหตุผล: {req.reason}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmModal({
                          title: "ยกเลิกใบขอใช้ลานี้?",
                          description: req.deductFromQuota
                            ? `ต้องการยกเลิก "${req.leaveTypeName}" วันที่ ${formatThaiDateWithYear(req.dateStr)} และคืนสิทธิ์ ${req.hours} ชม. กลับเข้าโควตาหรือไม่?`
                            : `ต้องการยกเลิก "${req.leaveTypeName}" วันที่ ${formatThaiDateWithYear(req.dateStr)} หรือไม่?`,
                          confirmLabel: req.deductFromQuota ? "ยกเลิก & คืนสิทธิ์" : "ยกเลิกรายการ",
                          onConfirm: () => {
                            onCancelLeaveRequest(req);
                            setConfirmModal(null);
                            flash(
                              req.deductFromQuota
                                ? `ยกเลิกการลาและคืนสิทธิ์ ${req.hours} ชม. แล้ว`
                                : "ยกเลิกรายการลาแล้ว"
                            );
                          },
                        })
                      }
                      className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-xl text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      {req.deductFromQuota ? "ยกเลิก & คืนสิทธิ์" : "ยกเลิก"}
                    </button>
                  </div>
                ))}
            </div>
          ) : (
            <div className="text-center py-4 text-xs text-slate-400 italic bg-white/[0.03] rounded-xl border border-white/5">
              ยังไม่มีประวัติการขอใช้ลา — กดปุ่ม "ขอใช้ลา" เพื่อบันทึกและหักสิทธิ์อัตโนมัติ
            </div>
          )}
        </div>
      </div>

      {/* SECTION 3: กฎถาวร (ใช้ต่อเนื่องทุกเดือน) */}
      <div className="bg-[#111827] border border-white/10 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <span>กฎถาวร (ใช้ต่อเนื่องทุกเดือน)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              บันทึกกฎการทำงาน OT วันหยุด และสวัสดิการที่ใช้ประจำทุกเดือน (เพิ่ม ลบ แก้ไข หรือเปิด/ปิดใช้งานได้)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setConfirmModal({
                  title: "รีเซ็ตกฎถาวรเป็นค่าเริ่มต้น?",
                  description: "จะคืนค่ารายการกฎถาวรทั้ง 10 ข้อตามเงื่อนไขที่กำหนด",
                  confirmLabel: "รีเซ็ตค่าเริ่มต้น",
                  onConfirm: () => {
                    onSavePermanentRules(DEFAULT_PERMANENT_RULES);
                    setConfirmModal(null);
                    flash("รีเซ็ตกฎถาวรเป็นค่าเริ่มต้นแล้ว");
                  },
                })
              }
              className="px-3 py-2 bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>ค่าเริ่มต้น</span>
            </button>
            <button
              type="button"
              onClick={openAddRule}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มกฎถาวร</span>
            </button>
          </div>
        </div>

        {/* Optional quick-sync banner when saved allowance differs from permanent rule */}
        {allowancesDifferFromRule && (
          <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold text-amber-200">
                  อัตราปัจจุบันต่างจากกฎถาวร
                </p>
                <p className="text-[11px] text-amber-200/80">
                  ค่าปัจจุบัน: อาหาร ฿{mealAllowanceDaily} • เดินทาง ฿{travelAllowanceDaily} • ข้าว OT ฿{otMealAllowanceDaily} | ตามกฎ: อาหาร ฿50 • เดินทาง ฿50 • ข้าว OT ฿35
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onApplyStandardAllowances();
                flash("อัปเดตอัตราค่าอาหาร 50฿ / เดินทาง 50฿ / ค่าข้าว OT 35฿ ตามกฎเรียบร้อยแล้ว");
              }}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>ใช้อัตราตามกฎถาวร</span>
            </button>
          </div>
        )}

        <div className="space-y-2.5">
          {permanentRules.map((rule, index) => {
            const cat = RULE_CATEGORY_META[rule.category] || RULE_CATEGORY_META.other;
            return (
              <div
                key={rule.id}
                className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 transition-all ${
                  rule.active
                    ? "bg-white/5 border-white/10"
                    : "bg-white/[0.02] border-white/5 opacity-60"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleToggleRule(rule.id)}
                    title={rule.active ? "คลิกเพื่อพักใช้กฎนี้" : "คลิกเพื่อเปิดใช้กฎนี้"}
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      rule.active
                        ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                        : "bg-black/30 border-white/15 text-transparent"
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-bold text-slate-400">#{index + 1}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold whitespace-nowrap ${cat.badgeClass}`}
                      >
                        {cat.label}
                      </span>
                      {!rule.active && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/60 text-slate-300">
                          พักใช้งาน
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs leading-relaxed ${
                        rule.active ? "text-slate-100" : "text-slate-400 line-through"
                      }`}
                    >
                      {rule.title}
                    </p>
                    {rule.note && (
                      <p className="text-[11px] text-amber-300/90 flex items-center gap-1">
                        <BookOpen className="w-3 h-3 shrink-0" />
                        <span>{rule.note}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditRule(rule)}
                    title="แก้ไขกฎนี้"
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(rule)}
                    title="ลบกฎนี้"
                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          {permanentRules.length === 0 && (
            <div className="text-center py-6 text-xs text-slate-400 italic bg-white/5 rounded-2xl">
              ยังไม่มีกฎถาวร — กด "+ เพิ่มกฎถาวร" เพื่อบันทึกเงื่อนไขการทำงาน
            </div>
          )}
        </div>
      </div>

      {/* SHIFT ADD/EDIT MODAL */}
      {shiftModalOpen && (
        <div
          className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShiftModalOpen(false)}
        >
          <form
            onSubmit={handleSaveShiftForm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#162032] border border-white/15 rounded-3xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-400" />
                {editingShiftId ? `แก้ไขกะ ${shiftForm.code}` : "เพิ่มกะการทำงานใหม่"}
              </h4>
              <button
                type="button"
                onClick={() => setShiftModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {shiftError && (
              <div className="p-2.5 bg-rose-500/15 border border-rose-500/30 rounded-xl text-rose-200 text-xs flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {shiftError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300">รหัสกะ</label>
                <input
                  type="text"
                  value={shiftForm.code}
                  onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value })}
                  placeholder="เช่น D3"
                  className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs font-bold focus:outline-hidden focus:border-sky-400"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-bold text-slate-300">ชื่อกะ</label>
                <input
                  type="text"
                  value={shiftForm.name}
                  onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                  placeholder="เช่น กะบ่าย D3"
                  className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs focus:outline-hidden focus:border-sky-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-emerald-300">เข้างาน</label>
                <input
                  type="time"
                  value={shiftForm.startTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                  className="w-full px-2.5 py-2 bg-[#1e293b] border border-emerald-500/30 rounded-xl text-white text-xs font-semibold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-amber-300">เลิกงาน</label>
                <input
                  type="time"
                  value={shiftForm.endTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                  className="w-full px-2.5 py-2 bg-[#1e293b] border border-amber-500/30 rounded-xl text-white text-xs font-semibold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-sky-300">OT นับหลัง</label>
                <input
                  type="time"
                  value={shiftForm.otStartTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, otStartTime: e.target.value })}
                  className="w-full px-2.5 py-2 bg-[#1e293b] border border-sky-500/30 rounded-xl text-white text-xs font-semibold"
                />
              </div>
            </div>

            {/* Break periods */}
            <div className="space-y-2 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                  <Coffee className="w-3.5 h-3.5" />
                  ช่วงเวลาพักเบรค
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setShiftForm({
                      ...shiftForm,
                      breaks: [
                        ...shiftForm.breaks,
                        { id: `b_${Date.now()}`, start: "12:00", end: "13:00", label: "" },
                      ],
                    })
                  }
                  className="text-[11px] px-2 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-lg font-bold cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> เพิ่มช่วงเบรค
                </button>
              </div>
              <div className="space-y-2">
                {shiftForm.breaks.map((br, idx) => (
                  <div key={br.id} className="flex items-center gap-2">
                    <input
                      type="time"
                      value={br.start}
                      onChange={(e) => {
                        const next = [...shiftForm.breaks];
                        next[idx] = { ...next[idx], start: e.target.value };
                        setShiftForm({ ...shiftForm, breaks: next });
                      }}
                      className="px-2 py-1.5 bg-[#1e293b] border border-white/15 rounded-lg text-white text-xs"
                    />
                    <span className="text-slate-400 text-xs">–</span>
                    <input
                      type="time"
                      value={br.end}
                      onChange={(e) => {
                        const next = [...shiftForm.breaks];
                        next[idx] = { ...next[idx], end: e.target.value };
                        setShiftForm({ ...shiftForm, breaks: next });
                      }}
                      className="px-2 py-1.5 bg-[#1e293b] border border-white/15 rounded-lg text-white text-xs"
                    />
                    <input
                      type="text"
                      value={br.label || ""}
                      placeholder="ชื่อช่วงพัก"
                      onChange={(e) => {
                        const next = [...shiftForm.breaks];
                        next[idx] = { ...next[idx], label: e.target.value };
                        setShiftForm({ ...shiftForm, breaks: next });
                      }}
                      className="flex-1 min-w-0 px-2 py-1.5 bg-[#1e293b] border border-white/15 rounded-lg text-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setShiftForm({
                          ...shiftForm,
                          breaks: shiftForm.breaks.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-purple-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shiftForm.isNightShift}
                  onChange={(e) => setShiftForm({ ...shiftForm, isNightShift: e.target.checked })}
                  className="w-4 h-4 accent-purple-500"
                />
                <span>กะดึก (ได้ค่ากะ)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!shiftForm.isDefault}
                  onChange={(e) => setShiftForm({ ...shiftForm, isDefault: e.target.checked })}
                  className="w-4 h-4 accent-emerald-500"
                />
                <span>ตั้งเป็นกะทำงานปกติ</span>
              </label>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300">หมายเหตุ (ไม่บังคับ)</label>
              <input
                type="text"
                value={shiftForm.note || ""}
                onChange={(e) => setShiftForm({ ...shiftForm, note: e.target.value })}
                placeholder="รายละเอียดเพิ่มเติม"
                className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShiftModalOpen(false)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                บันทึกกะการทำงาน
              </button>
            </div>
          </form>
        </div>
      )}

      {/* LEAVE QUOTA ADD/EDIT MODAL */}
      {leaveModalOpen && (
        <div
          className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLeaveModalOpen(false)}
        >
          <form
            onSubmit={handleSaveLeaveForm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#162032] border border-white/15 rounded-3xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-purple-400" />
                {editingLeaveId ? "แก้ไขสิทธิ์วันลา" : "เพิ่มสิทธิ์วันลาใหม่"}
              </h4>
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {leaveError && (
              <div className="p-2.5 bg-rose-500/15 border border-rose-500/30 rounded-xl text-rose-200 text-xs flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {leaveError}
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300">ชื่อประเภทวันลา</label>
              <input
                type="text"
                value={leaveForm.name}
                onChange={(e) => setLeaveForm({ ...leaveForm, name: e.target.value })}
                placeholder="เช่น ลาพักร้อน (年假)"
                className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300">เชื่อมกับสถานะในตารางลงเวลา</label>
              <select
                value={leaveForm.linkedStatus}
                onChange={(e) =>
                  setLeaveForm({ ...leaveForm, linkedStatus: e.target.value as LeaveQuotaLinkStatus })
                }
                className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs font-semibold cursor-pointer"
              >
                {(Object.keys(LEAVE_LINK_LABELS) as LeaveQuotaLinkStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {LEAVE_LINK_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300">ข้อมูล ณ วันที่</label>
                <input
                  type="date"
                  value={leaveForm.asOfDate}
                  onChange={(e) => setLeaveForm({ ...leaveForm, asOfDate: e.target.value })}
                  className="w-full px-2.5 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300">วันเริ่มใช้</label>
                <input
                  type="date"
                  value={leaveForm.validFrom}
                  onChange={(e) => setLeaveForm({ ...leaveForm, validFrom: e.target.value })}
                  className="w-full px-2.5 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300">วันหมดอายุ</label>
                <input
                  type="date"
                  value={leaveForm.validTo}
                  onChange={(e) => setLeaveForm({ ...leaveForm, validTo: e.target.value })}
                  className="w-full px-2.5 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300">เริ่มต้น (ชม.)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={leaveForm.initialHours}
                  onChange={(e) => setLeaveForm({ ...leaveForm, initialHours: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-rose-300">ใช้ไป (ชม.)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={leaveForm.usedHours}
                  onChange={(e) => setLeaveForm({ ...leaveForm, usedHours: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#1e293b] border border-rose-500/30 rounded-xl text-rose-200 text-xs font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-emerald-300">คงเหลือ (ชม.)</label>
                <div className="w-full px-3 py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs font-black">
                  {Math.max(0, Number(leaveForm.initialHours || 0) - Number(leaveForm.usedHours || 0))}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300">หมายเหตุ (ไม่บังคับ)</label>
              <input
                type="text"
                value={leaveForm.note || ""}
                onChange={(e) => setLeaveForm({ ...leaveForm, note: e.target.value })}
                placeholder="เช่น อัปเดตจากระบบ HR"
                className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                บันทึกสิทธิ์วันลา
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PERMANENT RULE ADD/EDIT MODAL */}
      {ruleModalOpen && (
        <div
          className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRuleModalOpen(false)}
        >
          <form
            onSubmit={handleSaveRuleForm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#162032] border border-white/15 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                {editingRuleId ? "แก้ไขกฎถาวร" : "เพิ่มกฎถาวรใหม่"}
              </h4>
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {ruleError && (
              <div className="p-2.5 bg-rose-500/15 border border-rose-500/30 rounded-xl text-rose-200 text-xs flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {ruleError}
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300">หมวดกฎ</label>
              <select
                value={ruleForm.category}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, category: e.target.value as PermanentRuleCategory })
                }
                className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs font-semibold cursor-pointer"
              >
                {(Object.keys(RULE_CATEGORY_META) as PermanentRuleCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {RULE_CATEGORY_META[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300">รายละเอียดกฎถาวร</label>
              <textarea
                rows={3}
                value={ruleForm.title}
                onChange={(e) => setRuleForm({ ...ruleForm, title: e.target.value })}
                placeholder="เช่น ค่าอาหาร 50 บาท/วัน นับเฉพาะวันที่มาทำงาน..."
                className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs focus:outline-hidden focus:border-emerald-400"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300">หมายเหตุ / วันที่ยืนยัน (ไม่บังคับ)</label>
              <input
                type="text"
                value={ruleForm.note || ""}
                onChange={(e) => setRuleForm({ ...ruleForm, note: e.target.value })}
                placeholder="เช่น ยืนยันจากพี่ 14 ธ.ค. 2026"
                className="w-full px-3 py-2 bg-[#1e293b] border border-white/15 rounded-xl text-white text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-emerald-200 cursor-pointer">
              <input
                type="checkbox"
                checked={ruleForm.active}
                onChange={(e) => setRuleForm({ ...ruleForm, active: e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
              <span>เปิดใช้งานกฎนี้</span>
            </label>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                บันทึกกฎถาวร
              </button>
            </div>
          </form>
        </div>
      )}

      {/* IN-APP CONFIRM MODAL */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#162032] border border-white/15 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <h4 className="text-sm font-bold text-white">{confirmModal.title}</h4>
            <p className="text-xs text-slate-300 leading-relaxed">{confirmModal.description}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-slate-300 rounded-xl text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
