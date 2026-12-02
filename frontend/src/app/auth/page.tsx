"use client";

import React, { useState } from "react";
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
} from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import { useAppLanguage, useT } from "@/i18n/LanguageContext";
import { loginUser, registerUser, saveAuthSession } from "@/lib/api";
import { isValidAadhaarVerhoeff } from "@/lib/verhoeff";
import type { LanguageCode } from "@/lib/types";

export default function AuthPage() {
  const { t } = useT();
  const { language, setLanguage } = useAppLanguage();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Login state
  const [identifier, setIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"farmer" | "buyer" | "both">("farmer");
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
    try {
      const res = await loginUser(identifier.trim(), loginPassword);
      saveAuthSession(res.access_token, res.user);
      if (res.user.preferred_language) {
        await setLanguage(res.user.preferred_language as LanguageCode);
      }
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  const handleDemoQuickLogin = async (demoEmail: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await loginUser(demoEmail, "demo1234");
      saveAuthSession(res.access_token, res.user);
      if (res.user.preferred_language) {
        await setLanguage(res.user.preferred_language as LanguageCode);
      }
      router.push("/");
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
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("name", name.trim());
      fd.append("password", password);
      fd.append("role", role);
      fd.append("preferred_language", preferredLang);
      if (email.trim()) fd.append("email", email.trim());
      if (phone.trim()) fd.append("phone", phone.trim());
      fd.append("address_line", addressLine.trim());
      fd.append("district", district.trim());
      fd.append("state", stateName.trim());
      if (pincode.trim()) fd.append("pincode", pincode.trim());
      if (latitude.trim()) fd.append("latitude", latitude.trim());
      if (longitude.trim()) fd.append("longitude", longitude.trim());
      if (profilePhoto) fd.append("profile_photo", profilePhoto);

      const cleanAadhaar = aadhaarNumber.replace(/\D/g, "");
      if (!skipAadhaar && cleanAadhaar) {
        if (!isValidAadhaarVerhoeff(cleanAadhaar)) {
          setError(t("verhoeffInvalid"));
          setLoading(false);
          return;
        }
        fd.append("aadhaar_number", cleanAadhaar);
        if (aadhaarPhoto) {
          fd.append("aadhaar_photo", aadhaarPhoto);
        }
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
            {mode === "login" ? t("loginTitle") : t("registerTitle")}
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
                mode === "login" ? "bg-white text-kisan-900 shadow" : "text-white/90"
              }`}
            >
              {t("login")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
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
          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {mode === "login" ? (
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
                <label className="mb-1 block text-sm font-bold text-gray-800">
                  {t("passwordLabel")}
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder={t("passwordPlaceholder")}
                  data-testid="login-password"
                  className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm focus:border-kisan-600 focus:outline-none focus:ring-2 focus:ring-kisan-500/30"
                />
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
                <div className="grid gap-2 sm:grid-cols-3">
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
                </div>
              </div>
            </form>
          ) : (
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

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-bold text-gray-800">
                        {t("phoneLabel")}
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91-9876543210"
                        className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-bold text-gray-800">
                        {t("emailLabel")}
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="farmer@example.com"
                        className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">{t("phoneOrEmailHint")}</p>

                  <div>
                    <label className="mb-1 block text-sm font-bold text-gray-800">
                      {t("passwordLabel")} *
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-bold text-gray-800">
                        {t("roleLabel")}
                      </label>
                      <select
                        value={role}
                        onChange={(e) => setRole(e.target.value as "farmer" | "buyer" | "both")}
                        className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm"
                      >
                        <option value="farmer">{t("roleFarmer")}</option>
                        <option value="buyer">{t("roleBuyer")}</option>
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

                  <button
                    type="button"
                    onClick={() => {
                      if (!name.trim() || password.length < 6 || (!email.trim() && !phone.trim())) {
                        setError(`${t("nameLabel")}, ${t("passwordLabel")} (6+), ${t("phoneOrEmailHint")}`);
                        return;
                      }
                      setError(null);
                      setStep(2);
                    }}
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
                      {t("aadhaarPhotoLabel")}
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

