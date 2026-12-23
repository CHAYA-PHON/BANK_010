import {
  CATEGORIES,
  CATEGORY_COLOR_PRESETS,
  CustomCategory,
  DEFAULT_CATEGORY_INFO,
} from "../types";

const DEFAULT_HEX_BY_NAME: Record<string, string> = {
  อาหารและเครื่องดื่ม: "#f59e0b",
  ช้อปปิ้งและของใช้: "#3b82f6",
  การเดินทางและยานพาหนะ: "#a855f7",
  ค่าสาธารณูปโภค: "#06b6d4",
  ความบันเทิง: "#ec4899",
  สุขภาพและความงาม: "#10b981",
  ที่อยู่อาศัย: "#f97316",
  เงินเดือนและรายได้: "#22c55e",
  ชำระหนี้: "#f43f5e",
  อื่นๆ: "#64748b",
};

const DEFAULT_ID_BY_NAME: Record<string, string> = {
  อาหารและเครื่องดื่ม: "cat-default-food",
  ช้อปปิ้งและของใช้: "cat-default-shopping",
  การเดินทางและยานพาหนะ: "cat-default-transport",
  ค่าสาธารณูปโภค: "cat-default-utility",
  ความบันเทิง: "cat-default-entertainment",
  สุขภาพและความงาม: "cat-default-health",
  ที่อยู่อาศัย: "cat-default-housing",
  เงินเดือนและรายได้: "cat-default-income",
  ชำระหนี้: "cat-default-debt",
  อื่นๆ: "cat-default-other",
};

export const DEFAULT_CATEGORY_LIST: CustomCategory[] = Object.values(CATEGORIES).map(
  (info, index) => ({
    id: DEFAULT_ID_BY_NAME[info.name] || `cat-default-${index}`,
    name: info.name,
    color: info.color,
    textColor: info.textColor,
    borderColor: info.borderColor,
    icon: info.icon,
    hexColor:
      DEFAULT_HEX_BY_NAME[info.name] ||
      CATEGORY_COLOR_PRESETS[index % CATEGORY_COLOR_PRESETS.length].hexColor,
    sortOrder: index,
    isDefault: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  })
);

export function sortCategories(list: CustomCategory[]): CustomCategory[] {
  return [...list].sort((a, b) => {
    const orderA = a.sortOrder ?? 9999;
    const orderB = b.sortOrder ?? 9999;
    if (orderA !== orderB) return orderA - orderB;
    return String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
  });
}

export function buildCategoryMap(
  categories?: CustomCategory[]
): Record<string, CustomCategory> {
  const source = categories && categories.length > 0 ? categories : DEFAULT_CATEGORY_LIST;
  const map: Record<string, CustomCategory> = {};
  source.forEach((cat) => {
    map[cat.name] = cat;
  });
  return map;
}

export function resolveCategoryInfo(
  name: string,
  categories?: CustomCategory[]
): CustomCategory {
  if (categories && categories.length > 0) {
    const found = categories.find((c) => c.name === name);
    if (found) return found;
  }
  const fallback = CATEGORIES[name] || DEFAULT_CATEGORY_INFO;
  return {
    id: DEFAULT_ID_BY_NAME[name] || "cat-fallback",
    ...fallback,
    hexColor: DEFAULT_HEX_BY_NAME[name] || "#64748b",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}
