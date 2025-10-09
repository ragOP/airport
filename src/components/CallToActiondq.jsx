// src/components/CallToActiondq.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useMarketcallDNI } from "../hooks/useMarketcallDNI";

const DEFAULT_FALLBACK = "+18333668513";

// helpers
const qp = (k, d = "") =>
  typeof window === "undefined" ? d : new URLSearchParams(window.location.search).get(k) ?? d;
const digitsOnly = (p) => (p || "").replace(/\D/g, "");
const formatUS = (d) => {
  if (d.length === 11 && d.startsWith("1")) return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7, 11)}`;
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 10)}`;
  return d;
};

export default function CallToActiondq({
  finalMessage,
  siteId = "2174",
  campaignId = "325675",
  fallbackPhone = DEFAULT_FALLBACK,
}) {
  const [time, setTime] = useState(180);
  const [visibleNumber, setVisibleNumber] = useState(formatUS(digitsOnly(qp("phone", fallbackPhone))));
  const anchorId = "ctaTel";
  const spanRef = useRef(null);

  // === Call DNI hook (non-blocking) ===
  useMarketcallDNI({
    selector: `#${anchorId}, #${anchorId} .dni-number, #${anchorId} [data-phone-text]`,
    fallbackPhone,
    siteId,
    campaignId,
    mask: "(xxx) xxx-xxxx",
    serviceBaseUrl: "https://www.marketcall.com",
  });

  // === Guaranteed fallback visible immediately ===
  useEffect(() => {
    const el = spanRef.current;
    if (el) el.textContent = visibleNumber;
  }, [visibleNumber]);

  // === Slow network retry watcher ===
  useEffect(() => {
    if (!finalMessage) return;
    // Check every 2s if Marketcall injected number; retry up to 20s
    let tries = 0;
    const interval = setInterval(() => {
      tries++;
      const el = document.querySelector(`#${anchorId} [data-phone-text]`);
      const digits = el?.textContent?.replace(/\D/g, "");
      if (digits && digits.length >= 10 && digits !== digitsOnly(fallbackPhone)) {
        setVisibleNumber(formatUS(digits));
        clearInterval(interval);
      }
      if (tries > 10) clearInterval(interval); // stop after 20s
    }, 2000);
    return () => clearInterval(interval);
  }, [finalMessage, fallbackPhone]);

  // === Countdown ===
  useEffect(() => {
    if (!finalMessage) return;
    setTime(180);
    const t = setInterval(() => setTime((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [finalMessage]);

  const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const digits = digitsOnly(visibleNumber);
  const href = digits.startsWith("1") ? `tel:+${digits}` : `tel:${digits}`;

  return (
    <motion.div
      className="flex flex-col items-center pt-4"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8 }}
    >
      <motion.div
        className="bg-green-100 text-green-700 text-center p-3 rounded-md w-full max-w-md"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2, duration: 0.6 }}
      >
        <p className="font-semibold">
          Tap the button below to call now — a licensed agent will qualify you in minutes 👇
        </p>
      </motion.div>

      <motion.a
        id={anchorId}
        href={href}
        className="mt-4 bg-green-500 text-white text-lg font-bold py-3 px-6 rounded-md w-full max-w-md text-center transition hover:bg-green-600 relative"
        style={{ height: "120%", fontSize: "140%" }}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.96 }}
      >  
        CALL{" "}
        <span ref={spanRef} className="dni-number" data-phone-text>
         {visibleNumber}
        </span>
      </motion.a>

      <motion.p
        className="mt-4 text-gray-600 text-center text-sm w-full max-w-md"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4, duration: 0.8 }}
      >
        High call volume — your agent can hold your spot for only{" "}
        <span className="font-bold">3 minutes</span>.
      </motion.p>

      <motion.p
        className="mt-2 text-red-500 font-bold text-lg"
        animate={{ scale: [1, 1.15, 1] }}
        transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
      >
        {formatTime(time)}
      </motion.p>
    </motion.div>
  );
}
