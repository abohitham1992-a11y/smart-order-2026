// منطق برنامج مدير طلبات شي إن — الجزء الثاني: شحناتي، قائمة الطلبات، وعارض الصور
  const draftImages = [];
  let draftShipmentImages = [];
  let viewerContext = null;
  let viewerZoom = 1;
  let viewerRotate = 0;

  function renderShipmentsSidebar() {
    const container = document.getElementById('shipmentsList');
    const shipments = state.shipments.filter(sh => window.sheinMoney.matchesOrderDateRange(sh, selectedOrderDate(), selectedOrderEndDate()));
    applyFold('shipments', shipments.length, state.shipments.length);
    if (!shipments.length) {
      container.innerHTML = `
        <div class="side-empty">
          ${selectedOrderDate() || selectedOrderEndDate() ? 'لا توجد شحنات في فترة تاريخ الطلب المحددة.' : 'لا توجد شحنات في <strong>شحناتي</strong> بعد.<br/>أضيفي رمز التتبع وعدد القطع والحالة وموعد الوصول والوصف والصور لتسهيل متابعتها.'}
        </div>
      `;
      return;
    }

    container.innerHTML = shipments.map(sh => {
      const imgs = Array.isArray(sh.images) ? sh.images : [];
      const qty = Math.max(1, parseInt(sh.qty, 10) || 1);
      const statusBadge = getShipmentStatusBadge(sh.status);
      const expectedLine = sh.expectedDate
        ? `<div class="shipment-meta-line">📅 الوصول المتوقع: ${escapeHtml(sh.expectedDate)}</div>`
        : '';
      const orderDateLine = sh.orderDate
        ? `<div class="shipment-meta-line">🗓️ تاريخ عمل الطلب: ${escapeHtml(sh.orderDate)}</div>`
        : '';

      const thumbsHtml = imgs.length
        ? `<div class="shipment-thumbs">${imgs.map((src, idx) => `
            <button type="button" class="shipment-thumb-btn" title="فتح وتكبير الصورة ${idx + 1}" onclick="openViewer({ type: 'shipment', id: '${sh.id}', idx: ${idx} })">
              <img src="${escapeHtml(src)}" alt="صورة الشحنة ${idx + 1}" />
            </button>
          `).join('')}</div>`
        : '';

      return `
        <div class="shipment-card">
          <div class="shipment-top">
            <span class="shipment-code">🔖 ${escapeHtml(sh.tracking || 'بدون رمز تتبع')}</span>
          </div>
          <div class="shipment-badges">
            ${statusBadge}
            <span class="badge b-sky">عدد القطع: ${qty}</span>
            <span class="badge b-neutral">${imgs.length} صورة</span>
          </div>
          ${orderDateLine}
          ${expectedLine}
          <div class="shipment-desc">${escapeHtml(sh.description || 'بدون وصف للقطع')}</div>
          ${thumbsHtml}
          <div class="shipment-actions">
            ${imgs.length ? `<button type="button" class="btn btn-sm btn-sky" onclick="openViewer({ type: 'shipment', id: '${sh.id}', idx: 0 })">فتح وتكبير الصور 🔍</button>` : ''}
            <button type="button" class="btn btn-sm" onclick="openShipmentModal('${sh.id}')">تعديل</button>
            <button type="button" class="btn btn-sm btn-rose" onclick="deleteShipment('${sh.id}')">حذف</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function openShipmentModal(shipmentId = null) {
    if (shipmentId) {
      const sh = state.shipments.find(s => s.id === shipmentId);
      if (!sh) return;
      document.getElementById('shipmentModalTitle').textContent = 'تعديل شحنة في "شحناتي"';
      document.getElementById('editShipmentId').value = sh.id;
      document.getElementById('shipmentTracking').value = sh.tracking || '';
      document.getElementById('shipmentQty').value = sh.qty || 1;
      document.getElementById('shipmentStatus').value = sh.status || 'قيد التجهيز';
      document.getElementById('shipmentOrderDate').value = sh.orderDate || '';
      document.getElementById('shipmentExpectedDate').value = sh.expectedDate || '';
      document.getElementById('shipmentDesc').value = sh.description || '';
      draftShipmentImages = Array.isArray(sh.images) ? [...sh.images] : [];
    } else {
      document.getElementById('shipmentModalTitle').textContent = 'إضافة شحنة إلى "شحناتي"';
      document.getElementById('editShipmentId').value = '';
      document.getElementById('shipmentTracking').value = '';
      document.getElementById('shipmentQty').value = 1;
      document.getElementById('shipmentStatus').value = 'قيد التجهيز';
      document.getElementById('shipmentOrderDate').value = '';
      document.getElementById('shipmentExpectedDate').value = '';
      document.getElementById('shipmentDesc').value = '';
      draftShipmentImages = [];
    }
    renderDraftShipmentImages();
    document.getElementById('shipmentModal').classList.add('open');
  }

  function closeShipmentModal() {
    document.getElementById('shipmentModal').classList.remove('open');
  }

  function renderDraftShipmentImages() {
    const grid = document.getElementById('shipmentImagesPreview');
    grid.innerHTML = draftShipmentImages.map((src, idx) => `
      <div class="thumb-card">
        <img src="${escapeHtml(src)}" alt="صورة ${idx + 1}" onclick="openViewer({ type: 'draftShipment', id: null, idx: ${idx} })" />
        <button type="button" class="thumb-remove" title="حذف الصورة" onclick="removeDraftShipmentImage(${idx})">×</button>
      </div>
    `).join('');
  }

  function removeDraftShipmentImage(idx) {
    draftShipmentImages.splice(idx, 1);
    renderDraftShipmentImages();
    showToast('تم حذف الصورة');
  }

  async function handleShipmentImages(input) {
    const files = filesWithinImageLimit(Array.from(input.files || []), draftShipmentImages.length);
    if (!files.length) { input.value = ''; return; }
    let added = await compressImageFiles(files);
    input.value = '';
    added = added.slice(0, Math.max(0, MAX_IMAGES - draftShipmentImages.length));
    if (!added.length) return;
    draftShipmentImages.push(...added);
    renderDraftShipmentImages();
    showToast(`تمت إضافة ${added.length} صورة للشحنة`);
    input.value = '';
  }

  function saveShipment() {
    const editId = document.getElementById('editShipmentId').value;
    const tracking = document.getElementById('shipmentTracking').value.trim();
    const qty = Math.max(1, parseInt(document.getElementById('shipmentQty').value, 10) || 1);
    const status = document.getElementById('shipmentStatus').value || 'قيد التجهيز';
    const orderDate = document.getElementById('shipmentOrderDate').value;
    const expectedDate = document.getElementById('shipmentExpectedDate').value;
    const description = document.getElementById('shipmentDesc').value.trim();
    const label = tracking || description || 'شحنة جديدة';

    if (editId) {
      const idx = state.shipments.findIndex(s => s.id === editId);
      if (idx !== -1) {
        state.shipments[idx] = {
          ...state.shipments[idx],
          tracking,
          qty,
          status,
          orderDate,
          expectedDate,
          description,
          images: [...draftShipmentImages]
        };
      }
      saveState();
      closeShipmentModal();
      renderAll();
      triggerActionNotification(`تم تعديل الشحنة "${label}" (${status}) في شحناتي`);
    } else {
      state.shipments.unshift({
        id: 'sh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        createdAt: new Date().toISOString(),
        tracking,
        qty,
        status,
        orderDate,
        expectedDate,
        description,
        images: [...draftShipmentImages]
      });
      saveState();
      closeShipmentModal();
      renderAll();
      triggerActionNotification(`تمت إضافة الشحنة "${label}" (${status}) إلى شحناتي`);
    }
  }

  function deleteShipment(shipmentId) {
    const target = state.shipments.find(s => s.id === shipmentId);
    const label = target?.tracking || target?.description || 'هذه الشحنة';
    if (!confirm(`هل أنتِ متأكدة من حذف "${label}" من شحناتي؟`)) return;
    state.shipments = state.shipments.filter(s => s.id !== shipmentId);
    saveState();
    renderAll();
    triggerActionNotification(`تم حذف "${label}" من شحناتي`);
  }

  function loadDemoData() {
    state.orders = [
      {
        id: 'demo_1',
        createdAt: new Date().toISOString(),
        orderDate: getTodayStr(),
        expectedDate: addDaysStr(2),
        customerName: 'أم خالد',
        customerPhone: '771234567',
        notes: 'تفضل التواصل عبر واتساب عند وصول الشحنة',
        bundle: {
          code: 'SKU-884120 / SKU-552109',
          tracking: 'TRK-77889911',
          qty: 2,
          description: 'فستان ميدي مقاس M أسود + حقيبة كتف بنية',
          currency: 'SAR',
          paid: 80,
          remaining: 60,
          shipping: 15
        },
        images: []
      }
    ];
    state.shipments = [
      {
        id: 'sh_demo_1',
        createdAt: new Date().toISOString(),
        tracking: 'TRK-77889911',
        qty: 3,
        status: 'في الطريق',
        expectedDate: addDaysStr(2),
        description: 'قطع مشتركة: فستان الزبونة الأولى + شنطة وحذاء الزبونة الثانية',
        images: []
      }
    ];
    saveState();
    renderAll();
    triggerActionNotification('تم تحميل بيانات تجريبية بنجاح');
  }

  function renderOrders() {
    const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
    const payFilter = document.getElementById('paymentFilter').value;
    const fulfillFilter = document.getElementById('fulfillmentFilter').value;
    const curr = state.displayCurrency;
    const today = getTodayStr();

    const filtered = ordersForSelectedDate().filter(order => {
      const b = order.bundle || {};
      const m = calcOrderMetrics(order, curr);
      if (payFilter !== 'all' && m.paymentState !== payFilter) return false;
      if (fulfillFilter !== 'all' && window.sheinMoney.fulfillmentOf(order).key !== fulfillFilter) return false;
      if (q) {
        const hay = [
          order.customerName,
          order.customerPhone,
          order.notes,
          order.orderDate,
          order.expectedDate,
          b.code,
          b.tracking,
          b.description,
          window.sheinMoney.fulfillmentOf(order).label
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const listEl = document.getElementById('ordersList');
    applyFold('orders', filtered.length, state.orders.length);
    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon-wrap">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
              <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/>
              <path d="M3 6h18"/>
              <path d="M16 10a4 4 0 0 1-8 0"/>
            </svg>
          </div>
          <p style="font-size:17px; font-weight:800; color:var(--ink); margin:0 0 6px;">${state.orders.length ? 'لا توجد طلبات مطابقة للتصفية' : 'لا توجد طلبات مسجلة حالياً'}</p>
          <p style="font-size:13px; margin:0;">${state.orders.length ? 'غيّري التاريخ أو خيارات التصفية لعرض طلبات أخرى.' : 'ابدئي بإضافة أول طلب لزبونة مع إدخال القطع دفعة واحدة ورفع عدة صور بحجم واضح وقابل للفتح والتكبير.'}</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary" onclick="openOrderModal()">+ إضافة طلب زبونة جديد</button>
            <button type="button" class="btn" onclick="loadDemoData()">تحميل بيانات تجريبية للتجربة</button>
          </div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.map(order => {
      const b = order.bundle || {};
      const m = calcOrderMetrics(order, curr);
      const payBadge =
        m.paymentState === 'paid'
          ? '<span class="badge b-paid">مدفوع بالكامل</span>'
          : m.paymentState === 'partial'
          ? `<span class="badge b-partial">متبقي: ${formatMoney(m.remainingAmount, curr)}</span>`
          : '<span class="badge b-unpaid">غير مدفوع</span>';

      let expectedBadge = '';
      if (order.expectedDate) {
        const isDue = order.expectedDate <= today;
        expectedBadge = `<span class="badge ${isDue ? 'b-partial' : 'b-purple'}">🚚 الوصول المتوقع: ${escapeHtml(order.expectedDate)}</span>`;
      }

      const payments = window.sheinMoney.orderPayments(order);
      const ledgerHtml = `
        <div class="pay-ledger">
          <div class="pay-ledger-head">
            <strong>📒 دفتر الدفعات (${payments.length})</strong>
            <button type="button" class="btn btn-sm btn-emerald" onclick="openOrderModal('${order.id}', true)">+ دفعة</button>
          </div>
          ${payments.length ? payments.map(p => `
            <div class="pay-row">
              <div class="pay-main">
                <span class="pay-amt">${formatMoney(p.amount, p.currency)}</span>
                ${paymentEquivalent(p)}
                <span class="pay-meta">${escapeHtml([p.date, p.note].filter(Boolean).join(' · ') || 'بدون تاريخ')}</span>
              </div>
            </div>
          `).join('') : '<div class="pay-empty">لا توجد دفعات مسجلة بعد.</div>'}
        </div>`;
      const merchantHtml = m.hasCost
        ? `<div class="merchant-only">
            <div class="merchant-only-head">🔒 خاص بالتاجرة فقط — لا يظهر في فاتورة الزبونة</div>
            <div class="bundle-row"><span>تكلفة الشراء:</span><strong>${formatMoney(m.purchaseCost, curr)}</strong></div>
            <div class="bundle-row"><span>صافي الربح التقديري:</span><strong class="${m.netProfit < 0 ? 'due-line' : 'highlight-total'}">${formatMoney(m.netProfit, curr)}</strong></div>
          </div>`
        : '';

      const imgs = Array.isArray(order.images) ? order.images : [];
      const galleryHtml = imgs.length
        ? `<div class="gallery-strip">${imgs.map((src, idx) => `
            <button type="button" class="gallery-btn" onclick="openViewer({ type: 'order', id: '${order.id}', idx: ${idx} })">
              <img class="gallery-img" src="${escapeHtml(src)}" alt="صورة ${idx + 1}" />
              <span>فتح وتكبير ${idx + 1} 🔍</span>
            </button>
          `).join('')}</div>`
        : '';

      return `
        <article class="order-card">
          <div class="order-top">
            <div>
              <h3 class="customer-name">${escapeHtml(order.customerName || 'زبونة بدون اسم')}</h3>
              <div class="customer-meta">
                ${order.customerPhone ? `<span>📞 ${escapeHtml(order.customerPhone)}</span>` : ''}
                ${payBadge}
                ${getFulfillmentBadge(order)}
                <span class="badge b-sky">عدد القطع: ${m.qty}</span>
                ${order.orderDate ? `<span class="badge b-neutral">📅 تاريخ الطلب: ${escapeHtml(order.orderDate)}</span>` : ''}
                ${expectedBadge}
              </div>
            </div>
            <div class="order-actions">
              <button type="button" class="btn btn-sm btn-emerald" onclick="openInvoiceModal('${order.id}')">فاتورة واتساب</button>
              <button type="button" class="btn btn-sm" onclick="openOrderModal('${order.id}')">تعديل</button>
              <button type="button" class="btn btn-sm btn-rose" onclick="deleteOrder('${order.id}')">حذف</button>
            </div>
          </div>

          ${order.notes ? `<div class="order-note">ملاحظة: ${escapeHtml(order.notes)}</div>` : ''}

          <div class="bundle-box">
            <div class="bundle-header">
              <p class="bundle-title">${escapeHtml(b.description || 'وصف القطع غير محدد')}</p>
              <span class="badge b-sky">${m.qty} قطعة</span>
            </div>
            <div class="bundle-details">
              ${b.code ? `<div class="bundle-row"><span>كود القطع:</span><strong>${escapeHtml(b.code)}</strong></div>` : ''}
              ${b.tracking ? `<div class="bundle-row"><span>رقم التتبع / الطلب:</span><strong>${escapeHtml(b.tracking)}</strong></div>` : ''}
              <div class="bundle-row"><span>عدد القطع:</span><strong>${m.qty}</strong></div>
              <div class="bundle-row"><span>المدفوع:</span><strong>${formatMoney(m.paidAmount, curr)}</strong></div>
              <div class="bundle-row"><span>الباقي من الدفع:</span><strong class="due-line">${formatMoney(m.remainingAmount, curr)}</strong></div>
              <div class="bundle-row"><span>تكلفة شحن القطع (خاصة بالزبونة):</span><strong>${formatMoney(m.shippingCost, curr)}</strong></div>
              <div class="bundle-row"><span>إجمالي المبلغ:</span><strong class="highlight-total">${formatMoney(m.totalAmount, curr)}</strong></div>
            </div>
            ${ledgerHtml}
            ${merchantHtml}
            ${galleryHtml}
          </div>

          <div class="order-summary-bar">
            <div class="sum-box">
              <div class="k">المدفوع</div>
              <div class="v">${formatMoney(m.paidAmount, curr)}</div>
            </div>
            <div class="sum-box">
              <div class="k">الباقي من الدفع</div>
              <div class="v due-line">${formatMoney(m.remainingAmount, curr)}</div>
            </div>
            <div class="sum-box">
              <div class="k">تكلفة شحن القطع</div>
              <div class="v">${formatMoney(m.shippingCost, curr)}</div>
            </div>
            <div class="sum-box">
              <div class="k">إجمالي المبلغ</div>
              <div class="v highlight-total">${formatMoney(m.totalAmount, curr)}</div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderAll() {
    renderStats();
    renderOrders();
    renderShipmentsSidebar();
    renderNotifications();
  }

  function openViewer(ctx) {
    viewerContext = { ...ctx };
    viewerZoom = 1;
    viewerRotate = 0;
    renderViewerContent();
    document.getElementById('imageViewerModal').classList.add('open');
  }

  function adjustViewerZoom(delta) {
    viewerZoom = Math.min(4, Math.max(0.75, Math.round((viewerZoom + delta) * 100) / 100));
    applyViewerTransform();
  }

  function toggleQuickZoom() {
    viewerZoom = viewerZoom > 1 ? 1 : 2;
    applyViewerTransform();
  }

  function resetViewerTransform() {
    viewerZoom = 1;
    viewerRotate = 0;
    applyViewerTransform();
  }

  function rotateViewerImage() {
    viewerRotate = (viewerRotate + 90) % 360;
    applyViewerTransform();
  }

  function applyViewerTransform() {
    const img = document.getElementById('activeZoomImg');
    const lbl = document.getElementById('zoomPctLabel');
    if (img) {
      img.style.transform = `scale(${viewerZoom}) rotate(${viewerRotate}deg)`;
      img.classList.toggle('zoomed', viewerZoom > 1);
    }
    if (lbl) {
      lbl.textContent = `${Math.round(viewerZoom * 100)}%`;
    }
  }

  function renderViewerContent() {
    if (!viewerContext) return;
    let imgs = [];
    let metaHtml = '';

    if (viewerContext.type === 'shipment') {
      const sh = state.shipments.find(s => s.id === viewerContext.id);
      if (!sh) return;
      imgs = sh.images || [];
      const qty = Math.max(1, parseInt(sh.qty, 10) || 1);
      metaHtml = `
        <div><strong>القسم:</strong> شحناتي</div>
        <div><strong>رمز التتبع:</strong> ${escapeHtml(sh.tracking || '—')}</div>
        <div><strong>عدد القطع:</strong> ${qty}</div>
        <div><strong>حالة الشحنة:</strong> ${escapeHtml(sh.status || 'قيد التجهيز')}</div>
        <div><strong>تاريخ عمل الطلب:</strong> ${escapeHtml(sh.orderDate || '—')}</div>
        <div><strong>موعد الوصول المتوقع:</strong> ${escapeHtml(sh.expectedDate || '—')}</div>
        <div><strong>وصف القطع:</strong> ${escapeHtml(sh.description || '—')}</div>
      `;
    } else if (viewerContext.type === 'draftShipment') {
      imgs = draftShipmentImages;
      const trk = document.getElementById('shipmentTracking').value.trim() || '—';
      const qty = Math.max(1, parseInt(document.getElementById('shipmentQty').value, 10) || 1);
      const st = document.getElementById('shipmentStatus').value || 'قيد التجهيز';
      const exp = document.getElementById('shipmentExpectedDate').value || '—';
      const ordDate = document.getElementById('shipmentOrderDate').value || '—';
      const desc = document.getElementById('shipmentDesc').value.trim() || '—';
      metaHtml = `
        <div><strong>القسم:</strong> معاينة شحنة جديدة</div>
        <div><strong>رمز التتبع:</strong> ${escapeHtml(trk)}</div>
        <div><strong>عدد القطع:</strong> ${qty}</div>
        <div><strong>حالة الشحنة:</strong> ${escapeHtml(st)}</div>
        <div><strong>تاريخ عمل الطلب:</strong> ${escapeHtml(ordDate)}</div>
        <div><strong>موعد الوصول المتوقع:</strong> ${escapeHtml(exp)}</div>
        <div><strong>وصف القطع:</strong> ${escapeHtml(desc)}</div>
      `;
    } else if (viewerContext.type === 'order') {
      const order = state.orders.find(o => o.id === viewerContext.id);
      if (!order) return;
      const b = order.bundle || {};
      const curr = state.displayCurrency;
      const m = calcOrderMetrics(order, curr);
      imgs = order.images || [];
      metaHtml = `
        <div><strong>الزبونة:</strong> ${escapeHtml(order.customerName || 'زبونة بدون اسم')}</div>
        <div><strong>كود القطع:</strong> ${escapeHtml(b.code || '—')}</div>
        <div><strong>كود التتبع:</strong> ${escapeHtml(b.tracking || '—')}</div>
        <div><strong>عدد القطع:</strong> ${m.qty}</div>
        <div><strong>وصف القطع:</strong> ${escapeHtml(b.description || '—')}</div>
        <div><strong>إجمالي المبلغ:</strong> <span class="highlight-total">${formatMoney(m.totalAmount, curr)}</span></div>
      `;
    } else if (viewerContext.type === 'draftOrder') {
      imgs = draftImages;
      const desc = document.getElementById('bundleDesc').value.trim() || 'لم يُدخل وصف بعد';
      const code = document.getElementById('bundleCode').value.trim() || '—';
      const tracking = document.getElementById('bundleTracking').value.trim() || '—';
      const qty = document.getElementById('bundleQty').value || '1';
      metaHtml = `
        <div><strong>كود القطع:</strong> ${escapeHtml(code)}</div>
        <div><strong>كود التتبع:</strong> ${escapeHtml(tracking)}</div>
        <div><strong>عدد القطع:</strong> ${escapeHtml(String(qty))}</div>
        <div><strong>وصف القطع:</strong> ${escapeHtml(desc)}</div>
      `;
    }

    if (!imgs.length) return;
    const idx = Math.max(0, Math.min(viewerContext.idx || 0, imgs.length - 1));
    viewerContext.idx = idx;

    const thumbsHtml = imgs.length > 1
      ? `<div class="lightbox-thumbs">${imgs.map((s, i) => `
          <img src="${escapeHtml(s)}" class="${i === idx ? 'active' : ''}" onclick="viewerContext.idx=${i}; viewerZoom=1; viewerRotate=0; renderViewerContent();" alt="مصغرة ${i + 1}" />
        `).join('')}</div>`
      : '';

    document.getElementById('imageViewerBody').innerHTML = `
      <div class="lightbox-layout">
        <div class="zoom-toolbar">
          <button type="button" class="btn btn-sm" onclick="adjustViewerZoom(0.35)">تكبير +</button>
          <span id="zoomPctLabel" style="font-size:12px; font-weight:800; min-width:46px; text-align:center;">${Math.round(viewerZoom * 100)}%</span>
          <button type="button" class="btn btn-sm" onclick="adjustViewerZoom(-0.35)">تصغير -</button>
          <button type="button" class="btn btn-sm" onclick="rotateViewerImage()">تدوير ↻</button>
          <button type="button" class="btn btn-sm" onclick="resetViewerTransform()">إعادة الضبط</button>
        </div>
        <div class="zoom-stage">
          <img id="activeZoomImg" class="lightbox-img ${viewerZoom > 1 ? 'zoomed' : ''}" src="${escapeHtml(imgs[idx])}" alt="معاينة الصورة" onclick="toggleQuickZoom()" style="transform: scale(${viewerZoom}) rotate(${viewerRotate}deg);" />
        </div>
        ${thumbsHtml}
        <div class="lightbox-meta">${metaHtml}</div>
      </div>
    `;
  }

  function closeImageViewerModal() {
    document.getElementById('imageViewerModal').classList.remove('open');
  }

  function renderDraftImages() {
    const grid = document.getElementById('modalImagesPreview');
    grid.innerHTML = draftImages.map((src, idx) => `
      <div class="thumb-card">
        <img src="${escapeHtml(src)}" alt="صورة ${idx + 1}" onclick="openViewer({ type: 'draftOrder', id: null, idx: ${idx} })" />
        <button type="button" class="thumb-remove" title="حذف الصورة" onclick="removeDraftImage(${idx})">×</button>
      </div>
    `).join('');
  }

  function removeDraftImage(idx) {
    draftImages.splice(idx, 1);
    renderDraftImages();
    triggerActionNotification('تم حذف صورة من الطلب');
  }

  // الدوال التي تستدعيها أزرار الصفحة والملفات الأخرى
  Object.assign(window, {
    openShipmentModal,
    removeDraftShipmentImage,
    handleShipmentImages,
    saveShipment,
    deleteShipment,
    loadDemoData,
    openViewer,
    adjustViewerZoom,
    toggleQuickZoom,
    resetViewerTransform,
    rotateViewerImage,
    closeImageViewerModal,
    removeDraftImage,
  });
