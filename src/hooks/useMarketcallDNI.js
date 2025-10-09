// src/hooks/useMarketcallDNI.js
import { useEffect, useRef } from "react";

const log = (msg, obj) => {
  try {
    window.__dniLogs = window.__dniLogs || [];
    window.__dniLogs.push(
      typeof obj === "undefined" ? `[DNI] ${msg}` : `[DNI] ${msg} :: ${JSON.stringify(obj)}`
    );
    if (typeof obj === "undefined") console.log("[DNI]", msg);
    else console.log("[DNI]", msg, obj);
  } catch {}
};

const digitsOnly = (p) => (p || "").replace(/\D/g, "");
const qp = (name, def = "") => {
  if (typeof window === "undefined") return def;
  const v = new URLSearchParams(window.location.search).get(name);
  return v ?? def;
};

function formatUS(d) {
  const s = (d || "").replace(/\D/g, "");
  if (s.length === 11 && s.startsWith("1")) return `(${s.slice(1,4)}) ${s.slice(4,7)}-${s.slice(7,11)}`;
  if (s.length === 10) return `(${s.slice(0,3)}) ${s.slice(3,6)}-${s.slice(6,10)}`;
  return d;
}

function setVisibleLabel(root, digits) {
  if (!root) return;
  const display = formatUS(digits);
  const node =
    root.querySelector?.("[data-phone-text]") ||
    root.querySelector?.(".dni-number") ||
    root;
  if (node && node.textContent !== display) node.textContent = display;
}

function setHref(root, digits) {
  if (!root) return;
  const href = digits.length === 11 && digits.startsWith("1") ? `tel:+${digits}` : `tel:${digits}`;
  if (root.getAttribute("href") !== href) root.setAttribute("href", href);
}

function extractDigitsFromElement(root) {
  if (!root) return "";
  const href = root.getAttribute?.("href") || "";
  if (href.startsWith("tel:")) return href.replace(/^tel:/, "").replace(/\D/g, "");
  const innerA = root.querySelector?.('a[href^="tel:"]');
  if (innerA) return (innerA.getAttribute("href") || "").replace(/^tel:/, "").replace(/\D/g, "");
  const node = root.querySelector?.("[data-phone-text], .dni-number") || root;
  const textDigits = (node.textContent || "").replace(/\D/g, "");
  if (textDigits.length >= 10) return textDigits;
  return "";
}

async function loadMarketcallScript() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.__mcc_loaded === true && typeof window.mcc === "function") {
    log("script already loaded");
    return Promise.resolve(true);
  }
  if (window.__mcc_loadingPromise) return window.__mcc_loadingPromise;

  window.__mcc_loadingPromise = new Promise((resolve) => {
    (function (w, d, s, o, fjs, js) {
      w[o] = w[o] || function () { (w[o].q = w[o].q || []).push(arguments); };
      js = d.createElement(s);
      fjs = d.getElementsByTagName(s)[0];
      js.id = "mc-calltracking-js";
      js.src = "https://marketcall.com/js/mc-calltracking.js";
      js.async = 1;
      js.onload = function () {
        window.__mcc_loaded = true;
        log("script onload");
        resolve(true);
      };
      js.onerror = function () {
        log("script load FAILED");
        resolve(false);
      };
      fjs.parentNode.insertBefore(js, fjs);
    })(window, document, "script", "mcc");
  });
  return window.__mcc_loadingPromise;
}

export function useMarketcallDNI({
  selector,
  fallbackPhone = "+18333668513",
  siteId,
  campaignId,
  mask = "(xxx) xxx-xxxx",
  serviceBaseUrl = "https://www.marketcall.com",
} = {}) {
  const mountedRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || !selector) return;
    if (mountedRef.current) return;
    mountedRef.current = true;

    log("hook start", { selector });
    window.__dniLogs = window.__dniLogs || [];

    const site = qp("mksite") || siteId || "";
    const campaign = qp("mkcampaign") || campaignId || "";

    const subid = qp("subid", "");
    const subid1 = qp("subid1", qp("homeowner", ""));
    const subid2 = qp("subid2", qp("insured", ""));
    const subid3 = qp("subid3", qp("insurance_carrier", ""));

    const root = document.querySelector(selector);
    if (!root) {
      log("ERROR: selector not found", { selector });
      return;
    }
    log("selector found");

    // Paint fallback
    const phoneParam = qp("phone", fallbackPhone) || fallbackPhone;
    const digits = digitsOnly(phoneParam);
    setHref(root, digits);
    setVisibleLabel(root, digits);
    log("painted fallback", { digits });

    // Seed phone param
    try {
      const url = new URL(window.location.href);
      const sp = new URLSearchParams(url.search);
      if (!sp.get("phone")) {
        sp.set("phone", fallbackPhone);
        url.search = `?${sp.toString()}`;
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
        log("seeded ?phone=", { phone: fallbackPhone });
      }
    } catch {}

    // --- Safe observer ---
    let lastSeen = "";
    const observer = new MutationObserver(() => {
      const swapped = extractDigitsFromElement(root);
      if (!swapped || swapped === lastSeen) return; // ✅ prevent infinite loop
      lastSeen = swapped;

      setVisibleLabel(root, swapped);
      setHref(root, swapped);
      log("mirrored swap", { number: formatUS(swapped) });

      try {
        const url = new URL(window.location.href);
        const sp = new URLSearchParams(url.search);
        if (sp.get("phone") !== swapped) {
          sp.set("phone", swapped);
          url.search = `?${sp.toString()}`;
          window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
          log("persisted swapped into ?phone=", { phone: swapped });
        }
      } catch {}
    });

    observer.observe(root, {
      attributes: true,
      attributeFilter: ["href"],
      childList: true,
      characterData: true,
      subtree: true,
    });

    // --- Load and request ---
    (async () => {
      const loaded = await loadMarketcallScript();
      if (!loaded || typeof window.mcc !== "function") {
        log("mcc NOT ready");
        return;
      }

      // Marketcall auto-inits itself — no manual init call!
      window.mcc("requestTrackingNumber", {
        site,
        campaign,
        selector: [
          { type: "dom", value: selector },
          { type: "dom", value: `${selector} .dni-number` },
          { type: "dom", value: `${selector} [data-phone-text]` },
        ],
        mask,
        subid,
        subid1,
        subid2,
        subid3,
      });
      log("requestTrackingNumber dispatched", {
        site,
        campaign,
        subid,
        subid1,
        subid2,
        subid3,
      });
    })();

    return () => observer.disconnect();
  }, [selector, fallbackPhone, siteId, campaignId, mask, serviceBaseUrl]);
}
