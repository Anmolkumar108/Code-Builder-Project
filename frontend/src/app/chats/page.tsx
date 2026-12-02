"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquare, ShieldCheck, Loader2 } from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import { getStoredToken, listMyChats, resolveMediaUrl } from "@/lib/api";
import type { ChatSummaryOut } from "@/lib/types";

export default function ChatsListPage() {
  const { t } = useT();
  const [chats, setChats] = useState<ChatSummaryOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    setLoggedIn(Boolean(token));
    if (!token) {
      setLoading(false);
      return;
    }
    listMyChats()
      .then((res) => setChats(res))
      .catch(() => setChats([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-48 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-kisan-600" />
      </div>
    );
  }

  if (!loggedIn) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <MessageSquare className="mx-auto h-10 w-10 text-kisan-600" />
        <p className="mt-3 text-sm font-semibold text-gray-700">{t("loginTitle")}</p>
        <Link
          href="/auth"
          className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-kisan-600 px-6 text-sm font-bold text-white"
        >
          {t("login")} →
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-extrabold text-kisan-900">{t("activeChats")}</h1>

      {chats.length === 0 ? (
        <div className="rounded-3xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-600">
          {t("noActiveChats")}
          <div className="mt-4">
            <Link
              href="/buy"
              className="inline-flex min-h-11 items-center rounded-xl bg-kisan-600 px-5 text-xs font-bold text-white"
            >
              {t("navBuy")} →
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {chats.map((chat) => (
            <Link
              key={chat.chat_id}
              href={`/chat/${chat.chat_id}`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-kisan-200 bg-white p-4 shadow-sm transition hover:border-kisan-500"
            >
              <div className="flex min-w-0 items-center gap-3">
                {chat.other_user.photo_url ? (
                  <img
                    src={resolveMediaUrl(chat.other_user.photo_url)}
                    alt={chat.other_user.name}
                    className="h-12 w-12 rounded-full border object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-kisan-600 text-lg font-bold text-white">
                    {chat.other_user.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate font-extrabold text-gray-900">
                      {chat.other_user.name}
                    </p>
                    {chat.other_user.is_aadhaar_verified && (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-kisan-600" />
                    )}
                  </div>
                  <p className="text-xs font-semibold text-kisan-700">{chat.crop_name}</p>
                  <p className="truncate text-xs text-gray-500">
                    {chat.last_message || "..."}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-xl bg-kisan-50 px-3 py-1.5 text-xs font-bold text-kisan-800">
                →
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

