"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { adminLoginStep1, adminVerify2FA, saveAdminSession } from "@/lib/adminApi";

export default function AdminLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"credentials" | "otp">("credentials");
  const [identifier, setIdentifier] = useState("admin@kisansetu.demo");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [demoOtpPreview, setDemoOtpPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await adminLoginStep1(identifier.trim(), password);
      setIdentifier(res.identifier);
      setDemoOtpPreview(res.demo_otp);
      setStep("otp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await adminVerify2FA(identifier, otp.trim());
      saveAdminSession(res.access_token, res.user, res.expires_in_seconds);
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP verification failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-700/80 bg-slate-900/95 p-7 text-slate-100 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/20 text-emerald-400 ring-1 ring-emerald-500/40">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
              Isolated Security Perimeter
            </p>
            <h1 className="text-xl font-black text-white">KisanSetu Admin Portal</h1>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-2.5 text-center text-[10px] font-bold text-slate-300">
          <div>Mandatory 2FA</div>
          <div>5-Try Lockout</div>
          <div>45m Scoped JWT</div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-950/60 p-3 text-xs font-bold text-red-200">
            {error}
          </div>
        )}

        {step === "credentials" ? (
          <form onSubmit={handleStep1} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300">Admin Email</label>
              <input
                type="email"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                data-testid="admin-login-email"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300">Password</label>
              <div className="relative mt-1">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  data-testid="admin-login-password"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 pr-10 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              data-testid="admin-login-submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-extrabold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {busy ? "Verifying Credentials..." : "Continue to 2FA Verification →"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleStep2} className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-3 text-xs text-emerald-200">
              <p className="font-bold">Step 2: 6-Digit 2FA Security Code</p>
              <p className="mt-0.5 text-[11px] text-emerald-300/90">
                Verification code dispatched for <strong>{identifier}</strong>
              </p>
              {demoOtpPreview && (
                <p className="mt-1.5 inline-block rounded-lg bg-emerald-600/30 px-2 py-1 font-mono text-xs font-extrabold text-emerald-200">
                  Demo 2FA OTP: {demoOtpPreview}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300">6-Digit 2FA OTP</label>
              <input
                type="text"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="6-digit OTP"
                data-testid="admin-otp-input"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center font-mono text-lg tracking-widest text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setStep("credentials");
                  setOtp("");
                }}
                className="rounded-xl border border-slate-700 px-3 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={busy || otp.length !== 6}
                data-testid="admin-otp-submit"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-extrabold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {busy ? "Issuing Scoped Session..." : "Unlock Admin Command Center"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
