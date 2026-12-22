import { doc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { AccessLog, AuthMethod } from "../types";

export interface ActorRecordFields {
  createdByAI?: boolean;
  sourceType?: "user" | "ai";
  sourceAiName?: string;
  sourceAiTokenId?: string;
  recordedByName?: string;
  recordedByRole?: "user" | "ai";
  recordedByMethod?: AuthMethod | "api" | "legacy";
  updatedByName?: string;
  updatedByRole?: "user" | "ai";
  updatedByMethod?: AuthMethod | "api";
  updatedAt?: string;
}

export interface ResolvedActorInfo {
  role: "user" | "ai";
  name: string;
  method?: AuthMethod | "api" | "legacy";
  methodLabel: string;
  isLegacy: boolean;
  updatedByName?: string;
  updatedByRole?: "user" | "ai";
  updatedByMethodLabel?: string;
}

export function getAuthMethodLabel(method?: string): string {
  switch (method) {
    case "pin":
      return "PIN";
    case "password":
      return "รหัสผ่าน";
    case "token":
      return "เข้าเว็บด้วย Token";
    case "api":
      return "API Token";
    case "register":
      return "สมัครบัญชีใหม่";
    case "logout":
      return "ออกจากระบบ";
    case "legacy":
      return "รายการเดิม";
    default:
      return "";
  }
}

export function resolveActorInfo(
  record?: ActorRecordFields | null,
  fallbackUserName?: string
): ResolvedActorInfo {
  const safeFallback = (fallbackUserName || "").trim() || "เจ้าของบัญชี";

  const isAI = Boolean(
    record?.createdByAI ||
      record?.sourceType === "ai" ||
      record?.recordedByRole === "ai" ||
      (record?.sourceAiName && record.sourceAiName.trim() !== "")
  );

  const hasExplicitActor = Boolean(
    (record?.recordedByName && record.recordedByName.trim() !== "") ||
      (record?.sourceAiName && record.sourceAiName.trim() !== "")
  );

  const name = isAI
    ? (record?.sourceAiName || record?.recordedByName || "AI").trim()
    : (record?.recordedByName || safeFallback).trim();

  const method = isAI
    ? record?.recordedByMethod || "api"
    : record?.recordedByMethod || (hasExplicitActor ? undefined : "legacy");

  return {
    role: isAI ? "ai" : "user",
    name,
    method,
    methodLabel: getAuthMethodLabel(method),
    isLegacy: !isAI && !hasExplicitActor,
    updatedByName: record?.updatedByName?.trim() || undefined,
    updatedByRole: record?.updatedByRole,
    updatedByMethodLabel: getAuthMethodLabel(record?.updatedByMethod),
  };
}

export function formatActorText(
  record?: ActorRecordFields | null,
  fallbackUserName?: string
): string {
  const info = resolveActorInfo(record, fallbackUserName);
  const base =
    info.role === "ai"
      ? `AI: ${info.name}`
      : `ผู้ใช้: ${info.name}`;
  if (info.updatedByName && (info.updatedByName !== info.name || info.updatedByRole !== info.role)) {
    return `${base} (แก้ไขโดย ${info.updatedByRole === "ai" ? "AI" : "ผู้ใช้"}: ${info.updatedByName})`;
  }
  return base;
}

export function getShortDeviceHint(): string {
  if (typeof navigator === "undefined" || !navigator.userAgent) return "";
  const ua = navigator.userAgent;
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";

  let os = "Unknown";
  if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return `${browser} • ${os}`;
}

export async function logAccessEvent(
  userDocId: string,
  entry: Omit<AccessLog, "id" | "createdAt">
): Promise<void> {
  const normalizedUser = (userDocId || "").trim().toLowerCase();
  if (!normalizedUser) return;

  const logId = `acclog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const deviceHint = entry.userAgent || getShortDeviceHint();

  const payload: Record<string, any> = {
    id: logId,
    actorName: (entry.actorName || normalizedUser).slice(0, 80),
    actorRole: entry.actorRole === "ai" ? "ai" : "user",
    method: entry.method,
    status: entry.status === "failed" ? "failed" : "success",
    summary: (entry.summary || "").slice(0, 260),
    createdAt: new Date().toISOString(),
  };

  if (entry.tokenId) payload.tokenId = entry.tokenId.slice(0, 128);
  if (entry.tokenName) payload.tokenName = entry.tokenName.slice(0, 80);
  if (deviceHint) payload.userAgent = deviceHint.slice(0, 160);

  try {
    await setDoc(doc(db, "users", normalizedUser, "access_logs", logId), payload);
  } catch (err) {
    // Non-blocking audit logging so auth flow never fails due to log write issues
    console.warn("Access log write skipped:", err);
  }
}
