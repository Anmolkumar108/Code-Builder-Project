"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Lock, ShieldCheck } from "lucide-react";

const EXTERNAL_ADMIN_URL =
  process.env.NEXT_PUBLIC_ADMIN_PORTAL_URL ||
  (typeof window !== "undefined" && !["localhost", "127.0.0.1"].includes(window.location.hostname)
    ? "https://code-builder-project-gamo.vercel.app"
    : "http://localhost:3001");

export default function ExternalAdminNoticePage() {
  return (
    <div className="mx-auto max-w-lg py-10">
      <div className="rounded-3xl border border-slate-300 bg-white p-8 text-center shadow-md">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400">
          <Lock className="h-7 w-7" />
        </div>
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-extrabold text-emerald-900">
          <ShieldCheck className="h-3.5 w-3.5" /> Enterprise Isolation Enabled
        </div>
        <h1 className="mt-3 text-xl font-black text-slate-900">
          Admin Panel Moved to External Portal
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          For real industry security, the KisanSetu Admin Command Center has been isolated from
          the public Farmer/Buyer web app and protected behind dedicated 2FA + Brute-Force
          Lockout + Scoped Admin JWT controls.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <a
            href={EXTERNAL_ADMIN_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-extrabold text-white hover:bg-slate-800"
          >
            <ExternalLink className="h-4 w-4" />
            Open External Admin Portal ({EXTERNAL_ADMIN_URL})
          </a>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-gray-200 px-4 py-2.5 text-xs font-bold text-gray-700 hover:bg-gray-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Return to Farmer/Buyer Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
