"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  MapPin,
  Lock,
  UserCheck,
  Loader2,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Smartphone,
  Mail,
  Shield,
} from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import { useAppLanguage, useT } from "@/i18n/LanguageContext";
import {
  loginUser,
  registerUser,
  resetPasswordWithOtp,
  saveAuthSession,
  sendOtp,
  verifyOtp,
} from "@/lib/api";
import { isValidAadhaarVerhoeff } from "@/lib/verhoeff";
import type { LanguageCode } from "@/lib/types";

function getPasswordChecks(pw: string) {
  return {
    len: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    digit: /\d/.test(pw),
    special: /[^A-Za-z0-9]/.test(pw),
  };
}

function isStrongPassword(pw: string): boolean {
  const c = getPasswordChecks(pw);
  return c.len && c.upper && c.lower && c.digit && c.special;
}

function PasswordStrengthChecklist({ password }: { password: string }) {
  const { t } = useT();
  const c = useMemo(() => getPasswordChecks(password), [password]);
  const rules = [
    { ok: c.len, label: "8+ chars" },
    { ok: c.upper, label: "A-Z" },
    { ok: c.lower, label: "a-z" },
    { ok: c.digit, label: "0-9" },
    { ok: c.special, label: "!@#$%" },
  ];
  return (
    <div className="mt-1.5 space-y-1">
      <div className="flex flex-wrap gap-1.5">
        {rules.map((r) => (
          <span
            key={r.label}
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              r.ok
                ? "bg-kisan-100 text-kisan-800"
                : "bg-gray-100 text-gray-500"
            }`}
          >
            {r.ok ? "✓" : "•"} {r.label}
          </span>
        ))}
      </div>
      <p className="text-[11px] text-gray-500">{t("strongPasswordHint")}</p>
    </div>
  );
}

export default function AuthPage() {
  const { t } = useT();
  const { language, setLanguage } = useAppLanguage();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Login state
  const [identifier, setIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Forgot password state
  const [fpChannel, setFpChannel] = useState<"phone" | "email">("phone");
  const [fpIdentifier, setFpIdentifier] = useState("");
  const [fpOtpCode, setFpOtpCode] = useState("");
  const [fpOtpSent, setFpOtpSent] = useState(false);
  const [fpDemoOtp, setFpDemoOtp] = useState<string | null>(null);
  const [fpOtpToken, setFpOtpToken] = useState<string | null>(null);
  const [fpNewPassword, setFpNewPassword] = useState("");
  const [showFpPw, setShowFpPw] = useState(false);
  const [fpSuccess, setFpSuccess] = useState<string | null>(null);

  // Register state (Mobile OR Email — one chosen channel)
  const [contactChannel, setContactChannel] = useState<"phone" | "email">("phone");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [regOtpCode, setRegOtpCode] = useState("");
  const [regOtpSent, setRegOtpSent] = useState(false);
  const [regDemoOtp, setRegDemoOtp] = useState<string | null>(null);
  const [regOtpToken, setRegOtpToken] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);

  const [password, setPassword] = useState("");
  const [showRegPw, setShowRegPw] = useState(false);
  const [role, setRole] = useState<string>("farmer");
  const [village, setVillage] = useState("");
  const [dpdpConsent, setDpdpConsent] = useState(true);
  const [preferredLang, setPreferredLang] = useState<LanguageCode>(language);

  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [profilePreview, setProfilePreview] = useState<string | null>(null);
  const [addressLine, setAddressLine] = useState("");
  const [district, setDistrict] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [latitude, setLatitude] = useState<string>("");
  const [longitude, setLongitude] = useState<string>("");
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [aadhaarNumber, setAadhaarNumber] = useState("");
  const [aadhaarPhoto, setAadhaarPhoto] = useState<File | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setFpSuccess(null);
    try {
      const res = await loginUser(identifier.trim(), loginPassword);
      saveAuthSession(res.access_token, res.user);
      if (res.user.preferred_language) {
        await setLanguage(res.user.preferred_language as LanguageCode);
      }
      router.push(res.user.role === "admin" ? "/admin" : "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoQuickLogin = async (demoEmail: string, demoPw = "demo1234") => {
    setLoading(true);
    setError(null);
    setFpSuccess(null);
    try {
      const res = await loginUser(demoEmail, demoPw);
      saveAuthSession(res.access_token, res.user);
      if (res.user.preferred_language) {
        await setLanguage(res.user.preferred_language as LanguageCode);
      }
      router.push(res.user.role === "admin" ? "/admin" : "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleSendRegOtp = async () => {
    const rawContact = contactChannel === "phone" ? phone.trim() : email.trim();
    if (contactChannel === "phone" && rawContact.length !== 10) {
      setError("Please enter a valid 10-digit mobile number");
      return;
    }
    if (contactChannel === "email" && !rawContact.includes("@")) {
      setError("Please enter a valid Gmail / email address");
      return;
    }
    setOtpBusy(true);
    setError(null);
    try {
      const res = await sendOtp({
        identifier: rawContact,
        channel: contactChannel,
        purpose: "register",
      });
      setRegOtpSent(true);
      setRegOtpToken(null);
      setRegDemoOtp(res.demo_otp);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyRegOtp = async () => {
    const rawContact = contactChannel === "phone" ? phone.trim() : email.trim();
    if (regOtpCode.trim().length !== 6) {
      setError("Please enter the 6-digit OTP");
      return;
    }
    setOtpBusy(true);
    setError(null);
    try {
      const res = await verifyOtp({
        identifier: rawContact,
        channel: contactChannel,
        purpose: "register",
        otp: regOtpCode.trim(),
      });
      setRegOtpToken(res.otp_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleSendFpOtp = async () => {
    const rawContact = fpIdentifier.trim();
    if (fpChannel === "phone" && rawContact.length !== 10) {
      setError("Please enter your registered 10-digit mobile number");
      return;
    }
    if (fpChannel === "email" && !rawContact.includes("@")) {
      setError("Please enter your registered Gmail / email address");
      return;
    }
    setOtpBusy(true);
    setError(null);
    try {
      const res = await sendOtp({
        identifier: rawContact,
        channel: fpChannel,
        purpose: "reset_password",
      });
      setFpOtpSent(true);
      setFpOtpToken(null);
      setFpDemoOtp(res.demo_otp);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyFpOtp = async () => {
    if (fpOtpCode.trim().length !== 6) {
      setError("Please enter the 6-digit OTP");
      return;
    }
    setOtpBusy(true);
    setError(null);
    try {
      const res = await verifyOtp({
        identifier: fpIdentifier.trim(),
        channel: fpChannel,
        purpose: "reset_password",
        otp: fpOtpCode.trim(),
      });
      setFpOtpToken(res.otp_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fpOtpToken) {
      setError("Please verify your OTP first");
      return;
    }
    if (!isStrongPassword(fpNewPassword)) {
      setError(t("strongPasswordHint"));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await resetPasswordWithOtp({
        identifier: fpIdentifier.trim(),
        channel: fpChannel,
        otp_token: fpOtpToken,
        new_password: fpNewPassword,
      });
      setFpSuccess(res.message);
      setIdentifier(fpIdentifier.trim());
      setLoginPassword("");
      setMode("login");
      setFpOtpSent(false);
      setFpOtpToken(null);
      setFpDemoOtp(null);
      setFpOtpCode("");
      setFpNewPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleGpsDetect = () => {
    setGpsStatus(null);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus(t("gpsUnavailable"));
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setLatitude(lat);
        setLongitude(lng);

        try {
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
            { headers: { Accept: "application/json" } }
          );
          if (resp.ok) {
            const data = await resp.json();
            const addr = data?.address || {};
            const villageOrRoad =
              addr.village ||
              addr.suburb ||
              addr.town ||
              addr.road ||
              addr.neighbourhood ||
              data?.display_name?.split(",")?.[0] ||
              "";
            const dist =
              addr.state_district || addr.county || addr.city || addr.town || "";
            const st = addr.state || "";
            const pin = addr.postcode || "";

            if (villageOrRoad) setAddressLine(villageOrRoad);
            if (dist) setDistrict(dist.replace(/ District$/i, ""));
            if (st) setStateName(st);
            if (pin) setPincode(pin);
          }
          setGpsStatus(t("gpsSuccess"));
        } catch {
          setGpsStatus(t("gpsSuccess"));
        } finally {
          setGpsLoading(false);
        }
      },
      () => {
        setGpsLoading(false);
        setGpsStatus(t("gpsUnavailable"));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleRegisterSubmit = async (skipAadhaar: boolean) => {
    if (!regOtpToken) {
      setError("OTP verification is mandatory before creating an account.");
      setStep(1);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("name", name.trim());
      fd.append("password", password);
      fd.append("role", role);
      fd.append("preferred_language", preferredLang);
      fd.append("otp_token", regOtpToken);
      if (contactChannel === "email") {
        fd.append("email", email.trim());
      } else {
        fd.append("phone", phone.trim());
      }
      fd.append("address_line", addressLine.trim());
      if (village.trim()) fd.append("village", village.trim());
      fd.append("dpdp_consent", String(dpdpConsent));
      fd.append("district", district.trim());
      fd.append("state", stateName.trim());
      if (pincode.trim()) fd.append("pincode", pincode.trim());
      if (latitude.trim()) fd.append("latitude", latitude.trim());
      if (longitude.trim()) fd.append("longitude", longitude.trim());
      if (profilePhoto) fd.append("profile_photo", profilePhoto);

      const cleanAadhaar = aadhaarNumber.replace(/\D/g, "");
      if (!skipAadhaar) {
        if (!cleanAadhaar || !isValidAadhaarVerhoeff(cleanAadhaar)) {
          setError(t("verhoeffInvalid"));
          setLoading(false);
          return;
        }
        if (!aadhaarPhoto) {
          setError(t("aadhaarPhotoRequiredHint"));
          setLoading(false);
          return;
        }
        fd.append("aadhaar_number", cleanAadhaar);
        fd.append("aadhaar_photo", aadhaarPhoto);
      }

      const res = await registerUser(fd);
      saveAuthSession(res.access_token, res.user);
      await setLanguage(preferredLang);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const cleanAadhaarDigits = aadhaarNumber.replace(/\D/g, "");
  const aadhaarChecked =
    cleanAadhaarDigits.length === 12 ? isValidAadhaarVerhoeff(cleanAadhaarDigits) : null;

  return (
    <div className="mx-auto max-w-xl py-2">
      <div className="overflow-hidden rounded-3xl border border-kisan-200 bg-white shadow-lg">
        <div className="bg-gradient-to-r from-kisan-700 to-kisan-600 p-5 text-white">
          <h1 className="text-xl font-extrabold sm:text-2xl">
            {mode === "login"
              ? t("loginTitle")
              : mode === "forgot"
              ? t("resetPasswordTitle")
              : t("registerTitle")}
          </h1>
          <p className="mt-1 text-xs text-kisan-100">{t("tagline")}</p>

          <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-kisan-900/30 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              data-testid="tab-login"
              className={`min-h-11 rounded-xl text-sm font-bold transition ${
                mode === "login" || mode === "forgot"
                  ? "bg-white text-kisan-900 shadow"
                  : "text-white/90"
              }`}
            >
              {t("login")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
                setFpSuccess(null);
              }}
              data-testid="tab-register"
              className={`min-h-11 rounded-xl text-sm font-bold transition ${
                mode === "register" ? "bg-white text-kisan-900 shadow" : "text-white/90"
              }`}
            >
              {t("register")}
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {fpSuccess && (
            <div className="mb-4 rounded-xl border border-kisan-300 bg-kisan-50 p-3 text-sm font-semibold text-kisan-900">
              ✅ {fpSuccess}
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {mode === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-bold text-gray-800">
                  {t("identifierLabel")}
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={t("identifierPlaceholder")}
                  data-testid="login-identifier"
                  className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm focus:border-kisan-600 focus:outline-none focus:ring-2 focus:ring-kisan-500/30"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-sm font-bold text-gray-800">
                    {t("passwordLabel")}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setError(null);
                      setFpSuccess(null);
                    }}
                    data-testid="forgot-password-link"
                    className="text-xs font-bold text-kisan-700 hover:underline"
                  >
                    {t("forgotPassword")}
                  </button>
                </div>
                <div className="relative flex items-center">
                  <input
                    type={showLoginPw ? "text" : "password"}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder={t("passwordPlaceholder")}
                    data-testid="login-password"
                    className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 pr-11 text-sm focus:border-kisan-600 focus:outline-none focus:ring-2 focus:ring-kisan-500/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPw((p) => !p)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3 text-gray-500 hover:text-gray-800"
                  >
                    {showLoginPw ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                data-testid="login-submit"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-kisan-600 font-bold text-white shadow-md hover:bg-kisan-700 disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{t("submitLogin")}</span>
              </button>

              <div className="border-t pt-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                  {t("demoQuickLogin")}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoQuickLogin("ramesh@kisansetu.demo")}
                    className="min-h-11 rounded-xl border border-kisan-200 bg-kisan-50 px-3 py-2 text-left text-xs font-semibold text-kisan-900 hover:bg-kisan-100"
                  >
                    👨‍🌾 Ramesh ({t("verifiedBadgeShort")})
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoQuickLogin("priya@kisansetu.demo")}
                    className="min-h-11 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-left text-xs font-semibold text-blue-900 hover:bg-blue-100"
                  >
                    🛒 Priya Mart (Buyer)
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoQuickLogin("suresh@kisansetu.demo")}
                    className="min-h-11 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    🌱 Suresh ({t("unverifiedBadgeShort")})
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoQuickLogin("admin@kisansetu.demo", "Admin@1234")}
                    data-testid="admin-demo-login"
                    className="flex min-h-11 items-center gap-1.5 rounded-xl border border-purple-300 bg-purple-50 px-3 py-2 text-left text-xs font-bold text-purple-900 hover:bg-purple-100"
                  >
                    <Shield className="h-4 w-4 text-purple-700" />
                    <span>Admin Command Center</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoQuickLogin("farm_a@kisansetu.demo")}
                    className="min-h-11 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                  >
                    🌾 Kisan A (Pool 20kg Demo)
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoQuickLogin("fpo@kisansetu.demo")}
                    className="min-h-11 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-left text-xs font-semibold text-teal-900 hover:bg-teal-100"
                  >
                    🏢 Patna FPO (Lead Aggregator)
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleDemoQuickLogin("vehicle@kisansetu.demo")}
                    className="min-h-11 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-left text-xs font-semibold text-orange-900 hover:bg-orange-100 sm:col-span-2"
                  >
                    🚚 Mahendra Transport (Vehicle Owner)
                  </button>
                </div>
                <p className="mt-2 text-[11px] font-medium text-amber-800">
                  ⚠️ Demo Mode (SANDBOX): सभी डेमो खातों का पासवर्ड <code>demo1234</code> है। भुगतान व आधार सत्यापन सैंडबॉक्स मोड में चलते हैं।
                </p>
              </div>
            </form>
          )}

          {mode === "forgot" && (
            <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFpChannel("phone");
                    setFpIdentifier("");
                    setFpOtpSent(false);
                    setFpOtpToken(null);
                  }}
                  className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
                    fpChannel === "phone"
                      ? "border-kisan-600 bg-kisan-50 text-kisan-900"
                      : "border-gray-200 text-gray-600"
                  }`}
                >
                  <Smartphone className="h-4 w-4" />
                  <span>{t("useMobileOption")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFpChannel("email");
                    setFpIdentifier("");
                    setFpOtpSent(false);
                    setFpOtpToken(null);
                  }}
                  className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
                    fpChannel === "email"
                      ? "border-kisan-600 bg-kisan-50 text-kisan-900"
                      : "border-gray-200 text-gray-600"
                  }`}
                >
                  <Mail className="h-4 w-4" />
                  <span>{t("useGmailOption")}</span>
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type={fpChannel === "phone" ? "tel" : "email"}
                  maxLength={fpChannel === "phone" ? 10 : 120}
                  value={fpIdentifier}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFpIdentifier(
                      fpChannel === "phone" ? val.replace(/\D/g, "").slice(0, 10) : val
                    );
                    setFpOtpToken(null);
                  }}
                  placeholder={fpChannel === "phone" ? "10-digit Mobile Number" : "farmer@gmail.com"}
                  className="min-h-12 flex-1 rounded-xl border border-gray-300 px-3.5 text-sm"
                />
                <button
                  type="button"
                  disabled={otpBusy}
                  onClick={() => void handleSendFpOtp()}
                  className="min-h-12 rounded-xl bg-amber-600 px-4 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {t("sendOtp")}
                </button>
              </div>

              {fpDemoOtp && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-2.5 text-xs font-semibold text-blue-900">
                  📩 Demo OTP Inbox: <span className="font-mono text-sm font-black">{fpDemoOtp}</span>
                </div>
              )}

              {fpOtpSent && !fpOtpToken && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={fpOtpCode}
                    onChange={(e) => setFpOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder={t("otpCodeLabel")}
                    className="min-h-12 flex-1 rounded-xl border border-gray-300 px-3.5 text-sm tracking-widest"
                  />
                  <button
                    type="button"
                    disabled={otpBusy}
                    onClick={() => void handleVerifyFpOtp()}
                    className="min-h-12 rounded-xl bg-kisan-600 px-4 text-xs font-bold text-white"
                  >
                    {t("verifyOtp")}
                  </button>
                </div>
              )}

              {fpOtpToken && (
                <>
                  <p className="inline-flex items-center gap-1 rounded-full bg-kisan-100 px-3 py-1 text-xs font-bold text-kisan-800">
                    <CheckCircle2 className="h-4 w-4" />
                    {t("otpVerifiedBadge")}
                  </p>
                  <div>
                    <label className="mb-1 block text-sm font-bold text-gray-800">
                      {t("newPasswordLabel")} *
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type={showFpPw ? "text" : "password"}
                        required
                        value={fpNewPassword}
                        onChange={(e) => setFpNewPassword(e.target.value)}
                        className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 pr-11 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFpPw((p) => !p)}
                        className="absolute right-3 text-gray-500"
                      >
                        {showFpPw ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                    <PasswordStrengthChecklist password={fpNewPassword} />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-kisan-600 font-bold text-white"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>{t("saveNewPassword")}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className="w-full text-center text-xs font-bold text-gray-600 hover:underline"
              >
                ← {t("backToLogin")}
              </button>
            </form>
          )}

          {mode === "register" && (
            <div className="space-y-4">
              {/* Step Indicator */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
                {[1, 2, 3].map((s) => (
                  <div
                    key={s}
                    className={`rounded-xl px-2 py-2 ${
                      step === s
                        ? "bg-kisan-600 text-white"
                        : step > s
                        ? "bg-kisan-100 text-kisan-800"
                        : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {s === 1 ? t("step1Title") : s === 2 ? t("step2Title") : t("step3Title")}
                  </div>
                ))}
              </div>

              {step === 1 && (
                <div className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-sm font-bold text-gray-800">
                      {t("nameLabel")} *
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm"
                    />
                  </div>

                  {/* Single Contact Method Toggle: Mobile (10-digit) OR Gmail */}
                  <div>
                    <label className="mb-1.5 block text-sm font-bold text-gray-800">
                      {t("phoneOrEmailHint")} *
                    </label>
                    <div className="mb-2 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setContactChannel("phone");
                          setEmail("");
                          setRegOtpSent(false);
                          setRegOtpToken(null);
                          setRegDemoOtp(null);
                        }}
                        data-testid="choose-phone-register"
                        className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
                          contactChannel === "phone"
                            ? "border-kisan-600 bg-kisan-50 text-kisan-900"
                            : "border-gray-200 text-gray-600"
                        }`}
                      >
                        <Smartphone className="h-4 w-4" />
                        <span>{t("useMobileOption")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setContactChannel("email");
                          setPhone("");
                          setRegOtpSent(false);
                          setRegOtpToken(null);
                          setRegDemoOtp(null);
                        }}
                        data-testid="choose-email-register"
                        className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
                          contactChannel === "email"
                            ? "border-kisan-600 bg-kisan-50 text-kisan-900"
                            : "border-gray-200 text-gray-600"
                        }`}
                      >
                        <Mail className="h-4 w-4" />
                        <span>{t("useGmailOption")}</span>
                      </button>
                    </div>

                    <div className="flex gap-2">
                      {contactChannel === "phone" ? (
                        <div className="relative flex-1">
                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            value={phone}
                            onChange={(e) => {
                              setPhone(e.target.value.replace(/\D/g, "").slice(0, 10));
                              setRegOtpToken(null);
                            }}
                            placeholder="10-digit Mobile (e.g. 9876543210)"
                            data-testid="register-phone-input"
                            className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 pr-14 text-sm"
                          />
                          <span className="absolute right-3 top-3.5 text-xs font-bold text-gray-500">
                            {phone.length}/10
                          </span>
                        </div>
                      ) : (
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            setRegOtpToken(null);
                          }}
                          placeholder="farmer@gmail.com"
                          data-testid="register-email-input"
                          className="min-h-12 flex-1 rounded-xl border border-gray-300 px-3.5 text-sm"
                        />
                      )}

                      <button
                        type="button"
                        disabled={otpBusy || Boolean(regOtpToken)}
                        onClick={() => void handleSendRegOtp()}
                        data-testid="send-register-otp-btn"
                        className="min-h-12 shrink-0 rounded-xl bg-amber-600 px-4 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        {t("sendOtp")}
                      </button>
                    </div>

                    {regDemoOtp && !regOtpToken && (
                      <div className="mt-2 rounded-xl border border-blue-200 bg-blue-50 p-2.5 text-xs font-semibold text-blue-900">
                        📩 Demo OTP Inbox:{" "}
                        <span className="font-mono text-sm font-black" data-testid="demo-otp-value">
                          {regDemoOtp}
                        </span>
                      </div>
                    )}

                    {regOtpSent && !regOtpToken && (
                      <div className="mt-2 flex gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={regOtpCode}
                          onChange={(e) =>
                            setRegOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                          }
                          placeholder={t("otpCodeLabel")}
                          data-testid="register-otp-input"
                          className="min-h-11 flex-1 rounded-xl border border-gray-300 px-3 text-sm tracking-widest"
                        />
                        <button
                          type="button"
                          disabled={otpBusy}
                          onClick={() => void handleVerifyRegOtp()}
                          data-testid="verify-register-otp-btn"
                          className="min-h-11 rounded-xl bg-kisan-600 px-4 text-xs font-bold text-white"
                        >
                          {t("verifyOtp")}
                        </button>
                      </div>
                    )}

                    {regOtpToken && (
                      <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-kisan-100 px-3 py-1 text-xs font-bold text-kisan-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("otpVerifiedBadge")} ✅
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-bold text-gray-800">
                      {t("passwordLabel")} *
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type={showRegPw ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        data-testid="register-password-input"
                        className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 pr-11 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPw((p) => !p)}
                        aria-label="Toggle password visibility"
                        className="absolute right-3 text-gray-500 hover:text-gray-800"
                      >
                        {showRegPw ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                    <PasswordStrengthChecklist password={password} />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-bold text-gray-800">
                        {t("roleLabel")}
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm"
                      >
                        <option value="farmer">{t("roleFarmer")} (Farmer)</option>
                        <option value="fpo">FPO / किसान उत्पादक संगठन</option>
                        <option value="trader">व्यापारी (Trader)</option>
                        <option value="wholesaler">थोक विक्रेता (Wholesaler)</option>
                        <option value="retailer">खुदरा विक्रेता (Retailer)</option>
                        <option value="processor">खाद्य-प्रसंस्करण (Processor)</option>
                        <option value="vehicle_owner">वाहन मालिक (Vehicle Owner)</option>
                        <option value="buyer">{t("roleBuyer")} (Buyer)</option>
                        <option value="both">{t("roleBoth")}</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-bold text-gray-800">
                        {t("languageLabel")}
                      </label>
                      <select
                        value={preferredLang}
                        onChange={(e) => setPreferredLang(e.target.value as LanguageCode)}
                        className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm"
                      >
                        {SUPPORTED_LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.nativeName} ({l.name})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-700">
                      गाँव / कस्बा (Village)
                    </label>
                    <input
                      type="text"
                      value={village}
                      onChange={(e) => setVillage(e.target.value)}
                      placeholder="उदा. बिहटा गाँव"
                      className="min-h-11 w-full rounded-xl border border-gray-300 px-3 text-sm"
                    />
                  </div>

                  <label className="flex items-start gap-2 rounded-xl border border-kisan-200 bg-kisan-50/70 p-3 text-xs text-kisan-900">
                    <input
                      type="checkbox"
                      checked={dpdpConsent}
                      onChange={(e) => setDpdpConsent(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong>DPDP निजता सहमति:</strong> मेरा आधार/फ़ोन कभी सार्वजनिक नहीं दिखेगा। फ़ोन नंबर केवल डील स्वीकार होने के बाद व मेरी सहमति से दिखेगा। भुगतान सुविधा <strong>SANDBOX / डेमो</strong> है।
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      if (!name.trim()) {
                        setError(t("nameLabel"));
                        return;
                      }
                      if (!regOtpToken) {
                        setError("Mandatory: Please send and verify your 6-digit OTP first.");
                        return;
                      }
                      if (!isStrongPassword(password)) {
                        setError(t("strongPasswordHint"));
                        return;
                      }
                      setError(null);
                      setStep(2);
                    }}
                    data-testid="register-step1-next"
                    className="min-h-12 w-full rounded-xl bg-kisan-600 font-bold text-white hover:bg-kisan-700"
                  >
                    {t("nextStep")}
                  </button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-sm font-bold text-gray-800">
                      {t("profilePhotoLabel")}
                    </label>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-kisan-400 bg-kisan-50/50 px-4 py-2 text-sm text-kisan-900">
                      <Camera className="h-5 w-5 text-kisan-600" />
                      <span className="truncate">
                        {profilePhoto ? profilePhoto.name : t("profilePhotoLabel")}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          setProfilePhoto(file);
                          if (file) {
                            setProfilePreview(URL.createObjectURL(file));
                          }
                        }}
                      />
                    </label>
                    {profilePreview && (
                      <img
                        src={profilePreview}
                        alt="Preview"
                        className="mt-2 h-16 w-16 rounded-full border object-cover"
                      />
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={gpsLoading}
                    onClick={handleGpsDetect}
                    data-testid="gps-detect-btn"
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-kisan-300 bg-kisan-50 font-bold text-kisan-800 hover:bg-kisan-100"
                  >
                    {gpsLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MapPin className="h-4 w-4" />
                    )}
                    <span>{gpsLoading ? t("gpsDetecting") : t("gpsAutoDetect")}</span>
                  </button>

                  {gpsStatus && (
                    <p className="rounded-xl bg-blue-50 p-2.5 text-xs font-medium text-blue-800">
                      {gpsStatus}
                    </p>
                  )}

                  <div>
                    <label className="mb-1 block text-sm font-bold text-gray-800">
                      {t("addressLabel")} *
                    </label>
                    <input
                      type="text"
                      value={addressLine}
                      onChange={(e) => setAddressLine(e.target.value)}
                      className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-sm font-bold text-gray-800">
                        {t("districtLabel")} *
                      </label>
                      <input
                        type="text"
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                        className="min-h-12 w-full rounded-xl border border-gray-300 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-bold text-gray-800">
                        {t("stateLabel")} *
                      </label>
                      <input
                        type="text"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="min-h-12 w-full rounded-xl border border-gray-300 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-bold text-gray-800">
                        {t("pincodeLabel")}
                      </label>
                      <input
                        type="text"
                        value={pincode}
                        onChange={(e) => setPincode(e.target.value)}
                        className="min-h-12 w-full rounded-xl border border-gray-300 px-3 text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="min-h-12 flex-1 rounded-xl border border-gray-300 font-semibold text-gray-700"
                    >
                      {t("prevStep")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!addressLine.trim() || !district.trim() || !stateName.trim()) {
                          setError(`${t("addressLabel")}, ${t("districtLabel")}, ${t("stateLabel")}`);
                          return;
                        }
                        setError(null);
                        setStep(3);
                      }}
                      className="min-h-12 flex-1 rounded-xl bg-kisan-600 font-bold text-white hover:bg-kisan-700"
                    >
                      {t("nextStep")}
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="flex items-start gap-2.5 rounded-2xl border border-kisan-200 bg-kisan-50 p-3.5 text-xs font-semibold text-kisan-900">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-kisan-700" />
                    <span>{t("privacyBanner")}</span>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-bold text-gray-800">
                      {t("aadhaarLabel")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={14}
                      value={aadhaarNumber}
                      onChange={(e) => setAadhaarNumber(e.target.value)}
                      placeholder="12-digit Aadhaar (e.g. 499118665242)"
                      data-testid="aadhaar-input"
                      className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm tracking-wider"
                    />
                    {aadhaarChecked === true && (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-kisan-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("verhoeffValid")}
                      </p>
                    )}
                    {aadhaarChecked === false && (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-red-600">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {t("verhoeffInvalid")}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-bold text-gray-800">
                      {t("aadhaarPhotoLabel")} *
                    </label>
                    <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3.5 text-sm text-gray-700">
                      <ShieldCheck className="h-4 w-4 text-kisan-600" />
                      <span className="truncate">
                        {aadhaarPhoto ? aadhaarPhoto.name : t("aadhaarPhotoLabel")}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setAadhaarPhoto(e.target.files?.[0] || null)}
                      />
                    </label>
                    <p className="mt-1 text-[11px] text-gray-500">
                      {t("aadhaarPhotoRequiredHint")}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="min-h-12 rounded-xl border border-gray-300 px-4 font-semibold text-gray-700"
                    >
                      {t("prevStep")}
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleRegisterSubmit(true)}
                      className="min-h-12 flex-1 rounded-xl border border-amber-300 bg-amber-50 px-4 font-bold text-amber-900 hover:bg-amber-100"
                    >
                      {t("skipAadhaar")}
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleRegisterSubmit(false)}
                      data-testid="register-submit"
                      className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-kisan-600 px-4 font-bold text-white hover:bg-kisan-700 disabled:opacity-60"
                    >
                      {loading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <UserCheck className="h-4 w-4" />
                      )}
                      <span>{t("completeRegister")}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
