"use client";

import React, { useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { useAppLanguage, useT } from "@/i18n/LanguageContext";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceMicButtonProps {
  onTranscript: (text: string) => void;
  label?: string;
  className?: string;
  size?: "sm" | "md";
}

export function VoiceMicButton({
  onTranscript,
  label,
  className = "",
  size = "md",
}: VoiceMicButtonProps) {
  const { speechLocale } = useAppLanguage();
  const { t } = useT();
  const [listening, setListening] = useState(false);
  const [fallbackMsg, setFallbackMsg] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const handleToggle = () => {
    setFallbackMsg(null);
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
      setFallbackMsg(t("micUnsupported"));
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = speechLocale;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          onTranscript(transcript);
        }
      };
      recognition.onerror = () => {
        setListening(false);
        setFallbackMsg(t("micUnsupported"));
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setFallbackMsg(t("micUnsupported"));
    }
  };

  return (
    <div className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={handleToggle}
        data-testid="voice-mic-button"
        title={listening ? t("micListening") : label || t("micTapToSpeak")}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition active:scale-95 ${
          size === "sm" ? "min-h-10 px-3 text-xs" : "min-h-12 px-4 text-sm"
        } ${
          listening
            ? "animate-pulse bg-red-600 text-white shadow-md"
            : "bg-kisan-100 text-kisan-800 hover:bg-kisan-200 border border-kisan-300"
        } ${className}`}
      >
        {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        <span>{listening ? t("micListening") : label || `🎤 ${t("micTapToSpeak")}`}</span>
      </button>
      {fallbackMsg && (
        <span className="mt-1 text-xs text-amber-700" role="status">
          {fallbackMsg}
        </span>
      )}
    </div>
  );
}

