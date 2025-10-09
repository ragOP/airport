// src/hooks/useMarketcallDNI.js
import { useEffect, useRef } from "react";

const log = (msg, obj) => {
  try {
    window.__dniLogs = window.__dniLogs || [];
    window.__dniLogs.push(
      typeof obj === "undefined" ? `[DNI] ${msg}` : `[DNI] ${msg} :: ${JSON.stringify(obj)}`
    );
    // also echo to console for devtools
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
  const href = root.getAttribute?.("href") || "";
  if (href.startsWith("tel:")) return href.replace(/^tel:/, "").replace(/\D/g, "");
  const innerA = root.querySelector?.('a[href^="tel:"]');
  if (innerA) return (innerA.getAttribute("href") || "").replace(/^tel:/, "").replace(/\D/g, "");
  const node = root.querySelector?.("[data-phone-text], .dni-number") || root;
  const textDigits = (node.textContent || "").replace(/\D/g, "");
  if (textDigits.length >= 10) return textDigits;
  return "";
}

function loadMarketcallScript() {
  if (typeof window === "undefined") return Promise.resolve(false);

  if (window.__mcc_loaded === true && typeof window.mcc === "function") {
    log("script already loaded");
    return Promise.resolve(true);
  }
  if (window.__mcc_loadingPromise) {
    log("script load in flight");
    return window.__mcc_loadingPromise;
  }

  window.__mcc_loadingPromise = new Promise((resolve) => {
    if (typeof window.mcc !== "function") {
      log("injecting vendor script");
      (function (w, d, s, o, fjs, js) {
        w[o] = w[o] || function () { (w[o].q = w[o].q || []).push(arguments); };
        js = d.createElement(s); fjs = d.getElementsByTagName(s)[0];
        js.id = "mc-calltracking-js";
        js.src = "https://marketcall.com/js/mc-calltracking.js";
        js.async = 1;
        js.onload = function () {
          window.__mcc_loaded = true;
          log("script onload");
          resolve(true);
        };
        js.onerror = function () {
          log("script load FAILED (blocked/adblock/CSP?)");
          resolve(false);
        };
        fjs.parentNode.insertBefore(js, fjs);
      })(window, document, "script", "mcc");
    } else {
      // already a function — assume usable next tick
      setTimeout(() => {
        window.__mcc_loaded = true;
        log("script function present (queue or loaded)");
        resolve(true);
      }, 0);
    }
  });

  return window.__mcc_loadingPromise;
}

const keyForFlight = (site, campaign, selectorList) =>
  `${site}::${campaign}::${selectorList.join("|")}`;
const usedFlights = new Set();

async function safeRequestDNI({ site, campaign, selectorList, mask, subid, subid1, subid2, subid3, serviceBaseUrl }) {
  const key = keyForFlight(site, campaign, selectorList);
  if (usedFlights.has(key)) {
    log("skip duplicate request", { key });
    return true;
  }

  const loaded = await loadMarketcallScript();
  if (!loaded || typeof window.mcc !== "function") {
    log("mcc NOT ready after load attempt");
    return false;
  }

  try {
    // window.mcc("init", { site, serviceBaseUrl });
    // log("mcc init", { site, serviceBaseUrl });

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
    log("requestTrackingNumber dispatched", { campaign, selectorList, subid, subid1, subid2, subid3 });
    return true;
  } catch (e) {
    log("requestTrackingNumber ERROR", { error: e?.message || String(e) });
    return false;
  }
}

export function useMarketcallDNI({
  selector,                        // '#ctaTel'
  fallbackPhone = "+18333668513",
  siteId,                          // "1723"
  campaignId,                      // "325675"
  mask = "(xxx) xxx-xxxx",
  serviceBaseUrl = "https://www.marketcall.com",
} = {}) {
  const mountedRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || !selector) return;
    if (mountedRef.current) return;
    mountedRef.current = true;

    window.__dniLogs = window.__dniLogs || [];
    log("hook start", { selector });

    const site = qp("mksite") || siteId || "";
    const campaign = qp("mkcampaign") || campaignId || "";
    log("ids resolved", { site, campaign });

    const subid  = qp("subid", "");
    const subid1 = qp("subid1", qp("homeowner", ""));
    const subid2 = qp("subid2", qp("insured", ""));
    const subid3 = qp("subid3", qp("insurance_carrier", ""));

    const root = document.querySelector(selector);
    if (!root) {
      log("ERROR: selector not found in DOM", { selector });
      return;
    }
    log("selector found");

    // Paint fallback immediately
    const phoneParam = qp("phone", fallbackPhone) || fallbackPhone;
    const digits = digitsOnly(phoneParam);
    setHref(root, digits);
    setVisibleLabel(root, digits);
    log("painted fallback", { digits });

    // Ensure ?phone= populated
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

    // Mirror any vendor swap into label + href + ?phone=
    let observer;
  observer = new MutationObserver((mutations) => {
  const swappedDigits = extractDigitsFromElement(root);
  if (!swappedDigits) return;

  // ✅ Only act if number actually changed
  const currentHref = root.getAttribute("href") || "";
  const formatted = formatUS(swappedDigits);
  if (currentHref.includes(swappedDigits)) return; // prevent infinite loop

  setVisibleLabel(root, swappedDigits);
  setHref(root, swappedDigits);
  log("mirrored swap", { number: formatted });

  try {
    const url = new URL(window.location.href);
    const sp = new URLSearchParams(url.search);
    if (sp.get("phone") !== swappedDigits) {
      sp.set("phone", swappedDigits);
      url.search = `?${sp.toString()}`;
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      log("persisted swapped into ?phone=", { phone: swappedDigits });
    }
  } catch {}
});


      try {
        const url = new URL(window.location.href);
        const sp = new URLSearchParams(url.search);
        sp.set("phone", swappedDigits);
        url.search = `?${sp.toString()}`;
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
        log("persisted swapped into ?phone=", { phone: swappedDigits });
      } catch {}
    });
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["href"],
      childList: true,
      characterData: true,
      subtree: true,
    });

    // If site/campaign missing → fallback only
    if (!site || !campaign) {
      log("STOP: missing site/campaign; using fallback only");
      return () => observer && observer.disconnect();
    }

    const selectorList = [selector, `${selector} .dni-number`, `${selector} [data-phone-text]`];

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

    // Safety poll (~20s)
    let ticks = 0;
    const poll = setInterval(() => {
      ticks++;
      const swapped = extractDigitsFromElement(root);
      if (swapped) {
        setVisibleLabel(root, swapped);
        setHref(root, swapped);
      }
      if (ticks > 40) clearInterval(poll);
    }, 500);

    return () => {
      observer && observer.disconnect();
      clearInterval(poll);
    };
  }, [selector, fallbackPhone, siteId, campaignId, mask, serviceBaseUrl]);
}
