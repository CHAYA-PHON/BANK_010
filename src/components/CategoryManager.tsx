import { useMemo, useState, FormEvent } from "react";
import {
  Plus,
  Edit,
  Trash2,
  Check,
  X,
  Tag,
  AlertTriangle,
} from "lucide-react";
import {
  CATEGORY_COLOR_PRESETS,
  CATEGORY_ICON_OPTIONS,
  CustomCategory,
  Transaction,
} from "../types";
import CategoryIcon from "./CategoryIcon";
import ConfirmDialog from "./ConfirmDialog";

interface CategoryManagerProps {
  categories: CustomCategory[];
  transactions?: Transaction[];
  onAddCategory: (data: {
    name: string;
    icon: string;
    color: string;
    textColor: string;
    borderColor: string;
    hexColor: string;
  }) => Promise<string | null> | string | null;
  onUpdateCategory: (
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
  onDeleteCategory: (
    id: string,
    reassignTo?: string
  ) => Promise<string | null> | string | null;
  compact?: boolean;
  onClose?: () => void;
}

export default function CategoryManager({
  categories,
  transactions = [],
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  compact = false,
  onClose,
}: CategoryManagerProps) {
  const [name, setName] = useState("");
  const [selectedIcon, setSelectedIcon] = useState("Tag");
  const [selectedColorId, setSelectedColorId] = useState(CATEGORY_COLOR_PRESETS[9].id); // indigo
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameTransactions, setRenameTransactions] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CustomCategory | null>(null);

  const txCountByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    transactions.forEach((tx) => {
      if (tx.category) {
        map[tx.category] = (map[tx.category] || 0) + 1;
      }
    });
    return map;
  }, [transactions]);

  const activeColor =
    CATEGORY_COLOR_PRESETS.find((c) => c.id === selectedColorId) ||
    CATEGORY_COLOR_PRESETS[0];

  const editingCategory = editingId
    ? categories.find((c) => c.id === editingId) || null
    : null;

  const resetForm = () => {
    setName("");
    setSelectedIcon("Tag");
    setSelectedColorId(CATEGORY_COLOR_PRESETS[9].id);
    setEditingId(null);
    setRenameTransactions(true);
    setErrorMsg(null);
  };

  const handleStartEdit = (cat: CustomCategory) => {
    setEditingId(cat.id);
    setName(cat.name);
    setSelectedIcon(cat.icon || "Grid");
    const colorPreset =
      CATEGORY_COLOR_PRESETS.find(
        (c) => c.color === cat.color || c.hexColor === cat.hexColor
      ) || CATEGORY_COLOR_PRESETS[CATEGORY_COLOR_PRESETS.length - 1];
    setSelectedColorId(colorPreset.id);
    setRenameTransactions(true);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg("กรุณากรอกชื่อหมวดหมู่");
      return;
    }
    if (trimmed.length > 50) {
      setErrorMsg("ชื่อหมวดหมู่ต้องไม่เกิน 50 ตัวอักษร");
      return;
    }

    const duplicate = categories.some(
      (c) =>
        c.id !== editingId &&
        c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setErrorMsg(`มีหมวดหมู่ "${trimmed}" อยู่แล้ว`);
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: trimmed,
        icon: selectedIcon,
        color: activeColor.color,
        textColor: activeColor.textColor,
        borderColor: activeColor.borderColor,
        hexColor: activeColor.hexColor,
      };
      if (editingId) {
        const err = await onUpdateCategory(editingId, payload, renameTransactions);
        if (err) {
          setErrorMsg(err);
          return;
        }
        setSuccessMsg(`แก้ไขหมวดหมู่ "${trimmed}" เรียบร้อยแล้ว`);
        resetForm();
      } else {
        const err = await onAddCategory(payload);
        if (err) {
          setErrorMsg(err);
          return;
        }
        setSuccessMsg(`เพิ่มหมวดหมู่ "${trimmed}" เรียบร้อยแล้ว`);
        resetForm();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (categories.length <= 1) {
      setErrorMsg("ต้องมีหมวดหมู่เหลืออย่างน้อย 1 หมวดหมู่");
      return;
    }

    const usedCount = txCountByCategory[target.name] || 0;
    const fallbackCat =
      categories.find((c) => c.id !== target.id && c.name === "อื่นๆ") ||
      categories.find((c) => c.id !== target.id);
    const reassignTo = usedCount > 0 ? fallbackCat?.name : undefined;

    const err = await onDeleteCategory(target.id, reassignTo);
    if (err) {
      setErrorMsg(err);
      return;
    }
    if (editingId === target.id) {
      resetForm();
    }
    setSuccessMsg(
      usedCount > 0 && reassignTo
        ? `ลบหมวดหมู่ "${target.name}" และย้าย ${usedCount} รายการไปที่ "${reassignTo}" แล้ว`
        : `ลบหมวดหมู่ "${target.name}" เรียบร้อยแล้ว`
    );
  };

  const pendingDeleteCount = pendingDelete
    ? txCountByCategory[pendingDelete.name] || 0
    : 0;
  const pendingFallbackName = pendingDelete
    ? (
        categories.find((c) => c.id !== pendingDelete.id && c.name === "อื่นๆ") ||
        categories.find((c) => c.id !== pendingDelete.id)
      )?.name
    : undefined;

  return (
    <div
      className={
        compact
          ? "space-y-4"
          : "bg-white/5 border border-white/10 rounded-3xl p-6 shadow-lg space-y-5"
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Tag className="w-4 h-4 text-indigo-400" />
            จัดการหมวดหมู่รายการ
            <span className="text-[11px] font-semibold text-slate-400">
              ({categories.length})
            </span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            เพิ่ม แก้ไขชื่อ/ไอคอน/สี หรือลบหมวดหมู่ได้ตามต้องการ (ซิงค์อัตโนมัติทุกหน้า)
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
            aria-label="ปิดหน้าต่างจัดการหมวดหมู่"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Feedback banners */}
      {errorMsg && (
        <div
          role="alert"
          className="p-3 bg-rose-500/15 border border-rose-500/30 rounded-xl text-rose-200 text-xs flex items-start justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="p-3 bg-emerald-500/15 border border-emerald-500/30 rounded-xl text-emerald-200 text-xs flex items-start justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Add / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-black/20 border border-white/10 rounded-2xl p-4 space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
            {editingCategory ? (
              <>
                <Edit className="w-3.5 h-3.5" />
                แก้ไขหมวดหมู่: {editingCategory.name}
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                เพิ่มหมวดหมู่ใหม่
              </>
            )}
          </span>
          {editingCategory && (
            <button
              type="button"
              onClick={resetForm}
              className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" /> ยกเลิกแก้ไข
            </button>
          )}
        </div>

        {/* Name + Live Preview */}
        <div className="flex items-center gap-2.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${activeColor.color} ${activeColor.textColor} ${activeColor.borderColor}`}
            title="ตัวอย่างไอคอนหมวดหมู่"
          >
            <CategoryIcon name={selectedIcon} className="w-5 h-5" />
          </div>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            maxLength={50}
            placeholder="ชื่อหมวดหมู่ เช่น กาแฟ, สัตว์เลี้ยง, ประกันภัย..."
            className="flex-1 px-3.5 py-2 bg-[#1e293b] border border-white/10 rounded-xl text-white placeholder-slate-500 text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>

        {/* Color palette */}
        <div>
          <label className="block text-[10px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
            เลือกสี
          </label>
          <div className="flex flex-wrap gap-2">
            {CATEGORY_COLOR_PRESETS.map((preset) => {
              const active = preset.id === selectedColorId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedColorId(preset.id)}
                  title={preset.label}
                  aria-label={preset.label}
                  className={`w-6 h-6 rounded-full transition-all cursor-pointer flex items-center justify-center ${
                    active ? "ring-2 ring-white scale-110" : "opacity-80 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: preset.hexColor }}
                >
                  {active && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Icon grid */}
        <div>
          <label className="block text-[10px] font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
            เลือกไอคอน
          </label>
          <div className="grid grid-cols-7 sm:grid-cols-9 md:grid-cols-13 gap-1.5">
            {CATEGORY_ICON_OPTIONS.map((opt) => {
              const active = opt.name === selectedIcon;
              return (
                <button
                  key={opt.name}
                  type="button"
                  onClick={() => setSelectedIcon(opt.name)}
                  title={opt.label}
                  aria-label={opt.label}
                  className={`h-8 rounded-lg flex items-center justify-center border transition-all cursor-pointer ${
                    active
                      ? `${activeColor.color} ${activeColor.textColor} ${activeColor.borderColor} scale-105`
                      : "bg-white/5 border-white/10 text-slate-400 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <CategoryIcon name={opt.name} className="w-4 h-4" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Option to sync historical transactions when renaming */}
        {editingCategory && name.trim() && name.trim() !== editingCategory.name && (
          <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={renameTransactions}
              onChange={(e) => setRenameTransactions(e.target.checked)}
              className="rounded border-white/20 bg-slate-800 accent-indigo-500"
            />
            <span>
              อัปเดตชื่อหมวดหมู่ในรายการเดิมที่เคยใช้ "{editingCategory.name}" (
              {txCountByCategory[editingCategory.name] || 0} รายการ)
            </span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-1">
          {editingCategory && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3.5 py-2 bg-white/10 hover:bg-white/15 text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            {editingCategory ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {isSaving
              ? "กำลังบันทึก..."
              : editingCategory
                ? "บันทึกการแก้ไข"
                : "เพิ่มหมวดหมู่"}
          </button>
        </div>
      </form>

      {/* Categories List */}
      <div
        className={`grid grid-cols-1 ${
          compact ? "sm:grid-cols-2 max-h-[280px] overflow-y-auto pr-1" : "sm:grid-cols-2 lg:grid-cols-3"
        } gap-2.5`}
      >
        {categories.map((cat) => {
          const usedCount = txCountByCategory[cat.name] || 0;
          const isEditingThis = editingId === cat.id;
          return (
            <div
              key={cat.id}
              className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border transition-all ${
                isEditingThis
                  ? "bg-indigo-500/15 border-indigo-400/50"
                  : "bg-white/5 border-white/10 hover:border-white/20"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${cat.color} ${cat.textColor}`}
                >
                  <CategoryIcon name={cat.icon} className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{cat.name}</p>
                  <p className="text-[10px] text-slate-400">
                    ใช้ใน {usedCount} รายการ
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleStartEdit(cat)}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-indigo-500/20 text-slate-300 hover:text-indigo-300 transition-colors cursor-pointer"
                  title={`แก้ไข ${cat.name}`}
                  aria-label={`แก้ไข ${cat.name}`}
                >
                  <Edit className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (categories.length <= 1) {
                      setErrorMsg("ต้องมีหมวดหมู่เหลืออย่างน้อย 1 หมวดหมู่");
                      return;
                    }
                    setPendingDelete(cat);
                  }}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 transition-colors cursor-pointer"
                  title={`ลบ ${cat.name}`}
                  aria-label={`ลบ ${cat.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="ยืนยันลบหมวดหมู่"
        message={
          pendingDelete
            ? pendingDeleteCount > 0 && pendingFallbackName
              ? `ต้องการลบหมวดหมู่ "${pendingDelete.name}" ใช่หรือไม่?\nรายการเดิมที่ใช้อยู่จำนวน ${pendingDeleteCount} รายการจะถูกย้ายไปที่ "${pendingFallbackName}" อัตโนมัติ`
              : `ต้องการลบหมวดหมู่ "${pendingDelete.name}" ใช่หรือไม่?`
            : ""
        }
        confirmLabel="ยืนยันลบ"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
