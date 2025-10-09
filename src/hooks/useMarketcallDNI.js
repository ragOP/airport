// src/hooks/useMarketcallDNI.js
import { useEffect } from "react";

const digitsOnly = (p) => (p || "").replace(/\D/g, "");

function formatUS(phoneDigits) {
  const d = (phoneDigits || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) return `(${d.slice(1,4)}) ${d.slice(4,7)}-${d.slice(7,11)}`;
  if (d.length === 10) return `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6,10)}`;
  return phoneDigits;
}

function qp(name, def = "") {
  if (typeof window === "undefined") return def;
  const v = new URLSearchParams(window.location.search).get(name);
  return v ?? def;
}

function extractDigitsFromElement(el) {
  if (!el) return "";
  // 1) from href=tel:xxxxx
  const href = el.getAttribute?.("href") || "";
  if (href.startsWith("tel:")) return href.replace(/^tel:/, "").replace(/\D/g, "");

  // 2) look for an inner a[href^="tel:"] child
  const innerA = el.querySelector?.('a[href^="tel:"]');
  if (innerA) return (innerA.getAttribute("href") || "").replace(/^tel:/, "").replace(/\D/g, "");

  // 3) fallback from visible text (common if vendor sets innerText only)
  const node = el.querySelector?.("[data-phone-text], .dni-number") || el;
  const text = node.textContent || "";
  const justDigits = text.replace(/\D/g, "");
  if (justDigits.length >= 10) return justDigits;

  return "";
}

function setVisibleLabel(el, digits) {
  if (!el) return;
  const display = formatUS(digits);
  const numberNode = el.querySelector?.("[data-phone-text]") || el.querySelector?.(".dni-number");
  if (numberNode) numberNode.textContent = display || digits;
  else if (!el.querySelector?.("*")) el.textContent = display || digits;
}

async function waitForScriptReady(maxMs = 6000) {
  const start = Date.now();
  // wait until window.mcc is a function
  while (Date.now() - start < maxMs) {
    if (typeof window !== "undefined" && typeof window.mcc === "function") return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function requestDNI({ site, campaign, selectorList, mask, subid, subid1, subid2, subid3, serviceBaseUrl }) {
  let attempts = 0;
  const maxAttempts = 5;
  while (attempts < maxAttempts) {
    attempts++;
    try {
      if (typeof window.mcc !== "function") {
        // inject once
        (function (w, d, s, o, f, js, fjs) {
          w[o] = w[o] || function () { (w[o].q = w[o].q || []).push(arguments); };
          js = d.createElement(s); fjs = d.getElementsByTagName(s)[0];
          js.id = o; js.src = 'https://marketcall.com/js/mc-calltracking.js'; js.async = 1;
          fjs.parentNode.insertBefore(js, fjs);
        })(window, document, 'script', 'mcc');
      }

      const ok = await waitForScriptReady(6000);
      if (!ok) throw new Error("mcc not ready");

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

      console.log("[useMarketcallDNI] mcc request dispatched", { site, campaign, selectorList });
      return true;
    } catch (e) {
      console.warn(`[useMarketcallDNI] Retry ${attempts}/${maxAttempts} ->`, e?.message || e);
      await new Promise((r) => setTimeout(r, 500 * attempts)); // backoff
    }
  }
  return false;
}

/**
 * Robust Marketcall DNI hook
 * - No envs; uses URL first, then props (static)
 * - Broad selectors: we pass both the anchor and its inner span to Marketcall
 * - Mirrors *any* DOM change (href, child text, replacement) back to your visible label
 * - Retries if the script isn't ready
 */
export function useMarketcallDNI({
  selector,                 // main selector for your clickable element (e.g., '#ctaTel')
  fallbackPhone = "+18333668513",
  siteId,                   // e.g., "1723"
  campaignId,               // e.g., "325675"
  mask = "(xxx) xxx-xxxx",
  serviceBaseUrl = "//www.marketcall.com",
} = {}) {
  useEffect(() => {
    if (typeof window === "undefined" || !selector) return;

    // Resolve IDs
    const site = qp("mksite") || siteId || "";
    const campaign = qp("mkcampaign") || campaignId || "";

    // Tracking metas
    const subid  = qp("subid", "");
    const subid1 = qp("subid1", qp("homeowner", ""));
    const subid2 = qp("subid2", qp("insured", ""));
    const subid3 = qp("subid3", qp("insurance_carrier", ""));

    // Seed the element with fallback tel + label immediately
    const root = document.querySelector(selector);
    if (root) {
      const phoneParam = qp("phone", fallbackPhone) || fallbackPhone;
      const digits = digitsOnly(phoneParam);
      const href = digits.length === 11 && digits.startsWith("1") ? `tel:+${digits}` : `tel:${digits}`;
      root.setAttribute("href", href);
      setVisibleLabel(root, digits);
    }

    // Ensure ?phone= is set (optional, keeps URL populated)
    (() => {
      const url = new URL(window.location.href);
      const sp = new URLSearchParams(url.search);
      if (!sp.get("phone")) {
        sp.set("phone", fallbackPhone);
        url.search = `?${sp.toString()}`;
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      }
    })();

    // Observe *any* DOM change under the root (href OR children)
    let observer;
    if (root) {
      observer = new MutationObserver(() => {
        const swappedDigits = extractDigitsFromElement(root);
        if (swappedDigits) {
          setVisibleLabel(root, swappedDigits);
          // also normalize href to the swapped number if provider only changed text
          const wantHref = swappedDigits.startsWith("1") && swappedDigits.length === 11
            ? `tel:+${swappedDigits}` : `tel:${swappedDigits}`;
          if (root.getAttribute("href") !== wantHref) {
            root.setAttribute("href", wantHref);
          }
          // Debug:
          console.log("[useMarketcallDNI] mirrored swap ->", formatUS(swappedDigits));
        }
      });
      observer.observe(root, {
        attributes: true,
        attributeFilter: ["href"],
        childList: true,
        characterData: true,
        subtree: true,
      });
    }

    // If site/campaign missing, stop after painting fallback
    if (!site || !campaign) {
      console.warn("[useMarketcallDNI] Missing site/campaign. Fallback only.");
      return () => observer && observer.disconnect();
    }

    // Broaden the selector list: root + common inner target
    const selectorList = [selector, `${selector} .dni-number`, `${selector} [data-phone-text]`];

    // Kick off Marketcall (with retries)
    requestDNI({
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

    // Safety net polling for a few seconds (covers vendors that mutate after a delay)
    let ticks = 0;
    const poll = setInterval(() => {
      ticks++;
      if (!root) return;
      const swapped = extractDigitsFromElement(root);
      if (swapped) setVisibleLabel(root, swapped);
      if (ticks > 40) clearInterval(poll); // ~20s max
    }, 500);

    return () => {
      observer && observer.disconnect();
      clearInterval(poll);
    };
  }, [selector, fallbackPhone, siteId, campaignId, mask, serviceBaseUrl]);
}
