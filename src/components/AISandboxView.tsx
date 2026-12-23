import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  FlaskConical,
  Plus,
  Trash2,
  Edit,
  RefreshCw,
  Check,
  X,
  Bot,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRightLeft,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import {
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  query,
  limit,
} from "firebase/firestore";
import { db } from "../firebase";
import {
  AISandboxTransaction,
  TransactionType,
  CATEGORIES,
  CustomCategory,
} from "../types";
import ConfirmDialog from "./ConfirmDialog";
import AIApiTester from "./AIApiTester";

interface AISandboxViewProps {
  currentUser: string;
  tokenSession?: {
    tokenId: string;
    tokenName: string;
  } | null;
  compact?: boolean;
  categories?: CustomCategory[];
}

export default function AISandboxView({
  currentUser,
  tokenSession = null,
  compact = false,
  categories,
}: AISandboxViewProps) {
  const categoryList = useMemo(
    () =>
      categories && categories.length > 0
        ? categories.map((c) => c.name)
        : Object.keys(CATEGORIES),
    [categories]
  );
  const userDocId = currentUser.toLowerCase().trim();
  const [items, setItems] = useState<AISandboxTransaction[]>([]);
  const [viewMode, setViewMode] = useState<"sandbox" | "api">("sandbox");
  const [isLoading, setIsLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [type, setType] = useState<TransactionType>("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("อาหารและเครื่องดื่ม");
  const [merchantName, setMerchantName] = useState("");
  const [walletLabel, setWalletLabel] = useState("กระเป๋าทดสอบ");
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [note, setNote] = useState("");
  const [editingItem, setEditingItem] = useState<AISandboxTransaction | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const notify = (typeVal: "success" | "error", text: string) => {
    setStatusMsg({ type: typeVal, text });
    setTimeout(() => setStatusMsg(null), 3500);
  };

  const logSandboxAudit = useCallback(
    async (
      summary: string,
      method: string,
      resourceId?: string,
      beforeData?: Record<string, any> | null,
      afterData?: Record<string, any> | null
    ) => {
      try {
        const logId = `ailog-sbx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        await setDoc(doc(db, "users", userDocId, "ai_audit_logs", logId), {
          id: logId,
          tokenId: tokenSession?.tokenId || "user-ui",
          tokenName: tokenSession?.tokenName || "ผู้ใช้ (โหมดทดสอบ)",
          action: "sandbox",
          resource: "sandbox",
          resourceId: resourceId || "",
          method,
          endpoint: "UI / Sandbox",
          summary,
          isSandbox: true,
          beforeData: beforeData || null,
          afterData: afterData || null,
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Non-blocking audit log
      }
    },
    [userDocId, tokenSession]
  );

  const loadItems = useCallback(async () => {
    if (!userDocId) return;
    setIsLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, "users", userDocId, "ai_sandbox_transactions"), limit(200))
      );
      const list: AISandboxTransaction[] = [];
      snap.forEach((d) => list.push(d.data() as AISandboxTransaction));
      list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      setItems(list);
    } catch (err) {
      console.error("Failed to load sandbox items:", err);
      notify("error", "ไม่สามารถโหลดรายการทดสอบได้");
    } finally {
      setIsLoading(false);
    }
  }, [userDocId]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const totals = useMemo(() => {
    return items.reduce(
      (acc, item) => {
        if (item.type === "income") acc.income += Number(item.amount) || 0;
        else if (item.type === "expense") acc.expense += Number(item.amount) || 0;
        else acc.transfer += Number(item.amount) || 0;
        return acc;
      },
      { income: 0, expense: 0, transfer: 0 }
    );
  }, [items]);

  const resetForm = () => {
    setType("expense");
    setAmount("");
    setCategory("อาหารและเครื่องดื่ม");
    setMerchantName("");
    setWalletLabel("กระเป๋าทดสอบ");
    setDate(new Date().toISOString().split("T")[0]);
    setNote("");
    setEditingItem(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      notify("error", "กรุณาระบุจำนวนเงินทดสอบที่มากกว่า 0");
      return;
    }

    setIsSaving(true);
    try {
      if (editingItem) {
        const updated: AISandboxTransaction = {
          ...editingItem,
          type,
          amount: numericAmount,
          category,
          merchantName: merchantName.trim() || category,
          walletLabel: walletLabel.trim() || "กระเป๋าทดสอบ",
          date,
          note: note.trim() || undefined,
          updatedAt: new Date().toISOString(),
        };
        const cleanDoc: Record<string, any> = { ...updated };
        Object.keys(cleanDoc).forEach((k) => {
          if (cleanDoc[k] === undefined) delete cleanDoc[k];
        });
        await setDoc(doc(db, "users", userDocId, "ai_sandbox_transactions", editingItem.id), cleanDoc);
        setItems((prev) => prev.map((it) => (it.id === editingItem.id ? updated : it)));
        logSandboxAudit(
          `[ทดสอบ] แก้ไขรายการ "${updated.merchantName}" ฿${numericAmount.toLocaleString()}`,
          "UI-EDIT",
          editingItem.id,
          editingItem,
          cleanDoc
        );
        notify("success", "แก้ไขรายการทดสอบแล้ว (ไม่กระทบข้อมูลหลัก)");
        resetForm();
      } else {
        const id = `sbx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newItem: AISandboxTransaction = {
          id,
          type,
          amount: numericAmount,
          category,
          merchantName: merchantName.trim() || category,
          walletLabel: walletLabel.trim() || "กระเป๋าทดสอบ",
          date,
          time: new Date().toTimeString().slice(0, 5),
          note: note.trim() || undefined,
          sourceAiName: tokenSession?.tokenName || "โหมดทดสอบในแอป",
          sourceAiTokenId: tokenSession?.tokenId || undefined,
          createdAt: new Date().toISOString(),
        };
        const cleanDoc: Record<string, any> = { ...newItem };
        Object.keys(cleanDoc).forEach((k) => {
          if (cleanDoc[k] === undefined) delete cleanDoc[k];
        });
        await setDoc(doc(db, "users", userDocId, "ai_sandbox_transactions", id), cleanDoc);
        setItems((prev) => [newItem, ...prev]);
        logSandboxAudit(
          `[ทดสอบ] สร้างรายการ "${newItem.merchantName}" ฿${numericAmount.toLocaleString()}`,
          "UI-CREATE",
          id,
          null,
          cleanDoc
        );
        notify("success", "เพิ่มรายการทดสอบสำเร็จ (แยกจากข้อมูลหลัก 100%)");
        resetForm();
      }
    } catch (err) {
      console.error("Sandbox save failed:", err);
      notify("error", "บันทึกรายการทดสอบไม่สำเร็จ");
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (item: AISandboxTransaction) => {
    setEditingItem(item);
    setType(item.type);
    setAmount(String(item.amount));
    setCategory(item.category);
    setMerchantName(item.merchantName);
    setWalletLabel(item.walletLabel || "กระเป๋าทดสอบ");
    setDate(item.date);
    setNote(item.note || "");
  };

  const handleDelete = async (item: AISandboxTransaction) => {
    try {
      await deleteDoc(doc(db, "users", userDocId, "ai_sandbox_transactions", item.id));
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      logSandboxAudit(
        `[ทดสอบ] ลบรายการ "${item.merchantName}" ฿${item.amount.toLocaleString()}`,
        "UI-DELETE",
        item.id,
        item,
        null
      );
      notify("success", "ลบรายการทดสอบแล้ว");
    } catch (err) {
      console.error("Sandbox delete failed:", err);
      notify("error", "ลบรายการทดสอบไม่สำเร็จ");
    }
  };

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const handleResetAll = () => {
    if (items.length === 0) return;
    setConfirmResetOpen(true);
  };

  const executeResetAll = async () => {
    setConfirmResetOpen(false);
    if (items.length === 0) return;
    try {
      await Promise.all(
        items.map((it) => deleteDoc(doc(db, "users", userDocId, "ai_sandbox_transactions", it.id)))
      );
      const count = items.length;
      setItems([]);
      logSandboxAudit(`[ทดสอบ] ล้างรายการทดสอบทั้งหมด (${count} รายการ)`, "UI-RESET");
      notify("success", `ล้างข้อมูลทดสอบ ${count} รายการเรียบร้อยแล้ว`);
    } catch (err) {
      console.error("Sandbox reset failed:", err);
      notify("error", "ไม่สามารถล้างรายการทดสอบได้");
    }
  };

  return (
    <div id="ai-sandbox-container" className={`space-y-5 ${compact ? "" : "max-w-5xl mx-auto"}`}>
      {/* Sub-mode switcher: Sandbox Data vs Browser API Tester */}
      <div className="flex flex-wrap items-center gap-2 bg-white/5 border border-white/10 p-1.5 rounded-2xl w-fit">
        <button
          type="button"
          onClick={() => setViewMode("sandbox")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            viewMode === "sandbox"
              ? "bg-amber-500/20 text-amber-300 border border-amber-500/35"
              : "text-slate-400 hover:text-white border border-transparent"
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5" />
          <span>พื้นที่ทดสอบข้อมูล (Sandbox)</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode("api")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            viewMode === "api"
              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
              : "text-slate-400 hover:text-white border border-transparent"
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>ทดสอบ API &amp; เอกสาร API</span>
        </button>
      </div>

      {viewMode === "api" ? (
        <AIApiTester />
      ) : (
        <>
      {/* Safety Banner */}
      <div className="bg-amber-500/10 border border-amber-500/35 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-2xl bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2 flex-wrap">
              <span>พื้นที่ทดสอบ AI (Sandbox Mode)</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                ไม่บันทึกลงข้อมูลหลัก
              </span>
            </h2>
            <p className="text-xs text-amber-100/80 mt-1 leading-relaxed">
              ทดลองสร้าง แก้ไข หรือลบรายการได้ที่นี่อย่างปลอดภัย ทั้งผ่านหน้าเว็บนี้และผ่าน API{" "}
              <code className="font-mono text-amber-300 bg-black/30 px-1.5 py-0.5 rounded">/api/external/sandbox/*</code>{" "}
              โดยจะไม่กระทบยอดกระเป๋าเงิน รายการธุรกรรมจริง หรือหนี้สินหลัก
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setViewMode("api")}
            className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>เปิดหน้าทดสอบ API</span>
          </button>
          <button
            type="button"
            onClick={loadItems}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 cursor-pointer"
            title="รีเฟรชรายการทดสอบ"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            disabled={items.length === 0}
            className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>ล้างข้อมูลทดสอบ</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3 rounded-2xl text-xs font-bold border text-center ${
            statusMsg.type === "success"
              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/15 border-rose-500/30 text-rose-300"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Sandbox Summary KPIs */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
          <span className="text-[11px] font-bold text-slate-400">รายรับทดสอบ</span>
          <p className="text-lg font-black text-emerald-400 mt-1">
            ฿{totals.income.toLocaleString()}
          </p>
        </div>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
          <span className="text-[11px] font-bold text-slate-400">รายจ่ายทดสอบ</span>
          <p className="text-lg font-black text-rose-400 mt-1">
            ฿{totals.expense.toLocaleString()}
          </p>
        </div>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
          <span className="text-[11px] font-bold text-slate-400">คงเหลือจำลอง</span>
          <p className="text-lg font-black text-cyan-300 mt-1">
            ฿{(totals.income - totals.expense).toLocaleString()}
          </p>
        </div>
      </div>

      {/* Add / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white/5 border border-white/10 rounded-3xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
            {editingItem ? <Edit className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {editingItem ? `แก้ไขรายการทดสอบ: ${editingItem.merchantName}` : "เพิ่มรายการจำลองเพื่อทดสอบ"}
          </h3>
          {editingItem && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> ยกเลิกแก้ไข
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">ประเภท</label>
            <div className="grid grid-cols-3 gap-1 bg-black/30 p-1 rounded-xl border border-white/10">
              {(["expense", "income", "transfer"] as TransactionType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                    type === t
                      ? t === "income"
                        ? "bg-emerald-600 text-white"
                        : t === "expense"
                        ? "bg-rose-600 text-white"
                        : "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {t === "income" ? "รายรับ" : t === "expense" ? "รายจ่าย" : "โอน"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">จำนวนเงิน (฿)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="เช่น 150"
              className="w-full px-3 py-2 bg-black/30 border border-white/10 rounded-xl text-white text-xs focus:outline-hidden focus:border-amber-400"
              required
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">หมวดหมู่</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 bg-[#0f1625] border border-white/10 rounded-xl text-white text-xs focus:outline-hidden focus:border-amber-400"
            >
              {categoryList.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">ร้านค้า / ชื่อรายการ</label>
            <input
              type="text"
              value={merchantName}
              onChange={(e) => setMerchantName(e.target.value)}
              placeholder="เช่น ร้านกาแฟทดสอบ"
              className="w-full px-3 py-2 bg-black/30 border border-white/10 rounded-xl text-white text-xs focus:outline-hidden focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">วันที่</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 bg-black/30 border border-white/10 rounded-xl text-white text-xs focus:outline-hidden focus:border-amber-400"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">หมายเหตุทดสอบ</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น ทดลองจำลองการบันทึก"
              className="w-full px-3 py-2 bg-black/30 border border-white/10 rounded-xl text-white text-xs focus:outline-hidden focus:border-amber-400"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isSaving ? "กำลังบันทึก..." : editingItem ? "อัปเดตรายการทดสอบ" : "เพิ่มรายการทดสอบ"}</span>
          </button>
        </div>
      </form>

      {/* Sandbox Items List */}
      <div className="bg-white/5 border border-white/10 rounded-3xl p-5 space-y-3">
        <h3 className="text-xs font-extrabold text-white">
          รายการในพื้นที่ทดสอบทั้งหมด ({items.length})
        </h3>
        {items.length === 0 ? (
          <div className="text-center py-8 text-slate-500 text-xs border border-dashed border-white/10 rounded-2xl">
            ยังไม่มีรายการทดสอบ ลองเพิ่มรายการด้านบนหรือเรียกใช้ <code className="text-amber-300">POST /api/external/sandbox/transactions</code>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-2xl bg-black/25 border border-white/10"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      item.type === "income"
                        ? "bg-emerald-500/15 text-emerald-400"
                        : item.type === "expense"
                        ? "bg-rose-500/15 text-rose-400"
                        : "bg-indigo-500/15 text-indigo-400"
                    }`}
                  >
                    {item.type === "income" ? (
                      <ArrowDownLeft className="w-4 h-4" />
                    ) : item.type === "expense" ? (
                      <ArrowUpRight className="w-4 h-4" />
                    ) : (
                      <ArrowRightLeft className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-white">{item.merchantName}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold border border-amber-500/25">
                        TEST
                      </span>
                      <span className="text-[10px] text-slate-400">{item.category}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-500 mt-0.5">
                      <span>{item.date}</span>
                      {item.note && <span>• {item.note}</span>}
                      {item.sourceAiName && (
                        <span className="inline-flex items-center gap-1 text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 px-1.5 py-0.5 rounded font-semibold">
                          <Bot className="w-3 h-3" /> จาก {item.sourceAiName}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={`text-sm font-black ${
                      item.type === "income"
                        ? "text-emerald-400"
                        : item.type === "expense"
                        ? "text-rose-400"
                        : "text-indigo-300"
                    }`}
                  >
                    {item.type === "income" ? "+" : item.type === "expense" ? "-" : ""}฿
                    {Number(item.amount).toLocaleString()}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleEdit(item)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-indigo-500/20 text-slate-300 hover:text-indigo-300 cursor-pointer"
                      title="แก้ไข"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                      title="ลบ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="ยืนยันการล้างข้อมูลทดสอบ"
        message={`ล้างรายการทดสอบทั้งหมด ${items.length} รายการ? (ข้อมูลหลักของคุณจะไม่ถูกแตะต้อง)`}
        confirmLabel="ล้างทั้งหมด"
        onConfirm={() => void executeResetAll()}
        onCancel={() => setConfirmResetOpen(false)}
      />
        </>
      )}
    </div>
  );
}
