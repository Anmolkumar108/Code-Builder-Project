"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  PhoneCall,
  Languages,
  Send,
  Handshake,
  Truck,
  Star,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Lock,
  Loader2,
  ArrowLeft,
  Camera,
  Mic,
  FileText,
} from "lucide-react";
import { useAppLanguage, useT } from "@/i18n/LanguageContext";
import {
  completeDeal,
  fetchChatDetail,
  fetchDealDetail,
  fetchMe,
  getStoredToken,
  getStoredUser,
  listMyDeals,
  lockDeal,
  openDealSummaryHtml,
  requestMaskedCall,
  resolveMediaUrl,
  respondToOffer,
  saveAuthSession,
  sendChatMessageRest,
  translateText,
  uploadChatMedia,
  WS_BASE_URL,
} from "@/lib/api";
import type { ChatDetailOut, DealDetailOut, DealOut, MessageOut } from "@/lib/types";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { ReadAloudButton } from "@/components/ReadAloudButton";
import { LogisticsModal } from "@/components/LogisticsModal";
import { RatingModal } from "@/components/RatingModal";

export default function ChatRoomPage() {
  const { chatId } = useParams<{ chatId: string }>();
  const router = useRouter();
  const { t } = useT();
  const { language } = useAppLanguage();

  const [chat, setChat] = useState<ChatDetailOut | null>(null);
  const [messages, setMessages] = useState<MessageOut[]>([]);
  const [deal, setDeal] = useState<DealOut | null>(null);
  const [dealDetail, setDealDetail] = useState<DealDetailOut | null>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [textInput, setTextInput] = useState("");
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [maskedCallNotice, setMaskedCallNotice] = useState(false);

  const [offerOpen, setOfferOpen] = useState(false);
  const [offerQty, setOfferQty] = useState("50");
  const [offerPrice, setOfferPrice] = useState("25");
  const [dealBusy, setDealBusy] = useState(false);

  const [logisticsOpen, setLogisticsOpen] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [ratingSuccess, setRatingSuccess] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const translateAttemptedRef = useRef<Set<string>>(new Set());

  const syncMeSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    try {
      const freshMe = await fetchMe();
      saveAuthSession(token, freshMe);
    } catch {
      // ignore offline
    }
  }, []);

  const refreshDeals = useCallback(async () => {
    try {
      const deals = await listMyDeals();
      const matching = deals.find((d) => d.chat_id === chatId) || null;
      setDeal(matching);
      if (matching) {
        try {
          const det = await fetchDealDetail(matching.id);
          setDealDetail(det);
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }, [chatId]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.push("/auth");
      return;
    }
    if (!chatId) return;

    setLoading(true);
    fetchChatDetail(chatId)
      .then((detail) => {
        setChat(detail);
        setMessages(detail.messages);
        setOfferQty(String(Math.max(detail.listing.min_order_kg, 50)));
        setOfferPrice(String(detail.listing.price_per_kg));
      })
      .catch((err) => setError(err instanceof Error ? err.message : t("errorGeneric")))
      .finally(() => setLoading(false));

    void refreshDeals();
  }, [chatId, router, refreshDeals, t]);

  // WebSocket live connection
  useEffect(() => {
    const token = getStoredToken();
    if (!token || !chatId) return;

    const ws = new WebSocket(`${WS_BASE_URL}/ws/chats/${chatId}?token=${encodeURIComponent(token)}`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as MessageOut;
        if (!msg?.id) return;
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === msg.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = msg;
            return copy;
          }
          return [...prev, msg];
        });
      } catch {
        // ignore invalid frames
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [chatId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Auto-translate messages when enabled
  useEffect(() => {
    if (!autoTranslate) return;
    const pending = messages.filter((m) => {
      const cacheKey = `${m.id}:${language}`;
      return (
        m.message_type === "text" &&
        !translations[cacheKey] &&
        !translateAttemptedRef.current.has(cacheKey)
      );
    });
    if (pending.length === 0) return;

    let cancelled = false;
    pending.forEach((m) => {
      const cacheKey = `${m.id}:${language}`;
      translateAttemptedRef.current.add(cacheKey);
      translateText(m.content, language)
        .then((translated) => {
          if (!cancelled) {
            setTranslations((prev) => ({
              ...prev,
              [cacheKey]: translated,
            }));
          }
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [autoTranslate, messages, language, translations]);

  const sendMessage = async (
    payload: {
      message_type: "text" | "offer" | "call_signal";
      content: string;
      offer_qty_kg?: number;
      offer_price_per_kg?: number;
    }
  ) => {
    if (!chatId) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          ...payload,
          source_lang: language,
        })
      );
      return;
    }
    const saved = await sendChatMessageRest(chatId, {
      ...payload,
      source_lang: language,
    });
    setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
  };

  const handleTextSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput("");
    try {
      await sendMessage({ message_type: "text", content: trimmed });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleMaskedCall = async () => {
    if (!chatId) return;
    setMaskedCallNotice(true);
    try {
      const saved = await requestMaskedCall(chatId);
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleSendOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(offerQty);
    const price = Number(offerPrice);
    if (!qty || !price) return;
    try {
      await sendMessage({
        message_type: "offer",
        content: `Offer: ${qty} kg @ ₹${price}/kg`,
        offer_qty_kg: qty,
        offer_price_per_kg: price,
      });
      setOfferOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleRespondOffer = async (messageId: string, action: "accepted" | "rejected") => {
    if (!chatId) return;
    try {
      const updated = await respondToOffer(chatId, messageId, action);
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    }
  };

  const handleLockDeal = async (qtyKg: number, pricePerKg: number) => {
    if (!chat) return;
    setDealBusy(true);
    setError(null);
    try {
      const created = await lockDeal({
        chat_id: chat.chat_id,
        listing_id: chat.listing.id,
        agreed_qty_kg: qtyKg,
        agreed_price_per_kg: pricePerKg,
      });
      setDeal(created);
      setOfferOpen(false);
      const refreshed = await fetchChatDetail(chat.chat_id);
      setMessages(refreshed.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setDealBusy(false);
    }
  };

  const handleCompleteDeal = async () => {
    if (!deal) return;
    setDealBusy(true);
    setError(null);
    try {
      const completed = await completeDeal(deal.id);
      setDeal(completed);
      const me = getStoredUser();
      if (me && me.id === completed.buyer_id && !completed.is_rated) {
        setRatingOpen(true);
      }
      void syncMeSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setDealBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-kisan-600" />
      </div>
    );
  }

  if (!chat) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center">
        <p className="text-sm text-red-600">{error || t("errorGeneric")}</p>
        <Link href="/buy" className="mt-4 inline-block text-sm font-bold text-kisan-700">
          ← {t("backToMarket")}
        </Link>
      </div>
    );
  }

  const me = getStoredUser();
  const isBuyer = me?.id === deal?.buyer_id;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      {/* Chat Header */}
      <div className="rounded-3xl border border-kisan-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/chats" className="rounded-xl p-2 text-gray-500 hover:bg-gray-100">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            {chat.other_user.photo_url ? (
              <img
                src={resolveMediaUrl(chat.other_user.photo_url)}
                alt={chat.other_user.name}
                className="h-11 w-11 rounded-full border object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-kisan-600 font-bold text-white">
                {chat.other_user.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-extrabold text-gray-900">
                  {chat.other_user.name}
                </h1>
                {chat.other_user.is_aadhaar_verified && (
                  <ShieldCheck className="h-4 w-4 text-kisan-600" />
                )}
              </div>
              <p className="text-xs font-semibold text-kisan-700">
                {chat.listing.crop_name} • ₹{chat.listing.price_per_kg}/kg
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAutoTranslate((prev) => !prev)}
              data-testid="auto-translate-toggle"
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                autoTranslate
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-gray-300 bg-white text-gray-700"
              }`}
            >
              <Languages className="h-4 w-4" />
              <span>{t("autoTranslate")}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleMaskedCall()}
              data-testid="masked-call-btn"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-kisan-300 bg-kisan-50 px-3 text-xs font-bold text-kisan-800 hover:bg-kisan-100"
            >
              <PhoneCall className="h-4 w-4" />
              <span>{t("maskedCallBtn")}</span>
            </button>
          </div>
        </div>

        {maskedCallNotice && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-kisan-50 px-3 py-2 text-xs font-semibold text-kisan-900">
            <Lock className="h-3.5 w-3.5 text-kisan-700" />
            <span>{t("maskedCallBanner")}</span>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Deal / Protected Payment (Sandbox) / Logistics / Rating Status Bar */}
      {deal && (
        <div
          data-testid="deal-status-banner"
          className="rounded-2xl border border-kisan-300 bg-kisan-50 p-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                SANDBOX / डेमो • वर्ज़न v{dealDetail?.current_version_no ?? deal.current_version_no ?? 1} • {dealDetail?.workflow_state ?? deal.workflow_state ?? "ACCEPTED"}
              </span>
              <p className="mt-1 text-sm font-extrabold text-kisan-900">
                {deal.deal_status === "completed" ? t("dealCompleted") : t("dealLockedBanner")}:{" "}
                {deal.agreed_qty_kg} kg @ ₹{deal.agreed_price_per_kg}/kg = ₹{deal.total_amount}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-kisan-700">
                🔒 {deal.escrow_status === "released" ? t("escrowReleased") : t("escrowHeld")}
              </p>
              {dealDetail?.partner_phone_revealed && (
                <p className="mt-1 text-xs font-extrabold text-emerald-800">
                  📞 डील स्वीकृत संपर्क: {dealDetail.partner_phone_revealed}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void openDealSummaryHtml(deal.id)}
                className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-kisan-400 bg-white px-3 text-xs font-bold text-kisan-900 hover:bg-kisan-100"
              >
                <FileText className="h-4 w-4" />
                <span>सारांश / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setLogisticsOpen(true)}
                data-testid="arrange-logistics-btn"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-kisan-600 px-3.5 text-xs font-bold text-white hover:bg-kisan-700"
              >
                <Truck className="h-4 w-4" />
                <span>
                  {deal.deal_status === "locked" ? t("arrangeLogistics") : t("trackLogistics")}
                </span>
              </button>

              {deal.deal_status !== "completed" && (
                <button
                  type="button"
                  disabled={dealBusy}
                  onClick={() => void handleCompleteDeal()}
                  data-testid="confirm-delivery-btn"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-100 px-3.5 text-xs font-bold text-amber-900 hover:bg-amber-200"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{t("confirmDelivery")}</span>
                </button>
              )}

              {deal.deal_status === "completed" && isBuyer && !deal.is_rated && (
                <button
                  type="button"
                  onClick={() => setRatingOpen(true)}
                  data-testid="open-rating-btn"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-bold text-white hover:bg-amber-600"
                >
                  <Star className="h-4 w-4" />
                  <span>{t("rateSellerBtn")}</span>
                </button>
              )}
            </div>
          </div>

          {ratingSuccess && (
            <p className="mt-2 text-xs font-bold text-kisan-800">✅ {t("thankYouRating")}</p>
          )}
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex min-h-[340px] max-h-[55vh] flex-col gap-3 overflow-y-auto rounded-3xl border border-gray-200 bg-white p-4 shadow-sm">
        {messages.map((msg) => {
          const isMine = msg.sender_id === me?.id;
          const translated = translations[`${msg.id}:${language}`];
          const displayText =
            autoTranslate && translated && msg.message_type === "text"
              ? translated
              : msg.content;

          if (msg.message_type === "system" || msg.message_type === "call_signal") {
            return (
              <div key={msg.id} className="my-1 flex justify-center">
                <span className="rounded-full bg-gray-100 px-3.5 py-1 text-xs font-semibold text-gray-700">
                  {msg.message_type === "call_signal" ? "📞 " : ""}
                  {msg.content}
                </span>
              </div>
            );
          }

          if (msg.message_type === "offer") {
            return (
              <div
                key={msg.id}
                className={`flex ${isMine ? "justify-end" : "justify-start"}`}
              >
                <div className="w-full max-w-xs rounded-2xl border-2 border-amber-300 bg-amber-50 p-3.5 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-900">
                    <span>{t("offerCardTitle")}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] uppercase">
                      {msg.offer_status === "accepted"
                        ? t("offerAccepted")
                        : msg.offer_status === "rejected"
                        ? t("offerRejected")
                        : t("offerPending")}
                    </span>
                  </div>
                  <p className="mt-1 text-base font-extrabold text-gray-900">
                    {msg.offer_qty_kg} kg @ ₹{msg.offer_price_per_kg}/kg
                  </p>

                  {!isMine && msg.offer_status === "pending" && (
                    <div className="mt-2.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRespondOffer(msg.id, "accepted")}
                        className="flex min-h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-kisan-600 text-xs font-bold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{t("acceptOffer")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRespondOffer(msg.id, "rejected")}
                        className="flex min-h-9 flex-1 items-center justify-center gap-1 rounded-xl border border-red-300 bg-white text-xs font-bold text-red-700"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{t("rejectOffer")}</span>
                      </button>
                    </div>
                  )}

                  {msg.offer_status === "accepted" && !deal && msg.offer_qty_kg && msg.offer_price_per_kg && (
                    <button
                      type="button"
                      disabled={dealBusy}
                      onClick={() =>
                        void handleLockDeal(msg.offer_qty_kg!, msg.offer_price_per_kg!)
                      }
                      data-testid="lock-accepted-offer-btn"
                      className="mt-2.5 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-kisan-700 text-xs font-bold text-white"
                    >
                      <Handshake className="h-4 w-4" />
                      <span>{t("lockThisDeal")}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                  isMine
                    ? "bg-kisan-600 text-white"
                    : "border border-gray-200 bg-gray-50 text-gray-900"
                }`}
              >
                <p>{displayText}</p>
                {msg.media_url && msg.media_type === "image" && (
                  <img
                    src={resolveMediaUrl(msg.media_url)}
                    alt="Chat photo"
                    className="mt-2 max-h-48 rounded-xl border object-cover"
                  />
                )}
                {msg.media_url && msg.media_type === "audio" && (
                  <audio controls src={resolveMediaUrl(msg.media_url)} className="mt-2 w-56" />
                )}
                {autoTranslate && translated && translated !== msg.content && (
                  <p
                    className={`mt-1 text-[11px] ${
                      isMine ? "text-kisan-100" : "text-gray-500"
                    }`}
                  >
                    {t("showOriginal")}: {msg.content}
                  </p>
                )}
              </div>
              <div className="mt-1">
                <ReadAloudButton compact text={displayText} />
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Send Offer / Lock Deal Drawer */}
      {offerOpen && !deal && (
        <form
          onSubmit={handleSendOffer}
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-sm"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-gray-700">
                {t("offerQtyLabel")}
              </label>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={offerQty}
                onChange={(e) => setOfferQty(e.target.value)}
                data-testid="offer-qty-input"
                className="min-h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-gray-700">
                {t("offerPriceLabel")}
              </label>
              <input
                type="number"
                required
                min="1"
                step="any"
                value={offerPrice}
                onChange={(e) => setOfferPrice(e.target.value)}
                data-testid="offer-price-input"
                className="min-h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm"
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="submit"
              data-testid="send-offer-submit"
              className="min-h-11 flex-1 rounded-xl bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700"
            >
              {t("sendOfferSubmit")}
            </button>
            <button
              type="button"
              disabled={dealBusy}
              onClick={() => void handleLockDeal(Number(offerQty), Number(offerPrice))}
              data-testid="direct-lock-deal-btn"
              className="min-h-11 flex-1 rounded-xl bg-kisan-700 px-3 text-xs font-bold text-white hover:bg-kisan-800"
            >
              {t("lockThisDeal")}
            </button>
          </div>
        </form>
      )}

      {/* Footer Input + Mic + Offer Toggle */}
      <form
        onSubmit={handleTextSend}
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-kisan-200 bg-white p-3 shadow-sm"
      >
        {!deal && (
          <button
            type="button"
            onClick={() => setOfferOpen((prev) => !prev)}
            data-testid="toggle-offer-btn"
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            <Handshake className="h-4 w-4" />
            <span>{t("sendOfferBtn")}</span>
          </button>
        )}

        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder={t("typeMessagePlaceholder")}
          data-testid="chat-message-input"
          className="min-h-12 min-w-[160px] flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3.5 text-sm focus:border-kisan-500 focus:bg-white focus:outline-none"
        />

        <VoiceMicButton
          onTranscript={(spoken) => setTextInput((prev) => (prev ? `${prev} ${spoken}` : spoken))}
        />

        <label className="inline-flex min-h-12 cursor-pointer items-center gap-1 rounded-xl border border-gray-300 bg-gray-50 px-3 text-xs font-bold text-gray-700 hover:bg-gray-100">
          <Camera className="h-4 w-4 text-kisan-700" />
          <span className="hidden sm:inline">फ़ोटो</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f || !chatId) return;
              try {
                const msg = await uploadChatMedia(chatId, f, "image", "साझा फ़ोटो / Shared photo");
                setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
              } catch (err) {
                setError(err instanceof Error ? err.message : "Photo upload failed");
              }
            }}
          />
        </label>

        <button
          type="button"
          onClick={async () => {
            if (!chatId) return;
            if (recordingVoice && mediaRecRef.current) {
              mediaRecRef.current.stop();
              setRecordingVoice(false);
              return;
            }
            if (typeof navigator === "undefined" || !navigator.mediaDevices) {
              setError("वॉइस नोट के लिए ब्राउज़र माइक्रोफ़ोन उपलब्ध नहीं है।");
              return;
            }
            try {
              const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
              const rec = new MediaRecorder(stream);
              const chunks: BlobPart[] = [];
              rec.ondataavailable = (ev) => {
                if (ev.data.size > 0) chunks.push(ev.data);
              };
              rec.onstop = async () => {
                stream.getTracks().forEach((tr) => tr.stop());
                const blob = new Blob(chunks, { type: "audio/webm" });
                const audioFile = new File([blob], "voice-note.webm", { type: "audio/webm" });
                try {
                  const msg = await uploadChatMedia(chatId, audioFile, "audio", "🎤 वॉइस नोट");
                  setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Voice upload failed");
                }
              };
              mediaRecRef.current = rec;
              rec.start();
              setRecordingVoice(true);
            } catch {
              setError("माइक्रोफ़ोन अनुमति अस्वीकृत या अनुपलब्ध।");
            }
          }}
          className={`inline-flex min-h-12 items-center gap-1 rounded-xl border px-3 text-xs font-bold ${
            recordingVoice
              ? "border-red-400 bg-red-100 text-red-800"
              : "border-gray-300 bg-gray-50 text-gray-700 hover:bg-gray-100"
          }`}
        >
          <Mic className="h-4 w-4" />
          <span className="hidden sm:inline">{recordingVoice ? "रोकें" : "वॉइस नोट"}</span>
        </button>

        <button
          type="submit"
          data-testid="chat-send-btn"
          className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-kisan-600 px-4 text-sm font-bold text-white hover:bg-kisan-700"
        >
          <Send className="h-4 w-4" />
          <span>{t("sendBtn")}</span>
        </button>
      </form>

      {deal && (
        <LogisticsModal
          deal={deal}
          isOpen={logisticsOpen}
          onClose={() => setLogisticsOpen(false)}
          onUpdated={(log) => {
            void refreshDeals();
            if (log.delivery_status === "delivered") {
              void syncMeSession();
              if (isBuyer && !deal.is_rated) {
                setLogisticsOpen(false);
                setRatingOpen(true);
              }
            }
          }}
        />
      )}

      {deal && (
        <RatingModal
          dealId={deal.id}
          sellerName={chat.other_user.name}
          isOpen={ratingOpen}
          onClose={() => setRatingOpen(false)}
          onSubmitted={() => {
            setRatingOpen(false);
            setRatingSuccess(true);
            void refreshDeals();
            void syncMeSession();
          }}
        />
      )}
    </div>
  );
}

