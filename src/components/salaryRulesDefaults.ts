export interface ShiftBreak {
  id: string;
  start: string; // HH:mm
  end: string;   // HH:mm
  label?: string;
}

export interface WorkShiftDefinition {
  id: string;
  code: string;         // D1, D2, N1, N2, N3, ...
  name: string;         // เช่น กะเช้า D2 (ปกติ)
  startTime: string;    // HH:mm
  endTime: string;      // HH:mm
  otStartTime: string;  // HH:mm — เริ่มนับ OT หลังเวลานี้
  breaks: ShiftBreak[]; // ช่วงเวลาพักเบรค
  isNightShift: boolean;
  isDefault?: boolean;
  note?: string;
}

export type LeaveQuotaLinkStatus =
  | "shifted_holiday"
  | "vacation_leave"
  | "personal_leave"
  | "sick_leave"
  | "none";

export interface LeaveQuotaItem {
  id: string;
  name: string;               // เช่น ลาพักร้อน (年假)
  linkedStatus: LeaveQuotaLinkStatus;
  asOfDate: string;           // YYYY-MM-DD (เช่น 2026-12-20)
  validFrom: string;          // YYYY-MM-DD (เช่น 2026-11-01)
  validTo: string;            // YYYY-MM-DD (เช่น 2027-11-30)
  initialHours: number;       // เริ่มต้น (ชม.)
  usedHours: number;          // ใช้ไป (ชม.)
  note?: string;
}

export type LeaveRequestStatus =
  | "shifted_holiday"
  | "vacation_leave"
  | "personal_leave"
  | "sick_leave"
  | "personal_leave_unpaid"
  | "sick_leave_unpaid";

export interface LeaveRequestItem {
  id: string;
  quotaId?: string;           // undefined = ไม่หักสิทธิ์วันลาคงเหลือ (เช่น ลากิจ/ป่วยไม่รับค่าจ้าง)
  leaveTypeName: string;
  status: LeaveRequestStatus;
  isPaid: boolean;
  deductFromQuota: boolean;
  dateStr: string;            // YYYY-MM-DD
  hours: number;              // จำนวนชั่วโมงที่ขอลา
  reason?: string;
  createdAt: string;
}

export const UNPAID_LEAVE_OPTIONS: Array<{
  key: "personal_leave_unpaid" | "sick_leave_unpaid";
  name: string;
  status: LeaveRequestStatus;
}> = [
  {
    key: "personal_leave_unpaid",
    name: "ลากิจ (ไม่รับค่าจ้าง)",
    status: "personal_leave_unpaid",
  },
  {
    key: "sick_leave_unpaid",
    name: "ลาป่วย (ไม่รับค่าจ้าง)",
    status: "sick_leave_unpaid",
  },
];

export type PermanentRuleCategory = "shift" | "ot" | "holiday" | "allowance" | "leave" | "other";

export interface PermanentRuleItem {
  id: string;
  title: string;
  category: PermanentRuleCategory;
  active: boolean;
  note?: string;
}

export const DEFAULT_WORK_SHIFTS: WorkShiftDefinition[] = [
  {
    id: "shift_d1",
    code: "D1",
    name: "กะเช้า D1",
    startTime: "08:00",
    endTime: "17:00",
    otStartTime: "17:30",
    breaks: [
      { id: "d1_b1", start: "12:00", end: "13:00", label: "พักเที่ยง" },
      { id: "d1_b2", start: "17:00", end: "17:30", label: "พักก่อน OT" },
    ],
    isNightShift: false,
    isDefault: false,
    note: "เข้างาน 08:00 เลิกงาน 17:00 โอทีนับหลัง 17:30",
  },
  {
    id: "shift_d2",
    code: "D2",
    name: "กะเช้า D2 (เวลาทำงานปกติ)",
    startTime: "08:30",
    endTime: "17:30",
    otStartTime: "18:00",
    breaks: [
      { id: "d2_b1", start: "12:00", end: "13:00", label: "พักเที่ยง" },
      { id: "d2_b2", start: "17:30", end: "18:00", label: "พักก่อน OT" },
    ],
    isNightShift: false,
    isDefault: true,
    note: "เวลาทำงานปกติ หยุดวันอาทิตย์ โอทีนับหลัง 18:00",
  },
  {
    id: "shift_n1",
    code: "N1",
    name: "กะดึก N1",
    startTime: "20:00",
    endTime: "05:00",
    otStartTime: "05:30",
    breaks: [
      { id: "n1_b1", start: "00:00", end: "01:00", label: "พักกลางคืน" },
      { id: "n1_b2", start: "05:00", end: "05:30", label: "พักก่อน OT" },
    ],
    isNightShift: true,
    isDefault: false,
    note: "เข้างาน 20:00 เลิกงาน 05:00 โอทีนับหลัง 05:30",
  },
  {
    id: "shift_n2",
    code: "N2",
    name: "กะดึก N2",
    startTime: "20:30",
    endTime: "05:30",
    otStartTime: "06:00",
    breaks: [
      { id: "n2_b1", start: "00:30", end: "01:30", label: "พักกลางคืน" },
      { id: "n2_b2", start: "05:30", end: "06:00", label: "พักก่อน OT" },
    ],
    isNightShift: true,
    isDefault: false,
    note: "เข้างาน 20:30 เลิกงาน 05:30 โอทีนับหลัง 06:00",
  },
  {
    id: "shift_n3",
    code: "N3",
    name: "กะดึก N3",
    startTime: "17:30",
    endTime: "02:30",
    otStartTime: "03:00",
    breaks: [
      { id: "n3_b1", start: "21:30", end: "22:30", label: "พักกลางคืน" },
      { id: "n3_b2", start: "02:30", end: "03:00", label: "พักก่อน OT" },
    ],
    isNightShift: true,
    isDefault: false,
    note: "เข้างาน 17:30 เลิกงาน 02:30 โอทีนับหลัง 03:00",
  },
];

export const DEFAULT_LEAVE_QUOTAS: LeaveQuotaItem[] = [
  {
    id: "lq_swap",
    name: "สลับหยุดวันลา (加班转调休)",
    linkedStatus: "shifted_holiday",
    asOfDate: "2026-12-20",
    validFrom: "2026-11-01",
    validTo: "2027-11-30",
    initialHours: 0,
    usedHours: 0,
  },
  {
    id: "lq_vacation",
    name: "ลาพักร้อน (年假)",
    linkedStatus: "vacation_leave",
    asOfDate: "2026-12-20",
    validFrom: "2026-11-01",
    validTo: "2027-11-30",
    initialHours: 72,
    usedHours: 0,
  },
  {
    id: "lq_personal",
    name: "ลากิจโดยได้รับค่าจ้าง (带薪事假)",
    linkedStatus: "personal_leave",
    asOfDate: "2026-12-20",
    validFrom: "2026-11-01",
    validTo: "2027-11-30",
    initialHours: 16,
    usedHours: 0,
  },
  {
    id: "lq_sick",
    name: "ลาป่วยโดยได้รับค่าจ้าง (带薪病假)",
    linkedStatus: "sick_leave",
    asOfDate: "2026-12-20",
    validFrom: "2026-11-01",
    validTo: "2027-11-30",
    initialHours: 224,
    usedHours: 0,
  },
];

export const DEFAULT_PERMANENT_RULES: PermanentRuleItem[] = [
  {
    id: "rule_1",
    title: "เวลาทำงานปกติ D2 หยุดวันอาทิตย์",
    category: "shift",
    active: true,
  },
  {
    id: "rule_2",
    title: "พักเบรค 12:00-13:00 และ 17:30-18:00 หลัง 18:00 นับเป็นโอที 1.5 เท่า",
    category: "ot",
    active: true,
  },
  {
    id: "rule_3",
    title:
      "ทำงานวันหยุด = OT 1.0 ตามชั่วโมงทำงานจริง เต็มวัน 08:30-17:30 (เบรค 1 ชม.) ได้ 8 ชม. = 1 แรง (450 บาท) + ค่าข้าวโอที 35 บาท (ถ้าโอที >= 2.5 ชม.)",
    category: "holiday",
    active: true,
  },
  {
    id: "rule_4",
    title: "งานวันหยุด 08:30-17:30 = 1 แรง",
    category: "holiday",
    active: true,
  },
  {
    id: "rule_5",
    title: "งานวันหยุดหลัง 18:00 = 3 แรง",
    category: "holiday",
    active: true,
  },
  {
    id: "rule_6",
    title: "ค่าอาหาร 50 บาท/วัน นับเฉพาะวันที่มาทำงาน เข้าบัตรพนักงาน คิดแยกจากเงินเดือน",
    category: "allowance",
    active: true,
  },
  {
    id: "rule_7",
    title: "ค่าเดินทาง 50 บาท/วัน นับเฉพาะวันที่มาทำงาน",
    category: "allowance",
    active: true,
  },
  {
    id: "rule_8",
    title: "ค่าข้าวโอที 35 บาท/วัน หากทำโอทีตั้งแต่ 2.5 ชม.ขึ้นไป",
    category: "allowance",
    active: true,
  },
  {
    id: "rule_9",
    title: "วันลา ป่วย/กิจ/พักร้อน และวันขาดงาน ไม่ได้ค่าอาหารเข้าบัตร และค่าเดินทาง (สูตรคอลัมน์ K/L ออก 0)",
    category: "leave",
    active: true,
  },
  {
    id: "rule_10",
    title: "ทำงานทดแทนวันหยุด = ค่าแรงเท่าวันทำงานปกติ ไม่ได้ค่าโอที (ต่างจากมาทำงานวันหยุดปกติ ที่ได้ OT 1.0)",
    category: "holiday",
    active: true,
    note: "ยืนยันจากพี่ 14 ธ.ค. 2026",
  },
];

export const RULE_CATEGORY_META: Record<
  PermanentRuleCategory,
  { label: string; badgeClass: string }
> = {
  shift: {
    label: "กะงาน",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  ot: {
    label: "OT",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  holiday: {
    label: "วันหยุด",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
  allowance: {
    label: "สวัสดิการ",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  leave: {
    label: "วันลา",
    badgeClass: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  },
  other: {
    label: "อื่นๆ",
    badgeClass: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  },
};

export const LEAVE_LINK_LABELS: Record<LeaveQuotaLinkStatus, string> = {
  shifted_holiday: "เชื่อมกับ: ปรับเลื่อน/สลับวันหยุด",
  vacation_leave: "เชื่อมกับ: ลาพักร้อน",
  personal_leave: "เชื่อมกับ: ลากิจ",
  sick_leave: "เชื่อมกับ: ลาป่วย",
  none: "ไม่เชื่อมกับตารางอัตโนมัติ",
};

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

export const formatThaiDateWithYear = (dateStr?: string): string => {
  if (!dateStr) return "-";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return dateStr;
  return `${d} ${THAI_SHORT_MONTHS[m] || parts[1]} ${y}`;
};

const toMinutes = (hhmm?: string): number | null => {
  if (!hhmm || !hhmm.includes(":")) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
};

const overlapMinutes = (aStart: number, aEnd: number, bStart: number, bEnd: number): number => {
  const start = Math.max(aStart, bStart);
  const end = Math.min(aEnd, bEnd);
  return Math.max(0, end - start);
};

const roundHours = (minutes: number): number => {
  if (minutes <= 0) return 0;
  // OT นับทุก 30 นาที (0.5 ชม.) ปัดลง เช่น 2 ชม. 29 น. = 2.0, 2 ชม. 30 น. = 2.5, 2 ชม. 59 น. = 2.5
  return Math.floor(minutes / 30) * 0.5;
};

export interface ShiftOtSuggestion {
  ot10Hours: number;
  ot15Hours: number;
  ot30Hours: number;
  regularWorkedHours: number;
  netWorkedHours: number;
  summary: string;
}

/**
 * Computes suggested OT 1.0 / 1.5 / 3.0 hours from check-in/check-out times
 * using the configured shift window, breaks, and OT start time.
 */
export const calculateOtFromShift = (
  checkIn?: string,
  checkOut?: string,
  shift?: WorkShiftDefinition,
  status?: string
): ShiftOtSuggestion | null => {
  if (!shift) return null;
  const inMinRaw = toMinutes(checkIn);
  const outMinRaw = toMinutes(checkOut);
  const shiftStart = toMinutes(shift.startTime);
  const shiftEndRaw = toMinutes(shift.endTime);
  const otStartRaw = toMinutes(shift.otStartTime);
  if (
    inMinRaw === null ||
    outMinRaw === null ||
    shiftStart === null ||
    shiftEndRaw === null ||
    otStartRaw === null
  ) {
    return null;
  }

  // Normalize shift times relative to shiftStart (handles overnight shifts like N1/N2/N3)
  let shiftEnd = shiftEndRaw;
  if (shiftEnd <= shiftStart) shiftEnd += 1440;

  let otStart = otStartRaw;
  if (otStart < shiftStart) otStart += 1440;
  if (otStart < shiftEnd) otStart += 1440;

  // Normalize check-in / check-out onto the same timeline as the shift
  let actualStart = inMinRaw;
  if (shift.isNightShift && actualStart < shiftStart - 240) {
    actualStart += 1440;
  }
  let actualEnd = outMinRaw;
  while (actualEnd <= actualStart) {
    actualEnd += 1440;
  }

  // Build normalized break intervals
  const breakIntervals = (shift.breaks || [])
    .map((b) => {
      const bs = toMinutes(b.start);
      const be = toMinutes(b.end);
      if (bs === null || be === null) return null;
      let nbs = bs;
      let nbe = be;
      if (nbs < shiftStart - 60) nbs += 1440;
      if (nbe <= nbs) nbe += 1440;
      return { start: nbs, end: nbe };
    })
    .filter((b): b is { start: number; end: number } => b !== null);

  const calcNetInRange = (rangeStart: number, rangeEnd: number): number => {
    const start = Math.max(actualStart, rangeStart);
    const end = Math.min(actualEnd, rangeEnd);
    if (end <= start) return 0;
    const total = end - start;
    const breakOverlap = breakIntervals.reduce(
      (sum, br) => sum + overlapMinutes(start, end, br.start, br.end),
      0
    );
    return Math.max(0, total - breakOverlap);
  };

  const netWorkedMinutes = calcNetInRange(actualStart, actualEnd);
  const regularWorkedMinutes = calcNetInRange(shiftStart, shiftEnd);
  const otMinutesAfterThreshold = Math.max(0, actualEnd - Math.max(actualStart, otStart));

  // Rule: Compensatory work day pays normal wage without OT
  if (status === "compensatory_work") {
    return {
      ot10Hours: 0,
      ot15Hours: 0,
      ot30Hours: 0,
      regularWorkedHours: roundHours(regularWorkedMinutes),
      netWorkedHours: roundHours(netWorkedMinutes),
      summary: "ทดแทนวันหยุด: ค่าแรงปกติ (OT 0 ชม.)",
    };
  }

  const isHolidayOrOff =
    status === "off" || status === "public_holiday" || status === "shifted_holiday";

  if (isHolidayOrOff) {
    const ot10Hours = roundHours(regularWorkedMinutes);
    const ot30Hours = roundHours(otMinutesAfterThreshold);
    const parts: string[] = [];
    if (ot10Hours > 0) parts.push(`1.0: ${ot10Hours}`);
    if (ot30Hours > 0) parts.push(`3.0: ${ot30Hours}`);
    return {
      ot10Hours,
      ot15Hours: 0,
      ot30Hours,
      regularWorkedHours: ot10Hours,
      netWorkedHours: roundHours(netWorkedMinutes),
      summary: parts.length > 0 ? `OT วันหยุด (${parts.join(" • ")} ชม.)` : "ไม่มี OT",
    };
  }

  const ot15Hours = roundHours(otMinutesAfterThreshold);
  return {
    ot10Hours: 0,
    ot15Hours,
    ot30Hours: 0,
    regularWorkedHours: roundHours(regularWorkedMinutes),
    netWorkedHours: roundHours(netWorkedMinutes),
    summary: ot15Hours > 0 ? `OT 1.5: ${ot15Hours} ชม.` : "ไม่มี OT",
  };
};
