"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useAppLanguage } from "@/i18n/LanguageContext";
import {
  API_BASE_URL,
  resolveMediaUrl,
  sendAiCopilotMessage,
  uploadCopilotPhoto,
} from "@/lib/api";
import type {
  CopilotActionCard,
  CopilotDraftState,
} from "@/lib/types";

interface ChatMessageEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  photos?: string[];
  cards?: CopilotActionCard[];
  priceWarning?: string | null;
  actionTaken?: string | null;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function RobotHeadSvg() {
  return (
    <svg
      viewBox="0 0 64 64"
      className="h-9 w-9 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="metalHeadGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4b515e" />
          <stop offset="45%" stopColor="#262932" />
          <stop offset="100%" stopColor="#0f1116" />
        </linearGradient>
        <linearGradient id="metalBevelGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#6b7280" />
          <stop offset="100%" stopColor="#181a20" />
        </linearGradient>
        <radialGradient id="orangeGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd166" />
          <stop offset="45%" stopColor="#ff7a18" />
          <stop offset="100%" stopColor="#ea580c" stopOpacity="0" />
        </radialGradient>
        <filter id="eyeNeon" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="1.8" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Antenna */}
      <rect x="30" y="9" width="4" height="9" rx="2" fill="url(#metalBevelGrad)" />
      <circle cx="32" cy="7.5" r="5" fill="url(#orangeGlow)" />
      <circle cx="32" cy="7.5" r="2.7" fill="#ff8c1a" filter="url(#eyeNeon)" />

      {/* Left & Right 3D Metallic Ear Pods */}
      <rect x="7" y="25" width="6" height="16" rx="3" fill="url(#metalBevelGrad)" stroke="#111827" strokeWidth="1" />
      <rect x="51" y="25" width="6" height="16" rx="3" fill="url(#metalBevelGrad)" stroke="#111827" strokeWidth="1" />
      <line x1="9" y1="29" x2="9" y2="37" stroke="#f97316" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="55" y1="29" x2="55" y2="37" stroke="#f97316" strokeWidth="1.5" strokeLinecap="round" />

      {/* Main 3D Metallic Head Shell */}
      <rect
        x="12"
        y="17"
        width="40"
        height="34"
        rx="11"
        fill="url(#metalHeadGrad)"
        stroke="#64748b"
        strokeWidth="1.2"
      />
      {/* Forehead 3D highlight */}
      <path d="M20 20 H44" stroke="#9ca3af" strokeOpacity="0.4" strokeWidth="1.4" strokeLinecap="round" />

      {/* Recessed Dark Visor */}
      <rect
        x="17"
        y="24"
        width="30"
        height="15"
        rx="6"
        fill="#07080b"
        stroke="#334155"
        strokeWidth="1"
      />

      {/* Glowing Orange Eyes */}
      <circle cx="25" cy="31.5" r="5.5" fill="url(#orangeGlow)" />
      <circle cx="39" cy="31.5" r="5.5" fill="url(#orangeGlow)" />
      <rect x="22" y="29" width="6" height="5" rx="2.5" fill="#ff8c1a" filter="url(#eyeNeon)" />
      <rect x="36" y="29" width="6" height="5" rx="2.5" fill="#ff8c1a" filter="url(#eyeNeon)" />
      <circle cx="24" cy="30.5" r="1" fill="#fff7ed" />
      <circle cx="38" cy="30.5" r="1" fill="#fff7ed" />

      {/* Metallic Chin / Speaker Grille */}
      <rect x="24" y="43" width="16" height="4" rx="2" fill="#0b0c10" stroke="#475569" strokeWidth="0.7" />
      <line x1="27" y1="45" x2="37" y2="45" stroke="#f97316" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

const DEFAULT_WELCOME: ChatMessageEntry = {
  id: "welcome",
  role: "assistant",
  text: "नमस्ते! मैं किसानसेतु सहायक AI हूँ। आप मुझसे बोलकर (🎤), लिखकर (⌨️) या फोटो (📷) भेजकर फसल बेचना, खरीदना, Smart Pool बनाना, या पेमेंट चेक करना सब कुछ ऑटोमैटिक करवा सकते हैं!",
};

export function SahayakAiAssistant() {
  const pathname = usePathname();
  const router = useRouter();
  const { language, speechLocale } = useAppLanguage();

  const [open, setOpen] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [messages, setMessages] = useState<ChatMessageEntry[]>([DEFAULT_WELCOME]);
  const [suggestions, setSuggestions] = useState<string[]>([
    "मुझे फसल बेचना है",
    "500 kg आलू 10 Dec तक ₹22/kg में बेचना है",
    "100 kg आलू का Smart Pool बनाओ",
    "आलू का मंडी भाव और मेरे ऑफ़र बताओ",
  ]);
  const [draft, setDraft] = useState<CopilotDraftState | null>(null);
  const [input, setInput] = useState("");
  const [attachedPhotos, setAttachedPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    void fetch(`${API_BASE_URL}/health`, { method: "GET" }).catch(() => {});
  }, []);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  const speakText = (txt: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(txt);
      u.lang = speechLocale;
      const voices = synth.getVoices();
      const matched =
        voices.find((v) => v.lang.toLowerCase() === speechLocale.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(speechLocale.split("-")[0]));
      if (matched) u.voice = matched;
      synth.speak(u);
    } catch {
      // Ignore synthesis errors in unsupported headless environments
    }
  };

  const handleSendMessage = async (
    overrideText?: string,
    overridePhotos?: string[]
  ) => {
    const msgText = (overrideText ?? input).trim();
    const photosToSend = overridePhotos ?? attachedPhotos;
    if (!msgText && photosToSend.length === 0) return;
    if (sending) return;

    const userMsg: ChatMessageEntry = {
      id: `u_${Date.now()}`,
      role: "user",
      text: msgText || "Uploaded crop photo 📷",
      photos: photosToSend.length > 0 ? [...photosToSend] : undefined,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setInput("");
    setAttachedPhotos([]);
    setSending(true);

    try {
      const res = await sendAiCopilotMessage({
        message: msgText,
        language,
        current_path: pathname || "/",
        attached_photos: photosToSend,
        draft,
      });

      setDraft(res.draft);
      if (res.suggestions && res.suggestions.length > 0) {
        setSuggestions(res.suggestions);
      }

      const botMsg: ChatMessageEntry = {
        id: `a_${Date.now()}`,
        role: "assistant",
        text: res.reply_text,
        cards: res.cards,
        priceWarning: res.price_warning,
        actionTaken: res.action_taken,
      };
      setMessages((prev) => [...prev, botMsg]);

      if (autoSpeak && res.spoken_text) {
        speakText(res.spoken_text);
      }

      if (
        res.navigate_to &&
        (res.detected_intent === "navigate" ||
          res.action_taken === "listing_created" ||
          res.action_taken === "pool_created")
      ) {
        router.push(res.navigate_to);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: "assistant",
          text:
            err instanceof Error
              ? err.message
              : "Sorry, could not reach Sahayak AI right now. Please try again.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const res = await uploadCopilotPhoto(file);
      const nextPhotos = [...attachedPhotos, res.photo_url];
      setAttachedPhotos(nextPhotos);

      // If AI is actively awaiting photo for sell listing, auto-submit immediately!
      if (draft?.intent === "sell" && draft.awaiting_field === "photo") {
        await handleSendMessage("Photo attached, publish listing", nextPhotos);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `perr_${Date.now()}`,
          role: "assistant",
          text:
            err instanceof Error && err.message.toLowerCase().includes("auth")
              ? "फोटो अपलोड करने के लिए कृपया पहले लॉगिन (/auth) करें।"
              : err instanceof Error
              ? err.message
              : "Photo upload failed (only JPG/PNG/WEBP under 5 MB).",
          cards:
            err instanceof Error && err.message.toLowerCase().includes("auth")
              ? [
                  {
                    title: "Sign In / Register",
                    subtitle: "Sign in to upload photos & auto-publish listings",
                    href: "/auth",
                    badge: "Login",
                    action_type: "navigate",
                    payload: null,
                  },
                ]
              : undefined,
        },
      ]);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleVoiceToggle = () => {
    if (typeof window === "undefined") return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMessages((prev) => [
        ...prev,
        {
          id: `mic_${Date.now()}`,
          role: "assistant",
          text: "Voice mic is unavailable in this browser. Please type your request cleanly below!",
        },
      ]);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = speechLocale || "hi-IN";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput(transcript);
          void handleSendMessage(transcript);
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleReset = () => {
    setDraft(null);
    setAttachedPhotos([]);
    setMessages([DEFAULT_WELCOME]);
  };

  return (
    <>
      {/* Floating Assistant Drawer */}
      {open && (
        <div
          data-testid="sahayak-ai-drawer"
          className="fixed bottom-36 right-4 z-50 flex max-h-[72vh] w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-3xl border-2 border-orange-500/80 bg-[#f6f9f4] shadow-[0_16px_50px_rgba(0,0,0,0.35)] md:bottom-24 md:right-6"
        >
          {/* Drawer Header (Matches KisanSetu Dark Green + Orange Accent) */}
          <div className="flex items-center justify-between gap-2 border-b-2 border-orange-500/70 bg-gradient-to-r from-kisan-900 via-kisan-800 to-slate-900 px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-orange-500 bg-[#0d0e12] shadow-[0_0_12px_rgba(249,115,22,0.5)]">
                <RobotHeadSvg />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold tracking-tight">
                    KisanSetu Sahayak
                  </span>
                  <span className="rounded-full bg-orange-500 px-1.5 py-0.5 text-[9px] font-black uppercase text-white">
                    AI
                  </span>
                </div>
                <p className="text-[11px] text-kisan-100">
                  Voice • Text • Photo Copilot ({pathname || "/"})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAutoSpeak((v) => !v)}
                title={autoSpeak ? "Mute auto-voice replies" : "Read all AI replies aloud"}
                className={`rounded-xl p-2 text-xs transition ${
                  autoSpeak
                    ? "bg-orange-500 text-white"
                    : "bg-white/10 text-kisan-100 hover:bg-white/20"
                }`}
              >
                {autoSpeak ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleReset}
                title="Reset conversation"
                className="rounded-xl bg-white/10 p-2 text-kisan-100 hover:bg-white/20"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close Assistant"
                className="rounded-xl bg-white/10 p-2 text-kisan-100 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Active Multi-Turn Draft Pill */}
          {draft?.intent && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-200 bg-orange-50 px-3 py-1.5 text-[11px] font-bold text-orange-950">
              <span className="flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-orange-600" />
                Active Task ({draft.intent.toUpperCase()}):{" "}
                {draft.crop_name || "?"} •{" "}
                {draft.quantity ? `${draft.quantity} ${draft.unit}` : "? qty"} •{" "}
                {draft.price ? `₹${draft.price}/${draft.price_unit}` : "? price"}
                {draft.harvest_date ? ` • By ${draft.harvest_date}` : ""}
              </span>
              <span>{draft.photos.length} 📷</span>
            </div>
          )}

          {/* Chat Message Stream */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                    m.role === "user"
                      ? "rounded-br-sm bg-kisan-700 font-medium text-white"
                      : "rounded-bl-sm border border-kisan-200 bg-white text-gray-800"
                  }`}
                >
                  {m.photos && m.photos.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {m.photos.map((url) => (
                        <img
                          key={url}
                          src={resolveMediaUrl(url)}
                          alt="Crop upload"
                          className="h-16 w-16 rounded-xl border border-white/40 object-cover"
                        />
                      ))}
                    </div>
                  )}

                  <p className="whitespace-pre-line">{m.text}</p>

                  {m.priceWarning && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-300 bg-amber-50 p-2 text-[11px] font-semibold text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>{m.priceWarning}</span>
                    </div>
                  )}

                  {m.cards && m.cards.length > 0 && (
                    <div className="mt-2.5 space-y-1.5">
                      {m.cards.map((card) => (
                        <Link
                          key={`${card.href}-${card.title}`}
                          href={card.href}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-kisan-200 bg-kisan-50/70 p-2.5 transition hover:border-orange-400 hover:bg-kisan-100/70"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {card.photo_url && (
                              <img
                                src={resolveMediaUrl(card.photo_url)}
                                alt={card.title}
                                className="h-11 w-11 shrink-0 rounded-lg border border-kisan-200 object-cover bg-white"
                              />
                            )}
                            <div className="min-w-0">
                              {card.badge && (
                                <span className="inline-block rounded-md bg-orange-500 px-1.5 py-0.5 text-[9px] font-black uppercase text-white">
                                  {card.badge}
                                </span>
                              )}
                              <p className="mt-0.5 truncate text-xs font-extrabold text-kisan-900">
                                {card.title}
                              </p>
                              <p className="truncate text-[11px] text-gray-600">{card.subtitle}</p>
                            </div>
                          </div>
                          <ArrowUpRight className="h-4 w-4 shrink-0 text-kisan-800" />
                        </Link>
                      ))}
                    </div>
                  )}

                  {m.role === "assistant" && (
                    <button
                      type="button"
                      onClick={() => speakText(m.text)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-kisan-700 hover:text-orange-600"
                    >
                      <Volume2 className="h-3 w-3" /> सुनें / Listen
                    </button>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex items-center gap-2 text-xs font-bold text-kisan-700">
                <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
                Sahayak AI is working...
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Contextual Quick Suggestions */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-kisan-100 bg-white px-3 py-2">
            {suggestions.map((sug) => (
              <button
                key={sug}
                type="button"
                disabled={sending}
                onClick={() => handleSendMessage(sug)}
                className="shrink-0 rounded-full border border-kisan-200 bg-kisan-50 px-2.5 py-1 text-[11px] font-bold text-kisan-800 transition hover:border-orange-400 hover:bg-orange-50"
              >
                {sug}
              </button>
            ))}
          </div>

          {/* Pending Photo Previews */}
          {attachedPhotos.length > 0 && (
            <div className="flex items-center gap-2 border-t border-kisan-100 bg-kisan-50 px-3 py-1.5">
              {attachedPhotos.map((url) => (
                <div key={url} className="relative">
                  <img
                    src={resolveMediaUrl(url)}
                    alt="Attached"
                    className="h-11 w-11 rounded-lg border border-kisan-300 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setAttachedPhotos((prev) => prev.filter((u) => u !== url))
                    }
                    className="absolute -right-1 -top-1 rounded-full bg-red-600 p-0.5 text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
              <span className="text-[11px] font-bold text-kisan-800">
                Crop photo ready to send!
              </span>
            </div>
          )}

          {/* Input Bar: Photo + Mic + Text + Send */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendMessage();
            }}
            className="flex items-center gap-1.5 border-t border-kisan-200 bg-white p-2.5"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingPhoto}
              title="Send crop photo"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-kisan-200 bg-kisan-50 text-kisan-800 hover:border-orange-400 hover:bg-orange-50"
            >
              {uploadingPhoto ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={handleVoiceToggle}
              title={listening ? "Stop voice input" : "Speak in your language"}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                listening
                  ? "animate-pulse border-red-500 bg-red-600 text-white"
                  : "border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="बोलें या लिखें (जैसे 500kg आलू ₹22/kg)..."
              className="min-w-0 flex-1 rounded-xl border border-gray-300 px-3 py-2 text-xs font-medium focus:border-orange-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={sending}
              aria-label="Send message to AI assistant"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-kisan-700 text-white shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* Fixed Bottom-Right Glowing Dark Black & Orange 3D Robot AI FAB */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-testid="sahayak-ai-fab"
        aria-label="Open KisanSetu Sahayak AI Assistant"
        className="group fixed bottom-20 right-4 z-50 flex h-16 w-16 items-center justify-center rounded-full border-[3.5px] border-orange-500 bg-[#0b0c10] shadow-[0_0_24px_rgba(249,115,22,0.65)] transition-all duration-300 hover:scale-110 hover:border-orange-400 hover:shadow-[0_0_36px_rgba(249,115,22,0.95)] active:scale-95 md:bottom-6 md:right-6"
      >
        {/* Subtle outer glowing ring */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1.5 rounded-full bg-orange-500/20 blur-md transition-opacity duration-300 group-hover:bg-orange-500/35"
        />

        {/* 3D Dark Metallic Robot Head with Glowing Orange Eyes & Antenna */}
        <span className="relative z-10 flex items-center justify-center">
          <RobotHeadSvg />
        </span>

        {/* Small overlapping pill-shaped "AI" badge on top-right edge */}
        <span className="absolute -right-1.5 -top-1.5 z-20 rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-black leading-none tracking-wider text-white shadow-[0_2px_8px_rgba(249,115,22,0.85)] ring-2 ring-[#0b0c10]">
          AI
        </span>
      </button>
    </>
  );
}
