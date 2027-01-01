import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { memo, useEffect, useState } from "react";

import { OrderDateFilter } from "@/components/OrderDateFilter";
import { useSignOut } from "@/hooks/use-sign-out";
import { pendingCountQuery } from "@/lib/account";
import { createCloudSync, isSheinItem, type CloudSync, type SheinState } from "@/lib/cloud-sync";
import { isRecord, toNumber } from "@/lib/plain";
import {
  downloadBackup,
  downloadImagesZip,
  prepareFullBackup,
  deliverArchive,
  mergeImport,
  parseBackup,
  previewImport,
} from "@/lib/backup";
import { exportExcel } from "@/lib/excel-export";
import * as orderMoneyRules from "@/lib/order-money";
import { readImageArchive } from "@/lib/image-archive";

import markup from "../../lib/shein-markup.html?raw";

const TITLE = "مدير طلبات شي إن — Designed by ENG. Mohammed Alhakeemi 00967-783490183";
const DESCRIPTION = "إدارة طلبات شي إن، الصور، الشحنات والحسابات بسهولة";
// Where the app kept its data before accounts existed; moved into the account once, then removed.
const LEGACY_KEY = "shein_orders_lyan_v11";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

declare global {
  interface Window {
    initSheinApp?: (initial: SheinState) => void;
    sheinApplyRemote?: (remote: SheinState) => void;
    showToast?: (message: string) => void;
    sheinCloud?:
      | Pick<CloudSync, "save" | "idle" | "imageRefs" | "imagePath" | "resolveImageRefs">
      | undefined;
    sheinBackup?: {
      downloadBackup: typeof downloadBackup;
      downloadImagesZip: typeof downloadImagesZip;
      prepareFullBackup: typeof prepareFullBackup;
      deliverArchive: typeof deliverArchive;
      mergeImport: typeof mergeImport;
      parseBackup: typeof parseBackup;
      previewImport: typeof previewImport;
      readImageArchive: typeof readImageArchive;
    };
    sheinExcel?: { exportExcel: (state: SheinState) => Promise<string> };
    sheinMoney?: typeof orderMoneyRules;
    onOrderDateFilterChange?: () => void;
  }
}

// The app's plain scripts, loaded once and in order: they declare top-level names, so adding one twice throws.
const SCRIPTS = ["/shein-app.js", "/shein-orders.js", "/shein-forms.js"];
let scriptLoading: Promise<void> | undefined;

function addScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => {
      script.remove();
      reject(new Error("تعذر تحميل البرنامج"));
    });
    document.body.appendChild(script);
  });
}

async function loadScripts(done: number): Promise<void> {
  for (const src of SCRIPTS.slice(done)) {
    await addScript(src);
    loaded += 1;
  }
}

let loaded = 0;

function loadScript(): Promise<void> {
  if (window.initSheinApp) return Promise.resolve();
  // A failed load retries from the first script that did not arrive.
  scriptLoading ??= loadScripts(loaded).catch((error: unknown) => {
    scriptLoading = undefined;
    throw error;
  });
  return scriptLoading;
}

function isItems(value: unknown) {
  return Array.isArray(value) ? value.filter(isSheinItem) : [];
}

function readLegacyState(): SheinState | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const orders = isItems(parsed["orders"]);
    const shipments = isItems(parsed["shipments"]);
    if (!orders.length && !shipments.length) return null;
    const fxRate = toNumber(parsed["fxRate"]);
    const usdRate = toNumber(parsed["usdRate"]);
    const logs: unknown = parsed["activityLogs"];
    return {
      fxRate: fxRate > 0 ? fxRate : 412,
      usdRate: usdRate > 0 ? usdRate : 3.83,
      displayCurrency: parsed["displayCurrency"] === "YER" ? "YER" : "SAR",
      notificationsEnabled: Boolean(parsed["notificationsEnabled"]),
      orders,
      shipments,
      activityLogs: Array.isArray(logs) ? [...logs] : [],
    };
  } catch {
    return null;
  }
}

// The original app's markup; public/shein-app.js drives it directly, so React never re-renders it.
const AppMarkup = memo(function AppMarkup() {
  return <>
    <div data-testid="shein-app" dangerouslySetInnerHTML={{ __html: markup }} />
    <OrderDateFilter />
  </>;
});

function AccountBar() {
  const { account } = Route.useRouteContext();
  const signOut = useSignOut();
  const pending = useQuery({
    ...pendingCountQuery,
    enabled: account.isAdmin,
    refetchInterval: 20000,
  });
  const waiting = pending.data ?? 0;

  return (
    <div className="account-bar">
      <span className="account-email" dir="ltr">
        {account.email}
      </span>
      <div className="account-actions">
        {account.isAdmin ? (
          <Link to="/admin" className="btn btn-sm btn-amber">
            إدارة حسابات التاجرات
            {waiting > 0 ? (
              <span className="account-count" data-testid="pending-count">
                {waiting}
              </span>
            ) : null}
          </Link>
        ) : null}
        <button type="button" className="btn btn-sm" onClick={() => void signOut()}>
          تسجيل الخروج
        </button>
      </div>
    </div>
  );
}

function Index() {
  const { account } = Route.useRouteContext();
  const userId = account.userId;
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const sync = createCloudSync(userId, (message) => window.showToast?.(message));

    async function pull() {
      if (cancelled || document.hidden) return;
      // Leave the screen alone while a window (order, shipment, viewer) is open.
      if (document.querySelector(".modal-backdrop.open")) return;
      try {
        const remote = await sync.refresh();
        if (remote && !cancelled && !document.querySelector(".modal-backdrop.open")) {
          window.sheinApplyRemote?.(remote);
        }
      } catch (error) {
        console.error(error);
      }
    }

    void (async () => {
      try {
        const [loaded] = await Promise.all([sync.load(), loadScript()]);
        if (cancelled) return;
        let initial = loaded.state;
        const legacy = loaded.empty ? readLegacyState() : null;
        if (legacy) initial = legacy;
        window.sheinCloud = sync;
        window.sheinExcel = { exportExcel };
        window.sheinMoney = orderMoneyRules;
        window.sheinBackup = { downloadBackup, downloadImagesZip, prepareFullBackup, deliverArchive, mergeImport, parseBackup, previewImport, readImageArchive };
        window.initSheinApp?.(initial);
        if (legacy) {
          sync.save(legacy);
          await sync.idle();
          localStorage.removeItem(LEGACY_KEY);
        }
        if (!cancelled) setPhase("ready");
      } catch (error) {
        console.error(error);
        if (!cancelled) setPhase("error");
      }
    })();

    const timer = window.setInterval(() => void pull(), 20000);
    const onVisible = () => void pull();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      if (window.sheinCloud === sync) window.sheinCloud = undefined;
    };
  }, [userId, attempt]);

  return (
    <>
      <AccountBar />
      {phase === "loading" ? <div className="account-loading">جاري تحميل بياناتك...</div> : null}
      {phase === "error" ? (
        <div className="account-loading">
          <p>تعذر تحميل بياناتك، تحققي من الاتصال بالإنترنت.</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setPhase("loading");
              setAttempt((n) => n + 1);
            }}
          >
            إعادة المحاولة
          </button>
        </div>
      ) : null}
      <div hidden={phase !== "ready"}>
        <AppMarkup />
      </div>
    </>
  );
}
