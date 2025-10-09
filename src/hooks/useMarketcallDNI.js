// src/hooks/useMarketcallDNI.js
import { useEffect, useRef } from "react";

/**
 * Robust Marketcall DNI hook (drop-in)
 * - URL-first for site/campaign/trackers; falls back to props.
 * - Paints a safe fallback tel: + visible label instantly (never blank CTA).
 * - Loads vendor script with TRUE onload gating (no “stub == ready” bug).
 * - Single-flight per (site,campaign,selectorList) to avoid StrictMode duplicates.
 * - Mirrors any vendor swap (href/text/replacement) back into href + visible label.
 * - Optionally seeds ?phone= if it was empty.
 */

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
  const node = root.querySelector?.("[data-phone-text]") || root.querySelector?.(".dni-number");
  if (node) node.textContent = display || digits;
  else if (!root.querySelector?.("*")) root.textContent = display || digits;
}

function setHref(root, digits) {
  if (!root) return;
  const href = digits.length === 11 && digits.startsWith("1") ? `tel:+${digits}` : `tel:${digits}`;
  if (root.getAttribute("href") !== href) root.setAttribute("href", href);
}

function extractDigitsFromElement(root) {
  if (!root) return "";
  // 1) from this element's href
  const href = root.getAttribute?.("href") || "";
  if (href.startsWith("tel:")) return href.replace(/^tel:/, "").replace(/\D/g, "");
  // 2) nested <a href="tel:...">
  const innerA = root.querySelector?.('a[href^="tel:"]');
  if (innerA) return (innerA.getAttribute("href") || "").replace(/^tel:/, "").replace(/\D/g, "");
  // 3) visible text
  const node = root.querySelector?.("[data-phone-text], .dni-number") || root;
  const textDigits = (node.textContent || "").replace(/\D/g, "");
  if (textDigits.length >= 10) return textDigits;
  return "";
}

/** Load vendor script with a real onload signal (not the queue stub). */
function loadMarketcallScript() {
  if (typeof window === "undefined") return Promise.resolve(false);

  // Fully loaded?
  if (window.__mcc_loaded === true && typeof window.mcc === "function") {
    return Promise.resolve(true);
  }
  // Loading already?
  if (window.__mcc_loadingPromise) return window.__mcc_loadingPromise;

  window.__mcc_loadingPromise = new Promise((resolve) => {
    // Ensure queue stub exists; this alone is NOT "loaded".
    if (typeof window.mcc !== "function") {
      (function (w, d, s, o, fjs, js) {
        w[o] = w[o] || function () { (w[o].q = w[o].q || []).push(arguments); };
        js = d.createElement(s); fjs = d.getElementsByTagName(s)[0];
        js.id = "mc-calltracking-js";
        js.src = "https://marketcall.com/js/mc-calltracking.js";
        js.async = 1;
        js.onload = function () {
          window.__mcc_loaded = true;
          resolve(true);
        };
        js.onerror = function () {
          console.warn("[useMarketcallDNI] Marketcall script failed to load.");
          resolve(false);
        };
        fjs.parentNode.insertBefore(js, fjs);
      })(window, document, "script", "mcc");
    } else {
      // mcc is already a function; assume usable next tick
      setTimeout(() => {
        window.__mcc_loaded = true;
        resolve(true);
      }, 0);
    }
  });

  return window.__mcc_loadingPromise;
}

/** De-dupe requests per (site,campaign,selectorList). */
const keyForFlight = (site, campaign, selectorList) =>
  `${site}::${campaign}::${selectorList.join("|")}`;
const usedFlights = new Set();

async function safeRequestDNI({ site, campaign, selectorList, mask, subid, subid1, subid2, subid3, serviceBaseUrl }) {
  const key = keyForFlight(site, campaign, selectorList);
  if (usedFlights.has(key)) {
    console.log("[useMarketcallDNI] Skip duplicate DNI request:", key);
    return true;
  }

  const loaded = await loadMarketcallScript();
  if (!loaded || typeof window.mcc !== "function") {
    console.warn("[useMarketcallDNI] mcc not ready; using fallback number only.");
    return false;
  }

  try {
    window.mcc("init", { site, serviceBaseUrl });
    window.mcc("requestTrackingNumber", {
      campaign,
      selector: selectorList.map((sel) => ({ type: "dom", value: sel })),
      mask,
      subid,
      subid1,
      subid2,
      subid3,
    });
    usedFlights.add(key);
    console.log("[useMarketcallDNI] Dispatched request:", { site, campaign, selectorList });
    return true;
  } catch (e) {
    console.warn("[useMarketcallDNI] requestTrackingNumber error:", e?.message || e);
    return false;
  }
}

export function useMarketcallDNI({
  selector,                        // e.g. '#ctaTel'
  fallbackPhone = "+18333668513",  // STATIC fallback
  siteId,                          // "1723" (prop fallback)
  campaignId,                      // "325675" (prop fallback)
  mask = "(xxx) xxx-xxxx",
  serviceBaseUrl = "https://www.marketcall.com",
} = {}) {
  const mountedRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || !selector) return;
    if (mountedRef.current) return; // guard StrictMode double-mount
    mountedRef.current = true;

    // Resolve IDs: URL takes precedence, then props.
    const site = qp("mksite") || siteId || "";
    const campaign = qp("mkcampaign") || campaignId || "";

    // Tracking metas (URL first)
    const subid  = qp("subid", "");
    const subid1 = qp("subid1", qp("homeowner", ""));
    const subid2 = qp("subid2", qp("insured", ""));
    const subid3 = qp("subid3", qp("insurance_carrier", ""));

    // Paint fallback immediately (so button is never blank)
    const root = document.querySelector(selector);
    if (root) {
      const phoneParam = qp("phone", fallbackPhone) || fallbackPhone;
      const digits = digitsOnly(phoneParam);
      setHref(root, digits);
      setVisibleLabel(root, digits);
    }

    // Keep ?phone= populated if it was empty (handy for debugging/analytics)
    try {
      const url = new URL(window.location.href);
      const sp = new URLSearchParams(url.search);
      if (!sp.get("phone")) {
        sp.set("phone", fallbackPhone);
        url.search = `?${sp.toString()}`;
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      }
    } catch (_) {}

    // Observe ANY DOM change on root (href change, text replace, node replace)
    let observer;
    if (root) {
      observer = new MutationObserver(() => {
        const swappedDigits = extractDigitsFromElement(root);
        if (!swappedDigits) return;
        setVisibleLabel(root, swappedDigits);
        setHref(root, swappedDigits);
        console.log("[useMarketcallDNI] mirrored swap ->", formatUS(swappedDigits));
        // (Optional) Persist swapped number into ?phone=
        try {
          const url = new URL(window.location.href);
          const sp = new URLSearchParams(url.search);
          sp.set("phone", swappedDigits);
          url.search = `?${sp.toString()}`;
          window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
        } catch (_) {}
      });
      observer.observe(root, {
        attributes: true,
        attributeFilter: ["href"],
        childList: true,
        characterData: true,
        subtree: true,
      });
    }

    // If site/campaign missing, fallback only (no vendor call).
    if (!site || !campaign) {
      console.warn("[useMarketcallDNI] Missing site/campaign. Using fallback only.");
      return () => observer && observer.disconnect();
    }

    // Broaden target coverage: root + common inner span nodes
    const selectorList = [selector, `${selector} .dni-number`, `${selector} [data-phone-text]`];

    // Fire vendor request safely (true onload + single-flight)
    safeRequestDNI({
      site,
      campaign,
      selectorList,
      mask,
      subid,
      subid1,
      subid2,
      subid3,
      serviceBaseUrl,
    });

    // Short safety polling (~20s) for providers that mutate late
    let ticks = 0;
    const poll = setInterval(() => {
      ticks++;
      if (root) {
        const swapped = extractDigitsFromElement(root);
        if (swapped) {
          setVisibleLabel(root, swapped);
          setHref(root, swapped);
        }
      }
      if (ticks > 40) clearInterval(poll); // 40 * 500ms ~= 20s
    }, 500);

    return () => {
      observer && observer.disconnect();
      clearInterval(poll);
    };
  }, [selector, fallbackPhone, siteId, campaignId, mask, serviceBaseUrl]);
}
