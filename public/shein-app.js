// منطق برنامج مدير طلبات شي إن (منقول كما هو من الملف الأصلي)
  const THEME_KEY = 'shein_theme_lyan_v1';

  const state = {
    fxRate: 412,
    usdRate: 3.83,
    displayCurrency: 'SAR',
    notificationsEnabled: false,
    orders: [],
    shipments: [],
    activityLogs: []
  };

  const draftPayments = [];

  // إشعار الجهاز؛ بعض المتصفحات ترفضه فلا نوقف العمل بسببه
  function deviceNotify(body) {
    try {
      return new Notification('مدير طلبات شي إن', { body });
    } catch {
      return null;
    }
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    document.getElementById('themeIconSun').style.display = isDark ? 'block' : 'none';
    document.getElementById('themeIconMoon').style.display = isDark ? 'none' : 'block';
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    showToast(next === 'dark' ? 'تم تفعيل الوضع الليلي' : 'تم تفعيل الوضع المشرق');
  }

  function applyLoadedState(parsed) {
    parsed = parsed || {};
    state.fxRate = Number(parsed.fxRate) > 0 ? Number(parsed.fxRate) : 412;
    state.usdRate = Number(parsed.usdRate) > 0 ? Number(parsed.usdRate) : 3.83;
    state.displayCurrency = normalizeCurrency(parsed.displayCurrency);
    state.notificationsEnabled = Boolean(parsed.notificationsEnabled);
    state.orders = Array.isArray(parsed.orders) ? parsed.orders : [];
    state.shipments = Array.isArray(parsed.shipments) ? parsed.shipments : [];
    state.activityLogs = Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [];
    document.getElementById('fxRateInput').value = state.fxRate;
    document.getElementById('usdRateInput').value = state.usdRate;
    updateCurrencyButtons();
  }

  // البيانات تأتي من حساب التاجرة (وليس من الجهاز)، والوضع الليلي فقط يُحفظ على الجهاز
  function loadState(initial) {
    const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(savedTheme);
    applyLoadedState(initial);
  }

  // يحفظ التغييرات في حساب التاجرة لتظهر على كل أجهزتها
  function saveState() {
    if (window.sheinCloud) window.sheinCloud.save(state);
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function triggerActionNotification(message) {
    const nowTime = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    state.activityLogs.unshift({
      id: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      text: `${message} (${nowTime})`
    });
    if (state.activityLogs.length > 25) {
      state.activityLogs = state.activityLogs.slice(0, 25);
    }
    saveState();
    renderNotifications();
    showToast(message);

    if ('Notification' in window && Notification.permission === 'granted') {
      deviceNotify(message);
    }
  }

  function clearActivityLogs() {
    state.activityLogs = [];
    saveState();
    renderNotifications();
    renderNotificationsModalContent();
    showToast('تم مسح سجل الإشعارات');
  }

  function onFxRateInput(e) {
    const val = parseFloat(e.target.value);
    if (val > 0) {
      state.fxRate = val;
      saveState();
      renderAll();
    }
  }

  function onUsdRateInput(e) {
    const val = parseFloat(e.target.value);
    if (val > 0) {
      state.usdRate = val;
      saveState();
      renderAll();
    }
  }

  // العملات المتاحة: ريال سعودي، ريال يمني، دولار أمريكي
  function normalizeCurrency(curr) {
    return curr === 'YER' || curr === 'USD' ? curr : 'SAR';
  }

  function setDisplayCurrency(curr) {
    state.displayCurrency = curr;
    saveState();
    updateCurrencyButtons();
    renderAll();
  }

  function updateCurrencyButtons() {
    document.getElementById('viewSAR').classList.toggle('active', state.displayCurrency === 'SAR');
    document.getElementById('viewYER').classList.toggle('active', state.displayCurrency === 'YER');
    document.getElementById('viewUSD').classList.toggle('active', state.displayCurrency === 'USD');
  }

  function convertAmount(amount, fromCurr, toCurr) {
    const num = parseFloat(amount) || 0;
    const rate = state.fxRate > 0 ? state.fxRate : 412;
    const usdRate = state.usdRate > 0 ? state.usdRate : 3.83;
    if (fromCurr === toCurr) return num;
    // التحويل يمر عبر الريال السعودي: 1 ر.س = rate ر.ي ، 1 $ = usdRate ر.س
    let inSar = num;
    if (fromCurr === 'YER') inSar = num / rate;
    else if (fromCurr === 'USD') inSar = num * usdRate;
    if (toCurr === 'YER') return inSar * rate;
    if (toCurr === 'USD') return inSar / usdRate;
    return inSar;
  }

  function formatMoney(amount, curr = state.displayCurrency) {
    const rounded = Math.round((parseFloat(amount) || 0) * 100) / 100;
    const formatted = rounded.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
      maximumFractionDigits: 2
    });
    const label = curr === 'USD' ? '$' : curr === 'SAR' ? 'ر.س' : 'ر.ي';
    return `${formatted} ${label}`;
  }

  function getTodayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function addDaysStr(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getShipmentStatusBadge(status) {
    const st = status || 'قيد التجهيز';
    if (st === 'وصلت') return `<span class="badge b-paid">✓ ${escapeHtml(st)}</span>`;
    if (st === 'تم الشحن' || st === 'في الطريق') return `<span class="badge b-sky">🚚 ${escapeHtml(st)}</span>`;
    if (st === 'متأخرة') return `<span class="badge b-unpaid">⚠ ${escapeHtml(st)}</span>`;
    return `<span class="badge b-partial">⏳ ${escapeHtml(st)}</span>`;
  }

  function getScheduleAlerts() {
    const today = getTodayStr();
    const tomorrow = addDaysStr(1);
    const alerts = [];

    state.orders.forEach(order => {
      if (!order.expectedDate) return;
      const name = order.customerName || 'زبونة بدون اسم';
      if (order.expectedDate < today) {
        alerts.push(`طلب "${name}" تأخر عن موعد الوصول المتوقع (${order.expectedDate})`);
      } else if (order.expectedDate === today) {
        alerts.push(`اليوم موعد الوصول المتوقع لطلب "${name}" (${order.expectedDate})`);
      } else if (order.expectedDate === tomorrow) {
        alerts.push(`غداً موعد الوصول المتوقع لطلب "${name}" (${order.expectedDate})`);
      }
    });

    state.shipments.forEach(sh => {
      if (!sh.expectedDate || sh.status === 'وصلت') return;
      const label = sh.tracking || sh.description || 'شحنة';
      if (sh.expectedDate < today) {
        alerts.push(`شحنة "${label}" تأخرت عن موعد الوصول المتوقع (${sh.expectedDate})`);
      } else if (sh.expectedDate === today) {
        alerts.push(`اليوم موعد الوصول المتوقع لشحنة "${label}" (${sh.expectedDate})`);
      } else if (sh.expectedDate === tomorrow) {
        alerts.push(`غداً موعد الوصول المتوقع لشحنة "${label}" (${sh.expectedDate})`);
      }
    });

    return alerts;
  }

  function getAllNotifications() {
    const scheduleAlerts = getScheduleAlerts();
    const logItems = state.activityLogs.map(l => l.text);
    return [...logItems, ...scheduleAlerts];
  }

  function renderNotifications() {
    const combined = getAllNotifications();
    const badge = document.getElementById('notifBadge');
    if (combined.length > 0) {
      badge.style.display = 'grid';
      badge.textContent = combined.length;
    } else {
      badge.style.display = 'none';
    }
  }

  function renderNotificationsModalContent() {
    const combined = getAllNotifications();
    const box = document.getElementById('notifModalContent');
    if (!combined.length) {
      box.innerHTML = `<div class="notif-empty-box">لا توجد إشعارات مسجلة حالياً. ستظهر هنا كل عمليات الإضافة والحذف وتنبيهات مواعيد الوصول.</div>`;
      return;
    }
    box.innerHTML = `<ul class="notif-modal-list">${combined.map(msg => `<li class="notif-item-card">${escapeHtml(msg)}</li>`).join('')}</ul>`;
  }

  function openNotificationsModal() {
    renderNotificationsModalContent();
    document.getElementById('notificationsModal').classList.add('open');
  }

  function closeNotificationsModal() {
    document.getElementById('notificationsModal').classList.remove('open');
  }

  function enableBrowserNotifications() {
    state.notificationsEnabled = true;
    saveState();

    if (!('Notification' in window)) {
      showToast('تم تفعيل التنبيهات داخل الصفحة');
      return;
    }

    if (Notification.permission === 'granted') {
      showToast('إشعارات الجهاز مفعلة');
      deviceNotify('إشعارات الإضافة والحذف والتنبيهات مفعلة!');
    } else if (Notification.permission !== 'denied') {
      void Notification.requestPermission().then(perm => {
        if (perm === 'granted') {
          showToast('تم تفعيل إشعارات المتصفح بنجاح');
          deviceNotify('تم تفعيل الإشعارات بنجاح!');
        } else {
          showToast('تم تفعيل التنبيهات داخل الصفحة');
        }
      });
    } else {
      showToast('إشعارات المتصفح محظورة من الإعدادات، التنبيهات داخل الصفحة مفعلة');
    }
  }

  // الطلب كما هو مكتوب الآن في نافذة التعديل، لحساب المعاينة بنفس قواعد البطاقات
  function draftOrderRecord() {
    return {
      bundle: {
        currency: document.getElementById('bundleCurrency').value,
        total: parseFloat(document.getElementById('bundleTotal').value) || 0,
        purchaseCost: parseFloat(document.getElementById('bundlePurchaseCost').value) || 0,
        purchaseCostCurrency: document.getElementById('bundlePurchaseCurrency').value
      },
      payments: draftPayments
    };
  }

  // الإجمالي والمدفوع والمتبقي تُحسب تلقائياً من دفتر الدفعات بأسعار الصرف الحالية
  function syncModalTotal() {
    const curr = normalizeCurrency(document.getElementById('bundleCurrency').value);
    const m = calcOrderMetrics(draftOrderRecord(), curr);
    document.getElementById('payTotalPreview').textContent = formatMoney(m.totalAmount, curr);
    document.getElementById('payPaidPreview').textContent = formatMoney(m.paidAmount, curr);
    document.getElementById('payRemainingPreview').textContent = formatMoney(m.remainingAmount, curr);
    document.getElementById('profitPreview').textContent =
      m.netProfit === null ? '— (أدخلي تكلفة الشراء)' : formatMoney(m.netProfit, curr);
  }

  // سطر "يعادل الآن" لدفعة بعملة غير عملة العرض المختارة
  function paymentEquivalent(p) {
    const curr = state.displayCurrency;
    if (p.currency === curr) return '';
    return `<span class="pay-eq">يعادل الآن ${formatMoney(convertAmount(p.amount, p.currency, curr), curr)}</span>`;
  }

  function renderDraftPayments() {
    const box = document.getElementById('draftPaymentsList');
    box.innerHTML = draftPayments.length
      ? draftPayments.map((p, idx) => `
        <div class="pay-row">
          <div class="pay-main">
            <span class="pay-amt">${formatMoney(p.amount, p.currency)}</span>
            ${paymentEquivalent(p)}
            <span class="pay-meta">${escapeHtml([p.date, p.note].filter(Boolean).join(' · ') || 'بدون تاريخ')}</span>
          </div>
          <button type="button" class="btn btn-sm btn-rose" onclick="removeDraftPayment(${idx})">حذف</button>
        </div>
      `).join('')
      : '<div class="pay-empty">لا توجد دفعات مسجلة بعد.</div>';
    syncModalTotal();
  }

  // يعيد true إذا أُضيفت دفعة من حقول الإدخال
  function addDraftPayment(silent = false) {
    const amount = parseFloat(document.getElementById('payAmount').value) || 0;
    if (!(amount > 0)) {
      if (!silent) showToast('اكتبي مبلغ الدفعة أولاً');
      return false;
    }
    draftPayments.push({
      id: 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      amount,
      currency: normalizeCurrency(document.getElementById('payCurrency').value),
      date: document.getElementById('payDate').value || getTodayStr(),
      note: document.getElementById('payNote').value.trim()
    });
    document.getElementById('payAmount').value = '';
    document.getElementById('payNote').value = '';
    renderDraftPayments();
    return true;
  }

  function removeDraftPayment(idx) {
    draftPayments.splice(idx, 1);
    renderDraftPayments();
  }

  // كل الحسابات المالية للطلب في مكان واحد (src/lib/order-money.ts) وتعتمد على معاملي الصرف أعلى الصفحة
  function calcOrderMetrics(order, targetCurr = state.displayCurrency) {
    return window.sheinMoney.orderMoney(order, state, targetCurr);
  }

  function getFulfillmentBadge(order) {
    const f = window.sheinMoney.fulfillmentOf(order);
    return `<span class="badge ${f.badge}">${f.icon} ${escapeHtml(f.label)}</span>`;
  }

  function renderStats() {
    const orders = ordersForSelectedDate();
    const curr = state.displayCurrency;
    const otherCurr = curr === 'SAR' ? 'YER' : 'SAR';

    let totalSales = 0;
    let totalPaid = 0;
    let totalRemaining = 0;
    let totalShipping = 0;
    let totalPieces = 0;
    let totalProfit = 0;
    let profitOrders = 0;

    orders.forEach(o => {
      const m = calcOrderMetrics(o, curr);
      totalSales += m.totalAmount;
      totalPaid += m.paidAmount;
      totalRemaining += m.remainingAmount;
      totalShipping += m.shippingCost;
      totalPieces += m.qty;
      // الطلب الملغي لا يدخل في الربح
      if (m.netProfit !== null && o.fulfillment !== 'cancelled') {
        totalProfit += m.netProfit;
        profitOrders += 1;
      }
    });

    const equivSales = convertAmount(totalSales, curr, otherCurr);

    document.getElementById('statsGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">إجمالي الطلبات</span>
          <span class="stat-icon ic-orders">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          </span>
        </div>
        <div class="stat-value">${orders.length}</div>
        <div class="stat-sub">${totalPieces} قطعة إجمالاً</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">المدفوع والباقي</span>
          <span class="stat-icon ic-sales">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
          </span>
        </div>
        <div class="stat-value">${formatMoney(totalPaid, curr)}</div>
        <div class="stat-sub due-line">الباقي من الدفع: ${formatMoney(totalRemaining, curr)}</div>
      </div>

      <div class="stat-card">
        <div class="stat-top">
          <span class="stat-label">شحن القطع (الزبائن)</span>
          <span class="stat-icon ic-cost">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
          </span>
        </div>
        <div class="stat-value">${formatMoney(totalShipping, curr)}</div>
        <div class="stat-sub">تكلفة شحن خاصة بالزبائن</div>
      </div>

      <div class="stat-card profit-card">
        <div class="stat-top">
          <span class="stat-label">إجمالي المبالغ</span>
          <span class="stat-icon ic-profit">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M12 6v12"/><path d="M15 9.5a3 3 0 0 0-3-2.5c-1.7 0-3 1.1-3 2.5s1.3 2.2 3 2.5 3 1.1 3 2.5-1.3 2.5-3 2.5a3 3 0 0 1-3-2.5"/></svg>
          </span>
        </div>
        <div class="stat-value">${formatMoney(totalSales, curr)}</div>
        <div class="stat-sub">ما يعادل: ${formatMoney(equivSales, otherCurr)}</div>
        <div class="stat-sub">🔒 صافي الربح التقديري: ${profitOrders ? formatMoney(totalProfit, curr) : '—'}</div>
      </div>
    `;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // طيّ قائمة الطلبات وقائمة الشحنات حتى لا تطول الصفحة: مطويتان في البداية وتفتحان بالسهم
  const foldOpen = { orders: false, shipments: false };

  // القائمة الفارغة تبقى ظاهرة دائماً لأن فيها أزرار البداية
  function applyFold(kind, count, total) {
    const toggle = document.getElementById(kind + 'Toggle');
    const list = document.getElementById(kind + 'List');
    const countEl = document.getElementById(kind + 'Count');
    if (!toggle || !list) return;
    const hasAny = total > 0;
    const open = !hasAny || foldOpen[kind];
    toggle.hidden = !hasAny;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.classList.toggle('open', open);
    list.hidden = !open;
    if (countEl) countEl.textContent = count;
  }

  function toggleFold(kind) {
    foldOpen[kind] = !foldOpen[kind];
    if (kind === 'orders') renderOrders(); else renderShipmentsSidebar();
  }

  // البحث أو التصفية يفتحان قائمة الطلبات لتظهر النتائج
  function onOrdersFilterChange() {
    foldOpen.orders = true;
    renderOrders();
  }

  function selectedOrderDate() {
    return document.getElementById('orderDateFilter').value;
  }

  function selectedOrderEndDate() {
    return document.getElementById('orderDateEndFilter').value;
  }

  function ordersForSelectedDate() {
    return state.orders.filter(order => window.sheinMoney.matchesOrderDateRange(order, selectedOrderDate(), selectedOrderEndDate()));
  }

  function onOrderDateFilterChange() {
    foldOpen.orders = true;
    foldOpen.shipments = true;
    renderStats();
    renderOrders();
    renderShipmentsSidebar();
  }

  function clearOrderDateFilter() {
    document.getElementById('orderDateFilter').value = '';
    document.getElementById('orderDateEndFilter').value = '';
    onOrderDateFilterChange();
  }

  // الدوال التي تستدعيها أزرار الصفحة والملفات الأخرى
  Object.assign(window, {
    toggleTheme,
    loadState,
    triggerActionNotification,
    clearActivityLogs,
    onFxRateInput,
    onUsdRateInput,
    setDisplayCurrency,
    getShipmentStatusBadge,
    openNotificationsModal,
    closeNotificationsModal,
    enableBrowserNotifications,
    addDraftPayment,
    removeDraftPayment,
    getFulfillmentBadge,
    renderStats,
    applyFold,
    toggleFold,
    onOrdersFilterChange,
    onOrderDateFilterChange,
    clearOrderDateFilter,
  });
