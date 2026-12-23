import { useState, useEffect, useMemo, FormEvent } from "react";
import { CATEGORIES, DEBT_CATEGORIES, Transaction, TransactionType, Wallet, Debt, PaymentCycleType, CustomCategory } from "../types";
import { Plus, Check, ImageIcon, X, HelpCircle, Calendar, DollarSign, Edit, ArrowRightLeft, Calculator, Delete, AlertTriangle, Settings2 } from "lucide-react";
import ConfirmDialog from "./ConfirmDialog";
import CategoryManager from "./CategoryManager";

interface TransactionFormProps {
  initialData?: Partial<Transaction> | null;
  onSave: (data: Omit<Transaction, "id" | "createdAt">) => void;
  onAddDebt?: (debt: Debt, initialWalletId?: string) => Promise<void> | void;
  onCancel?: () => void;
  isEditMode?: boolean;
  wallets: Wallet[];
  walletBalances?: Record<string, number>;
  debts?: Debt[];
  expenseHistoryNames?: string[];
  incomeHistoryNames?: string[];
  currentUser?: string;
  categories?: CustomCategory[];
  onAddCategory?: (data: {
    name: string;
    icon: string;
    color: string;
    textColor: string;
    borderColor: string;
    hexColor: string;
  }) => Promise<string | null> | string | null;
  onUpdateCategory?: (
    id: string,
    data: {
      name: string;
      icon: string;
      color: string;
      textColor: string;
      borderColor: string;
      hexColor: string;
    },
    renameTransactions: boolean
  ) => Promise<string | null> | string | null;
  onDeleteCategory?: (
    id: string,
    reassignTo?: string
  ) => Promise<string | null> | string | null;
}

export default function TransactionForm({
  initialData,
  onSave,
  onAddDebt,
  onCancel,
  isEditMode = false,
  wallets,
  walletBalances,
  debts = [],
  expenseHistoryNames = [],
  incomeHistoryNames = [],
  currentUser,
  categories,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
}: TransactionFormProps) {
  const [type, setType] = useState<TransactionType | "debt">("expense");
  const [amount, setAmount] = useState<string>("");
  const [category, setCategory] = useState<string>("อื่นๆ");
  const [merchantName, setMerchantName] = useState<string>("");
  const [date, setDate] = useState<string>("");
  const [time, setTime] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [imageUrl, setImageUrl] = useState<string>("");
  const [walletId, setWalletId] = useState<string>("");
  const [toWalletId, setToWalletId] = useState<string>("");
  const [selectedDebtId, setSelectedDebtId] = useState<string>("");
  const [selectedDebtIds, setSelectedDebtIds] = useState<string[]>([]);
  const [debtAllocations, setDebtAllocations] = useState<Record<string, string>>({});
  const [debtGroupFilter, setDebtGroupFilter] = useState<string>("all");

  // States for Debt Creation inside TransactionForm
  const [debtType, setDebtType] = useState<"borrowed" | "lent">("borrowed");
  const [creditorDebtorName, setCreditorDebtorName] = useState<string>("");
  const [debtCategory, setDebtCategory] = useState<string>("สินเชื่อส่วนบุคคล / สินเชื่อธนาคาร");
  const [dueDate, setDueDate] = useState<string>("");
  const [linkToWallet, setLinkToWallet] = useState<boolean>(true);

  // New Debt Features: Loan Term, Interest System & Payment Cycle
  const [loanTermType, setLoanTermType] = useState<"short_term" | "long_term">("short_term");
  const [interestType, setInterestType] = useState<"none" | "flat_rate" | "effective_rate" | "step_rate">("none");
  const [interestRate, setInterestRate] = useState<string>("5.0");
  const [interestRatePeriod, setInterestRatePeriod] = useState<"year" | "month">("year");
  const [stepFirstYears, setStepFirstYears] = useState<string>("3");
  const [stepFirstRate, setStepFirstRate] = useState<string>("2.5");
  const [stepAfterRate, setStepAfterRate] = useState<string>("5.5");
  const [paymentCycle, setPaymentCycle] = useState<PaymentCycleType>("monthly_day");
  const [paymentCycleDay, setPaymentCycleDay] = useState<string>("30");
  const [customPaymentCycleNote, setCustomPaymentCycleNote] = useState<string>("");
  const [minimumMonthlyPayment, setMinimumMonthlyPayment] = useState<string>("");
  const [principalAmount, setPrincipalAmount] = useState<string>("");
  const [interestAmount, setInterestAmount] = useState<string>("");

  // Calculator states
  const [showCalculator, setShowCalculator] = useState<boolean>(false);
  const [calcExpression, setCalcExpression] = useState<string>("");
  const [calcResult, setCalcResult] = useState<string>("");

  // Inline feedback & in-app confirmation modal (replaces iframe-blocked alert/confirm)
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);

  const availableCategoryNames = useMemo(() => {
    const base =
      categories && categories.length > 0
        ? categories.map((c) => c.name)
        : Object.keys(CATEGORIES);
    if (category && category !== "โอนเงินระหว่างกระเป๋า" && !base.includes(category)) {
      return [...base, category];
    }
    return base;
  }, [categories, category]);

  const canManageCategories = Boolean(
    categories && onAddCategory && onUpdateCategory && onDeleteCategory
  );

  const lenderHistory = useMemo(() => {
    const set = new Set<string>();
    (debts || []).forEach((d) => {
      if (d.lenderName) set.add(d.lenderName.trim());
      if (d.type === "borrowed" && d.creditorDebtorName) set.add(d.creditorDebtorName.trim());
    });
    return Array.from(set).filter(Boolean);
  }, [debts]);

  const borrowerHistory = useMemo(() => {
    const set = new Set<string>();
    (debts || []).forEach((d) => {
      if (d.borrowerName) set.add(d.borrowerName.trim());
      if (d.type === "lent" && d.creditorDebtorName) set.add(d.creditorDebtorName.trim());
    });
    return Array.from(set).filter(Boolean);
  }, [debts]);

  const evaluateExpression = (expr: string): number | null => {
    try {
      // Allow only safe characters: digits, decimal point, operators, parentheses, space
      const sanitized = expr.replace(/[^0-9+\-*/(). ]/g, "");
      if (!sanitized.trim()) return null;
      
      const result = new Function(`return (${sanitized})`)();
      if (typeof result === "number" && !isNaN(result) && isFinite(result)) {
        return Number(result.toFixed(2));
      }
      return null;
    } catch (e) {
      return null;
    }
  };

  const evaluateRealTime = (expr: string) => {
    const res = evaluateExpression(expr);
    if (res !== null) {
      setCalcResult(res.toString());
    } else {
      setCalcResult("");
    }
  };

  const handleCalcKeyPress = (key: string) => {
    if (key === "C") {
      setCalcExpression("");
      setCalcResult("");
    } else if (key === "DEL") {
      // If ends with spaces (operator), delete more
      let nextExpr = calcExpression;
      if (nextExpr.endsWith(" ")) {
        nextExpr = nextExpr.trim().slice(0, -1).trim();
      } else {
        nextExpr = nextExpr.slice(0, -1);
      }
      setCalcExpression(nextExpr);
      evaluateRealTime(nextExpr);
    } else if (key === "=") {
      const res = evaluateExpression(calcExpression);
      if (res !== null) {
        setCalcExpression(res.toString());
        setCalcResult(res.toString());
      }
    } else {
      let char = key;
      if (["+", "-", "*", "/"].includes(key)) {
        char = ` ${key} `;
      }
      const nextExpr = calcExpression + char;
      setCalcExpression(nextExpr);
      evaluateRealTime(nextExpr);
    }
  };

  const applyCalcValue = () => {
    const finalVal = calcResult || evaluateExpression(calcExpression)?.toString() || calcExpression;
    if (finalVal && !isNaN(Number(finalVal))) {
      syncDebtAndInterestAmounts(selectedDebtIds, debtAllocations, finalVal, undefined, undefined);
      setShowCalculator(false);
    } else {
      const evaluated = evaluateExpression(calcExpression);
      if (evaluated !== null) {
        syncDebtAndInterestAmounts(selectedDebtIds, debtAllocations, evaluated.toString(), undefined, undefined);
        setShowCalculator(false);
      }
    }
  };

  // Sync with initial data (especially when scanning a slip)
  useEffect(() => {
    // Default wallet selector to isDefault wallet, or first wallet if available
    const foundDefaultWallet = wallets.find(w => w.isDefault);
    const defaultWalletId = foundDefaultWallet ? foundDefaultWallet.id : (wallets.length > 0 ? wallets[0].id : "");
    const remainingWallets = wallets.filter(w => w.id !== defaultWalletId);
    const defaultToWalletId = remainingWallets.length > 0 ? remainingWallets[0].id : (wallets.length > 1 ? wallets[1].id : "");

    if (initialData) {
      setType(initialData.type || "expense");
      setAmount(initialData.amount ? initialData.amount.toString() : "");
      setCategory(initialData.category || "อื่นๆ");
      setMerchantName(initialData.merchantName || "");
      setDate(initialData.date || new Date().toISOString().split("T")[0]);
      setTime(initialData.time || "");
      setNote(initialData.note || "");
      setImageUrl(initialData.imageUrl || "");
      setWalletId(initialData.walletId || defaultWalletId);
      setToWalletId(initialData.toWalletId || defaultToWalletId);
      setSelectedDebtId(initialData.debtId || "");
      setPrincipalAmount(initialData.principalAmount !== undefined ? initialData.principalAmount.toString() : "");
      setInterestAmount(initialData.interestAmount !== undefined ? initialData.interestAmount.toString() : "");

      if (initialData.debtPaymentsBreakdown && initialData.debtPaymentsBreakdown.length > 0) {
        const ids = initialData.debtPaymentsBreakdown.map((b) => b.debtId);
        const allocs: Record<string, string> = {};
        initialData.debtPaymentsBreakdown.forEach((b) => {
          allocs[b.debtId] = (b.principalAmount !== undefined ? b.principalAmount : b.amount).toString();
        });
        setSelectedDebtIds(ids);
        setDebtAllocations(allocs);
      } else if (initialData.debtId) {
        setSelectedDebtIds([initialData.debtId]);
        const pVal = initialData.principalAmount !== undefined ? initialData.principalAmount : initialData.amount || 0;
        setDebtAllocations({ [initialData.debtId]: pVal.toString() });
      } else {
        setSelectedDebtIds([]);
        setDebtAllocations({});
      }
    } else {
      setType("expense");
      setAmount("");
      setCategory("อาหารและเครื่องดื่ม");
      setMerchantName("");
      setDate(new Date().toISOString().split("T")[0]);
      setTime(new Date().toTimeString().slice(0, 5));
      setNote("");
      setImageUrl("");
      setWalletId(defaultWalletId);
      setToWalletId(defaultToWalletId);
      setSelectedDebtId("");
      setSelectedDebtIds([]);
      setDebtAllocations({});
      setPrincipalAmount("");
      setInterestAmount("");
    }
  }, [initialData, wallets]);

  // Compute Active Debts and Group them by Creditor/Debtor Group for repayment selection
  const activeDebtsForRepayment = useMemo(() => {
    return debts.filter((d) => {
      if (type === "expense") return d.type === "borrowed" && d.status === "active";
      if (type === "income") return d.type === "lent" && d.status === "active";
      return false;
    });
  }, [debts, type]);

  const groupedDebtsForRepayment = useMemo<Record<string, Debt[]>>(() => {
    const map: Record<string, Debt[]> = {};
    activeDebtsForRepayment.forEach((d) => {
      let key = "";
      if (d.type === "borrowed") {
        key = (d.lenderName || d.creditorDebtorName || "เจ้าหนี้ทั่วไป").trim();
      } else {
        key = (d.borrowerName || d.creditorDebtorName || "ลูกหนี้ทั่วไป").trim();
      }
      if (!map[key]) map[key] = [];
      map[key].push(d);
    });
    return map;
  }, [activeDebtsForRepayment]);

  // Helper function to sync Amounts, Principal, and Interest according to rules:
  // 1. "ยอดชำระสัญญานี้ (฿)" in selected debts is the principal amount per contract
  // 2. Principal amount (ยอดเงินต้น) is automatically calculated as the sum of contract allocations
  // 3. Total Amount (จำนวนเงิน THB) = Principal Amount + Interest Amount
  // 4. Interest Amount = Total Amount - Principal Amount
  const syncDebtAndInterestAmounts = (
    updatedIds: string[],
    updatedAllocations: Record<string, string>,
    overrideAmount?: string,
    overridePrincipal?: string,
    overrideInterest?: string
  ) => {
    // Calculate total allocated principal from selected debt contracts
    const totalAllocatedPrincipal = updatedIds.reduce((sum, id) => {
      const val = parseFloat(updatedAllocations[id]);
      return sum + (isNaN(val) ? 0 : val);
    }, 0);

    let newPrincipalStr = overridePrincipal;
    if (newPrincipalStr === undefined) {
      if (updatedIds.length > 0) {
        newPrincipalStr = totalAllocatedPrincipal > 0 ? totalAllocatedPrincipal.toString() : "0";
      } else {
        newPrincipalStr = principalAmount;
      }
    }

    setPrincipalAmount(newPrincipalStr);
    const p = parseFloat(newPrincipalStr) || 0;

    if (overrideAmount !== undefined) {
      // User typed or updated Total Amount (THB)
      setAmount(overrideAmount);
      const tot = parseFloat(overrideAmount) || 0;
      if (tot >= p && p > 0) {
        const calculatedInterest = Math.max(0, tot - p);
        setInterestAmount(calculatedInterest > 0 ? calculatedInterest.toString() : "0");
      } else if (tot < p && p > 0) {
        setInterestAmount("0");
      }
    } else if (overrideInterest !== undefined) {
      // User typed Interest Amount
      setInterestAmount(overrideInterest);
      const i = parseFloat(overrideInterest) || 0;
      const calculatedTotal = p + i;
      if (calculatedTotal > 0) {
        setAmount(calculatedTotal.toString());
      }
    } else if (overridePrincipal !== undefined) {
      // User edited Principal Amount directly
      const curTotal = parseFloat(amount) || 0;
      const curInterest = parseFloat(interestAmount) || 0;
      if (curInterest > 0) {
        const calculatedTotal = p + curInterest;
        setAmount(calculatedTotal > 0 ? calculatedTotal.toString() : "");
      } else if (curTotal >= p) {
        const calculatedInterest = Math.max(0, curTotal - p);
        setInterestAmount(calculatedInterest > 0 ? calculatedInterest.toString() : "0");
      } else {
        setAmount(p > 0 ? p.toString() : "");
        setInterestAmount("0");
      }
    } else {
      // Called from Debt selection or Allocation change
      const curInterest = parseFloat(interestAmount) || 0;
      if (curInterest > 0) {
        const calculatedTotal = p + curInterest;
        setAmount(calculatedTotal > 0 ? calculatedTotal.toString() : "");
      } else {
        const curTotal = parseFloat(amount) || 0;
        if (curTotal > p) {
          const calculatedInterest = Math.max(0, curTotal - p);
          setInterestAmount(calculatedInterest > 0 ? calculatedInterest.toString() : "0");
        } else {
          setAmount(p > 0 ? p.toString() : "");
          setInterestAmount("0");
        }
      }
    }
  };

  // Helper functions for multi-debt selection and allocation
  const toggleDebtSelection = (d: Debt) => {
    let updatedIds: string[];
    const updatedAllocations = { ...debtAllocations };

    if (selectedDebtIds.includes(d.id)) {
      updatedIds = selectedDebtIds.filter((id) => id !== d.id);
      delete updatedAllocations[d.id];
    } else {
      updatedIds = [...selectedDebtIds, d.id];
      if (updatedAllocations[d.id] === undefined) {
        updatedAllocations[d.id] = "0";
      }
    }

    setSelectedDebtIds(updatedIds);
    setDebtAllocations(updatedAllocations);

    syncDebtAndInterestAmounts(updatedIds, updatedAllocations);

    if (updatedIds.length === 1) {
      const single = debts.find((item) => item.id === updatedIds[0]);
      if (single) {
        setMerchantName(
          type === "expense"
            ? `ชำระหนี้คืนแก่ ${single.creditorDebtorName} (${single.category || "หนี้สิน"})`
            : `รับชำระหนี้คืนจาก ${single.creditorDebtorName} (${single.category || "หนี้สิน"})`
        );
      }
    } else if (updatedIds.length > 1) {
      setMerchantName(
        type === "expense"
          ? `ชำระหนี้รวม ${updatedIds.length} รายการ`
          : `รับชำระหนี้รวม ${updatedIds.length} รายการ`
      );
    }
  };

  const toggleSelectAllInGroup = (groupName: string, groupItems: Debt[]) => {
    const groupIds = groupItems.map((g) => g.id);
    const allGroupSelected = groupIds.every((id) => selectedDebtIds.includes(id));

    let updatedIds: string[];
    const updatedAllocations = { ...debtAllocations };

    if (allGroupSelected) {
      updatedIds = selectedDebtIds.filter((id) => !groupIds.includes(id));
      groupIds.forEach((id) => delete updatedAllocations[id]);
    } else {
      const newIdsToAdd = groupIds.filter((id) => !selectedDebtIds.includes(id));
      updatedIds = [...selectedDebtIds, ...newIdsToAdd];
      groupItems.forEach((item) => {
        if (updatedAllocations[item.id] === undefined) {
          updatedAllocations[item.id] = "0";
        }
      });
    }

    setSelectedDebtIds(updatedIds);
    setDebtAllocations(updatedAllocations);

    syncDebtAndInterestAmounts(updatedIds, updatedAllocations);

    if (updatedIds.length === 1) {
      const single = debts.find((item) => item.id === updatedIds[0]);
      if (single) {
        setMerchantName(
          type === "expense"
            ? `ชำระหนี้คืนแก่ ${single.creditorDebtorName} (${single.category || "หนี้สิน"})`
            : `รับชำระหนี้คืนจาก ${single.creditorDebtorName} (${single.category || "หนี้สิน"})`
        );
      }
    } else if (updatedIds.length > 1) {
      setMerchantName(
        type === "expense"
          ? `ชำระหนี้กลุ่ม "${groupName}" (${updatedIds.length} รายการ)`
          : `รับชำระหนี้กลุ่ม "${groupName}" (${updatedIds.length} รายการ)`
      );
    }
  };

  const handleAllocationChange = (debtId: string, valStr: string) => {
    const updatedAllocations = { ...debtAllocations, [debtId]: valStr };
    setDebtAllocations(updatedAllocations);
    syncDebtAndInterestAmounts(selectedDebtIds, updatedAllocations);
  };

  const commitTransactionSave = (
    txType: TransactionType,
    parsedAmount: number
  ) => {
    let finalMerchantName = merchantName.trim();
    let finalCategory = category;

    if (txType !== "transfer" && !finalMerchantName) {
      finalMerchantName = category;
    }

    if (txType === "transfer") {
      const fromWName = wallets.find((w) => w.id === walletId)?.name || "ต้นทาง";
      const toWName = wallets.find((w) => w.id === toWalletId)?.name || "ปลายทาง";
      finalMerchantName = `โอนเงินจาก ${fromWName} ไปยัง ${toWName}`;
      finalCategory = "โอนเงินระหว่างกระเป๋า";
    }

    const pAmt = parseFloat(principalAmount);
    const iAmt = parseFloat(interestAmount);
    const hasPrincipal = !isNaN(pAmt) && pAmt >= 0;
    const hasInterest = !isNaN(iAmt) && iAmt >= 0;

    const debtPaymentsBreakdown =
      finalCategory === "ชำระหนี้" && selectedDebtIds.length > 0
        ? selectedDebtIds
            .map((id) => {
              const d = debts.find((item) => item.id === id);
              const allocatedVal = parseFloat(debtAllocations[id]);
              const paidAmt =
                !isNaN(allocatedVal) && allocatedVal > 0
                  ? allocatedVal
                  : d?.remainingAmount || 0;
              return {
                debtId: id,
                amount: paidAmt,
                principalAmount: hasPrincipal ? pAmt : undefined,
                interestAmount: hasInterest ? iAmt : undefined,
              };
            })
            .filter((b) => b.amount > 0)
        : undefined;

    onSave({
      type: txType,
      amount: parsedAmount,
      category: finalCategory,
      merchantName: finalMerchantName,
      date,
      time: time || undefined,
      note: note.trim() || undefined,
      imageUrl: imageUrl || undefined,
      walletId: walletId || undefined,
      toWalletId: txType === "transfer" ? toWalletId : undefined,
      debtId:
        finalCategory === "ชำระหนี้" && selectedDebtIds.length > 0
          ? selectedDebtIds[0]
          : selectedDebtId || undefined,
      principalAmount: finalCategory === "ชำระหนี้" && hasPrincipal ? pAmt : undefined,
      interestAmount: finalCategory === "ชำระหนี้" && hasInterest ? iAmt : undefined,
      debtPaymentsBreakdown,
    });

    setFormError(null);
    if (!initialData) {
      setAmount("");
      setMerchantName("");
      setNote("");
      setSelectedDebtId("");
      setSelectedDebtIds([]);
      setDebtAllocations({});
      setPrincipalAmount("");
      setInterestAmount("");
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const parsedAmount = parseFloat(amount);
    if (!amount || isNaN(parsedAmount) || parsedAmount <= 0) {
      setFormError("กรุณาระบุจำนวนเงินที่มากกว่า 0");
      return;
    }

    // Debt creation branch
    if (type === "debt") {
      if (!creditorDebtorName.trim()) {
        setFormError("กรุณาระบุชื่อเจ้าหนี้ หรือ ลูกหนี้");
        return;
      }
      const debtAmount = parsedAmount;
      if (isNaN(debtAmount) || debtAmount <= 0) {
        setFormError("กรุณาระบุจำนวนเงินกู้ยืมที่มากกว่า 0");
        return;
      }
      if (linkToWallet && !walletId) {
        setFormError("กรุณาเลือกกระเป๋าเงินเพื่อผูกรายการ");
        return;
      }

      if (linkToWallet && debtType === "lent" && walletBalances) {
        const balance = Math.round(((walletBalances[walletId] ?? 0) + Number.EPSILON) * 100) / 100;
        if (Math.round(debtAmount * 100) > Math.round(balance * 100)) {
          setFormError(
            `ไม่สามารถให้กู้ยืมได้เนื่องจากยอดคงเหลือในกระเป๋าไม่เพียงพอ (คงเหลือ ฿${balance.toLocaleString("th-TH", { minimumFractionDigits: 2 })}, ต้องการให้กู้ ฿${debtAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })})`
          );
          return;
        }
      }

      if (onAddDebt) {
        const userDisplayName = currentUser?.trim() || "ผู้ใช้";
        const primaryName = creditorDebtorName.trim();
        const newDebt: Debt = {
          id: "debt-" + Date.now(),
          type: debtType,
          creditorDebtorName: primaryName,
          lenderName: debtType === "borrowed" ? primaryName : userDisplayName,
          borrowerName: debtType === "lent" ? primaryName : userDisplayName,
          category: debtCategory || "สินเชื่อส่วนบุคคล / สินเชื่อธนาคาร",
          amount: debtAmount,
          remainingAmount: debtAmount,
          description: note.trim() || undefined,
          dueDate: dueDate || undefined,
          status: "active",
          createdAt: new Date().toISOString(),
          loanTermType,
          interestType,
          interestRate: interestType !== "none" && interestType !== "step_rate" ? parseFloat(interestRate) || 0 : undefined,
          interestRatePeriod: interestType !== "none" && interestType !== "step_rate" ? interestRatePeriod : undefined,
          stepRates: interestType === "step_rate" ? {
            firstPeriodYears: parseInt(stepFirstYears) || 3,
            firstPeriodRate: parseFloat(stepFirstRate) || 0,
            afterPeriodRate: parseFloat(stepAfterRate) || 0,
          } : undefined,
          paymentCycle,
          paymentCycleDay: parseInt(paymentCycleDay) || 30,
          customPaymentCycleNote: customPaymentCycleNote.trim() || undefined,
          minimumMonthlyPayment: parseFloat(minimumMonthlyPayment) || undefined,
        };
        await onAddDebt(newDebt, linkToWallet ? walletId : undefined);
        setFormSuccess(`บันทึกสร้างรายการหนี้สิน "${primaryName}" เรียบร้อยแล้ว`);
        setCreditorDebtorName("");
        setAmount("");
        setNote("");
        setDueDate("");
        setMinimumMonthlyPayment("");
      }
      return;
    }

    if (type === "transfer") {
      if (!walletId || !toWalletId) {
        setFormError("กรุณาเลือกกระเป๋าต้นทางและกระเป๋าปลายทางให้ครบถ้วน");
        return;
      }
      if (walletId === toWalletId) {
        setFormError("บัญชีต้นทางและปลายทางต้องไม่ซ้ำกัน");
        return;
      }
    }
    if (!date) {
      setFormError("กรุณาระบุวันที่ทำรายการ");
      return;
    }

    // Negative balance protection check (rounded to satang to avoid float precision bugs like 37.69 + 0.23)
    if (walletBalances && (type === "expense" || type === "transfer")) {
      const currentBalance = walletBalances[walletId] || 0;
      let availableBalance = currentBalance;

      if (isEditMode && initialData && initialData.walletId === walletId) {
        if (initialData.type === "expense" || initialData.type === "transfer") {
          availableBalance += initialData.amount || 0;
        }
      }

      const roundedAvailable = Math.round((availableBalance + Number.EPSILON) * 100) / 100;
      const roundedAmount = Math.round((parsedAmount + Number.EPSILON) * 100) / 100;

      if (Math.round(roundedAmount * 100) > Math.round(roundedAvailable * 100)) {
        const targetWName = wallets.find((w) => w.id === walletId)?.name || "กระเป๋าเงิน";
        const projected = Math.round((roundedAvailable - roundedAmount) * 100) / 100;
        setPendingConfirm({
          title: "ยอดคงเหลือในกระเป๋าไม่เพียงพอ",
          message:
            `• กระเป๋าตัง: ${targetWName}\n` +
            `• ยอดคงเหลือปัจจุบัน: ฿${roundedAvailable.toLocaleString("th-TH", { minimumFractionDigits: 2 })}\n` +
            `• จำนวนเงินที่ต้องการตัดออก: ฿${roundedAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}\n` +
            `• ยอดคงเหลือจะติดลบเป็น: ฿${projected.toLocaleString("th-TH", { minimumFractionDigits: 2 })}\n\n` +
            `คุณต้องการยืนยันการบันทึกรายการนี้ใช่หรือไม่?`,
          confirmLabel: "ยืนยันบันทึกรายการ",
          onConfirm: () => commitTransactionSave(type, roundedAmount),
        });
        return;
      }
    }

    commitTransactionSave(type, Math.round((parsedAmount + Number.EPSILON) * 100) / 100);
  };

  const handleTypeChange = (newType: TransactionType) => {
    setType(newType);
    setFormError(null);
    setFormSuccess(null);
    if (newType === "income") {
      setCategory(
        availableCategoryNames.includes("เงินเดือนและรายได้")
          ? "เงินเดือนและรายได้"
          : availableCategoryNames[0] || "อื่นๆ"
      );
    } else if (newType === "expense") {
      setCategory(
        availableCategoryNames.includes("อาหารและเครื่องดื่ม")
          ? "อาหารและเครื่องดื่ม"
          : availableCategoryNames[0] || "อื่นๆ"
      );
    } else {
      setCategory("โอนเงินระหว่างกระเป๋า");
      if ((!toWalletId || toWalletId === walletId) && wallets.length > 1) {
        const other = wallets.find((w) => w.id !== walletId);
        if (other) setToWalletId(other.id);
      }
    }
  };

  return (
    <>
    <form id="transaction-form" onSubmit={handleSubmit} className="bg-white/5 backdrop-blur-md border border-white/10 rounded-3xl p-6 shadow-lg">
      <div className="flex items-center justify-between mb-4 border-b border-white/10 pb-3">
        <h3 className="font-semibold text-white text-base flex items-center gap-2">
          {imageUrl ? "🔍 ตรวจสอบข้อมูลจาก AI" : isEditMode ? "✏️ แก้ไขรายการ" : "➕ บันทึกรายการใหม่"}
        </h3>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="p-1 hover:bg-white/10 rounded-full text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {imageUrl && (
        <div id="ai-review-banner" className="mb-4 p-3 bg-indigo-500/10 text-indigo-200 border border-indigo-500/20 rounded-xl text-xs flex gap-2">
          <span>💡</span>
          <p>
            AI ได้กรอกข้อมูลให้คุณแล้วโดยการสแกนรูปภาพ กรุณาตรวจสอบข้อมูลและบันทึก เพื่อความถูกต้อง
          </p>
        </div>
      )}

      {formError && (
        <div role="alert" className="mb-4 p-3 bg-rose-500/15 text-rose-200 border border-rose-500/30 rounded-xl text-xs flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
          <button type="button" onClick={() => setFormError(null)} className="text-rose-300 hover:text-white cursor-pointer shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {formSuccess && (
        <div role="status" className="mb-4 p-3 bg-emerald-500/15 text-emerald-200 border border-emerald-500/30 rounded-xl text-xs flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{formSuccess}</span>
          </div>
          <button type="button" onClick={() => setFormSuccess(null)} className="text-emerald-300 hover:text-white cursor-pointer shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Transaction Type Tabs */}
      <div className="grid grid-cols-4 gap-1 mb-4 bg-white/5 p-1 rounded-2xl border border-white/5">
        <button
          type="button"
          onClick={() => handleTypeChange("expense")}
          className={`py-2 px-1 rounded-xl font-bold text-xs transition-all duration-200 cursor-pointer ${
            type === "expense"
              ? "bg-rose-500 text-white shadow-xs"
              : "text-slate-400 hover:text-white hover:bg-white/5"
          }`}
        >
          💸 รายจ่าย
        </button>
        <button
          type="button"
          onClick={() => handleTypeChange("income")}
          className={`py-2 px-1 rounded-xl font-bold text-xs transition-all duration-200 cursor-pointer ${
            type === "income"
              ? "bg-emerald-500 text-white shadow-xs"
              : "text-slate-400 hover:text-white hover:bg-white/5"
          }`}
        >
          💰 รายรับ
        </button>
        <button
          type="button"
          onClick={() => handleTypeChange("transfer")}
          className={`py-2 px-1 rounded-xl font-bold text-xs transition-all duration-200 cursor-pointer ${
            type === "transfer"
              ? "bg-indigo-500 text-white shadow-xs"
              : "text-slate-400 hover:text-white hover:bg-white/5"
          }`}
        >
          🔄 โอนเงิน
        </button>
        <button
          type="button"
          onClick={() => setType("debt")}
          className={`py-2 px-1 rounded-xl font-bold text-xs transition-all duration-200 cursor-pointer ${
            type === "debt"
              ? "bg-amber-500 text-white shadow-xs"
              : "text-slate-400 hover:text-white hover:bg-white/5"
          }`}
        >
          🏛️ หนี้สิน
        </button>
      </div>

      <div className="space-y-4">
        {/* Scanned Image Preview if any */}
        {imageUrl && (
          <div id="scanned-image-preview" className="relative group rounded-xl overflow-hidden border border-white/10 bg-white/5 h-32 flex items-center justify-center">
            <img src={imageUrl} alt="Receipt Preview" className="h-full object-contain" />
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <span className="text-white text-xs font-semibold">รูปภาพที่วิเคราะห์</span>
            </div>
          </div>
        )}

        {/* Amount input with Calculator integration */}
        <div className="relative">
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold text-slate-400">จำนวนเงิน (THB) (รวมเงินต้น + ดอกเบี้ย)</label>
            <button
              type="button"
              onClick={() => {
                setShowCalculator(!showCalculator);
                if (!showCalculator) {
                  setCalcExpression(amount || "");
                  setCalcResult(amount || "");
                }
              }}
              className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                showCalculator
                  ? "bg-emerald-500/10 border-emerald-500 text-emerald-400"
                  : "bg-white/5 border-white/10 text-slate-300 hover:text-white hover:bg-white/10"
              }`}
            >
              <Calculator className="w-3 h-3" />
              {showCalculator ? "ปิดเครื่องคิดเลข" : "เปิดเครื่องคิดเลข"}
            </button>
          </div>
          
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-medium">฿</span>
            <input
              type="number"
              step="any"
              value={amount}
              onChange={(e) => syncDebtAndInterestAmounts(selectedDebtIds, debtAllocations, e.target.value, undefined, undefined)}
              placeholder="0.00"
              className="w-full pl-8 pr-12 py-2 bg-white/5 border border-white/10 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-base font-semibold text-white"
              required
            />
            {/* Direct quick-calc trigger icon inside input */}
            <button
              type="button"
              onClick={() => {
                setShowCalculator(!showCalculator);
                if (!showCalculator) {
                  setCalcExpression(amount || "");
                  setCalcResult(amount || "");
                }
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="เครื่องคิดเลข"
            >
              <Calculator className="w-4 h-4" />
            </button>
          </div>

          {/* Calculator Popover Dropdown */}
          {showCalculator && (
            <div className="absolute left-0 right-0 mt-2 z-50 p-4 bg-[#121826] border border-white/10 rounded-2xl shadow-2xl space-y-3 animate-fade-in">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  🧮 คำนวณจำนวนเงิน
                </span>
                <button
                  type="button"
                  onClick={() => setShowCalculator(false)}
                  className="p-1 text-slate-400 hover:text-white hover:bg-white/5 rounded-lg cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Calculator Screen */}
              <div className="bg-[#090d16]/80 border border-white/5 rounded-xl p-3 text-right space-y-1">
                <div className="text-slate-400 text-xs font-semibold overflow-x-auto whitespace-nowrap min-h-[16px] font-mono">
                  {calcExpression || "0"}
                </div>
                <div className="text-white text-lg font-black font-mono">
                  ฿ {calcResult ? Number(calcResult).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "0.00"}
                </div>
              </div>

              {/* Keypad Grid */}
              <div className="grid grid-cols-4 gap-2">
                {/* Row 1 */}
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("C")}
                  className="py-2.5 text-xs font-black bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded-xl hover:bg-rose-500 hover:text-white transition-all cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("(")}
                  className="py-2.5 text-sm font-bold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  (
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress(")")}
                  className="py-2.5 text-sm font-bold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  )
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("/")}
                  className="py-2.5 text-sm font-bold bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-xl hover:bg-indigo-500 hover:text-white transition-all cursor-pointer"
                >
                  ÷
                </button>

                {/* Row 2 */}
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("7")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  7
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("8")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  8
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("9")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  9
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("*")}
                  className="py-2.5 text-sm font-bold bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-xl hover:bg-indigo-500 hover:text-white transition-all cursor-pointer"
                >
                  ×
                </button>

                {/* Row 3 */}
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("4")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  4
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("5")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  5
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("6")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  6
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("-")}
                  className="py-2.5 text-sm font-bold bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-xl hover:bg-indigo-500 hover:text-white transition-all cursor-pointer"
                >
                  -
                </button>

                {/* Row 4 */}
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("1")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  1
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("2")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  2
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("3")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  3
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("+")}
                  className="py-2.5 text-sm font-bold bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 rounded-xl hover:bg-indigo-500 hover:text-white transition-all cursor-pointer"
                >
                  +
                </button>

                {/* Row 5 */}
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("0")}
                  className="py-2.5 text-sm font-semibold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress(".")}
                  className="py-2.5 text-sm font-bold bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all cursor-pointer"
                >
                  .
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("DEL")}
                  className="py-2.5 text-xs font-bold bg-rose-500/5 text-rose-300 border border-rose-500/10 rounded-xl hover:bg-rose-500 hover:text-white flex items-center justify-center transition-all cursor-pointer"
                  title="ลบหลักหน่วย"
                >
                  <Delete className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcKeyPress("=")}
                  className="py-2.5 text-sm font-black bg-emerald-500 text-white rounded-xl hover:bg-emerald-400 transition-all cursor-pointer shadow-md"
                >
                  =
                </button>
              </div>

              {/* Action buttons */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/5">
                <button
                  type="button"
                  onClick={() => {
                    setCalcExpression("");
                    setCalcResult("");
                    setShowCalculator(false);
                  }}
                  className="py-2 text-xs font-semibold text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition-all cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={applyCalcValue}
                  className="py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl transition-all shadow-md flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  ยืนยันนำค่าไปใช้
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Wallet Selectors (Hidden during Debt mode if linkToWallet is false) */}
        {type === "debt" ? (
          <div className="space-y-4 bg-amber-500/5 p-4 rounded-2xl border border-amber-500/20">
            {/* Debt Type (Borrowed vs Lent) */}
            <div>
              <label className="block text-xs font-bold text-amber-300 mb-1.5">
                ประเภทหนี้สิน
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDebtType("borrowed")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    debtType === "borrowed"
                      ? "bg-rose-500 text-white shadow-sm border border-rose-400/30"
                      : "bg-white/5 text-slate-400 hover:text-white"
                  }`}
                >
                  <span>🔴 ยืมเงินเขามา</span>
                  <span className="text-[10px] opacity-80">(เป็นเจ้าหนี้เรา)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDebtType("lent")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    debtType === "lent"
                      ? "bg-emerald-500 text-white shadow-sm border border-emerald-400/30"
                      : "bg-white/5 text-slate-400 hover:text-white"
                  }`}
                >
                  <span>🟢 ให้เขายืมเงิน</span>
                  <span className="text-[10px] opacity-80">(เป็นลูกหนี้เรา)</span>
                </button>
              </div>
            </div>

            {/* Creditor / Debtor Name */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-bold text-amber-300">
                  {debtType === "borrowed" ? "🏦 ชื่อเจ้าหนี้ (บุคคล/ธนาคาร/สถาบันการเงิน) *" : "🙋‍♂️ ชื่อลูกหนี้ (ผู้กู้ยืมเงินเรา) *"}
                </label>
                <span className="text-[10px] text-slate-400">🔍 พิมพ์ค้นหาประวัติได้</span>
              </div>
              <input
                type="text"
                value={creditorDebtorName}
                onChange={(e) => setCreditorDebtorName(e.target.value)}
                list={debtType === "borrowed" ? "tx-lender-history-list" : "tx-borrower-history-list"}
                placeholder={debtType === "borrowed" ? "พิมพ์ค้นหาชื่อเจ้าหนี้ เช่น ธนาคารกสิกรไทย, น้าสมชาย" : "พิมพ์ค้นหาชื่อลูกหนี้ เช่น นายสมยศ, เพื่อนอั้ม"}
                className="w-full px-3 py-2 bg-[#1e293b] border border-amber-500/30 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-sm font-semibold"
                required
              />
              <datalist id="tx-lender-history-list">
                {lenderHistory.map((name, i) => (
                  <option key={i} value={name} />
                ))}
              </datalist>
              <datalist id="tx-borrower-history-list">
                {borrowerHistory.map((name, i) => (
                  <option key={i} value={name} />
                ))}
              </datalist>

              {/* Roles Summary Badge */}
              <div className="mt-2 p-2.5 bg-[#0f172a] rounded-xl border border-white/10 space-y-1 text-xs">
                {debtType === "borrowed" ? (
                  <>
                    <div className="flex items-center gap-1.5 text-rose-300">
                      <span className="font-bold">🏦 ชื่อผู้ให้กู้ (เจ้าหนี้):</span>
                      <span className="text-white font-extrabold">{creditorDebtorName || "(ระบุชื่อเจ้าหนี้ด้านบน)"}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-amber-300">
                      <span className="font-bold">👤 ชื่อผู้กู้ (เรา/บัญชี):</span>
                      <span className="text-emerald-300 font-extrabold">{currentUser || "ผู้ใช้"}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5 text-emerald-300">
                      <span className="font-bold">👤 ชื่อผู้ให้กู้ (เรา/ตัวแทน):</span>
                      <span className="text-emerald-300 font-extrabold">{currentUser || "ผู้ใช้"}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-amber-300">
                      <span className="font-bold">🙋‍♂️ ชื่อผู้กู้ (ลูกหนี้):</span>
                      <span className="text-white font-extrabold">{creditorDebtorName || "(ระบุชื่อลูกหนี้ด้านบน)"}</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Debt Category */}
            <div>
              <label className="block text-xs font-bold text-amber-300 mb-1">
                ประเภทหนี้สิน / วัตถุประสงค์ *
              </label>
              <select
                value={debtCategory}
                onChange={(e) => setDebtCategory(e.target.value)}
                className="w-full px-3 py-2 bg-[#1e293b] border border-amber-500/30 rounded-xl text-white focus:outline-hidden text-xs font-semibold cursor-pointer"
              >
                {DEBT_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.name} className="bg-[#1e293b] text-white">
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Loan Term Type */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                ระยะเวลาการกู้ยืม
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLoanTermType("short_term")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    loanTermType === "short_term"
                      ? "bg-amber-500/20 border-amber-500 text-amber-300"
                      : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  ⚡ กู้ระยะสั้น (&lt; 1 ปี)
                </button>
                <button
                  type="button"
                  onClick={() => setLoanTermType("long_term")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    loanTermType === "long_term"
                      ? "bg-indigo-500/20 border-indigo-500 text-indigo-300"
                      : "bg-white/5 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  🏛️ กู้ระยะยาว (≥ 1 ปี)
                </button>
              </div>
            </div>

            {/* Interest System */}
            <div className="space-y-2 p-3 bg-[#0f172a] rounded-2xl border border-white/10">
              <label className="block text-xs font-bold text-amber-300">
                ระบบคิดดอกเบี้ย
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setInterestType("none")}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left cursor-pointer transition-all ${
                    interestType === "none"
                      ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                      : "bg-white/5 border-transparent text-slate-400 hover:text-white"
                  }`}
                >
                  💚 ไม่มีดอกเบี้ย (0%)
                </button>
                <button
                  type="button"
                  onClick={() => setInterestType("flat_rate")}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left cursor-pointer transition-all ${
                    interestType === "flat_rate"
                      ? "bg-purple-500/20 border-purple-500 text-purple-300"
                      : "bg-white/5 border-transparent text-slate-400 hover:text-white"
                  }`}
                >
                  📌 ดอกเบี้ยคงที่ (Flat Rate)
                </button>
                <button
                  type="button"
                  onClick={() => setInterestType("effective_rate")}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left cursor-pointer transition-all ${
                    interestType === "effective_rate"
                      ? "bg-blue-500/20 border-blue-500 text-blue-300"
                      : "bg-white/5 border-transparent text-slate-400 hover:text-white"
                  }`}
                >
                  📉 ลดต้นลดดอก (Effective)
                </button>
                <button
                  type="button"
                  onClick={() => setInterestType("step_rate")}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left cursor-pointer transition-all ${
                    interestType === "step_rate"
                      ? "bg-amber-500/20 border-amber-500 text-amber-300"
                      : "bg-white/5 border-transparent text-slate-400 hover:text-white"
                  }`}
                >
                  📈 แบบปรับตามช่วงเวลา (Step)
                </button>
              </div>

              {/* Interest Rate Options */}
              {(interestType === "flat_rate" || interestType === "effective_rate") && (
                <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-2 items-center">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">
                      อัตราดอกเบี้ย (%)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={interestRate}
                      onChange={(e) => setInterestRate(e.target.value)}
                      placeholder="5.0"
                      className="w-full px-3 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white font-bold text-xs focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">
                      รอบคิดดอกเบี้ย
                    </label>
                    <select
                      value={interestRatePeriod}
                      onChange={(e) => setInterestRatePeriod(e.target.value as "year" | "month")}
                      className="w-full px-2 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white font-semibold text-xs cursor-pointer focus:outline-hidden"
                    >
                      <option value="year">ต่อปี (% p.a.)</option>
                      <option value="month">ต่อเดือน (%/เดือน)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Step Rate Options */}
              {interestType === "step_rate" && (
                <div className="pt-2 border-t border-white/10 space-y-2 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-amber-300 mb-1">
                        จำนวนปีช่วงแรก
                      </label>
                      <input
                        type="number"
                        value={stepFirstYears}
                        onChange={(e) => setStepFirstYears(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white text-xs font-bold"
                        placeholder="3"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-amber-300 mb-1">
                        ดอกเบี้ยช่วงแรก (%/ปี)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={stepFirstRate}
                        onChange={(e) => setStepFirstRate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white text-xs font-bold"
                        placeholder="2.5"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-indigo-300 mb-1">
                      ดอกเบี้ยหลังจากนั้น (%/ปี)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={stepAfterRate}
                      onChange={(e) => setStepAfterRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white text-xs font-bold"
                      placeholder="5.5"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Payment Cycle */}
            <div className="space-y-2 p-3 bg-[#0f172a] rounded-2xl border border-white/10">
              <label className="block text-xs font-bold text-cyan-300">
                กำหนดรอบการชำระคืน
              </label>
              <select
                value={paymentCycle}
                onChange={(e) => setPaymentCycle(e.target.value as PaymentCycleType)}
                className="w-full px-3 py-2 bg-[#1e293b] border border-cyan-500/30 rounded-xl text-white text-xs font-semibold focus:outline-hidden cursor-pointer"
              >
                <option value="monthly_day">🗓️ ทุกวันที่ระบุของเดือน (เช่น ทุกวันที่ 30)</option>
                <option value="month_end">🔚 ทุกสิ้นเดือน</option>
                <option value="every_30_days">⏳ ทุกๆ 30 วัน</option>
                <option value="weekly">📅 ทุกสัปดาห์</option>
                <option value="custom">✍️ กำหนดเงื่อนไขเอง</option>
              </select>

              {paymentCycle === "monthly_day" && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs text-slate-300 font-bold">ชำระทุกวันที่:</span>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={paymentCycleDay}
                    onChange={(e) => setPaymentCycleDay(e.target.value)}
                    className="w-20 px-2.5 py-1 bg-[#1e293b] border border-white/10 rounded-lg text-white text-xs font-bold text-center"
                  />
                  <span className="text-xs text-slate-400">ของทุกเดือน</span>
                </div>
              )}

              {paymentCycle === "custom" && (
                <div className="pt-1">
                  <input
                    type="text"
                    value={customPaymentCycleNote}
                    onChange={(e) => setCustomPaymentCycleNote(e.target.value)}
                    placeholder="ระบุรอบชำระ เช่น ชำระทุกวันศุกร์ หรือ ชำระเมื่อขายพืชผล"
                    className="w-full px-3 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white text-xs"
                  />
                </div>
              )}
            </div>

            {/* Minimum Monthly Payment */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                💳 ยอดชำระขั้นต่ำต่อเดือน (บาท) (ถ้ามี)
              </label>
              <input
                type="number"
                step="any"
                value={minimumMonthlyPayment}
                onChange={(e) => setMinimumMonthlyPayment(e.target.value)}
                placeholder="เช่น 1,000"
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-sm font-bold"
              />
            </div>

            {/* Due Date */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                กำหนดชำระคืน (ถ้ามี)
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden text-sm cursor-pointer"
              />
            </div>

            {/* Link to Wallet Option */}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-200">
                <input
                  type="checkbox"
                  checked={linkToWallet}
                  onChange={(e) => setLinkToWallet(e.target.checked)}
                  className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                />
                <span>บันทึกยอดเงินเข้า/ออกจากกระเป๋าตังค์ทันที</span>
              </label>
              
              {linkToWallet && wallets.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                    {debtType === "borrowed" ? "กระเป๋าตังที่รับเงินยืมเข้า" : "กระเป๋าตังที่จ่ายเงินให้ยืม"}
                  </label>
                  <select
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="w-full px-3 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white focus:outline-hidden text-xs font-semibold cursor-pointer"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id} className="bg-[#1e293b] text-white">
                        {w.icon} {w.name} (คงเหลือ: ฿{(walletBalances?.[w.id] ?? 0).toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Wallet Selectors for Normal Transactions */
          wallets.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white/5 p-3 rounded-2xl border border-white/5">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                  {type === "transfer" ? "โอนจากกระเป๋า" : "กระเป๋าตัง / บัญชีที่จ่าย/รับ"}
                </label>
                <select
                  value={walletId}
                  onChange={(e) => {
                    setWalletId(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full px-3 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white focus:outline-hidden text-xs font-semibold cursor-pointer"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id} className="bg-[#1e293b] text-white">
                      {w.icon} {w.name}
                      {walletBalances ? ` (฿${(walletBalances[w.id] ?? 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {type === "transfer" && (
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">โอนเข้ากระเป๋า</label>
                  <select
                    value={toWalletId}
                    onChange={(e) => {
                      setToWalletId(e.target.value);
                      setFormError(null);
                    }}
                    className="w-full px-3 py-1.5 bg-[#1e293b] border border-white/10 rounded-xl text-white focus:outline-hidden text-xs font-semibold cursor-pointer"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id} className="bg-[#1e293b] text-white">
                        {w.icon} {w.name}
                        {walletBalances ? ` (฿${(walletBalances[w.id] ?? 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )
        )}

        {/* Category list (Hidden during transfer and debt) */}
        {type !== "transfer" && type !== "debt" && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-400">หมวดหมู่</label>
              {canManageCategories && (
                <button
                  type="button"
                  onClick={() => setIsCategoryModalOpen(true)}
                  className="text-[10px] font-bold text-indigo-300 hover:text-white bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 px-2 py-0.5 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Settings2 className="w-3 h-3" />
                  จัดการหมวดหมู่
                </button>
              )}
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 bg-[#1e293b] border border-white/10 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm cursor-pointer"
            >
              {availableCategoryNames.map((catName) => (
                <option key={catName} value={catName} className="bg-[#1e293b] text-white">
                  {catName}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Breakdown for Principal & Interest when Category is "ชำระหนี้" or a Debt is selected */}
        {type !== "transfer" && type !== "debt" && (category === "ชำระหนี้" || selectedDebtIds.length > 0 || selectedDebtId) && (
          <div className="bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-900 border border-indigo-500/30 p-4 rounded-2xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1 border-b border-indigo-500/20 pb-2">
              <label className="block text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                <span>💡 ระบุสัดส่วน เงินต้น / ดอกเบี้ย (ถ้ามี)</span>
              </label>
              <span className="text-[10px] text-slate-400">
                ยอดรวมปัจจุบัน: <strong className="text-white">฿{parseFloat(amount) > 0 ? parseFloat(amount).toLocaleString() : "0"}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  🏛️ ยอดเงินต้น (บาท) <span className="text-[10px] text-indigo-400 font-normal">(ระบบระบุอัตโนมัติ)</span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={principalAmount}
                  onChange={(e) => syncDebtAndInterestAmounts(selectedDebtIds, debtAllocations, undefined, e.target.value, undefined)}
                  placeholder="เช่น 4,500"
                  className="w-full px-3 py-2 bg-[#1e293b] border border-white/10 rounded-xl text-white text-xs font-bold focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-rose-300 mb-1">
                  📈 ยอดดอกเบี้ย (บาท) <span className="text-[10px] text-rose-400 font-normal">(คำนวณจาก จำนวนเงิน - ยอดเงินต้น)</span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={interestAmount}
                  onChange={(e) => syncDebtAndInterestAmounts(selectedDebtIds, debtAllocations, undefined, undefined, e.target.value)}
                  placeholder="เช่น 500"
                  className="w-full px-3 py-2 bg-[#1e293b] border border-white/10 rounded-xl text-white text-xs font-bold focus:outline-hidden focus:ring-2 focus:ring-rose-500/30"
                />
              </div>
            </div>

            {/* Quick Helper / Auto-Sum Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] text-slate-300 font-medium">
                {(() => {
                  const p = parseFloat(principalAmount) || 0;
                  const i = parseFloat(interestAmount) || 0;
                  if (p > 0 || i > 0) {
                    const sum = p + i;
                    return (
                      <span className="flex items-center gap-1.5 flex-wrap">
                        <span>สรุป: </span>
                        <span className="text-emerald-400 font-bold">เงินต้น ฿{p.toLocaleString()}</span>
                        <span>+</span>
                        <span className="text-rose-400 font-bold">ดอกเบี้ย ฿{i.toLocaleString()}</span>
                        <span>=</span>
                        <span className="text-amber-300 font-extrabold">฿{sum.toLocaleString()}</span>
                      </span>
                    );
                  }
                  return <span className="text-slate-400 text-[10px]">ระบุยอดดอกเบี้ย ระบบจะคำนวณเงินต้นให้จากยอดรวมอัตโนมัติ</span>;
                })()}
              </div>

              {(() => {
                const p = parseFloat(principalAmount) || 0;
                const i = parseFloat(interestAmount) || 0;
                const sum = p + i;
                const currentTot = parseFloat(amount) || 0;
                if (sum > 0 && sum !== currentTot) {
                  return (
                    <button
                      type="button"
                      onClick={() => setAmount(sum.toString())}
                      className="text-[10px] bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 px-2 py-1 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1"
                    >
                      ⚡ ใช้อยอดรวม ฿{sum.toLocaleString()} เป็นจำนวนเงินชำระ
                    </button>
                  );
                }
                return null;
              })()}
            </div>
          </div>
        )}

        {/* Debt Multi-Selector for "ชำระหนี้" category grouped by Debt Group */}
        {type !== "transfer" && type !== "debt" && category === "ชำระหนี้" && (
          <div className="bg-rose-500/5 border border-rose-500/20 p-4 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/20 pb-2.5">
              <div>
                <label className="block text-xs font-bold text-rose-300">
                  {type === "expense" ? "🔗 เลือกรายการหนี้ที่ต้องการชำระคืน (ตามกลุ่มหนี้สิน)" : "🔗 เลือกรายการหนี้ที่รับชำระคืน (ตามกลุ่มหนี้สิน)"}
                </label>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  เลือกชำระได้ทีละ 1 รายการ หรือเลือกชำระหลายรายการพร้อมกันตามกลุ่มหนี้สินได้
                </p>
              </div>
              {Object.keys(groupedDebtsForRepayment).length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-amber-300 font-bold bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
                    👥 {Object.keys(groupedDebtsForRepayment).length} กลุ่มหนี้สิน
                  </span>
                  <span className="text-[10px] text-emerald-300 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                    ✅ เลือกแล้ว {selectedDebtIds.length} รายการ
                  </span>
                </div>
              )}
            </div>

            {activeDebtsForRepayment.length > 0 ? (
              <div className="space-y-3">
                {/* Group Filter Dropdown */}
                {Object.keys(groupedDebtsForRepayment).length > 1 && (
                  <div className="flex items-center gap-2 bg-[#0f172a] p-2 rounded-xl border border-rose-500/20">
                    <span className="text-xs text-rose-300 font-semibold whitespace-nowrap">🔍 กรองกลุ่มหนี้สิน:</span>
                    <select
                      value={debtGroupFilter}
                      onChange={(e) => setDebtGroupFilter(e.target.value)}
                      className="w-full bg-[#1e293b] text-white text-xs px-2.5 py-1.5 rounded-lg border border-white/10 focus:outline-hidden font-medium cursor-pointer"
                    >
                      <option value="all">-- แสดงทุกกลุ่มหนี้สิน ({activeDebtsForRepayment.length} สัญญา) --</option>
                      {Object.keys(groupedDebtsForRepayment).map((gName) => (
                        <option key={gName} value={gName}>
                          👥 {gName} ({groupedDebtsForRepayment[gName].length} รายการ)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Grouped Items List */}
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1 custom-scrollbar">
                  {(Object.entries(groupedDebtsForRepayment) as [string, Debt[]][])
                    .filter(([gName]) => debtGroupFilter === "all" || debtGroupFilter === gName)
                    .map(([groupName, groupItems]) => {
                      const groupTotalRemaining = groupItems.reduce((sum, item) => sum + item.remainingAmount, 0);
                      const allGroupSelected = groupItems.every((item) => selectedDebtIds.includes(item.id));
                      const someGroupSelected = groupItems.some((item) => selectedDebtIds.includes(item.id));

                      return (
                        <div key={groupName} className="bg-[#0f172a]/90 border border-slate-700/80 rounded-xl p-3 space-y-2.5">
                          {/* Group Header */}
                          <div className="flex items-center justify-between bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700/50">
                            <div className="flex items-center gap-2">
                              <span className="text-sm">👥</span>
                              <div>
                                <span className="text-xs font-extrabold text-amber-300">{groupName}</span>
                                <span className="text-[10px] text-slate-400 ml-2">
                                  (ค้างชำระรวม: <strong className="text-rose-400">฿{groupTotalRemaining.toLocaleString("th-TH", { minimumFractionDigits: 2 })}</strong>)
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleSelectAllInGroup(groupName, groupItems)}
                              className={`text-[10px] font-bold px-2 py-1 rounded-md transition-all border cursor-pointer ${
                                allGroupSelected
                                  ? "bg-rose-500/20 text-rose-300 border-rose-500/30 hover:bg-rose-500/30"
                                  : "bg-emerald-500/20 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/30"
                              }`}
                            >
                              {allGroupSelected ? "❌ ยกเลิกทั้งกลุ่ม" : "✅ เลือกชำระทั้งกลุ่ม"}
                            </button>
                          </div>

                          {/* Debt items within group */}
                          <div className="space-y-2 pl-1">
                            {groupItems.map((d) => {
                              const isChecked = selectedDebtIds.includes(d.id);
                              const currentAllocation = debtAllocations[d.id] ?? d.remainingAmount.toString();

                              return (
                                <div
                                  key={d.id}
                                  className={`p-2.5 rounded-xl border transition-all ${
                                    isChecked
                                      ? "bg-rose-950/30 border-rose-500/50 shadow-xs"
                                      : "bg-[#1e293b]/60 border-slate-800 hover:border-slate-700"
                                  }`}
                                >
                                  <div className="flex items-start gap-2.5">
                                    <input
                                      type="checkbox"
                                      id={`debt-chk-${d.id}`}
                                      checked={isChecked}
                                      onChange={() => toggleDebtSelection(d)}
                                      className="mt-1 w-4 h-4 rounded-md border-slate-600 text-rose-500 focus:ring-rose-500 focus:ring-offset-slate-900 cursor-pointer accent-rose-500"
                                    />
                                    <div className="flex-1 min-w-0">
                                      <label htmlFor={`debt-chk-${d.id}`} className="block cursor-pointer">
                                        <div className="flex flex-wrap items-center justify-between gap-1">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-[10px] font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                                              {d.category || "หนี้สินทั่วไป"}
                                            </span>
                                            <span className="text-xs font-bold text-white truncate">
                                              {d.description || d.creditorDebtorName}
                                            </span>
                                          </div>
                                          <span className="text-xs font-black text-rose-300">
                                            ค้างชำระ: ฿{d.remainingAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                                          </span>
                                        </div>
                                        {d.dueDate && (
                                          <div className="text-[10px] text-slate-400 mt-0.5">
                                            📅 กำหนดชำระ: {d.dueDate}
                                          </div>
                                        )}
                                      </label>

                                      {/* Individual allocation input if checked */}
                                      {isChecked && (
                                        <div className="mt-2 pt-2 border-t border-rose-500/20 flex items-center gap-2">
                                          <span className="text-[10px] font-bold text-rose-300 whitespace-nowrap">
                                            ยอดชำระสัญญานี้ (เงินต้น) (฿):
                                          </span>
                                          <input
                                            type="number"
                                            step="any"
                                            min="0"
                                            max={d.remainingAmount}
                                            value={currentAllocation}
                                            onChange={(e) => handleAllocationChange(d.id, e.target.value)}
                                            className="w-28 px-2 py-1 bg-[#0f172a] border border-rose-500/40 rounded-lg text-white font-semibold text-xs text-right focus:outline-hidden focus:ring-1 focus:ring-rose-500"
                                            placeholder="ระบุยอดเงิน"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => handleAllocationChange(d.id, d.remainingAmount.toString())}
                                            className="text-[9px] font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded border border-slate-600 transition-colors"
                                          >
                                            ชำระเต็มจำนวน
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                </div>

                {/* Summary bar for selected debt payments */}
                {selectedDebtIds.length > 0 && (
                  <div className="bg-gradient-to-r from-rose-950/50 to-slate-900 border border-rose-500/40 p-3 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>🎯 ชำระทั้งหมด {selectedDebtIds.length} รายการ</span>
                      </div>
                      <div className="text-[10px] text-slate-300 mt-0.5">
                        ระบบคำนวณยอดเงินรวมให้อัตโนมัติในช่องจำนวนเงิน
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-rose-300 font-semibold">ยอดรวมชำระทั้งสิ้น</div>
                      <div className="text-sm font-black text-rose-400">
                        ฿
                        {selectedDebtIds
                          .reduce((sum, id) => {
                            const val = parseFloat(debtAllocations[id]);
                            return sum + (isNaN(val) ? 0 : val);
                          }, 0)
                          .toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-rose-300/80 bg-rose-500/10 p-2.5 rounded-xl border border-rose-500/20">
                ⚠️ ไม่พบรายการหนี้สินที่ต้อง {type === "expense" ? "ชำระคืน" : "รับชำระคืน"} ในระบบขณะนี้
              </div>
            )}
          </div>
        )}

        {/* Merchant / Receiver Name (Hidden during transfer and debt) */}
        {type !== "transfer" && type !== "debt" && (
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">
              {type === "expense" ? "ร้านค้า / ผู้รับเงิน" : "ผู้โอนเงิน / แหล่งที่มา"}
            </label>
            <input
              type="text"
              list="merchant-autocomplete"
              value={merchantName}
              onChange={(e) => setMerchantName(e.target.value)}
              placeholder={type === "expense" ? "เช่น เซเว่น, BTS, เติมน้ำมัน (เว้นว่าง = ใช้ชื่อหมวดหมู่)" : "เช่น เงินเดือน, งานเสริม, โอนคืน (เว้นว่าง = ใช้ชื่อหมวดหมู่)"}
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm"
            />
            <datalist id="merchant-autocomplete">
              {(type === "expense" ? expenseHistoryNames : incomeHistoryNames).map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
        )}

        {/* Date & Time */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">วันที่</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm cursor-pointer"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">เวลา (ไม่บังคับ)</label>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm cursor-pointer"
            />
          </div>
        </div>

        {/* Note */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1">บันทึกเพิ่มเติม (ไม่บังคับ)</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="รายละเอียดการใช้จ่าย..."
            rows={2}
            className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm resize-none"
          />
        </div>

        {/* Action buttons */}
        <div className="flex gap-2 pt-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-2 px-4 bg-white/10 hover:bg-white/15 text-slate-300 font-semibold rounded-xl text-sm transition-all duration-200 cursor-pointer"
            >
              ยกเลิก
            </button>
          )}
          <button
            type="submit"
            className="flex-2 py-2 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-1 shadow-xs cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {isEditMode ? "อัปเดตรายการ" : "บันทึกรายการ"}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ""}
        message={pendingConfirm?.message || ""}
        confirmLabel={pendingConfirm?.confirmLabel || "ยืนยัน"}
        variant="warning"
        onConfirm={() => {
          const action = pendingConfirm?.onConfirm;
          setPendingConfirm(null);
          action?.();
        }}
        onCancel={() => setPendingConfirm(null)}
      />
    </form>

    {isCategoryModalOpen && canManageCategories && (
      <div
        className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={() => setIsCategoryModalOpen(false)}
      >
        <div
          className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#121826] border border-white/15 rounded-3xl p-5 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <CategoryManager
            compact
            categories={categories!}
            onAddCategory={onAddCategory!}
            onUpdateCategory={async (id, data, renameTxs) => {
              const oldCat = categories!.find((c) => c.id === id);
              const err = await onUpdateCategory!(id, data, renameTxs);
              if (!err && oldCat && category === oldCat.name && data.name.trim() !== oldCat.name) {
                setCategory(data.name.trim());
              }
              return err;
            }}
            onDeleteCategory={async (id, reassignTo) => {
              const oldCat = categories!.find((c) => c.id === id);
              const err = await onDeleteCategory!(id, reassignTo);
              if (!err && oldCat && category === oldCat.name) {
                const nextFallback =
                  reassignTo ||
                  categories!.find((c) => c.id !== id && c.name === "อื่นๆ")?.name ||
                  categories!.find((c) => c.id !== id)?.name ||
                  "อื่นๆ";
                setCategory(nextFallback);
              }
              return err;
            }}
            onClose={() => setIsCategoryModalOpen(false)}
          />
        </div>
      </div>
    )}
    </>
  );
}
