import { useState, useMemo, FormEvent } from "react";
import { Debt, DebtPayment, Wallet, DEBT_CATEGORIES } from "../types";
import { 
  Plus, Check, Trash2, Calendar, User, Clock, 
  ArrowRight, Landmark, FileText, ChevronDown, ChevronUp, AlertCircle,
  Search, Users, CreditCard, Home, Car, ShieldCheck, Utensils, 
  GraduationCap, ShoppingBag, Tag, Filter, Layers, Sparkles
} from "lucide-react";

interface DebtManagerProps {
  wallets: Wallet[];
  walletBalances: Record<string, number>;
  debts: Debt[];
  debtPayments: DebtPayment[];
  onAddDebt: (debt: Debt, initialWalletId?: string) => Promise<void> | void;
  onAddDebtPayment: (payment: DebtPayment, paidAmount: number) => Promise<void> | void;
  onDeleteDebt: (debtId: string) => Promise<void> | void;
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

  // Group / Individual Payment Popup States
  const [payingGroupKey, setPayingGroupKey] = useState<string | null>(null);
  const [payingDebtId, setPayingDebtId] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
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

    const primaryName = type === "borrowed" ? lender : borrower;

    const newDebt: Debt = {
      id: "debt-" + Date.now(),
      type,
      creditorDebtorName: primaryName,
      lenderName: type === "borrowed" ? lender : (lender || "ฉัน (ผู้ให้กู้)"),
      borrowerName: type === "lent" ? borrower : (borrower || "ฉัน (ผู้กู้)"),
      category: category || "สินเชื่อส่วนบุคคล / สินเชื่อธนาคาร",
      amount: debtAmount,
      remainingAmount: debtAmount,
      description: description.trim() || undefined,
      dueDate: dueDate || undefined,
      status: "active",
      createdAt: new Date().toISOString(),
    };

    await onAddDebt(newDebt, linkToWallet ? walletId : undefined);

    // Reset Form
    setLenderName("");
    setBorrowerName("");
    setAmount("");
    setDescription("");
    setDueDate("");
    setLinkToWallet(false);
    setShowAddForm(false);
  };

  // Open Repayment Modal for a specific group or contract
  const openRepaymentModalForGroup = (groupKey: string) => {
    setPayingGroupKey(groupKey);
    const grp = activeDebtGroups.find(g => g.groupKey === groupKey);
    if (grp && grp.debts.length > 0) {
      // Pick first active debt in group by default or group auto-pay
      setPayingDebtId(grp.debts[0].id);
      setPaymentAmount(grp.debts[0].remainingAmount.toString());
    } else {
      setPayingDebtId(null);
      setPaymentAmount("");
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
      // Default to oldest active debt in group
      targetDebt = currentGroup.debts[0];
    }

    if (payAmt > targetDebt.remainingAmount) {
      alert(`⚠️ จำนวนเงินชำระหนี้สูงกว่ายอดหนี้คงค้างของสัญญานี้ (ยอดคงค้าง: ฿${targetDebt.remainingAmount.toLocaleString()})`);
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
    setPaymentNote("");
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
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {type === "borrowed" ? "🏦 ชื่อเจ้าหนี้ (บุคคล/ธนาคาร/สถาบันการเงิน) *" : "👤 ชื่อผู้ให้กู้ (เรา หรือชื่อตัวแทน)"}
              </label>
              <input
                type="text"
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
                placeholder={type === "borrowed" ? "เช่น ธนาคารกสิกรไทย, อิออน, น้าสมชาย" : "เช่น ฉัน (ผู้ให้กู้)"}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-hidden text-xs font-medium"
                required={type === "borrowed"}
              />
            </div>

            {/* Borrower Name */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {type === "lent" ? "👤 ชื่อลูกหนี้ (ผู้กู้ยืมเงินเรา) *" : "👤 ชื่อผู้กู้ (เรา หรือชื่อบัญชี)"}
              </label>
              <input
                type="text"
                value={borrowerName}
                onChange={(e) => setBorrowerName(e.target.value)}
                placeholder={type === "lent" ? "เช่น เพื่อนสนิทอั้ม, สมยศ, สมชาย" : "เช่น ฉัน (ผู้กู้)"}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-hidden text-xs font-medium"
                required={type === "lent"}
              />
            </div>

            {/* Amount */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">จำนวนเงินกู้ยืม (บาท) *</label>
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

            {/* Due Date */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">📅 วันครบกำหนดชำระ (ถ้ามี)</label>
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
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">ยอดเงินที่ชำระ (บาท) *</label>
              <input
                type="number"
                step="any"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-xs font-bold text-emerald-400"
                required
              />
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
                                  {debt.dueDate && (
                                    <span className={`px-2 py-0.5 rounded-md text-[9px] font-semibold flex items-center gap-1 ${
                                      daysRemaining !== null && daysRemaining <= 0 
                                        ? 'bg-rose-500/20 text-rose-300' 
                                        : daysRemaining !== null && daysRemaining <= 7
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-white/5 text-slate-400'
                                    }`}>
                                      <Clock className="w-2.5 h-2.5" />
                                      {daysRemaining !== null 
                                        ? (daysRemaining <= 0 ? "เกินกำหนด" : `${daysRemaining} วัน`)
                                        : debt.dueDate
                                      }
                                    </span>
                                  )}
                                </div>
                                <h4 className="text-xs font-extrabold text-white">{debt.description || debt.creditorDebtorName}</h4>
                              </div>

                              <button
                                onClick={() => onDeleteDebt(debt.id)}
                                className="p-1 hover:bg-rose-500/20 rounded text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                                title="ลบสัญญา"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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
                                        <li key={p.id} className="flex justify-between bg-black/30 p-1.5 rounded-md border border-white/5">
                                          <div>
                                            <span className="font-bold text-white block">฿{p.amount.toLocaleString()}</span>
                                            <span className="text-[8px] text-slate-400">{p.date} • {wName}</span>
                                          </div>
                                          <span className="text-emerald-400 font-bold">สำเร็จ</span>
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
                    </div>

                    <h4 className="text-sm font-extrabold text-white">{debt.creditorDebtorName}</h4>
                    {debt.description && (
                      <p className="text-[11px] text-slate-400">{debt.description}</p>
                    )}
                  </div>

                  <button
                    onClick={() => onDeleteDebt(debt.id)}
                    className="p-1.5 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 rounded-lg text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                    title="ลบสัญญานี้"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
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
                            <li key={p.id} className="flex justify-between bg-black/20 p-2 rounded-lg border border-white/5 items-center">
                              <div className="space-y-0.5">
                                <span className="font-bold text-white block">฿{p.amount.toLocaleString()}</span>
                                <span className="text-[9px] text-slate-400 block">
                                  {p.date} • ใช้กระเป๋า: {wName}
                                </span>
                                {p.note && <span className="text-[10px] text-slate-400 block italic">({p.note})</span>}
                              </div>
                              <span className="text-[10px] text-emerald-400 font-bold">สำเร็จ</span>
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
    </div>
  );
}
