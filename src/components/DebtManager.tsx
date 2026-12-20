import { useState, useMemo, FormEvent } from "react";
import { Debt, DebtPayment, Wallet, DEBT_CATEGORIES } from "../types";
import ConfirmDialog from "./ConfirmDialog";
import { 
  Plus, Check, Trash2, Calendar, User, Clock, 
  ArrowRight, Landmark, FileText, ChevronDown, ChevronUp, AlertCircle,
  Search, Users, CreditCard, Home, Car, ShieldCheck, Utensils, 
  GraduationCap, ShoppingBag, Tag, Filter, Layers, Sparkles, Edit, Coins
} from "lucide-react";

interface DebtManagerProps {
  wallets: Wallet[];
  walletBalances: Record<string, number>;
  debts: Debt[];
  debtPayments: DebtPayment[];
  onAddDebt: (debt: Debt, initialWalletId?: string) => Promise<void> | void;
  onAddDebtPayment: (payment: DebtPayment, paidAmount: number) => Promise<void> | void;
  onDeleteDebt: (debtId: string) => Promise<void> | void;
  onDeleteDebtPayment?: (paymentId: string) => Promise<void> | void;
  onUpdateDebt?: (debt: Debt) => Promise<void> | void;
  currentUser?: string;
}

interface DebtGroup {
  groupKey: string;
  lenderName: string;
  borrowerName: string;
  type: "borrowed" | "lent";
  debts: Debt[];
  totalAmount: number;
  totalRemaining: number;
  totalPaid: number;
  categories: string[];
  activeCount: number;
  paidCount: number;
}

export default function DebtManager({
  wallets,
  walletBalances,
  debts,
  debtPayments,
  onAddDebt,
  onAddDebtPayment,
  onDeleteDebt,
  onDeleteDebtPayment,
  onUpdateDebt,
  currentUser,
}: DebtManagerProps) {
  // Tabs & View Mode states
  const [activeSubTab, setActiveSubTab] = useState<"active" | "paid">("active");
  const [viewMode, setViewMode] = useState<"grouped" | "list">("grouped");
  const [filterType, setFilterType] = useState<"all" | "borrowed" | "lent">("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  // Expanded Groups in Grouped View
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Record<string, boolean>>({});
  const [pendingDeletePayment, setPendingDeletePayment] = useState<DebtPayment | null>(null);

  // Autocomplete Name History from existing debts
  const lenderHistory = useMemo(() => {
    const set = new Set<string>();
    debts.forEach((d) => {
      if (d.lenderName) set.add(d.lenderName.trim());
      if (d.type === "borrowed" && d.creditorDebtorName) set.add(d.creditorDebtorName.trim());
    });
    return Array.from(set).filter(Boolean);
  }, [debts]);

  const borrowerHistory = useMemo(() => {
    const set = new Set<string>();
    debts.forEach((d) => {
      if (d.borrowerName) set.add(d.borrowerName.trim());
      if (d.type === "lent" && d.creditorDebtorName) set.add(d.creditorDebtorName.trim());
    });
    return Array.from(set).filter(Boolean);
  }, [debts]);

  // New Debt Form Fields
  const [type, setType] = useState<"borrowed" | "lent">("borrowed");
  const [lenderName, setLenderName] = useState("");
  const [borrowerName, setBorrowerName] = useState("");
  const [category, setCategory] = useState("สินเชื่อส่วนบุคคล / สินเชื่อธนาคาร");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [linkToWallet, setLinkToWallet] = useState(false);
  const [walletId, setWalletId] = useState("");

  // New Interest & Schedule Fields
  const [loanTermType, setLoanTermType] = useState<"short_term" | "long_term">("short_term");
  const [interestType, setInterestType] = useState<"none" | "flat_rate" | "effective_rate" | "step_rate">("none");
  const [interestRate, setInterestRate] = useState<string>("0");
  const [interestRatePeriod, setInterestRatePeriod] = useState<"year" | "month">("year");
  const [stepFirstPeriodYears, setStepFirstPeriodYears] = useState<string>("3");
  const [stepFirstRate, setStepFirstRate] = useState<string>("2.5");
  const [stepAfterRate, setStepAfterRate] = useState<string>("5.75");
  const [paymentCycle, setPaymentCycle] = useState<"monthly_day" | "month_end" | "every_30_days" | "weekly" | "none" | "custom">("monthly_day");
  const [paymentCycleDay, setPaymentCycleDay] = useState<string>("30");
  const [customPaymentCycleNote, setCustomPaymentCycleNote] = useState<string>("");
  const [minimumMonthlyPayment, setMinimumMonthlyPayment] = useState<string>("");

  // Edit Debt Contract States
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [editType, setEditType] = useState<"borrowed" | "lent">("borrowed");
  const [editLenderName, setEditLenderName] = useState("");
  const [editBorrowerName, setEditBorrowerName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editRemainingAmount, setEditRemainingAmount] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<"active" | "paid">("active");

  const [editLoanTermType, setEditLoanTermType] = useState<"short_term" | "long_term">("short_term");
  const [editInterestType, setEditInterestType] = useState<"none" | "flat_rate" | "effective_rate" | "step_rate">("none");
  const [editInterestRate, setEditInterestRate] = useState<string>("0");
  const [editInterestRatePeriod, setEditInterestRatePeriod] = useState<"year" | "month">("year");
  const [editStepFirstPeriodYears, setEditStepFirstPeriodYears] = useState<string>("3");
  const [editStepFirstRate, setEditStepFirstRate] = useState<string>("2.5");
  const [editStepAfterRate, setEditStepAfterRate] = useState<string>("5.75");
  const [editPaymentCycle, setEditPaymentCycle] = useState<"monthly_day" | "month_end" | "every_30_days" | "weekly" | "none" | "custom">("monthly_day");
  const [editPaymentCycleDay, setEditPaymentCycleDay] = useState<string>("30");
  const [editCustomPaymentCycleNote, setEditCustomPaymentCycleNote] = useState<string>("");
  const [editMinimumMonthlyPayment, setEditMinimumMonthlyPayment] = useState<string>("");

  const openEditModal = (debt: Debt) => {
    setEditingDebt(debt);
    setEditType(debt.type);
    const userDisplayName = currentUser?.trim() || "ผู้ใช้";
    setEditLenderName(debt.lenderName || (debt.type === "borrowed" ? debt.creditorDebtorName : userDisplayName));
    setEditBorrowerName(debt.borrowerName || (debt.type === "lent" ? debt.creditorDebtorName : userDisplayName));
    setEditCategory(debt.category || "สินเชื่อส่วนบุคคล / สินเชื่อธนาคาร");
    setEditAmount(debt.amount.toString());
    setEditRemainingAmount(debt.remainingAmount.toString());
    setEditDueDate(debt.dueDate || "");
    setEditDescription(debt.description || "");
    setEditStatus(debt.status || "active");

    setEditLoanTermType(debt.loanTermType || "short_term");
    setEditInterestType(debt.interestType || "none");
    setEditInterestRate((debt.interestRate ?? 0).toString());
    setEditInterestRatePeriod(debt.interestRatePeriod || "year");
    setEditStepFirstPeriodYears((debt.stepRates?.firstPeriodYears ?? 3).toString());
    setEditStepFirstRate((debt.stepRates?.firstPeriodRate ?? 2.5).toString());
    setEditStepAfterRate((debt.stepRates?.afterPeriodRate ?? 5.75).toString());
    setEditPaymentCycle(debt.paymentCycle || "monthly_day");
    setEditPaymentCycleDay((debt.paymentCycleDay ?? 30).toString());
    setEditCustomPaymentCycleNote(debt.customPaymentCycleNote || "");
    setEditMinimumMonthlyPayment(debt.minimumMonthlyPayment ? debt.minimumMonthlyPayment.toString() : "");
  };

  const handleUpdateDebtSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDebt || !onUpdateDebt) return;

    const lender = editLenderName.trim();
    const borrower = editBorrowerName.trim();

    if (editType === "borrowed" && !lender) {
      alert("กรุณาระบุชื่อเจ้าหนี้ (บุคคล หรือ ธนาคาร)");
      return;
    }
    if (editType === "lent" && !borrower) {
      alert("กรุณาระบุชื่อลูกหนี้");
      return;
    }

    const origAmt = parseFloat(editAmount);
    const remAmt = parseFloat(editRemainingAmount);

    if (isNaN(origAmt) || origAmt <= 0) {
      alert("กรุณาระบุยอดกู้ยืมรวมที่ถูกต้อง");
      return;
    }
    if (isNaN(remAmt) || remAmt < 0) {
      alert("กรุณาระบุยอดค้างชำระคงเหลือที่ถูกต้อง");
      return;
    }

    const primaryName = editType === "borrowed" ? lender : borrower;
    const isPaid = editStatus === "paid" || remAmt <= 0;
    const userDisplayName = currentUser?.trim() || "ผู้ใช้";

    const updated: Debt = {
      ...editingDebt,
      type: editType,
      creditorDebtorName: primaryName,
      lenderName: editType === "borrowed" ? lender : (lender || userDisplayName),
      borrowerName: editType === "lent" ? borrower : (borrower || userDisplayName),
      category: editCategory,
      amount: origAmt,
      remainingAmount: remAmt,
      dueDate: editDueDate || undefined,
      description: editDescription.trim() || undefined,
      status: isPaid ? "paid" : "active",
      loanTermType: editLoanTermType,
      interestType: editInterestType,
      interestRate: parseFloat(editInterestRate) || 0,
      interestRatePeriod: editInterestRatePeriod,
      stepRates: editInterestType === "step_rate" ? {
        firstPeriodYears: parseFloat(editStepFirstPeriodYears) || 3,
        firstPeriodRate: parseFloat(editStepFirstRate) || 2.5,
        afterPeriodRate: parseFloat(editStepAfterRate) || 5.75,
      } : undefined,
      paymentCycle: editPaymentCycle,
      paymentCycleDay: parseInt(editPaymentCycleDay) || 30,
      customPaymentCycleNote: editCustomPaymentCycleNote.trim() || undefined,
      minimumMonthlyPayment: parseFloat(editMinimumMonthlyPayment) || undefined,
    };

    await onUpdateDebt(updated);
    alert(`แก้ไขข้อมูลสัญญาหนี้สิน "${primaryName}" เรียบร้อยแล้ว!`);
    setEditingDebt(null);
  };

  // Group / Individual Payment Popup States
  const [payingGroupKey, setPayingGroupKey] = useState<string | null>(null);
  const [payingDebtId, setPayingDebtId] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentPrincipalAmount, setPaymentPrincipalAmount] = useState("");
  const [paymentInterestAmount, setPaymentInterestAmount] = useState("");
  const [paymentWalletId, setPaymentWalletId] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split("T")[0]);
  const [paymentNote, setPaymentNote] = useState("");

  // Expanded debt details (to see payment history in List View or inside Group)
  const [expandedDebtId, setExpandedDebtId] = useState<string | null>(null);

  // Set default wallet selections
  useMemo(() => {
    if (wallets.length > 0) {
      if (!walletId) setWalletId(wallets[0].id);
      if (!paymentWalletId) setPaymentWalletId(wallets[0].id);
    }
  }, [wallets, walletId, paymentWalletId]);

  // Overall Dashboard Calculations
  const totalBorrowed = useMemo(() => {
    return debts
      .filter(d => d.type === "borrowed" && d.status === "active")
      .reduce((sum, d) => sum + d.remainingAmount, 0);
  }, [debts]);

  const totalLent = useMemo(() => {
    return debts
      .filter(d => d.type === "lent" && d.status === "active")
      .reduce((sum, d) => sum + d.remainingAmount, 0);
  }, [debts]);

  // Helper to render debt interest & cycle badges
  const renderDebtBadges = (debt: Debt) => {
    const badges = [];

    // Loan term
    if (debt.loanTermType === "short_term") {
      badges.push(<span key="term" className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/20 text-[9px] font-bold">⚡ ระยะสั้น (&lt;1ปี)</span>);
    } else if (debt.loanTermType === "long_term") {
      badges.push(<span key="term" className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/20 text-[9px] font-bold">🏛️ ระยะยาว (≥1ปี)</span>);
    }

    // Interest rate
    if (!debt.interestType || debt.interestType === "none") {
      badges.push(<span key="interest" className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/20 text-[9px] font-bold">💚 ดอกเบี้ย 0%</span>);
    } else if (debt.interestType === "flat_rate") {
      badges.push(<span key="interest" className="px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 border border-purple-500/20 text-[9px] font-bold">📌 ดอกคงที่ {debt.interestRate}%{debt.interestRatePeriod === "month" ? "/เดือน" : "/ปี"}</span>);
    } else if (debt.interestType === "effective_rate") {
      badges.push(<span key="interest" className="px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/20 text-[9px] font-bold">📉 ลดต้นลดดอก {debt.interestRate}%{debt.interestRatePeriod === "month" ? "/เดือน" : "/ปี"}</span>);
    } else if (debt.interestType === "step_rate") {
      badges.push(<span key="interest" className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/20 text-[9px] font-bold">📈 {debt.stepRates?.firstPeriodYears || 3}ปีแรก {debt.stepRates?.firstPeriodRate}% แล้ว {debt.stepRates?.afterPeriodRate}%</span>);
    }

    // Payment cycle
    if (debt.paymentCycle === "monthly_day") {
      badges.push(<span key="cycle" className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/20 text-[9px] font-bold">📅 ทุกวันที่ {debt.paymentCycleDay || 30}</span>);
    } else if (debt.paymentCycle === "month_end") {
      badges.push(<span key="cycle" className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/20 text-[9px] font-bold">📅 ทุกสิ้นเดือน</span>);
    } else if (debt.paymentCycle === "every_30_days") {
      badges.push(<span key="cycle" className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/20 text-[9px] font-bold">📅 ทุก 30 วัน</span>);
    } else if (debt.paymentCycle === "weekly") {
      badges.push(<span key="cycle" className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/20 text-[9px] font-bold">📅 ทุกสัปดาห์</span>);
    } else if (debt.paymentCycle === "custom" && debt.customPaymentCycleNote) {
      badges.push(<span key="cycle" className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/20 text-[9px] font-bold">📅 {debt.customPaymentCycleNote}</span>);
    }

    // Minimum monthly payment
    if (debt.minimumMonthlyPayment && debt.minimumMonthlyPayment > 0) {
      badges.push(<span key="min_pay" className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/20 text-[9px] font-bold">💳 ขั้นต่ำ ฿{debt.minimumMonthlyPayment.toLocaleString()}/เดือน</span>);
    }

    // External AI attribution
    if (debt.createdByAI && debt.sourceAiName) {
      badges.push(<span key="ai_source" className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[9px] font-bold">🤖 จาก {debt.sourceAiName}</span>);
    }

    return badges;
  };

  // Helper to render Category Icon
  const renderCategoryIcon = (catName?: string) => {
    switch (catName) {
      case "บัตรเครดิต / บัตรกดเงินสด":
        return <CreditCard className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
      case "บ้านและที่ดิน / คอนโด":
        return <Home className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      case "ยานพาหนะ (รถยนต์/มอเตอร์ไซค์)":
        return <Car className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
      case "ประกันภัย / ประกันชีวิต":
        return <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
      case "อาหาร / ค่าน้ำค่าไฟ / อุปโภคบริโภค":
        return <Utensils className="w-3.5 h-3.5 text-orange-400 shrink-0" />;
      case "ยืมบุคคล / ญาติมิตร / เพื่อน":
        return <User className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
      case "กู้ยืมเพื่อการศึกษา (กยศ./กรอ.)":
        return <GraduationCap className="w-3.5 h-3.5 text-indigo-400 shrink-0" />;
      case "ผ่อนชำระสินค้า / อิเล็กทรอนิกส์":
        return <ShoppingBag className="w-3.5 h-3.5 text-pink-400 shrink-0" />;
      default:
        return <Landmark className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
    }
  };

  // Filtered Debts List
  const filteredDebts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return debts.filter(d => {
      // 1. Status Filter
      const matchStatus = d.status === activeSubTab;
      if (!matchStatus) return false;

      // 2. Type Filter
      const matchType = filterType === "all" || d.type === filterType;
      if (!matchType) return false;

      // 3. Category Filter
      const matchCategory = selectedCategory === "all" || d.category === selectedCategory;
      if (!matchCategory) return false;

      // 4. Search Query (Search Creditor, Debtor, Description, Category, Note)
      if (q) {
        const cName = (d.creditorDebtorName || "").toLowerCase();
        const lName = (d.lenderName || "").toLowerCase();
        const bName = (d.borrowerName || "").toLowerCase();
        const desc = (d.description || "").toLowerCase();
        const cat = (d.category || "").toLowerCase();
        
        const hasMatchingPayment = debtPayments
          .filter(p => p.debtId === d.id)
          .some(p => (p.note || "").toLowerCase().includes(q) || p.date.includes(q));

        const matchSearch = cName.includes(q) || lName.includes(q) || bName.includes(q) || desc.includes(q) || cat.includes(q) || hasMatchingPayment;
        if (!matchSearch) return false;
      }

      return true;
    });
  }, [debts, activeSubTab, filterType, selectedCategory, searchQuery, debtPayments]);

  // Grouping Logic by Creditor / Debtor Group
  const debtGroups = useMemo(() => {
    const map: Record<string, DebtGroup> = {};

    filteredDebts.forEach((debt) => {
      let gKey = "";
      let lName = debt.lenderName || "";
      let bName = debt.borrowerName || "";

      if (debt.type === "borrowed") {
        gKey = (lName || debt.creditorDebtorName || "เจ้าหนี้ทั่วไป").trim();
        if (!lName) lName = gKey;
        if (!bName) bName = "ฉัน (ผู้กู้)";
      } else {
        gKey = (bName || debt.creditorDebtorName || "ลูกหนี้ทั่วไป").trim();
        if (!bName) bName = gKey;
        if (!lName) lName = "ฉัน (ผู้ให้กู้)";
      }

      if (!map[gKey]) {
        map[gKey] = {
          groupKey: gKey,
          lenderName: lName,
          borrowerName: bName,
          type: debt.type,
          debts: [],
          totalAmount: 0,
          totalRemaining: 0,
          totalPaid: 0,
          categories: [],
          activeCount: 0,
          paidCount: 0,
        };
      }

      const grp = map[gKey];
      grp.debts.push(debt);
      grp.totalAmount += debt.amount;
      grp.totalRemaining += debt.remainingAmount;
      grp.totalPaid += (debt.amount - debt.remainingAmount);

      if (debt.status === "active") grp.activeCount += 1;
      else grp.paidCount += 1;

      if (debt.category && !grp.categories.includes(debt.category)) {
        grp.categories.push(debt.category);
      }
    });

    return Object.values(map);
  }, [filteredDebts]);

  // List of all active debt groups for repayment modal
  const activeDebtGroups = useMemo(() => {
    const activeMap: Record<string, { groupKey: string; type: "borrowed" | "lent"; remaining: number; debts: Debt[] }> = {};

    debts.filter(d => d.status === "active").forEach(debt => {
      let gKey = "";
      if (debt.type === "borrowed") {
        gKey = (debt.lenderName || debt.creditorDebtorName || "เจ้าหนี้ทั่วไป").trim();
      } else {
        gKey = (debt.borrowerName || debt.creditorDebtorName || "ลูกหนี้ทั่วไป").trim();
      }

      if (!activeMap[gKey]) {
        activeMap[gKey] = {
          groupKey: gKey,
          type: debt.type,
          remaining: 0,
          debts: []
        };
      }
      activeMap[gKey].remaining += debt.remainingAmount;
      activeMap[gKey].debts.push(debt);
    });

    return Object.values(activeMap);
  }, [debts]);

  // Helper to recalculate principal and interest breakdown
  const recalculatePaymentBreakdown = (debt: Debt | undefined, totalStr: string) => {
    const total = parseFloat(totalStr);
    if (isNaN(total) || total <= 0) {
      setPaymentPrincipalAmount("");
      setPaymentInterestAmount("");
      return;
    }

    if (!debt || !debt.interestType || debt.interestType === "none") {
      setPaymentPrincipalAmount(total.toString());
      setPaymentInterestAmount("0");
      return;
    }

    // Estimate monthly interest
    let rate = 0;
    if (debt.interestType === "flat_rate" || debt.interestType === "effective_rate") {
      rate = debt.interestRate || 0;
    } else if (debt.interestType === "step_rate") {
      rate = debt.stepRates?.firstPeriodRate || 2.5;
    }

    const isMonthly = debt.interestRatePeriod === "month";
    const monthlyRateFraction = isMonthly ? rate / 100 : (rate / 100) / 12;
    const estimatedInterest = Math.round(debt.remainingAmount * monthlyRateFraction);

    const clampedInterest = Math.min(estimatedInterest, total);
    const calculatedPrincipal = Math.max(0, total - clampedInterest);

    setPaymentInterestAmount(clampedInterest.toString());
    setPaymentPrincipalAmount(calculatedPrincipal.toString());
  };

  // Create New Debt Contract
  const handleCreateDebt = async (e: FormEvent) => {
    e.preventDefault();

    const lender = lenderName.trim();
    const borrower = borrowerName.trim();

    if (type === "borrowed" && !lender) {
      alert("กรุณาระบุชื่อเจ้าหนี้ (บุคคล หรือ ธนาคาร)");
      return;
    }
    if (type === "lent" && !borrower) {
      alert("กรุณาระบุชื่อลูกหนี้");
      return;
    }

    const debtAmount = parseFloat(amount);
    if (isNaN(debtAmount) || debtAmount <= 0) {
      alert("กรุณาระบุจำนวนเงินกู้ยืมที่มากกว่า 0");
      return;
    }

    if (linkToWallet && !walletId) {
      alert("กรุณาเลือกกระเป๋าเงินเพื่อผูกรายการ");
      return;
    }

    // Check balance if lending money
    if (linkToWallet && type === "lent") {
      const balance = walletBalances[walletId] ?? 0;
      const targetW = wallets.find(w => w.id === walletId);
      if (targetW && targetW.type !== "credit" && balance < debtAmount) {
        alert(`⚠️ ไม่สามารถให้กู้ยืมได้เนื่องจาก "ยอดคงเหลือในกระเป๋าไม่เพียงพอ"!\n\nยอดเงินปัจจุบัน: ฿${balance.toLocaleString()}\nยอดที่ต้องการให้กู้ยืม: ฿${debtAmount.toLocaleString()}`);
        return;
      }
    }

    const userDisplayName = currentUser?.trim() || "ผู้ใช้";
    const primaryName = type === "borrowed" ? lender : borrower;

    const newDebt: Debt = {
      id: "debt-" + Date.now(),
      type,
      creditorDebtorName: primaryName,
      lenderName: type === "borrowed" ? lender : (lender || userDisplayName),
      borrowerName: type === "lent" ? borrower : (borrower || userDisplayName),
      category: category || "สินเชื่อส่วนบุคคล / สินเชื่อธนาคาร",
      amount: debtAmount,
      remainingAmount: debtAmount,
      description: description.trim() || undefined,
      dueDate: dueDate || undefined,
      status: "active",
      loanTermType,
      interestType,
      interestRate: parseFloat(interestRate) || 0,
      interestRatePeriod,
      stepRates: interestType === "step_rate" ? {
        firstPeriodYears: parseFloat(stepFirstPeriodYears) || 3,
        firstPeriodRate: parseFloat(stepFirstRate) || 2.5,
        afterPeriodRate: parseFloat(stepAfterRate) || 5.75,
      } : undefined,
      paymentCycle,
      paymentCycleDay: parseInt(paymentCycleDay) || 30,
      customPaymentCycleNote: customPaymentCycleNote.trim() || undefined,
      minimumMonthlyPayment: parseFloat(minimumMonthlyPayment) || undefined,
      createdAt: new Date().toISOString(),
    };

    await onAddDebt(newDebt, linkToWallet ? walletId : undefined);

    // Reset Form
    setLenderName("");
    setBorrowerName("");
    setAmount("");
    setDescription("");
    setDueDate("");
    setMinimumMonthlyPayment("");
    setInterestRate("0");
    setInterestType("none");
    setLoanTermType("short_term");
    setPaymentCycle("monthly_day");
    setPaymentCycleDay("30");
    setCustomPaymentCycleNote("");
    setLinkToWallet(false);
    setShowAddForm(false);
  };

  // Open Repayment Modal for a specific group or contract
  const openRepaymentModalForGroup = (groupKey: string) => {
    setPayingGroupKey(groupKey);
    const grp = activeDebtGroups.find(g => g.groupKey === groupKey);
    if (grp && grp.debts.length > 0) {
      const selectedD = grp.debts[0];
      setPayingDebtId(selectedD.id);
      setPaymentAmount(selectedD.remainingAmount.toString());
      recalculatePaymentBreakdown(selectedD, selectedD.remainingAmount.toString());
    } else {
      setPayingDebtId(null);
      setPaymentAmount("");
      setPaymentPrincipalAmount("");
      setPaymentInterestAmount("");
    }
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setPaymentNote("");
    if (wallets.length > 0) {
      setPaymentWalletId(wallets[0].id);
    }
  };

  const openRepaymentModalForDebt = (debt: Debt) => {
    let gKey = "";
    if (debt.type === "borrowed") {
      gKey = (debt.lenderName || debt.creditorDebtorName || "เจ้าหนี้ทั่วไป").trim();
    } else {
      gKey = (debt.borrowerName || debt.creditorDebtorName || "ลูกหนี้ทั่วไป").trim();
    }
    setPayingGroupKey(gKey);
    setPayingDebtId(debt.id);
    setPaymentAmount(debt.remainingAmount.toString());
    recalculatePaymentBreakdown(debt, debt.remainingAmount.toString());
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setPaymentNote("");
    if (wallets.length > 0) {
      setPaymentWalletId(wallets[0].id);
    }
  };

  // Handle Debt Payment Submission
  const handlePaySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!payingGroupKey) return;

    const payAmt = parseFloat(paymentAmount);
    if (isNaN(payAmt) || payAmt <= 0) {
      alert("กรุณากรอกจำนวนเงินชำระหนี้ที่มากกว่า 0");
      return;
    }

    const principalAmt = parseFloat(paymentPrincipalAmount) || 0;
    const interestAmt = parseFloat(paymentInterestAmount) || 0;

    if (Math.abs((principalAmt + interestAmt) - payAmt) > 0.01) {
      alert(`⚠️ ยอดชำระรวม (฿${payAmt.toLocaleString()}) ต้องเท่ากับ เงินต้น (฿${principalAmt.toLocaleString()}) + ดอกเบี้ย (฿${interestAmt.toLocaleString()})\n\nปัจจุบันรวมได้: ฿${(principalAmt + interestAmt).toLocaleString()}`);
      return;
    }

    if (!paymentWalletId) {
      alert("กรุณาเลือกกระเป๋าเงินสำหรับทำรายการ");
      return;
    }

    const currentGroup = activeDebtGroups.find(g => g.groupKey === payingGroupKey);
    if (!currentGroup || currentGroup.debts.length === 0) {
      alert("ไม่พบรายการหนี้สินที่สามารถชำระได้ในกลุ่มนี้");
      return;
    }

    // Determine target debt
    let targetDebt: Debt | undefined;
    if (payingDebtId && payingDebtId !== "AUTO_GROUP") {
      targetDebt = currentGroup.debts.find(d => d.id === payingDebtId);
    }
    if (!targetDebt) {
      targetDebt = currentGroup.debts[0];
    }

    if (principalAmt > targetDebt.remainingAmount) {
      alert(`⚠️ ยอดชำระเงินต้น (฿${principalAmt.toLocaleString()}) สูงกว่ายอดเงินต้นคงค้างของสัญญานี้ (ยอดคงค้าง: ฿${targetDebt.remainingAmount.toLocaleString()})`);
      return;
    }

    // Check Wallet Balance for borrowed debt repayment
    if (targetDebt.type === "borrowed") {
      const balance = walletBalances[paymentWalletId] ?? 0;
      const targetW = wallets.find(w => w.id === paymentWalletId);
      if (targetW && targetW.type !== "credit" && balance < payAmt) {
        alert(`⚠️ ไม่สามารถชำระหนี้ได้เนื่องจาก "ยอดคงเหลือในกระเป๋าไม่เพียงพอ"!\n\nกระเป๋าเงิน: ${targetW.name}\nยอดคงเหลือในปัจจุบัน: ฿${balance.toLocaleString()}\nยอดที่ต้องการชำระคืน: ฿${payAmt.toLocaleString()}`);
        return;
      }
    }

    const newPayment: DebtPayment = {
      id: "pay-" + Date.now(),
      debtId: targetDebt.id,
      amount: payAmt,
      principalAmount: principalAmt,
      interestAmount: interestAmt,
      walletId: paymentWalletId,
      date: paymentDate,
      note: paymentNote.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    await onAddDebtPayment(newPayment, payAmt);

    // Reset payment states
    setPayingGroupKey(null);
    setPayingDebtId(null);
    setPaymentAmount("");
    setPaymentPrincipalAmount("");
    setPaymentInterestAmount("");
    setPaymentNote("");
  };

  const formatRemainingYMD = (dueDateStr?: string) => {
    if (!dueDateStr) return null;
    const due = new Date(dueDateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);

    if (isNaN(due.getTime())) return null;

    const diffMs = due.getTime() - today.getTime();
    const totalDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (totalDays < 0) {
      const pastDays = Math.abs(totalDays);
      if (pastDays >= 30) {
        let y = today.getFullYear() - due.getFullYear();
        let m = today.getMonth() - due.getMonth();
        let d = today.getDate() - due.getDate();
        if (d < 0) {
          m -= 1;
          const prevMonthDays = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
          d += prevMonthDays;
        }
        if (m < 0) {
          y -= 1;
          m += 12;
        }
        const parts = [];
        if (y > 0) parts.push(`${y} ปี`);
        if (m > 0) parts.push(`${m} เดือน`);
        if (d > 0 || parts.length === 0) parts.push(`${d} วัน`);
        return { text: `เกินกำหนด (${parts.join(" ")})`, totalDays, isOverdue: true };
      }
      return { text: `เกินกำหนด (${pastDays} วัน)`, totalDays, isOverdue: true };
    }

    if (totalDays === 0) {
      return { text: "ครบกำหนดวันนี้", totalDays: 0, isOverdue: false };
    }

    let y = due.getFullYear() - today.getFullYear();
    let m = due.getMonth() - today.getMonth();
    let d = due.getDate() - today.getDate();

    if (d < 0) {
      m -= 1;
      const prevMonthDays = new Date(due.getFullYear(), due.getMonth(), 0).getDate();
      d += prevMonthDays;
    }
    if (m < 0) {
      y -= 1;
      m += 12;
    }

    const parts = [];
    if (y > 0) parts.push(`${y} ปี`);
    if (m > 0) parts.push(`${m} เดือน`);
    if (d > 0 || parts.length === 0) parts.push(`${d} วัน`);

    return { text: parts.join(" "), totalDays, isOverdue: false };
  };

  const getDaysRemaining = (dueDateStr?: string) => {
    if (!dueDateStr) return null;
    const due = new Date(dueDateStr);
    const today = new Date();
    today.setHours(0,0,0,0);
    due.setHours(0,0,0,0);
    const diffTime = due.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const toggleGroupExpand = (key: string) => {
    setExpandedGroupKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div id="debt-manager-container" className="space-y-6">
      {/* 1. Debt Dashboard Summaries */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div id="summary-borrowed-card" className="bg-gradient-to-br from-rose-500/10 via-rose-600/5 to-transparent border border-rose-500/20 rounded-3xl p-5 shadow-lg relative overflow-hidden">
          <div className="absolute top-4 right-4 p-2 bg-rose-500/10 rounded-xl text-rose-400">
            <Landmark className="w-5 h-5" />
          </div>
          <span className="text-[10px] text-rose-300 font-bold uppercase tracking-widest block mb-1">🔴 ยอดรวมหนี้ที่เราค้างเขา (Borrowed)</span>
          <h4 className="text-2xl font-extrabold text-rose-400">
            ฿{totalBorrowed.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h4>
          <p className="text-[10px] text-slate-400 mt-2">ยอดหนี้สินทั้งหมดที่คุณยืมมาและยังค้างชำระอยู่</p>
        </div>

        <div id="summary-lent-card" className="bg-gradient-to-br from-emerald-500/10 via-emerald-600/5 to-transparent border border-emerald-500/20 rounded-3xl p-5 shadow-lg relative overflow-hidden">
          <div className="absolute top-4 right-4 p-2 bg-emerald-500/10 rounded-xl text-emerald-400">
            <User className="w-5 h-5" />
          </div>
          <span className="text-[10px] text-emerald-300 font-bold uppercase tracking-widest block mb-1">🟢 ยอดรวมหนี้ที่เขาค้างเรา (Lent)</span>
          <h4 className="text-2xl font-extrabold text-emerald-400">
            ฿{totalLent.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h4>
          <p className="text-[10px] text-slate-400 mt-2">ยอดรวมเงินที่คุณให้ยืมไป และลูกหนี้ยังคงค้างชำระอยู่</p>
        </div>

        <div id="summary-net-card" className="bg-gradient-to-br from-indigo-500/10 via-indigo-600/5 to-transparent border border-indigo-500/20 rounded-3xl p-5 shadow-lg relative overflow-hidden">
          <div className="absolute top-4 right-4 p-2 bg-indigo-500/10 rounded-xl text-indigo-400">
            <AlertCircle className="w-5 h-5" />
          </div>
          <span className="text-[10px] text-indigo-300 font-bold uppercase tracking-widest block mb-1">🔵 ดุลยภาพหนี้สินสุทธิ (Net Balance)</span>
          <h4 className={`text-2xl font-extrabold ${(totalLent - totalBorrowed) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            { (totalLent - totalBorrowed) >= 0 ? '+' : '' }฿{(totalLent - totalBorrowed).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h4>
          <p className="text-[10px] text-slate-400 mt-2">หักล้างหนี้สินและลูกหนี้ทั้งหมด (บวกคือรับมากกว่าจ่าย)</p>
        </div>
      </div>

      {/* 2. Search & Controls Bar */}
      <div className="bg-white/5 border border-white/10 p-5 rounded-3xl space-y-4 shadow-md">
        {/* Search input line */}
        <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
          {/* Search Box */}
          <div className="relative w-full md:w-96">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="🔍 พิมพ์ค้นหาประวัติเจ้าหนี้, ธนาคาร, ชื่อลูกหนี้, หมายเหตุ..."
              className="w-full pl-10 pr-4 py-2 bg-[#121826] border border-white/10 rounded-2xl text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-indigo-500 transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-2.5 text-xs text-slate-400 hover:text-white"
              >
                ✕
              </button>
            )}
          </div>

          {/* Create Debt Button */}
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="w-full md:w-auto py-2.5 px-5 bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold rounded-2xl text-xs flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            บันทึกสัญญาเงินกู้ยืม / หนี้สินใหม่
          </button>
        </div>

        {/* View mode toggle + Filters row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/5">
          {/* Active vs Paid SubTab + ViewMode */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 bg-black/30 border border-white/10 rounded-2xl">
              <button
                onClick={() => setActiveSubTab("active")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeSubTab === "active" ? "bg-indigo-600 text-white shadow-xs" : "text-slate-400 hover:text-white"
                }`}
              >
                📋 หนี้สินค้างอยู่
              </button>
              <button
                onClick={() => setActiveSubTab("paid")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeSubTab === "paid" ? "bg-indigo-600 text-white shadow-xs" : "text-slate-400 hover:text-white"
                }`}
              >
                ✅ ชำระหมดแล้ว
              </button>
            </div>

            {/* View Mode Toggle */}
            <div className="flex items-center p-1 bg-black/30 border border-white/10 rounded-2xl">
              <button
                onClick={() => setViewMode("grouped")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                  viewMode === "grouped" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-400 hover:text-white"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                รวมกลุ่มเจ้าหนี้/ลูกหนี้
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                  viewMode === "list" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-400 hover:text-white"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                รายการสัญญาเดี่ยว
              </button>
            </div>
          </div>

          {/* Filters dropdowns */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Type Filter */}
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as any)}
              className="px-3 py-1.5 bg-[#121826] border border-white/10 rounded-xl text-xs font-semibold text-slate-200 focus:outline-hidden cursor-pointer"
            >
              <option value="all">สถานะทั้งหมด</option>
              <option value="borrowed">🔴 เราติดหนี้เขา</option>
              <option value="lent">🟢 เขาค้างเงินเรา</option>
            </select>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-1.5 bg-[#121826] border border-white/10 rounded-xl text-xs font-semibold text-slate-200 focus:outline-hidden cursor-pointer"
            >
              <option value="all">หมวดหมู่ทั้งหมด</option>
              {DEBT_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 3. New Debt Contract Form Modal/Panel */}
      {showAddForm && (
        <form id="add-debt-form" onSubmit={handleCreateDebt} className="bg-[#111827] border border-emerald-500/30 p-6 rounded-3xl shadow-2xl space-y-5 animate-fade-in relative">
          <div className="flex justify-between items-center pb-3 border-b border-white/10">
            <h3 className="font-extrabold text-white text-base flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              <span>บันทึกสัญญาเงินกู้ยืม / หนี้สินใหม่</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-slate-400 hover:text-white text-xs font-bold"
            >
              ปิด [X]
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Debt type selection */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2">ประเภทสัญญาหนี้สิน *</label>
              <div className="grid grid-cols-2 gap-2 p-1.5 bg-black/40 rounded-2xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setType("borrowed")}
                  className={`py-2 rounded-xl text-xs font-extrabold transition-all ${
                    type === "borrowed" ? "bg-rose-500 text-white shadow-md" : "text-slate-400 hover:text-white"
                  }`}
                >
                  🔴 เรายืมเขา (เราเป็นลูกหนี้)
                </button>
                <button
                  type="button"
                  onClick={() => setType("lent")}
                  className={`py-2 rounded-xl text-xs font-extrabold transition-all ${
                    type === "lent" ? "bg-emerald-500 text-white shadow-md" : "text-slate-400 hover:text-white"
                  }`}
                >
                  🟢 เขามายืมเรา (เขาเป็นลูกหนี้)
                </button>
              </div>
            </div>

            {/* Category selection */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2">ประเภทหนี้สิน / วัตถุประสงค์ *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#1f2937] border border-white/10 rounded-2xl text-white text-xs font-semibold focus:outline-hidden focus:border-emerald-500 cursor-pointer"
                required
              >
                {DEBT_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Lender Name */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-xs font-bold text-slate-300">
                  {type === "borrowed" ? "🏦 ชื่อเจ้าหนี้ (บุคคล/ธนาคาร/สถาบันการเงิน) *" : "👤 ชื่อผู้ให้กู้ (เรา หรือชื่อตัวแทน)"}
                </label>
                <span className="text-[10px] text-slate-400">🔍 พิมพ์ค้นหาประวัติได้</span>
              </div>
              <input
                type="text"
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
                list="debt-lender-history-list"
                placeholder={type === "borrowed" ? "พิมพ์ค้นหาเจ้าหนี้ เช่น ธนาคารกสิกรไทย, น้าสมชาย" : `เช่น ${currentUser || "ผู้ใช้"}`}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-hidden text-xs font-medium"
                required={type === "borrowed"}
              />
              <datalist id="debt-lender-history-list">
                {lenderHistory.map((name, i) => (
                  <option key={i} value={name} />
                ))}
              </datalist>
            </div>

            {/* Borrower Name */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-xs font-bold text-slate-300">
                  {type === "lent" ? "👤 ชื่อลูกหนี้ (ผู้กู้ยืมเงินเรา) *" : "👤 ชื่อผู้กู้ (เรา หรือชื่อบัญชี)"}
                </label>
                <span className="text-[10px] text-slate-400">🔍 พิมพ์ค้นหาประวัติได้</span>
              </div>
              <input
                type="text"
                value={borrowerName}
                onChange={(e) => setBorrowerName(e.target.value)}
                list="debt-borrower-history-list"
                placeholder={type === "lent" ? "พิมพ์ค้นหาลูกหนี้ เช่น นายสมยศ, เพื่อนอั้ม" : `เช่น ${currentUser || "ผู้ใช้"}`}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-hidden text-xs font-medium"
                required={type === "lent"}
              />
              <datalist id="debt-borrower-history-list">
                {borrowerHistory.map((name, i) => (
                  <option key={i} value={name} />
                ))}
              </datalist>
            </div>

            {/* Amount */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">จำนวนเงินกู้ยืมเริ่มต้น (บาท) *</label>
              <input
                type="number"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs font-bold text-emerald-400"
                required
              />
            </div>

            {/* Loan Term Type (กู้ระยะสั้น / กู้ระยะยาว) */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2">ระยะเวลาเงินกู้ยืม *</label>
              <div className="grid grid-cols-2 gap-2 p-1.5 bg-black/40 rounded-2xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setLoanTermType("short_term")}
                  className={`py-2 rounded-xl text-xs font-bold transition-all ${
                    loanTermType === "short_term" ? "bg-amber-500 text-slate-950 font-extrabold shadow-md" : "text-slate-400 hover:text-white"
                  }`}
                >
                  ⚡ กู้ระยะสั้น (&lt; 1 ปี)
                </button>
                <button
                  type="button"
                  onClick={() => setLoanTermType("long_term")}
                  className={`py-2 rounded-xl text-xs font-bold transition-all ${
                    loanTermType === "long_term" ? "bg-indigo-600 text-white font-extrabold shadow-md" : "text-slate-400 hover:text-white"
                  }`}
                >
                  🏛️ กู้ระยะยาว (≥ 1 ปี)
                </button>
              </div>
            </div>

            {/* Interest System */}
            <div className="md:col-span-2 bg-black/30 p-4 rounded-2xl border border-white/10 space-y-3">
              <label className="block text-xs font-extrabold text-indigo-300">
                📈 ระบบดอกเบี้ยและอัตราดอกเบี้ย
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setInterestType("none")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-left ${
                    interestType === "none" ? "bg-emerald-500/20 border-emerald-500 text-emerald-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  💚 ไม่มีดอกเบี้ย (0%)
                </button>
                <button
                  type="button"
                  onClick={() => setInterestType("flat_rate")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-left ${
                    interestType === "flat_rate" ? "bg-purple-500/20 border-purple-500 text-purple-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  📌 ดอกเบี้ยคงที่ (Flat Rate)
                </button>
                <button
                  type="button"
                  onClick={() => setInterestType("effective_rate")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-left ${
                    interestType === "effective_rate" ? "bg-blue-500/20 border-blue-500 text-blue-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  📉 ลดต้นลดดอก (Effective)
                </button>
                <button
                  type="button"
                  onClick={() => setInterestType("step_rate")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-left ${
                    interestType === "step_rate" ? "bg-amber-500/20 border-amber-500 text-amber-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  📈 ช่วง 3 ปีแรก / หลังจากนั้น
                </button>
              </div>

              {/* Rates input based on interestType */}
              {(interestType === "flat_rate" || interestType === "effective_rate") && (
                <div className="flex items-center gap-2 pt-2 animate-fade-in">
                  <div className="flex-1">
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">อัตราดอกเบี้ย (%)</label>
                    <input
                      type="number"
                      step="any"
                      value={interestRate}
                      onChange={(e) => setInterestRate(e.target.value)}
                      placeholder="เช่น 5.5"
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold"
                    />
                  </div>
                  <div className="w-36">
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">หน่วยเวลา</label>
                    <select
                      value={interestRatePeriod}
                      onChange={(e) => setInterestRatePeriod(e.target.value as "year" | "month")}
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold cursor-pointer"
                    >
                      <option value="year">% ต่อปี</option>
                      <option value="month">% ต่อเดือน</option>
                    </select>
                  </div>
                </div>
              )}

              {interestType === "step_rate" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 animate-fade-in">
                  <div>
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">จำนวนปีช่วงแรก (ปี)</label>
                    <input
                      type="number"
                      value={stepFirstPeriodYears}
                      onChange={(e) => setStepFirstPeriodYears(e.target.value)}
                      placeholder="3"
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">ดอกเบี้ยช่วงแรก (% ต่อปี)</label>
                    <input
                      type="number"
                      step="any"
                      value={stepFirstRate}
                      onChange={(e) => setStepFirstRate(e.target.value)}
                      placeholder="2.50"
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold text-amber-300"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">ดอกเบี้ยหลังจากนั้น (% ต่อปี)</label>
                    <input
                      type="number"
                      step="any"
                      value={stepAfterRate}
                      onChange={(e) => setStepAfterRate(e.target.value)}
                      placeholder="5.75"
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold text-rose-300"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Payment Schedule / Cycle */}
            <div className="md:col-span-2 bg-black/30 p-4 rounded-2xl border border-white/10 space-y-3">
              <label className="block text-xs font-extrabold text-emerald-300">
                📅 กำหนดรอบการชำระเงิน (Cycle)
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                {[
                  { id: "monthly_day", label: "ทุกวันที่ระบุ" },
                  { id: "month_end", label: "ทุกวันสิ้นเดือน" },
                  { id: "every_30_days", label: "ทุก 30 วัน" },
                  { id: "weekly", label: "ทุกสัปดาห์" },
                  { id: "custom", label: "กำหนดเอง" },
                  { id: "none", label: "ชำระตามสะดวก" },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPaymentCycle(item.id as any)}
                    className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-all text-center ${
                      paymentCycle === item.id ? "bg-emerald-500/20 border-emerald-500 text-emerald-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {paymentCycle === "monthly_day" && (
                <div className="flex items-center gap-3 pt-1 animate-fade-in">
                  <span className="text-xs text-slate-300 font-semibold">ชำระทุกวันที่:</span>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={paymentCycleDay}
                    onChange={(e) => setPaymentCycleDay(e.target.value)}
                    className="w-20 px-3 py-1.5 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold text-center"
                  />
                  <span className="text-xs text-slate-400">ของทุกเดือน (เช่น วันที่ 30 หรือ วันที่ 5)</span>
                </div>
              )}

              {paymentCycle === "custom" && (
                <div className="pt-1 animate-fade-in">
                  <input
                    type="text"
                    value={customPaymentCycleNote}
                    onChange={(e) => setCustomPaymentCycleNote(e.target.value)}
                    placeholder="ระบุเงื่อนไขรอบชำระ เช่น ชำระทุกไตรมาส, ทุกๆ 2 เดือน"
                    className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-semibold"
                  />
                </div>
              )}
            </div>

            {/* Minimum Monthly Payment */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">💳 ยอดชำระขั้นต่ำต่อเดือน (บาท)</label>
              <input
                type="number"
                step="any"
                value={minimumMonthlyPayment}
                onChange={(e) => setMinimumMonthlyPayment(e.target.value)}
                placeholder="เช่น 1,000 (ระบุ 0 หรือเว้นว่างหากไม่มี)"
                className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold focus:outline-hidden"
              />
            </div>

            {/* Due Date */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">📅 วันครบกำหนดชำระงวดถัดไป / วันหมดสัญญา</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs cursor-pointer focus:outline-hidden"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">หมายเหตุ / รายละเอียดสัญญาเพิ่มเติม</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="เช่น เลขที่สัญญา #1234, ดอกเบี้ย 1.5% ต่อปี, ซื้อสินค้า"
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs"
            />
          </div>

          {/* Link Wallet */}
          <div className="bg-[#1f2937]/80 p-4 rounded-2xl border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-extrabold text-white block">🔗 เชื่อมโยงกระเป๋าเงินอัตโนมัติ</span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {type === "borrowed" 
                    ? "บันทึกยอดเงินกู้เข้ากระเป๋าตังเป็น รายรับ ทันที" 
                    : "บันทึกยอดเงินที่ให้ยืมออกจากกระเป๋าตังเป็น รายจ่าย ทันที"}
                </span>
              </div>
              <input
                type="checkbox"
                checked={linkToWallet}
                onChange={(e) => setLinkToWallet(e.target.checked)}
                className="w-4 h-4 text-emerald-500 bg-white/5 border-white/10 rounded-xs focus:ring-emerald-500 cursor-pointer"
              />
            </div>

            {linkToWallet && wallets.length > 0 && (
              <div className="pt-2 animate-fade-in">
                <label className="block text-[10px] font-bold text-slate-400 mb-1.5 uppercase">
                  {type === "borrowed" ? "กระเป๋าที่รับเงินกู้ (รายรับ)" : "กระเป๋าที่จ่ายเงินให้ยืม (รายจ่าย)"}
                </label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#111827] border border-white/10 rounded-xl text-xs font-semibold text-white focus:outline-hidden cursor-pointer"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.icon} {w.name} (คงเหลือ: ฿{(walletBalances[w.id] ?? 0).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Form buttons */}
          <div className="flex gap-2 justify-end pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="py-2 px-4 bg-white/10 hover:bg-white/15 text-slate-300 font-bold rounded-xl text-xs cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="py-2 px-5 bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold rounded-xl text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Check className="w-4 h-4" />
              ยืนยันบันทึกสัญญาหนี้สิน
            </button>
          </div>
        </form>
      )}

      {/* 3.5 Edit Debt Contract Modal */}
      {editingDebt && (
        <form id="edit-debt-form" onSubmit={handleUpdateDebtSubmit} className="bg-[#111827] border border-amber-500/40 p-6 rounded-3xl shadow-2xl space-y-5 animate-scale-up relative">
          <div className="flex justify-between items-center pb-3 border-b border-amber-500/30">
            <h3 className="font-extrabold text-white text-base flex items-center gap-2">
              <Edit className="w-5 h-5 text-amber-400" />
              <span>แก้ไขสัญญาเงินกู้ยืม / หนี้สิน: <span className="text-emerald-400">{editingDebt.creditorDebtorName}</span></span>
            </h3>
            <button
              type="button"
              onClick={() => setEditingDebt(null)}
              className="text-slate-400 hover:text-white text-xs font-bold"
            >
              ปิด [X]
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Debt type selection */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2">ประเภทสัญญาหนี้สิน *</label>
              <div className="grid grid-cols-2 gap-2 p-1.5 bg-black/40 rounded-2xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setEditType("borrowed")}
                  className={`py-2 rounded-xl text-xs font-extrabold transition-all ${
                    editType === "borrowed" ? "bg-rose-500 text-white shadow-md" : "text-slate-400 hover:text-white"
                  }`}
                >
                  🔴 เรายืมเขา (เราเป็นลูกหนี้)
                </button>
                <button
                  type="button"
                  onClick={() => setEditType("lent")}
                  className={`py-2 rounded-xl text-xs font-extrabold transition-all ${
                    editType === "lent" ? "bg-emerald-500 text-white shadow-md" : "text-slate-400 hover:text-white"
                  }`}
                >
                  🟢 เขามายืมเรา (เขาเป็นลูกหนี้)
                </button>
              </div>
            </div>

            {/* Category selection */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2">ประเภทหนี้สิน / วัตถุประสงค์ *</label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="w-full px-3 py-2.5 bg-[#1f2937] border border-white/10 rounded-2xl text-white text-xs font-semibold focus:outline-hidden focus:border-amber-500 cursor-pointer"
                required
              >
                {DEBT_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Lender Name */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-xs font-bold text-slate-300">
                  {editType === "borrowed" ? "🏦 ชื่อเจ้าหนี้ (บุคคล/ธนาคาร/สถาบันการเงิน) *" : "👤 ชื่อผู้ให้กู้ (เรา หรือชื่อตัวแทน)"}
                </label>
                <span className="text-[10px] text-slate-400">🔍 ค้นหาประวัติ</span>
              </div>
              <input
                type="text"
                value={editLenderName}
                onChange={(e) => setEditLenderName(e.target.value)}
                list="debt-lender-history-list"
                placeholder={editType === "borrowed" ? "เช่น ธนาคารกสิกรไทย, อิออน, น้าสมชาย" : `เช่น ${currentUser || "ผู้ใช้"}`}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-hidden text-xs font-medium"
                required={editType === "borrowed"}
              />
            </div>

            {/* Borrower Name */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-xs font-bold text-slate-300">
                  {editType === "lent" ? "👤 ชื่อลูกหนี้ (ผู้กู้ยืมเงินเรา) *" : "👤 ชื่อผู้กู้ (เรา หรือชื่อบัญชี)"}
                </label>
                <span className="text-[10px] text-slate-400">🔍 ค้นหาประวัติ</span>
              </div>
              <input
                type="text"
                value={editBorrowerName}
                onChange={(e) => setEditBorrowerName(e.target.value)}
                list="debt-borrower-history-list"
                placeholder={editType === "lent" ? "เช่น เพื่อนสนิทอั้ม, สมยศ, สมชาย" : `เช่น ${currentUser || "ผู้ใช้"}`}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-hidden text-xs font-medium"
                required={editType === "lent"}
              />
            </div>

            {/* Original Amount */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">ยอดกู้ยืมรวมเริ่มต้น (บาท) *</label>
              <input
                type="number"
                step="any"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs font-bold text-amber-400"
                required
              />
            </div>

            {/* Remaining Amount */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">ยอดค้างชำระคงเหลือปัจจุบัน (บาท) *</label>
              <input
                type="number"
                step="any"
                value={editRemainingAmount}
                onChange={(e) => setEditRemainingAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs font-bold text-rose-400"
                required
              />
            </div>

            {/* Due Date */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">📅 วันครบกำหนดชำระ (ถ้ามี)</label>
              <input
                type="date"
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs cursor-pointer focus:outline-hidden"
              />
            </div>

            {/* Edit Loan Term Type */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2">ระยะเวลาเงินกู้ยืม *</label>
              <div className="grid grid-cols-2 gap-2 p-1.5 bg-black/40 rounded-2xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setEditLoanTermType("short_term")}
                  className={`py-2 rounded-xl text-xs font-bold transition-all ${
                    editLoanTermType === "short_term" ? "bg-amber-500 text-slate-950 font-extrabold shadow-md" : "text-slate-400 hover:text-white"
                  }`}
                >
                  ⚡ กู้ระยะสั้น (&lt; 1 ปี)
                </button>
                <button
                  type="button"
                  onClick={() => setEditLoanTermType("long_term")}
                  className={`py-2 rounded-xl text-xs font-bold transition-all ${
                    editLoanTermType === "long_term" ? "bg-indigo-600 text-white font-extrabold shadow-md" : "text-slate-400 hover:text-white"
                  }`}
                >
                  🏛️ กู้ระยะยาว (≥ 1 ปี)
                </button>
              </div>
            </div>

            {/* Edit Interest System */}
            <div className="md:col-span-2 bg-black/30 p-4 rounded-2xl border border-white/10 space-y-3">
              <label className="block text-xs font-extrabold text-indigo-300">
                📈 ระบบดอกเบี้ยและอัตราดอกเบี้ย
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setEditInterestType("none")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-left ${
                    editInterestType === "none" ? "bg-emerald-500/20 border-emerald-500 text-emerald-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  💚 ไม่มีดอกเบี้ย (0%)
                </button>
                <button
                  type="button"
                  onClick={() => setEditInterestType("flat_rate")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-left ${
                    editInterestType === "flat_rate" ? "bg-purple-500/20 border-purple-500 text-purple-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  📌 ดอกเบี้ยคงที่ (Flat Rate)
                </button>
                <button
                  type="button"
                  onClick={() => setEditInterestType("effective_rate")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-left ${
                    editInterestType === "effective_rate" ? "bg-blue-500/20 border-blue-500 text-blue-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  📉 ลดต้นลดดอก (Effective)
                </button>
                <button
                  type="button"
                  onClick={() => setEditInterestType("step_rate")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-left ${
                    editInterestType === "step_rate" ? "bg-amber-500/20 border-amber-500 text-amber-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  📈 ช่วง 3 ปีแรก / หลังจากนั้น
                </button>
              </div>

              {(editInterestType === "flat_rate" || editInterestType === "effective_rate") && (
                <div className="flex items-center gap-2 pt-2 animate-fade-in">
                  <div className="flex-1">
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">อัตราดอกเบี้ย (%)</label>
                    <input
                      type="number"
                      step="any"
                      value={editInterestRate}
                      onChange={(e) => setEditInterestRate(e.target.value)}
                      placeholder="เช่น 5.5"
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold"
                    />
                  </div>
                  <div className="w-36">
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">หน่วยเวลา</label>
                    <select
                      value={editInterestRatePeriod}
                      onChange={(e) => setEditInterestRatePeriod(e.target.value as "year" | "month")}
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold cursor-pointer"
                    >
                      <option value="year">% ต่อปี</option>
                      <option value="month">% ต่อเดือน</option>
                    </select>
                  </div>
                </div>
              )}

              {editInterestType === "step_rate" && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 animate-fade-in">
                  <div>
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">จำนวนปีช่วงแรก (ปี)</label>
                    <input
                      type="number"
                      value={editStepFirstPeriodYears}
                      onChange={(e) => setEditStepFirstPeriodYears(e.target.value)}
                      placeholder="3"
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">ดอกเบี้ยช่วงแรก (% ต่อปี)</label>
                    <input
                      type="number"
                      step="any"
                      value={editStepFirstRate}
                      onChange={(e) => setEditStepFirstRate(e.target.value)}
                      placeholder="2.50"
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold text-amber-300"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 font-bold mb-1">ดอกเบี้ยหลังจากนั้น (% ต่อปี)</label>
                    <input
                      type="number"
                      step="any"
                      value={editStepAfterRate}
                      onChange={(e) => setEditStepAfterRate(e.target.value)}
                      placeholder="5.75"
                      className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold text-rose-300"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Edit Payment Schedule / Cycle */}
            <div className="md:col-span-2 bg-black/30 p-4 rounded-2xl border border-white/10 space-y-3">
              <label className="block text-xs font-extrabold text-emerald-300">
                📅 กำหนดรอบการชำระเงิน (Cycle)
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                {[
                  { id: "monthly_day", label: "ทุกวันที่ระบุ" },
                  { id: "month_end", label: "ทุกวันสิ้นเดือน" },
                  { id: "every_30_days", label: "ทุก 30 วัน" },
                  { id: "weekly", label: "ทุกสัปดาห์" },
                  { id: "custom", label: "กำหนดเอง" },
                  { id: "none", label: "ชำระตามสะดวก" },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setEditPaymentCycle(item.id as any)}
                    className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-all text-center ${
                      editPaymentCycle === item.id ? "bg-emerald-500/20 border-emerald-500 text-emerald-300" : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {editPaymentCycle === "monthly_day" && (
                <div className="flex items-center gap-3 pt-1 animate-fade-in">
                  <span className="text-xs text-slate-300 font-semibold">ชำระทุกวันที่:</span>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={editPaymentCycleDay}
                    onChange={(e) => setEditPaymentCycleDay(e.target.value)}
                    className="w-20 px-3 py-1.5 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold text-center"
                  />
                  <span className="text-xs text-slate-400">ของทุกเดือน</span>
                </div>
              )}

              {editPaymentCycle === "custom" && (
                <div className="pt-1 animate-fade-in">
                  <input
                    type="text"
                    value={editCustomPaymentCycleNote}
                    onChange={(e) => setEditCustomPaymentCycleNote(e.target.value)}
                    placeholder="ระบุเงื่อนไขรอบชำระ"
                    className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-semibold"
                  />
                </div>
              )}
            </div>

            {/* Minimum Monthly Payment */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">💳 ยอดชำระขั้นต่ำต่อเดือน (บาท)</label>
              <input
                type="number"
                step="any"
                value={editMinimumMonthlyPayment}
                onChange={(e) => setEditMinimumMonthlyPayment(e.target.value)}
                placeholder="เช่น 1,000 (ระบุ 0 หรือเว้นว่างหากไม่มี)"
                className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold focus:outline-hidden"
              />
            </div>

            {/* Status */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">สถานะสัญญา *</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as "active" | "paid")}
                className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-white text-xs font-bold cursor-pointer focus:outline-hidden"
              >
                <option value="active">📋 ยังชำระไม่หมด (ค้างชำระอยู่)</option>
                <option value="paid">✅ ชำระหมดเรียบร้อยแล้ว</option>
              </select>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">หมายเหตุ / รายละเอียดสัญญาเพิ่มเติม</label>
            <input
              type="text"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              placeholder="เช่น เลขที่สัญญา #1234, ดอกเบี้ย 1.5% ต่อปี, ซื้อสินค้า"
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs"
            />
          </div>

          {/* Form buttons */}
          <div className="flex gap-2 justify-end pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setEditingDebt(null)}
              className="py-2 px-4 bg-white/10 hover:bg-white/15 text-slate-300 font-bold rounded-xl text-xs cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="py-2 px-5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold rounded-xl text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Check className="w-4 h-4" />
              บันทึกการแก้ไขสัญญา
            </button>
          </div>
        </form>
      )}

      {/* 4. Repayment Form Modal (Group-based & Individual) */}
      {payingGroupKey && (
        <form id="repay-debt-form" onSubmit={handlePaySubmit} className="bg-[#111827] border border-indigo-500/40 p-6 rounded-3xl shadow-2xl space-y-4 animate-scale-up">
          <div className="flex justify-between items-center pb-3 border-b border-indigo-500/30">
            <h3 className="font-extrabold text-white text-sm flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-indigo-400" />
              <span>บันทึกชำระเงินตามกลุ่มหนี้สิน: <span className="text-emerald-400">{payingGroupKey}</span></span>
            </h3>
            <button 
              type="button" 
              onClick={() => setPayingGroupKey(null)}
              className="text-slate-400 hover:text-white text-xs font-bold"
            >
              ปิด [X]
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Step 1: Select Group */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">กลุ่มหนี้สิน (เจ้าหนี้/ลูกหนี้)</label>
              <select
                value={payingGroupKey}
                onChange={(e) => openRepaymentModalForGroup(e.target.value)}
                className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-xs font-bold text-white focus:outline-hidden cursor-pointer"
              >
                {activeDebtGroups.map((g) => (
                  <option key={g.groupKey} value={g.groupKey}>
                    {g.type === "borrowed" ? "🔴" : "🟢"} {g.groupKey} (ยอดค้างชำระรวม: ฿{g.remaining.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>

            {/* Step 2: Select Specific Debt Contract in Group */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">เลือกรายการสัญญาที่ต้องการชำระ</label>
              {(() => {
                const grp = activeDebtGroups.find(g => g.groupKey === payingGroupKey);
                if (!grp || grp.debts.length === 0) return <p className="text-xs text-rose-400">ไม่มีสัญญาค้างชำระ</p>;

                return (
                  <select
                    value={payingDebtId || ""}
                    onChange={(e) => {
                      const dId = e.target.value;
                      setPayingDebtId(dId);
                      const selectedD = grp.debts.find(d => d.id === dId);
                      if (selectedD) {
                        setPaymentAmount(selectedD.remainingAmount.toString());
                      }
                    }}
                    className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-xs font-semibold text-white focus:outline-hidden cursor-pointer"
                  >
                    {grp.debts.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.category || "หนี้สิน"}] {d.description || d.creditorDebtorName} - ค้าง ฿{d.remainingAmount.toLocaleString()}
                      </option>
                    ))}
                  </select>
                );
              })()}
            </div>

            {/* Payment Amount */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="block text-xs font-bold text-slate-300">ยอดเงินรวมที่ชำระงวดนี้ (บาท) *</label>
                {(() => {
                  const grp = activeDebtGroups.find(g => g.groupKey === payingGroupKey);
                  const selectedD = grp?.debts.find(d => d.id === payingDebtId) || grp?.debts[0];
                  if (selectedD && selectedD.minimumMonthlyPayment && selectedD.minimumMonthlyPayment > 0) {
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          const minStr = selectedD.minimumMonthlyPayment!.toString();
                          setPaymentAmount(minStr);
                          recalculatePaymentBreakdown(selectedD, minStr);
                        }}
                        className="text-[10px] bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 px-2 py-0.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1"
                      >
                        ⚡ ชำระขั้นต่ำ ฿{selectedD.minimumMonthlyPayment.toLocaleString()}
                      </button>
                    );
                  }
                  return null;
                })()}
              </div>
              <input
                type="number"
                step="any"
                value={paymentAmount}
                onChange={(e) => {
                  const val = e.target.value;
                  setPaymentAmount(val);
                  const grp = activeDebtGroups.find(g => g.groupKey === payingGroupKey);
                  const d = grp?.debts.find(item => item.id === payingDebtId) || grp?.debts[0];
                  recalculatePaymentBreakdown(d, val);
                }}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs font-bold text-emerald-400"
                required
              />
            </div>

            {/* Principal & Interest Breakdown */}
            <div className="md:col-span-2 bg-black/40 p-4 rounded-2xl border border-indigo-500/30 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-extrabold text-indigo-300 flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-400" />
                  <span>จัดสรรยอดชำระ: เงินต้น / ดอกเบี้ย</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const grp = activeDebtGroups.find(g => g.groupKey === payingGroupKey);
                    const d = grp?.debts.find(item => item.id === payingDebtId) || grp?.debts[0];
                    recalculatePaymentBreakdown(d, paymentAmount);
                  }}
                  className="text-[10px] text-emerald-400 hover:underline font-bold"
                >
                  ⚡ คำนวณตามดอกเบี้ยสัญญาทันที
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    💵 ยอดชำระเงินต้น (บาท) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={paymentPrincipalAmount}
                    onChange={(e) => {
                      const p = e.target.value;
                      setPaymentPrincipalAmount(p);
                      const total = parseFloat(paymentAmount) || 0;
                      const pNum = parseFloat(p) || 0;
                      setPaymentInterestAmount(Math.max(0, total - pNum).toString());
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 bg-[#1f2937] border border-emerald-500/40 rounded-xl text-emerald-300 focus:outline-hidden text-xs font-bold"
                    required
                  />
                  <span className="text-[10px] text-slate-400 block mt-1">
                    (ส่วนนี้จะไปหักลดยอดหนี้คงค้างเริ่มต้น)
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    🪙 ยอดชำระดอกเบี้ย (บาท) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={paymentInterestAmount}
                    onChange={(e) => {
                      const i = e.target.value;
                      setPaymentInterestAmount(i);
                      const total = parseFloat(paymentAmount) || 0;
                      const iNum = parseFloat(i) || 0;
                      setPaymentPrincipalAmount(Math.max(0, total - iNum).toString());
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 bg-[#1f2937] border border-amber-500/40 rounded-xl text-amber-300 focus:outline-hidden text-xs font-bold"
                    required
                  />
                  <span className="text-[10px] text-slate-400 block mt-1">
                    (ค่าใช้จ่ายดอกเบี้ยประจำงวด)
                  </span>
                </div>
              </div>

              {/* Summary Calculation */}
              {(() => {
                const grp = activeDebtGroups.find(g => g.groupKey === payingGroupKey);
                const d = grp?.debts.find(item => item.id === payingDebtId) || grp?.debts[0];
                if (!d) return null;

                const pVal = parseFloat(paymentPrincipalAmount) || 0;
                const iVal = parseFloat(paymentInterestAmount) || 0;
                const totalVal = parseFloat(paymentAmount) || 0;
                const newRemaining = Math.max(0, d.remainingAmount - pVal);

                return (
                  <div className="bg-indigo-950/40 p-3 rounded-xl border border-indigo-500/20 text-xs space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>ยอดค้างชำระก่อนจ่าย:</span>
                      <span className="font-bold">฿{d.remainingAmount.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-emerald-400">
                      <span>หักลดยอดเงินต้น:</span>
                      <span className="font-bold">- ฿{pVal.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-amber-300">
                      <span>ชำระดอกเบี้ยงวดนี้:</span>
                      <span className="font-bold">฿{iVal.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-white font-extrabold pt-1.5 border-t border-white/10">
                      <span>ยอดเงินต้นคงเหลือหลังชำระ:</span>
                      <span className="text-emerald-300">฿{newRemaining.toLocaleString()}</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Wallet Selection */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">กระเป๋าเงินที่ใช้ทำรายการ *</label>
              <select
                value={paymentWalletId}
                onChange={(e) => setPaymentWalletId(e.target.value)}
                className="w-full px-3 py-2 bg-[#1f2937] border border-white/10 rounded-xl text-xs font-semibold text-white focus:outline-hidden cursor-pointer"
                required
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.icon} {w.name} (คงเหลือ: ฿{(walletBalances[w.id] ?? 0).toLocaleString()})
                  </option>
                ))}
              </select>
            </div>

            {/* Payment Date */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">วันที่ชำระ *</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs cursor-pointer"
                required
              />
            </div>

            {/* Note */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">หมายเหตุ / บันทึกงวดนี้</label>
              <input
                type="text"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder="เช่น ชำระงวดที่ 1, ตัดยอดบัตร"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs"
              />
            </div>
          </div>

          <div className="flex gap-2 justify-end pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setPayingGroupKey(null)}
              className="py-2 px-4 bg-white/10 hover:bg-white/15 text-slate-300 font-bold rounded-xl text-xs cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="py-2 px-5 bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold rounded-xl text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Check className="w-4 h-4" />
              ยืนยันการชำระเงิน
            </button>
          </div>
        </form>
      )}

      {/* 5. Main Debts Content View (Grouped or List View) */}
      {filteredDebts.length === 0 ? (
        <div className="bg-white/5 border border-white/5 rounded-3xl p-12 text-center text-slate-400">
          <FileText className="w-10 h-10 mx-auto text-slate-600 mb-3" />
          <p className="font-extrabold text-white text-sm">ไม่พบรายการหนี้สินในระบบตามที่คุณเลือก/ค้นหา</p>
          <p className="text-xs text-slate-500 mt-1">คุณสามารถสร้างสัญญาหนี้สินใหม่เพื่อเริ่มบันทึกประวัติหนี้สิน หรือปรับเงื่อนไขการค้นหา</p>
        </div>
      ) : viewMode === "grouped" ? (
        /* GROUPED VIEW */
        <div className="space-y-6">
          {debtGroups.map((group) => {
            const isBorrowed = group.type === "borrowed";
            const paidPct = group.totalAmount > 0 
              ? Math.round((group.totalPaid / group.totalAmount) * 100)
              : 0;
            const isExpanded = expandedGroupKeys[group.groupKey] ?? true;

            return (
              <div
                key={group.groupKey}
                className={`bg-[#111827] border rounded-3xl p-6 shadow-lg space-y-5 transition-all ${
                  isBorrowed ? "border-rose-500/20 hover:border-rose-500/30" : "border-emerald-500/20 hover:border-emerald-500/30"
                }`}
              >
                {/* Group Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                        isBorrowed ? "bg-rose-500/20 text-rose-300 border border-rose-500/30" : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      }`}>
                        {isBorrowed ? "🔴 กลุ่มเจ้าหนี้ (เราค้างชำระ)" : "🟢 กลุ่มลูกหนี้ (ค้างชำระเรา)"}
                      </span>
                      <span className="text-xs text-slate-400 font-bold">
                        ({group.debts.length} สัญญา • ค้างอยู่ {group.activeCount})
                      </span>
                    </div>

                    <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                      <Users className="w-5 h-5 text-indigo-400" />
                      <span>{group.groupKey}</span>
                    </h3>

                    {/* Category badges in group */}
                    {group.categories.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        {group.categories.map((catName) => (
                          <span key={catName} className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-[10px] font-semibold text-slate-300 flex items-center gap-1">
                            {renderCategoryIcon(catName)}
                            <span>{catName}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Group Action Buttons */}
                  <div className="flex items-center gap-2 shrink-0">
                    {group.activeCount > 0 && (
                      <button
                        onClick={() => openRepaymentModalForGroup(group.groupKey)}
                        className={`py-2 px-4 rounded-2xl text-xs font-extrabold flex items-center gap-1.5 shadow-md transition-all cursor-pointer ${
                          isBorrowed 
                            ? "bg-rose-500 hover:bg-rose-600 text-white" 
                            : "bg-emerald-500 hover:bg-emerald-600 text-white"
                        }`}
                      >
                        <CreditCard className="w-4 h-4" />
                        <span>ชำระคืนตามกลุ่มนี้</span>
                      </button>
                    )}

                    <button
                      onClick={() => toggleGroupExpand(group.groupKey)}
                      className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl text-slate-300 transition-all cursor-pointer"
                      title="ย่อ/ขยายกลุ่ม"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Group Financial Summary Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-black/30 p-4 rounded-2xl border border-white/5">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">ยอดค้างชำระคงเหลือรวม</span>
                    <span className={`text-xl font-black ${isBorrowed ? 'text-rose-400' : 'text-emerald-400'}`}>
                      ฿{group.totalRemaining.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">ยอดกู้ยืมรวมเริ่มต้น</span>
                    <span className="text-base font-bold text-slate-300">
                      ฿{group.totalAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">ความคืบหน้าการชำระ</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <div className="flex-1 bg-white/10 rounded-full h-2 overflow-hidden">
                        <div 
                          className={`h-full rounded-full ${isBorrowed ? 'bg-rose-500' : 'bg-emerald-500'}`}
                          style={{ width: `${paidPct}%` }}
                        />
                      </div>
                      <span className="text-xs font-black text-white">{paidPct}%</span>
                    </div>
                  </div>
                </div>

                {/* Individual Debt Contracts inside Group */}
                {isExpanded && (
                  <div className="space-y-3 pt-2">
                    <span className="text-xs font-bold text-slate-400 block">📑 รายการสัญญาในกลุ่มนี้:</span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {group.debts.map((debt) => {
                        const daysRemaining = getDaysRemaining(debt.dueDate);
                        const relatedPayments = debtPayments.filter(p => p.debtId === debt.id);

                        return (
                          <div
                            key={debt.id}
                            className="bg-black/20 border border-white/5 rounded-2xl p-4 space-y-3 relative hover:border-white/10 transition-all"
                          >
                            <div className="flex justify-between items-start gap-2">
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="px-2 py-0.5 bg-white/5 border border-white/10 rounded-md text-[9px] font-bold text-slate-300 flex items-center gap-1">
                                    {renderCategoryIcon(debt.category)}
                                    <span>{debt.category || "หนี้สิน"}</span>
                                  </span>
                                  {renderDebtBadges(debt)}
                                  {debt.dueDate && (() => {
                                    const dueInfo = formatRemainingYMD(debt.dueDate);
                                    if (!dueInfo) return null;
                                    return (
                                      <span className={`px-2 py-0.5 rounded-md text-[9px] font-semibold flex items-center gap-1 ${
                                        dueInfo.isOverdue 
                                          ? 'bg-rose-500/20 text-rose-300' 
                                          : dueInfo.totalDays <= 7
                                          ? 'bg-amber-500/20 text-amber-300'
                                          : 'bg-white/5 text-slate-400'
                                      }`}>
                                        <Clock className="w-2.5 h-2.5" />
                                        {dueInfo.isOverdue || dueInfo.totalDays === 0 ? dueInfo.text : `เหลือ ${dueInfo.text}`}
                                      </span>
                                    );
                                  })()}
                                </div>
                                <h4 className="text-xs font-extrabold text-white">{debt.description || debt.creditorDebtorName}</h4>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => openEditModal(debt)}
                                  className="p-1 hover:bg-amber-500/20 rounded text-slate-400 hover:text-amber-400 transition-colors cursor-pointer"
                                  title="แก้ไขรายละเอียดสัญญา"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => onDeleteDebt(debt.id)}
                                  className="p-1 hover:bg-rose-500/20 rounded text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                                  title="ลบสัญญา"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Card Numbers */}
                            <div className="flex justify-between items-center text-xs">
                              <div>
                                <span className="text-[9px] text-slate-400 block font-bold">ยอดค้างชำระ</span>
                                <span className={`font-black ${isBorrowed ? 'text-rose-400' : 'text-emerald-400'}`}>
                                  ฿{debt.remainingAmount.toLocaleString()}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="text-[9px] text-slate-400 block font-bold">ยอดกู้เริ่มต้น</span>
                                <span className="font-semibold text-slate-300">
                                  ฿{debt.amount.toLocaleString()}
                                </span>
                              </div>
                            </div>

                            {/* Card Bottom Actions */}
                            <div className="flex justify-between items-center pt-2 border-t border-white/5 text-[10px]">
                              <button
                                onClick={() => setExpandedDebtId(expandedDebtId === debt.id ? null : debt.id)}
                                className="text-indigo-400 hover:text-indigo-300 font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <span>{expandedDebtId === debt.id ? "🙈 ซ่อนประวัติ" : `📖 ประวัติ (${relatedPayments.length})`}</span>
                              </button>

                              {debt.status === "active" && (
                                <button
                                  onClick={() => openRepaymentModalForDebt(debt)}
                                  className="py-1 px-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                                >
                                  <span>ชำระสัญญานี้</span>
                                </button>
                              )}
                            </div>

                            {/* Payment Logs */}
                            {expandedDebtId === debt.id && (
                              <div className="pt-2 border-t border-white/5 space-y-1.5 animate-fade-in text-[10px]">
                                <span className="font-bold text-indigo-300 block">📝 ประวัติชำระคืน:</span>
                                {relatedPayments.length === 0 ? (
                                  <p className="text-slate-500 italic">ยังไม่มีประวัติชำระคืนในสัญญานี้</p>
                                ) : (
                                  <ul className="space-y-1">
                                    {relatedPayments.map((p) => {
                                      const wName = wallets.find(w => w.id === p.walletId)?.name || "กระเป๋าตัง";
                                      return (
                                        <li key={p.id} className="flex justify-between bg-black/30 p-1.5 rounded-md border border-white/5 items-center gap-2">
                                          <div>
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="font-bold text-white block">฿{p.amount.toLocaleString()}</span>
                                              {(p.principalAmount !== undefined || p.interestAmount !== undefined) && (
                                                <span className="text-[8px] text-slate-300 bg-white/10 px-1 py-0.2 rounded font-medium">
                                                  เงินต้น: ฿{(p.principalAmount ?? p.amount).toLocaleString()} | ดอกเบี้ย: ฿{(p.interestAmount ?? 0).toLocaleString()}
                                                </span>
                                              )}
                                            </div>
                                            <span className="text-[8px] text-slate-400">{p.date} • {wName}</span>
                                            {p.note && <span className="text-[9px] text-slate-400 block italic">({p.note})</span>}
                                            {p.createdByAI && p.sourceAiName && (
                                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[8px] font-bold">
                                                🤖 จาก {p.sourceAiName}
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <span className="text-emerald-400 font-bold">สำเร็จ</span>
                                            {onDeleteDebtPayment && (
                                              <button
                                                type="button"
                                                onClick={() => setPendingDeletePayment(p)}
                                                className="p-1 hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 rounded transition-colors cursor-pointer"
                                                title="ลบประวัติชำระคืนนี้"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            )}
                                          </div>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* LIST VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredDebts.map((debt) => {
            const isBorrowed = debt.type === "borrowed";
            const paidPct = Math.round(((debt.amount - debt.remainingAmount) / debt.amount) * 100);
            const daysRemaining = getDaysRemaining(debt.dueDate);
            const relatedPayments = debtPayments.filter(p => p.debtId === debt.id);

            return (
              <div 
                key={debt.id} 
                className={`bg-[#111827] border rounded-3xl p-5 shadow-sm space-y-4 relative transition-all ${
                  isBorrowed ? 'border-rose-500/20 hover:border-rose-500/30' : 'border-emerald-500/20 hover:border-emerald-500/30'
                }`}
              >
                {/* Top card details */}
                <div className="flex justify-between items-start">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wide ${
                        isBorrowed ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                      }`}>
                        {isBorrowed ? "🔴 หนี้ที่เราต้องจ่ายคืน" : "🟢 หนี้ที่เขาต้องจ่ายเรา"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white/5 text-[9px] font-bold text-slate-300 flex items-center gap-1">
                        {renderCategoryIcon(debt.category)}
                        <span>{debt.category || "หนี้สิน"}</span>
                      </span>
                      {renderDebtBadges(debt)}
                      {debt.dueDate && (() => {
                        const dueInfo = formatRemainingYMD(debt.dueDate);
                        if (!dueInfo) return null;
                        return (
                          <span className={`px-2 py-0.5 rounded-md text-[9px] font-semibold flex items-center gap-1 ${
                            dueInfo.isOverdue 
                              ? 'bg-rose-500/20 text-rose-300' 
                              : dueInfo.totalDays <= 7
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-white/5 text-slate-400'
                          }`}>
                            <Clock className="w-2.5 h-2.5" />
                            {dueInfo.isOverdue || dueInfo.totalDays === 0 ? dueInfo.text : `เหลือ ${dueInfo.text}`}
                          </span>
                        );
                      })()}
                    </div>

                    <h4 className="text-sm font-extrabold text-white">{debt.creditorDebtorName}</h4>
                    {debt.description && (
                      <p className="text-[11px] text-slate-400">{debt.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(debt)}
                      className="p-1.5 hover:bg-amber-500/10 border border-transparent hover:border-amber-500/20 rounded-lg text-slate-400 hover:text-amber-400 transition-colors cursor-pointer"
                      title="แก้ไขสัญญา"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteDebt(debt.id)}
                      className="p-1.5 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 rounded-lg text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                      title="ลบสัญญานี้"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Mid card: balances */}
                <div className="grid grid-cols-2 gap-4 bg-black/20 p-3 rounded-2xl border border-white/5">
                  <div>
                    <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider block">ยอดค้างชำระคงเหลือ</span>
                    <span className={`text-base font-extrabold ${isBorrowed ? 'text-rose-400' : 'text-emerald-400'}`}>
                      ฿{debt.remainingAmount.toLocaleString("th-TH")}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider block">ยอดกู้เริ่มแรก</span>
                    <span className="text-xs font-bold text-slate-300">
                      ฿{debt.amount.toLocaleString("th-TH")}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[10px] font-bold text-slate-400">
                    <span>ชำระแล้ว {paidPct}%</span>
                    <span>฿{(debt.amount - debt.remainingAmount).toLocaleString("th-TH")} / ฿{debt.amount.toLocaleString("th-TH")}</span>
                  </div>
                  <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden">
                    <div 
                      className={`h-full rounded-full ${isBorrowed ? 'bg-rose-500' : 'bg-emerald-500'}`}
                      style={{ width: `${paidPct}%` }}
                    />
                  </div>
                </div>

                {/* Actions bottom line */}
                <div className="flex justify-between items-center pt-2 border-t border-white/5">
                  <button
                    onClick={() => setExpandedDebtId(expandedDebtId === debt.id ? null : debt.id)}
                    className="text-[10px] text-indigo-400 hover:text-indigo-300 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <span>{expandedDebtId === debt.id ? "🙈 ซ่อนประวัติชำระ" : `📖 ประวัติชำระ (${relatedPayments.length})`}</span>
                    {expandedDebtId === debt.id ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {debt.status === "active" && (
                    <button
                      onClick={() => openRepaymentModalForDebt(debt)}
                      className={`py-1.5 px-3 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-all ${
                        isBorrowed 
                          ? 'bg-rose-500 hover:bg-rose-600 text-white' 
                          : 'bg-emerald-500 hover:bg-emerald-600 text-white'
                      }`}
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      {isBorrowed ? "ชำระเงิน" : "รับชำระ"}
                    </button>
                  )}
                </div>

                {/* Expanded payment logs */}
                {expandedDebtId === debt.id && (
                  <div className="pt-2 mt-2 border-t border-white/5 space-y-2 animate-fade-in text-[11px]">
                    <span className="font-bold text-indigo-300 block">📝 ประวัติการบันทึกงวดชำระหนี้:</span>
                    {relatedPayments.length === 0 ? (
                      <p className="text-slate-500 text-xs italic pl-2">ยังไม่มีประวัติชำระคืนในหนี้ก้อนนี้</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {relatedPayments.map((p) => {
                          const wName = wallets.find(w => w.id === p.walletId)?.name || "กระเป๋าตัง";
                          return (
                            <li key={p.id} className="flex justify-between bg-black/20 p-2 rounded-lg border border-white/5 items-center gap-2">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-white block">฿{p.amount.toLocaleString()}</span>
                                  {(p.principalAmount !== undefined || p.interestAmount !== undefined) && (
                                    <span className="text-[9px] text-slate-300 bg-white/10 px-1.5 py-0.2 rounded font-medium">
                                      เงินต้น: ฿{(p.principalAmount ?? p.amount).toLocaleString()} | ดอกเบี้ย: ฿{(p.interestAmount ?? 0).toLocaleString()}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[9px] text-slate-400 block">
                                  {p.date} • ใช้กระเป๋า: {wName}
                                </span>
                                {p.note && <span className="text-[10px] text-slate-400 block italic">({p.note})</span>}
                                {p.createdByAI && p.sourceAiName && (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[9px] font-bold">
                                    🤖 จาก {p.sourceAiName}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] text-emerald-400 font-bold">สำเร็จ</span>
                                {onDeleteDebtPayment && (
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeletePayment(p)}
                                    className="p-1 hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 rounded transition-colors cursor-pointer"
                                    title="ลบประวัติชำระคืนนี้"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeletePayment)}
        title="ยืนยันการลบรายการชำระคืน"
        message={
          pendingDeletePayment
            ? `คุณต้องการลบรายการชำระคืนนี้ (฿${pendingDeletePayment.amount.toLocaleString()}) ใช่หรือไม่?\n\nระบบจะคืนค่ายอดหนี้คงค้าง และลบรายการบันทึกประจำวันให้อัตโนมัติ`
            : ""
        }
        onConfirm={() => {
          if (pendingDeletePayment && onDeleteDebtPayment) {
            onDeleteDebtPayment(pendingDeletePayment.id);
          }
          setPendingDeletePayment(null);
        }}
        onCancel={() => setPendingDeletePayment(null)}
      />
    </div>
  );
}
