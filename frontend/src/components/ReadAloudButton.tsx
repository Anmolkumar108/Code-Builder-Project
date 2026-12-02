"use client";

import React, { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useAppLanguage, useT } from "@/i18n/LanguageContext";

interface ReadAloudButtonProps {
  text: string;
  className?: string;
  compact?: boolean;
}

export function ReadAloudButton({
  text,
  className = "",
  compact = false,
}: ReadAloudButtonProps) {
  const { speechLocale } = useAppLanguage();
  const { t } = useT();
  const [speaking, setSpeaking] = useState(false);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setUnsupported(true);
      return;
    }

    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }

    try {
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = speechLocale;
      const voices = synth.getVoices();
      const matched =
        voices.find((v) => v.lang.toLowerCase() === speechLocale.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(speechLocale.split("-")[0]));
      if (matched) {
        utterance.voice = matched;
      }
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      setSpeaking(true);
      synth.speak(utterance);
    } catch {
      setSpeaking(false);
      setUnsupported(true);
    }
  };

  return (
    <div className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={handleSpeak}
        data-testid="read-aloud-button"
        title={speaking ? t("stopReading") : t("readAloud")}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-semibold transition active:scale-95 ${
          compact ? "min-h-10 px-2.5 text-xs" : "min-h-12 px-3.5 text-sm"
        } ${
          speaking
            ? "border-amber-600 bg-amber-500 text-white"
            : "border-harvest-500/40 bg-harvest-50 text-harvest-700 hover:bg-harvest-100"
        } ${className}`}
      >
        {speaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        <span>{speaking ? t("stopReading") : `🔊 ${t("readAloud")}`}</span>
      </button>
      {unsupported && (
        <span className="mt-1 text-xs text-amber-700">{t("ttsUnsupported")}</span>
      )}
    </div>
  );
}

