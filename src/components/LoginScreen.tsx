import React, { useState, useEffect } from "react";
import { Coins, ShieldCheck, KeyRound, Eye, EyeOff, Sparkles, HelpCircle, Bot } from "lucide-react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { getApiUrl } from "../lib/api";
import { logAccessEvent } from "../lib/provenance";
import { AuthMethod } from "../types";

export interface TokenLoginMeta {
  method: "token";
  tokenId: string;
  tokenName: string;
  permissions: string[];
  expiresAt?: string;
}

interface LoginScreenProps {
  onLoginSuccess: (
    username: string,
    rememberDevice?: boolean,
    tokenMeta?: TokenLoginMeta,
    authMethod?: AuthMethod
  ) => void;
  theme?: "dark" | "light";
}

export default function LoginScreen({ onLoginSuccess, theme = "dark" }: LoginScreenProps) {
  const [username, setUsername] = useState<string>(() => {
    return localStorage.getItem("last_logged_in_username") || "";
  });
  const [pin, setPin] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [tokenInput, setTokenInput] = useState<string>("");
  const [authMode, setAuthMode] = useState<"pin" | "password" | "token">("pin");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showToken, setShowToken] = useState<boolean>(false);
  
  const [isSetupMode, setIsSetupMode] = useState<boolean>(false);
  const [setupUsername, setSetupUsername] = useState<string>("");
  const [setupPin, setSetupPin] = useState<string>("");
  const [setupPinConfirm, setSetupPinConfirm] = useState<string>("");
  const [setupPassword, setSetupPassword] = useState<string>("");
  
  const [rememberDevice, setRememberDevice] = useState<boolean>(() => {
    const stored = localStorage.getItem("remember_device");
    return stored === null ? true : stored === "true";
  });
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [successMessage, setSuccessMessage] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    // Check if security has been configured locally or just set default username
    if (!localStorage.getItem("last_logged_in_username")) {
      setUsername("chayaphon");
    }
  }, []);

  const handleNumpadClick = (num: string) => {
    setErrorMessage("");
    if (isSetupMode) {
      if (setupPin.length < 6) {
        setSetupPin(prev => prev + num);
      } else if (setupPinConfirm.length < 6) {
        setSetupPinConfirm(prev => prev + num);
      }
    } else {
      if (pin.length < 6) {
        const newPin = pin + num;
        setPin(newPin);
        
        // Auto-submit PIN when it reaches 6 digits
        if (newPin.length === 6) {
          verifyPin(newPin);
        }
      }
    }
  };

  const handleBackspace = () => {
    setErrorMessage("");
    if (isSetupMode) {
      if (setupPinConfirm.length > 0) {
        setSetupPinConfirm(prev => prev.slice(0, -1));
      } else if (setupPin.length > 0) {
        setSetupPin(prev => prev.slice(0, -1));
      }
    } else {
      setPin(prev => prev.slice(0, -1));
    }
  };

  const handleClear = () => {
    setErrorMessage("");
    if (isSetupMode) {
      setSetupPin("");
      setSetupPinConfirm("");
    } else {
      setPin("");
    }
  };

  const verifyPin = async (pinToVerify: string) => {
    const trimmedUsername = username.trim().toLowerCase();
    if (!trimmedUsername) {
      setErrorMessage("กรุณาระบุชื่อผู้ใช้ก่อนป้อนรหัส PIN");
      setPin("");
      return;
    }

    try {
      setIsLoading(true);
      setErrorMessage("");
      
      const userDocRef = doc(db, "users", trimmedUsername);
      let userSnapshot = await getDoc(userDocRef);

      // Dynamic seed for default user "chayaphon"
      if (!userSnapshot.exists() && trimmedUsername === "chayaphon") {
        const defaultUserDoc = {
          username: "chayaphon",
          pin: "01036",
          password: "Ns009935",
          createdAt: new Date().toISOString()
        };
        await setDoc(userDocRef, defaultUserDoc);
        userSnapshot = await getDoc(userDocRef);
      }

      if (userSnapshot.exists()) {
        const userData = userSnapshot.data();
        const displayName = userData.username || trimmedUsername;
        if (userData.pin === pinToVerify) {
          void logAccessEvent(trimmedUsername, {
            actorName: displayName,
            actorRole: "user",
            method: "pin",
            status: "success",
            summary: `เข้าสู่ระบบด้วยรหัส PIN (${displayName})`,
          });
          setSuccessMessage("ยินดีต้อนรับกลับเข้าสู่ระบบ!");
          localStorage.setItem("last_logged_in_username", trimmedUsername);
          setTimeout(() => {
            onLoginSuccess(displayName, rememberDevice, undefined, "pin");
          }, 500);
        } else {
          void logAccessEvent(trimmedUsername, {
            actorName: displayName,
            actorRole: "user",
            method: "pin",
            status: "failed",
            summary: `พยายามเข้าสู่ระบบด้วยรหัส PIN ไม่ถูกต้อง`,
          });
          setErrorMessage("รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง");
          setPin("");
        }
      } else {
        setErrorMessage(`ไม่พบบัญชีผู้ใช้ "${username}" กรุณาสร้างบัญชีใหม่ก่อนเข้าใช้งาน`);
        setPin("");
      }
    } catch (err) {
      console.error("Auth error:", err);
      setErrorMessage("เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง");
      setPin("");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUsername = username.trim().toLowerCase();
    if (!trimmedUsername) {
      setErrorMessage("กรุณาระบุชื่อผู้ใช้");
      return;
    }
    if (!password) {
      setErrorMessage("กรุณากรอกรหัสผ่าน");
      return;
    }

    try {
      setIsLoading(true);
      setErrorMessage("");
      
      const userDocRef = doc(db, "users", trimmedUsername);
      let userSnapshot = await getDoc(userDocRef);

      // Dynamic seed for default user "chayaphon"
      if (!userSnapshot.exists() && trimmedUsername === "chayaphon") {
        const defaultUserDoc = {
          username: "chayaphon",
          pin: "01036",
          password: "Ns009935",
          createdAt: new Date().toISOString()
        };
        await setDoc(userDocRef, defaultUserDoc);
        userSnapshot = await getDoc(userDocRef);
      }

      if (userSnapshot.exists()) {
        const userData = userSnapshot.data();
        const displayName = userData.username || trimmedUsername;
        if (userData.password === password) {
          void logAccessEvent(trimmedUsername, {
            actorName: displayName,
            actorRole: "user",
            method: "password",
            status: "success",
            summary: `เข้าสู่ระบบด้วยรหัสผ่าน (${displayName})`,
          });
          setSuccessMessage("ลงชื่อเข้าใช้สำเร็จ!");
          localStorage.setItem("last_logged_in_username", trimmedUsername);
          setTimeout(() => {
            onLoginSuccess(displayName, rememberDevice, undefined, "password");
          }, 500);
        } else {
          void logAccessEvent(trimmedUsername, {
            actorName: displayName,
            actorRole: "user",
            method: "password",
            status: "failed",
            summary: `พยายามเข้าสู่ระบบด้วยรหัสผ่านไม่ถูกต้อง`,
          });
          setErrorMessage("รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง");
        }
      } else {
        setErrorMessage(`ไม่พบบัญชีผู้ใช้ "${username}" กรุณาสร้างบัญชีใหม่ก่อนเข้าใช้งาน`);
      }
    } catch (err) {
      console.error("Auth error:", err);
      setErrorMessage("เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsLoading(false);
    }
  };

  const handleTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedToken = tokenInput.trim();
    if (!trimmedToken) {
      setErrorMessage("กรุณาวาง Token ที่ต้องการใช้ลงชื่อเข้าใช้");
      return;
    }
    if (!trimmedToken.startsWith("fai_")) {
      setErrorMessage("รูปแบบ Token ไม่ถูกต้อง (ต้องขึ้นต้นด้วย fai_)");
      return;
    }

    try {
      setIsLoading(true);
      setErrorMessage("");
      setSuccessMessage("");

      const endpoint = "/api/auth/token-login";
      const host = typeof window !== "undefined" ? window.location.hostname : "";
      const isHostedWithBackend =
        host === "localhost" ||
        host === "127.0.0.1" ||
        host.endsWith(".run.app") ||
        host.endsWith(".vercel.app");
      const targetUrl = isHostedWithBackend ? endpoint : getApiUrl(endpoint);

      const res = await fetch(targetUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trimmedToken}`,
        },
      });
      const contentType = res.headers.get("content-type") || "";
      const rawText = await res.text().catch(() => "");
      let json: any = null;
      if (rawText) {
        try {
          json = JSON.parse(rawText);
        } catch {
          json = null;
        }
      }

      if (!res.ok || !json?.success || !json?.data?.username) {
        let errMsg = json?.error;
        if (!errMsg) {
          if (contentType.includes("text/html") || rawText.trim().startsWith("<!")) {
            errMsg = `ไม่สามารถตรวจสอบ Token ได้: เซิร์ฟเวอร์ส่งหน้า HTML แทน JSON (HTTP ${res.status} ที่ ${endpoint}) — กรุณาตรวจสอบว่า deploy/publish เวอร์ชันล่าสุดแล้ว`;
          } else {
            const snippet = rawText.replace(/\s+/g, " ").trim().slice(0, 160);
            errMsg = `ไม่สามารถตรวจสอบ Token ได้: HTTP ${res.status} (${endpoint})${snippet ? ` — ${snippet}` : ""}`;
          }
        }
        setErrorMessage(errMsg);
        return;
      }

      const data = json.data as {
        username: string;
        userDocId: string;
        tokenId: string;
        tokenName: string;
        permissions: string[];
        expiresAt?: string | null;
      };

      // Clear raw token from component memory immediately after verification
      setTokenInput("");
      setShowToken(false);
      setSuccessMessage(`ลงชื่อเข้าใช้สำเร็จ! (${data.tokenName} → ${data.username})`);
      localStorage.setItem("last_logged_in_username", data.userDocId || data.username.toLowerCase());

      setTimeout(() => {
        onLoginSuccess(
          data.username,
          rememberDevice,
          {
            method: "token",
            tokenId: data.tokenId,
            tokenName: data.tokenName,
            permissions: Array.isArray(data.permissions) ? data.permissions : [],
            expiresAt: data.expiresAt || undefined,
          },
          "token"
        );
      }, 450);
    } catch (err) {
      console.error("Token login error:", err);
      setErrorMessage("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อตรวจสอบ Token ได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    
    const trimmedUsername = setupUsername.trim().toLowerCase();
    if (!trimmedUsername) {
      setErrorMessage("กรุณาระบุชื่อผู้ใช้");
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(trimmedUsername)) {
      setErrorMessage("ชื่อผู้ใช้ต้องประกอบด้วยตัวอักษรภาษาอังกฤษ ตัวเลข หรือ _ เท่านั้น");
      return;
    }
    if (setupPin.length < 5 || setupPin.length > 6 || !/^\d+$/.test(setupPin)) {
      setErrorMessage("รหัส PIN ต้องเป็นตัวเลข 5-6 หลักเท่านั้น");
      return;
    }
    if (setupPassword.length < 6) {
      setErrorMessage("รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร");
      return;
    }

    try {
      setIsLoading(true);
      const userDocRef = doc(db, "users", trimmedUsername);
      const userSnapshot = await getDoc(userDocRef);

      if (userSnapshot.exists()) {
        setErrorMessage(`ชื่อผู้ใช้ "${setupUsername}" ถูกใช้งานไปแล้ว กรุณาเลือกชื่ออื่น`);
        return;
      }

      const newUserDoc = {
        username: setupUsername.trim(),
        pin: setupPin,
        password: setupPassword,
        createdAt: new Date().toISOString()
      };

      await setDoc(userDocRef, newUserDoc);
      void logAccessEvent(trimmedUsername, {
        actorName: setupUsername.trim(),
        actorRole: "user",
        method: "register",
        status: "success",
        summary: `สมัครบัญชีใหม่และเข้าสู่ระบบ (${setupUsername.trim()})`,
      });
      setSuccessMessage("สร้างบัญชีผู้ใช้สำเร็จแล้ว!");
      localStorage.setItem("last_logged_in_username", trimmedUsername);
      
      setTimeout(() => {
        onLoginSuccess(setupUsername.trim(), rememberDevice, undefined, "register");
      }, 1000);
    } catch (err) {
      console.error("Setup error:", err);
      setErrorMessage("เกิดข้อผิดพลาดในการลงทะเบียน กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsLoading(false);
    }
  };

  const skipSetup = () => {
    // Set standard defaults
    localStorage.setItem("app_security_pin", "123456");
    localStorage.setItem("app_security_password", "admin1234");
    setIsSetupMode(false);
    setErrorMessage("");
  };

  const isLight = theme === "light";

  return (
    <div className={`min-h-screen flex flex-col justify-center items-center p-4 py-8 sm:py-12 relative overflow-x-hidden overflow-y-auto font-sans transition-colors duration-200 ${
      isLight ? "bg-[#f8fafc] text-slate-800" : "bg-[#0b0f19] text-white"
    }`}>
      {/* Background radial effects */}
      <div className={`absolute top-[-20%] left-[-20%] w-[600px] h-[600px] rounded-full blur-[150px] pointer-events-none transition-colors duration-200 ${
        isLight ? "bg-indigo-100/40" : "bg-indigo-600/10"
      }`}></div>
      <div className={`absolute bottom-[-20%] right-[-20%] w-[600px] h-[600px] rounded-full blur-[150px] pointer-events-none transition-colors duration-200 ${
        isLight ? "bg-emerald-100/30" : "bg-emerald-500/10"
      }`}></div>

      <div className={`w-full max-w-md backdrop-blur-2xl rounded-3xl p-6 sm:p-8 shadow-2xl relative z-10 transition-all duration-200 ${
        isLight 
          ? "bg-white/95 border border-slate-200/80 shadow-slate-100" 
          : "bg-slate-900/40 border border-white/10"
      }`}>
        
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="p-0.5 bg-white/5 border border-white/10 rounded-3xl shadow-xl mb-4 animate-pulse">
            <img src="/favicon.svg" alt="up ToMe Logo" className="w-16 h-16 object-contain rounded-2xl" referrerPolicy="no-referrer" />
          </div>
          <h1 className={`text-3xl font-black tracking-tight transition-colors duration-200 ${
            isLight ? "text-slate-900" : "text-white"
          }`}>
            up ToMe
          </h1>
          <p className={`text-xs mt-1.5 uppercase tracking-widest font-extrabold transition-colors duration-200 ${
            isLight ? "text-indigo-600" : "text-indigo-400"
          }`}>
            ระบบบันทึกบัญชีอัจฉริยะ
          </p>
        </div>

        {/* Setup/Signup passcode mode */}
        {isSetupMode ? (
          <div className="space-y-5">
            <div className={`border rounded-2xl p-4 text-xs transition-colors duration-200 ${
              isLight 
                ? "bg-indigo-50/70 border-indigo-100 text-slate-600" 
                : "bg-indigo-500/10 border-indigo-500/20 text-slate-300"
            }`}>
              <p className={`font-bold mb-1 flex items-center gap-1.5 ${
                isLight ? "text-indigo-600" : "text-indigo-300"
              }`}>
                <Sparkles className="w-4 h-4" />
                สมัครบัญชีผู้ใช้ใหม่ (Register New User)
              </p>
              กรุณากำหนดชื่อผู้ใช้ รหัส PIN และรหัสผ่านของคุณ เพื่อซิงค์ข้อมูลทางการเงินอย่างปลอดภัยข้ามอุปกรณ์ของคุณ
            </div>

            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className={`block text-[11px] font-bold uppercase ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                  ชื่อผู้ใช้ (Username)
                </label>
                <input
                  type="text"
                  value={setupUsername}
                  onChange={(e) => setSetupUsername(e.target.value)}
                  placeholder="ภาษาอังกฤษ ตัวเลข หรือ _ เช่น somchai"
                  className={`w-full px-3 py-2.5 rounded-xl placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm font-medium transition-all duration-200 ${
                    isLight 
                      ? "bg-slate-50 border border-slate-200 text-slate-900" 
                      : "bg-[#121826] border border-white/10 text-white"
                  }`}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={`block text-[11px] font-bold uppercase ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                    รหัส PIN (5-6 หลัก)
                  </label>
                  <input
                    type="password"
                    pattern="[0-9]*"
                    inputMode="numeric"
                    maxLength={6}
                    value={setupPin}
                    onChange={(e) => setSetupPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="ตัวเลข 5-6 หลัก"
                    className={`w-full px-3 py-2.5 rounded-xl placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm text-center font-mono transition-all duration-200 ${
                      isLight 
                        ? "bg-slate-50 border border-slate-200 text-slate-900" 
                        : "bg-[#121826] border border-white/10 text-white"
                    }`}
                    required
                  />
                </div>
                
                <div className="space-y-1">
                  <label className={`block text-[11px] font-bold uppercase ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                    รหัสผ่านเข้าใช้งาน (Password)
                  </label>
                  <input
                    type="password"
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="ขั้นต่ำ 6 ตัวอักษร"
                    className={`w-full px-3 py-2.5 rounded-xl placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm transition-all duration-200 ${
                      isLight 
                        ? "bg-slate-50 border border-slate-200 text-slate-900" 
                        : "bg-[#121826] border border-white/10 text-white"
                    }`}
                    required
                  />
                </div>
              </div>

              {errorMessage && (
                <p className="text-center text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 p-2.5 rounded-xl animate-shake">
                  ⚠️ {errorMessage}
                </p>
              )}

              {successMessage && (
                <p className="text-center text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-xl">
                  🎉 {successMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-800 disabled:text-slate-400 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer flex justify-center items-center gap-1.5"
              >
                {isLoading ? "กำลังประมวลผล..." : "สมัครสมาชิกและลงชื่อเข้าใช้งาน"}
              </button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsSetupMode(false);
                    setErrorMessage("");
                    setSuccessMessage("");
                  }}
                  className={`text-[11px] underline font-medium cursor-pointer transition-colors ${
                    isLight ? "text-slate-500 hover:text-slate-800" : "text-slate-400 hover:text-white"
                  }`}
                >
                  ย้อนกลับไปหน้าเข้าสู่ระบบ
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Authenticate Existing User */}
            
            {/* Username input (hidden when signing in with Token, since Token identifies the account) */}
            {authMode !== "token" && (
              <div className="space-y-1.5">
                <label className={`block text-xs font-semibold ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                  ชื่อผู้ใช้ (Username)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setErrorMessage("");
                  }}
                  placeholder="ระบุชื่อผู้ใช้ (เช่น chayaphon)"
                  className={`w-full px-4 py-2.5 rounded-xl placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm font-medium transition-all duration-200 ${
                    isLight 
                      ? "bg-slate-50 border border-slate-200 text-slate-900" 
                      : "bg-[#121826] border border-white/10 text-white"
                  }`}
                />
              </div>
            )}

            {/* Remember Device Checkbox */}
            <div className="flex items-center gap-2.5 px-1 py-0.5">
              <input
                id="remember-device-checkbox"
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500 bg-transparent cursor-pointer"
              />
              <label 
                htmlFor="remember-device-checkbox" 
                className={`text-xs font-semibold cursor-pointer select-none transition-colors duration-200 ${
                  isLight ? "text-slate-600 hover:text-slate-800" : "text-slate-300 hover:text-white"
                }`}
              >
                {authMode === "token"
                  ? "จดจำอุปกรณ์นี้ (จำเฉพาะชื่อบัญชี ไม่เก็บรหัส Token)"
                  : "จดจำอุปกรณ์นี้ (ไม่ต้องใส่ PIN ทุกครั้ง)"}
              </label>
            </div>

            {/* Mode Selector */}
            <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl border text-[11px] sm:text-xs font-bold transition-all duration-200 ${
              isLight ? "bg-slate-100 border-slate-200/60" : "bg-white/5 border-white/5"
            }`}>
              <button
                type="button"
                onClick={() => { setAuthMode("pin"); setErrorMessage(""); setPin(""); }}
                className={`py-2 px-2 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  authMode === "pin" 
                    ? "bg-indigo-600 text-white shadow-sm" 
                    : isLight 
                      ? "text-slate-500 hover:text-slate-800" 
                      : "text-slate-400 hover:text-white"
                }`}
              >
                🔢 PIN
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode("password"); setErrorMessage(""); setPassword(""); }}
                className={`py-2 px-2 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  authMode === "password" 
                    ? "bg-indigo-600 text-white shadow-sm" 
                    : isLight 
                      ? "text-slate-500 hover:text-slate-800" 
                      : "text-slate-400 hover:text-white"
                }`}
              >
                🔒 รหัสผ่าน
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode("token"); setErrorMessage(""); setSuccessMessage(""); setTokenInput(""); }}
                className={`py-2 px-2 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  authMode === "token" 
                    ? "bg-cyan-600 text-white shadow-sm" 
                    : isLight 
                      ? "text-slate-500 hover:text-slate-800" 
                      : "text-slate-400 hover:text-white"
                }`}
              >
                🔑 Token
              </button>
            </div>

            {authMode === "pin" ? (
              <div className="space-y-5">
                <div className="text-center">
                  <span className={`text-xs font-bold uppercase tracking-widest block mb-2.5 ${
                    isLight ? "text-slate-500" : "text-slate-400"
                  }`}>
                    กรุณากรอกรหัส PIN (5-6 หลัก) เพื่อเข้าใช้งาน
                  </span>
                  
                  {/* Visual PIN indicator bubbles */}
                  <div className="flex justify-center gap-3 py-1.5">
                    {Array.from({ length: 6 }).map((_, i) => {
                      const isFilled = pin.length > i;
                      return (
                        <div
                          key={i}
                          className={`w-3.5 h-3.5 rounded-full border-2 transition-all duration-150 ${
                            isFilled
                              ? "bg-emerald-500 border-emerald-400 scale-110 shadow-[0_0_8px_rgba(16,185,129,0.5)]"
                              : isLight 
                                ? "border-slate-300 bg-slate-100" 
                                : "border-slate-700 bg-transparent"
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Tactical numpad */}
                <div className="grid grid-cols-3 gap-2 max-w-[280px] mx-auto">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                    <button
                      key={num}
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleNumpadClick(num)}
                      className={`h-11 rounded-xl text-base font-bold active:scale-95 transition-all cursor-pointer ${
                        isLight 
                          ? "bg-slate-100 border border-slate-200 text-slate-800 hover:bg-slate-200" 
                          : "bg-white/5 border border-white/5 text-white hover:bg-white/10"
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={isLoading || pin.length < 5}
                    onClick={() => verifyPin(pin)}
                    className={`h-11 rounded-xl text-xs font-bold active:scale-95 transition-all cursor-pointer ${
                      isLight
                        ? "bg-emerald-600 hover:bg-emerald-500 text-white disabled:bg-slate-100 disabled:text-slate-400"
                        : "bg-emerald-600/20 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-600 hover:text-white disabled:opacity-50 disabled:bg-white/5 disabled:text-slate-500"
                    }`}
                  >
                    ตกลง
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleNumpadClick("0")}
                    className={`h-11 rounded-xl text-base font-bold active:scale-95 transition-all cursor-pointer ${
                      isLight 
                        ? "bg-slate-100 border border-slate-200 text-slate-800 hover:bg-slate-200" 
                        : "bg-white/5 border border-white/5 text-white hover:bg-white/10"
                    }`}
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleBackspace}
                    className={`h-11 rounded-xl text-xs font-bold active:scale-95 transition-all cursor-pointer ${
                      isLight 
                        ? "bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200" 
                        : "bg-white/5 text-slate-400 hover:bg-white/10"
                    }`}
                  >
                    ลบ
                  </button>
                </div>
              </div>
            ) : authMode === "password" ? (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                    รหัสผ่านเข้าใช้งาน
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      disabled={isLoading}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="ป้อนรหัสผ่านของคุณที่นี่"
                      className={`w-full pl-10 pr-10 py-2.5 rounded-xl placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm transition-all duration-200 ${
                        isLight 
                          ? "bg-slate-50 border border-slate-200 text-slate-900" 
                          : "bg-[#121826] border border-white/10 text-white"
                      }`}
                      required
                    />
                    <KeyRound className={`w-4 h-4 absolute left-3.5 top-3.5 ${isLight ? "text-slate-400" : "text-slate-500"}`} />
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => setShowPassword(!showPassword)}
                      className={`absolute right-3.5 top-3 transition-colors ${isLight ? "text-slate-400 hover:text-slate-600" : "text-slate-400 hover:text-white"}`}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer"
                >
                  {isLoading ? "กำลังตรวจสอบข้อมูล..." : "ลงชื่อเข้าใช้ด้วยรหัสผ่าน"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleTokenSubmit} className="space-y-4">
                <div className={`border rounded-2xl p-3.5 text-[11px] leading-relaxed ${
                  isLight
                    ? "bg-cyan-50/80 border-cyan-200 text-cyan-900"
                    : "bg-cyan-500/10 border-cyan-500/25 text-cyan-200"
                }`}>
                  <p className="font-bold flex items-center gap-1.5 mb-1">
                    <Bot className="w-4 h-4 shrink-0" />
                    ลงชื่อเข้าใช้ด้วย Token (ไม่ต้องกรอกชื่อผู้ใช้/รหัสผ่าน)
                  </p>
                  <p className={isLight ? "text-cyan-800/80" : "text-cyan-100/70"}>
                    วาง Token ที่ขึ้นต้นด้วย <code className="font-mono font-bold">fai_...</code> ซึ่งสร้างได้จากหน้า{" "}
                    <span className="font-semibold">ตั้งค่า → ระบบ Token สำหรับ AI ภายนอก</span> โดยระบบจะตรวจสอบผ่านเซิร์ฟเวอร์และไม่บันทึกรหัส Token ไว้ในเครื่อง
                  </p>
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                    รหัส Access Token
                  </label>
                  <div className="relative">
                    <input
                      type={showToken ? "text" : "password"}
                      value={tokenInput}
                      disabled={isLoading}
                      onChange={(e) => {
                        setTokenInput(e.target.value);
                        setErrorMessage("");
                      }}
                      placeholder="วาง Token เช่น fai_xxxxxxxx..."
                      autoComplete="off"
                      spellCheck={false}
                      className={`w-full pl-10 pr-10 py-2.5 rounded-xl placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500 text-sm font-mono transition-all duration-200 ${
                        isLight 
                          ? "bg-slate-50 border border-slate-200 text-slate-900" 
                          : "bg-[#121826] border border-white/10 text-white"
                      }`}
                      required
                    />
                    <KeyRound className={`w-4 h-4 absolute left-3.5 top-3.5 ${isLight ? "text-cyan-600" : "text-cyan-400"}`} />
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => setShowToken(!showToken)}
                      className={`absolute right-3.5 top-3 transition-colors cursor-pointer ${isLight ? "text-slate-400 hover:text-slate-600" : "text-slate-400 hover:text-white"}`}
                      title={showToken ? "ซ่อน Token" : "แสดง Token"}
                    >
                      {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 bg-cyan-600 hover:bg-cyan-500 disabled:bg-cyan-800 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isLoading ? "กำลังตรวจสอบ Token..." : "ลงชื่อเข้าใช้ด้วย Token"}</span>
                </button>
              </form>
            )}

            {errorMessage && (
              <p className="text-center text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 p-2.5 rounded-xl animate-shake">
                ⚠️ {errorMessage}
              </p>
            )}

            {successMessage && (
              <p className="text-center text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-xl">
                🎉 {successMessage}
              </p>
            )}

            <div className={`text-center pt-2.5 border-t ${isLight ? "border-slate-100" : "border-white/5"}`}>
              <button
                type="button"
                onClick={() => {
                  setIsSetupMode(true);
                  setErrorMessage("");
                  setSuccessMessage("");
                }}
                className={`text-[11px] underline font-semibold cursor-pointer transition-colors ${
                  isLight ? "text-indigo-600 hover:text-indigo-700" : "text-indigo-400 hover:text-indigo-300"
                }`}
              >
                สมัครบัญชีผู้ใช้ใหม่ (Register New Account)
              </button>
            </div>
          </div>
        )}
      </div>

      <div className={`mt-8 text-center text-xs max-w-xs leading-relaxed transition-colors duration-200 ${
        isLight ? "text-slate-400" : "text-slate-600"
      }`}>
        ข้อมูลทั้งหมดจะถูกซิงค์ผ่านเซิร์ฟเวอร์คลาวด์ Firestore ของคุณโดยตรง ปลอดภัยสูงและเชื่อมโยงได้ทุกอุปกรณ์
      </div>
    </div>
  );
}
