export type TransactionType = "income" | "expense" | "transfer";

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  category: string;
  merchantName: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  note?: string;
  imageUrl?: string; // Base64 or local blob URL for display
  createdAt: string;
  walletId?: string; // For expense/income/transfer (source)
  toWalletId?: string; // For transfer (destination)
  debtId?: string; // Optional field to link with a debt
  debtPaymentId?: string; // Optional field to link directly with a DebtPayment record
  principalAmount?: number; // ยอดเงินต้นที่ชำระ
  interestAmount?: number; // ยอดดอกเบี้ยที่ชำระ
  debtPaymentsBreakdown?: {
    debtId: string;
    amount: number;
    principalAmount?: number;
    interestAmount?: number;
  }[]; // Optional list of multi-debt payments with principal/interest split
}

export interface Wallet {
  id: string;
  name: string;
  type: "cash" | "bank" | "credit" | "other" | "saving";
  initialBalance: number;
  icon: string; // E.g., emoji or Lucide icon name
  color: string; // Tailwind gradient/color class
  accountNumber?: string;
  createdAt: string;
  sortOrder?: number;
  isDefault?: boolean;
  targetAmount?: number; // Target savings amount for savings jar (กระปุกออมสิน)
  dueDate?: string; // Due date for reaching the savings jar goal (YYYY-MM-DD)
  excludeFromTotal?: boolean; // ซ่อนยอดเงินนี้ ไม่รวมกับ ยอดเงินรวมทุกกระเป๋า
  goalPeriodValue?: number; // ระยะเวลาเป้าหมาย (เช่น 1, 10)
  goalPeriodUnit?: "month" | "year"; // หน่วยของระยะเวลาเป้าหมาย ("month" หรือ "year")
}

export interface MonthlyGoal {
  id: string; // "goal-YYYY-MM"
  month: string; // YYYY-MM
  amount: number; // monthly target savings amount in Baht
  createdAt: string;
}

export type PaymentCycleType = "monthly_day" | "month_end" | "every_30_days" | "weekly" | "none" | "custom";

export interface Debt {
  id: string;
  type: "borrowed" | "lent"; // "borrowed" = เราเป็นหนี้เขา, "lent" = เขาเป็นหนี้เรา
  creditorDebtorName: string; // ชื่อเจ้าหนี้ / ลูกหนี้ (หรือชื่อกลุ่มหลัก)
  category?: string; // ประเภทหนี้สิน เช่น สินเชื่อส่วนบุคคล, บัตรเครดิต, บ้านและที่ดิน, ประกัน, อาหาร, ยานพาหนะ, ยืมบุคคล ฯลฯ
  lenderName?: string; // ชื่อเจ้าหนี้ (บุคคล/ธนาคาร)
  borrowerName?: string; // ชื่อลูกหนี้
  amount: number; // ยอดกู้ยืมเริ่มต้น
  remainingAmount: number; // ยอดหนี้ที่ค้างอยู่
  description?: string;
  dueDate?: string; // YYYY-MM-DD
  status: "active" | "paid";
  createdAt: string;

  // New Interest System & Loan Term Properties
  loanTermType?: "short_term" | "long_term"; // กู้ระยะสั้น (< 1 ปี หรือหมุนเวียน) / กู้ระยะยาว (>= 1 ปี ขึ้นไป)
  interestType?: "none" | "flat_rate" | "effective_rate" | "step_rate"; // ประเภทดอกเบี้ย: ไม่มีดอกเบี้ย, ดอกเบี้ยคงที่, ลดต้นลดดอก, หรือ ช่วง 3 ปีแรก / หลังจากนั้น
  interestRate?: number; // อัตราดอกเบี้ย (% ต่อปี หรือ % ต่อเดือน)
  interestRatePeriod?: "year" | "month"; // หน่วยอัตราดอกเบี้ย ("year" = % ต่อปี, "month" = % ต่อเดือน)
  stepRates?: {
    firstPeriodYears?: number; // เช่น 3 ปีแรก
    firstPeriodRate?: number; // ดอกเบี้ยช่วงแรก (% ต่อปี)
    afterPeriodRate?: number; // ดอกเบี้ยช่วงหลังจากนั้น (% ต่อปี)
  };
  paymentCycle?: PaymentCycleType; // รอบกำหนดชำระ
  paymentCycleDay?: number; // เช่น ทุกวันที่ 30 ของทุกเดือน
  customPaymentCycleNote?: string; // ข้อความอธิบายรอบชำระเพิ่มเติม เช่น "ชำระทุกวันสิ้นเดือน", "ชำระทุก 30 วัน"
  minimumMonthlyPayment?: number; // ยอดชำระขั้นต่ำต่อเดือน (บาท)
}

export interface DebtCategoryOption {
  id: string;
  name: string;
  iconName: string;
}

export const DEBT_CATEGORIES: DebtCategoryOption[] = [
  { id: "personal_loan", name: "สินเชื่อส่วนบุคคล / สินเชื่อธนาคาร", iconName: "Landmark" },
  { id: "credit_card", name: "บัตรเครดิต / บัตรกดเงินสด", iconName: "CreditCard" },
  { id: "housing", name: "บ้านและที่ดิน / คอนโด", iconName: "Home" },
  { id: "vehicle", name: "ยานพาหนะ (รถยนต์/มอเตอร์ไซค์)", iconName: "Car" },
  { id: "insurance", name: "ประกันภัย / ประกันชีวิต", iconName: "ShieldCheck" },
  { id: "food_supplies", name: "อาหาร / ค่าน้ำค่าไฟ / อุปโภคบริโภค", iconName: "Utensils" },
  { id: "personal_friend", name: "ยืมบุคคล / ญาติมิตร / เพื่อน", iconName: "User" },
  { id: "education", name: "กู้ยืมเพื่อการศึกษา (กยศ./กรอ.)", iconName: "GraduationCap" },
  { id: "installment", name: "ผ่อนชำระสินค้า / อิเล็กทรอนิกส์", iconName: "ShoppingBag" },
  { id: "other", name: "อื่นๆ", iconName: "Tag" },
];

export interface DebtPayment {
  id: string;
  debtId: string;
  transactionId?: string; // Optional field linking to Transaction record
  amount: number; // ยอดรวมชำระ
  principalAmount?: number; // ชำระส่วนเงินต้น
  interestAmount?: number; // ชำระส่วนดอกเบี้ย
  walletId: string;
  date: string;
  note?: string;
  createdAt: string;
}

export interface CategoryInfo {
  name: string;
  color: string; // Tailwind class like "bg-red-500"
  icon: string; // Lucide icon name
  textColor: string; // Tailwind class like "text-red-500"
  borderColor: string; // Tailwind class like "border-red-200"
}

export const CATEGORIES: Record<string, CategoryInfo> = {
  "อาหารและเครื่องดื่ม": {
    name: "อาหารและเครื่องดื่ม",
    color: "bg-amber-100",
    textColor: "text-amber-700",
    borderColor: "border-amber-200",
    icon: "Utensils",
  },
  "ช้อปปิ้งและของใช้": {
    name: "ช้อปปิ้งและของใช้",
    color: "bg-blue-100",
    textColor: "text-blue-700",
    borderColor: "border-blue-200",
    icon: "ShoppingBag",
  },
  "การเดินทางและยานพาหนะ": {
    name: "การเดินทางและยานพาหนะ",
    color: "bg-purple-100",
    textColor: "text-purple-700",
    borderColor: "border-purple-200",
    icon: "Car",
  },
  "ค่าสาธารณูปโภค": {
    name: "ค่าสาธารณูปโภค",
    color: "bg-cyan-100",
    textColor: "text-cyan-700",
    borderColor: "border-cyan-200",
    icon: "Droplet",
  },
  "ความบันเทิง": {
    name: "ความบันเทิง",
    color: "bg-pink-100",
    textColor: "text-pink-700",
    borderColor: "border-pink-200",
    icon: "Tv",
  },
  "สุขภาพและความงาม": {
    name: "สุขภาพและความงาม",
    color: "bg-emerald-100",
    textColor: "text-emerald-700",
    borderColor: "border-emerald-200",
    icon: "HeartPulse",
  },
  "ที่อยู่อาศัย": {
    name: "ที่อยู่อาศัย",
    color: "bg-orange-100",
    textColor: "text-orange-700",
    borderColor: "border-orange-200",
    icon: "Home",
  },
  "เงินเดือนและรายได้": {
    name: "เงินเดือนและรายได้",
    color: "bg-green-100",
    textColor: "text-green-700",
    borderColor: "border-green-200",
    icon: "Coins",
  },
  "ชำระหนี้": {
    name: "ชำระหนี้",
    color: "bg-rose-100",
    textColor: "text-rose-700",
    borderColor: "border-rose-200",
    icon: "Landmark",
  },
  "อื่นๆ": {
    name: "อื่นๆ",
    color: "bg-slate-100",
    textColor: "text-slate-700",
    borderColor: "border-slate-200",
    icon: "Grid",
  },
};

export const DEFAULT_CATEGORY_INFO: CategoryInfo = {
  name: "อื่นๆ",
  color: "bg-slate-100",
  textColor: "text-slate-700",
  borderColor: "border-slate-200",
  icon: "Grid",
};

export interface VehicleLog {
  id: string;
  date: string; // YYYY-MM-DD
  mileage: number; // km at oil change
  cost?: number;
  shopName?: string;
  note?: string;
}

export interface FuelLog {
  id: string;
  date: string; // YYYY-MM-DD
  mileage: number; // เลขมิเตอร์ ณ วันเติม (km)
  totalCost: number; // จำนวนเงิน (บาท)
  liters?: number; // จำนวนลิตร (ถ้ามี)
  pricePerLiter?: number; // คำนวณราคาต่อลิตร (บาท/ลิตร)
  fuelPercent?: number; // คำนวณ % เติมเข้าถังเทียบความจุถัง (liters / tankCapacity) * 100
  kmPerLiter?: number; // อัตราสิ้นเปลืองน้ำมัน (km/ลิตร) คำนวณจากระยะทางที่วิ่งได้ / ลิตรที่เติม
  gasStation?: string; // e.g. PTT, Bangchak, Shell
  fuelType?: string; // e.g. แก๊สโซฮอล์ 95, ดีเซล
  isFullTank?: boolean; // เติมเต็มถัง
  note?: string;
  walletId?: string;
}

export interface MaintenanceLog {
  id: string;
  date: string; // YYYY-MM-DD
  mileage: number; // เลขมิเตอร์ ณ วันซ่อมบำรุง (km)
  title: string; // เช่น เปลี่ยนยาง 4 เส้น, เปลี่ยนผ้าเบรคหน้า, เปลี่ยนแบตเตอรี่
  category?: string; // ยาง/ล้อ, ระบบเบรค, แบตเตอรี่, เครื่องยนต์, ช่วงล่าง, ทั่วไป
  cost: number; // ค่าใช้จ่าย (บาท)
  shopName?: string; // ร้านค้า / ศูนย์บริการ
  note?: string;
  walletId?: string;
}

export interface VehicleService {
  id: string;
  vehicleName: string; // e.g., "รถยนต์ Mazda 2", "รถมอเตอร์ไซค์ Click 125i"
  plateNumber?: string;
  currentMileage: number; // เลขมิเตอร์ปัจจุบัน (km)
  intervalKm: number; // กำหนดระยะ e.g. 3000 km
  intervalMonths: number; // กำหนดเดือน e.g. 4 เดือน
  lastServiceDate: string; // วันที่ถ่ายน้ำมันเครื่องล่าสุด (YYYY-MM-DD)
  lastServiceMileage: number; // เลขมิเตอร์ตอนถ่ายล่าสุด (km)
  lastServiceCost?: number;
  tankCapacity?: number; // ความจุถังน้ำมัน (ลิตร) e.g. 45
  fuelHistory?: FuelLog[]; // ประวัติการเติมน้ำมัน
  maintenanceHistory?: MaintenanceLog[]; // ประวัติค่าซ่อมบำรุง
  note?: string;
  history: VehicleLog[];
  createdAt: string;
}

export interface AcLog {
  id: string;
  date: string; // YYYY-MM-DD
  cost?: number;
  technician?: string;
  note?: string;
}

export interface AcService {
  id: string;
  name: string; // e.g., "แอร์ห้องนอน", "แอร์ห้องนั่งเล่น"
  location?: string;
  brand?: string;
  intervalMonths: number; // กำหนดเดือน e.g. 6 เดือน
  lastCleanDate: string; // วันที่ล้างแอร์ล่าสุด (YYYY-MM-DD)
  lastCleanCost?: number;
  technician?: string;
  note?: string;
  history: AcLog[];
  createdAt: string;
}

export interface UtilityBill {
  id: string;
  type: "electricity" | "water";
  billingMonth: string; // YYYY-MM (e.g. "2026-07")
  billDate: string; // YYYY-MM-DD
  startMeter: number; // เลขมิเตอร์ครั้งก่อน (e.g. 10710)
  endMeter: number; // เลขมิเตอร์ครั้งนี้ (e.g. 11253)
  unitsUsed: number; // จำนวนมิเตอร์ที่ใช้ไป (endMeter - startMeter)
  baseCost: number; // ค่าไฟ / ค่าน้ำ
  ftCost: number; // ค่า FT
  serviceFee: number; // ค่าบริการ
  vatPercent: number; // ภาษีมูลค่าเพิ่ม (%) เช่น 7
  vatAmount: number; // บาท
  totalAmount: number; // รวมเงิน
  ratePerUnit: number; // อัตราค่าน้ำ/ค่าไฟต่อหน่วย
  note?: string;
  walletId?: string; // กระเป๋าเงินที่ใช้จ่าย (ถ้าเลือก)
  paid?: boolean;
  createdAt: string;
}

