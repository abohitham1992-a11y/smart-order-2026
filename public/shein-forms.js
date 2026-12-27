// منطق برنامج مدير طلبات شي إن — الجزء الثالث: الصور، نافذة الطلب، الفاتورة، التصدير والاستيراد
  // Shrinks a photo before it is stored: fits it inside 900x1600, then lowers the quality and,
  // if needed, the dimensions until it is under the size target. Resolves null when the file is not a readable image.
  const IMAGE_MAX_W = 900;
  const IMAGE_MAX_H = 1600;
  const IMAGE_TARGET_BYTES = 75 * 1024;
  const IMAGE_MIN_W = 480;
  function compressImageFile(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.addEventListener('error', () => { URL.revokeObjectURL(url); resolve(null); });
      img.addEventListener('load', () => {
        URL.revokeObjectURL(url);
        if (!img.width || !img.height) { resolve(null); return; }
        let scale = Math.min(1, IMAGE_MAX_W / img.width, IMAGE_MAX_H / img.height);
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        let type = '';
        let out = '';
        // Lower the quality first; if the photo is still too heavy, make it a little smaller and try again.
        for (;;) {
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          // WebP is much smaller at the same clarity; browsers that cannot write it return PNG, so fall back to JPEG.
          type = type || (canvas.toDataURL('image/webp', 0.5).startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg');
          let fits = false;
          for (const quality of [0.7, 0.6, 0.5, 0.4]) {
            out = canvas.toDataURL(type, quality);
            if (out.length * 0.75 <= IMAGE_TARGET_BYTES) { fits = true; break; }
          }
          if (fits || canvas.width * 0.85 < IMAGE_MIN_W) break;
          scale *= 0.85;
        }
        canvas.width = canvas.height = 0;
        resolve(out);
      });
      img.src = url;
    });
  }

  // An order or a shipment holds at most this many photos.
  const MAX_IMAGES = 3;
  // Cuts the chosen files down to the free places left; an empty result means the limit is already reached.
  function filesWithinImageLimit(files, current) {
    const room = Math.max(0, MAX_IMAGES - current);
    if (files.length > room) showToast('يمكنك إرفاق ٣ صور فقط');
    return files.slice(0, room);
  }

  async function compressImageFiles(files) {
    const images = [];
    for (const file of files) {
      const compressed = await compressImageFile(file);
      if (compressed) images.push(compressed);
    }
    if (images.length < files.length) showToast('تعذرت قراءة بعض الملفات، اختاري صوراً فقط');
    return images;
  }

  async function handleMultiImages(input) {
    const files = filesWithinImageLimit(Array.from(input.files || []), draftImages.length);
    if (!files.length) { input.value = ''; return; }
    let added = await compressImageFiles(files);
    input.value = '';
    added = added.slice(0, Math.max(0, MAX_IMAGES - draftImages.length));
    if (!added.length) return;
    draftImages.push(...added);
    renderDraftImages();
    triggerActionNotification(`تمت إضافة ${added.length} صورة للطلب`);
    input.value = '';
  }

  function openOrderModal(orderId = null, focusPayments = false) {
    if (orderId) {
      const order = state.orders.find(o => o.id === orderId);
      if (!order) return;
      const b = order.bundle || {};
      document.getElementById('orderModalTitle').textContent = 'تعديل طلب الزبونة';
      document.getElementById('editOrderId').value = order.id;
      document.getElementById('custName').value = order.customerName || '';
      document.getElementById('custPhone').value = order.customerPhone || '';
      document.getElementById('orderDate').value = order.orderDate || '';
      document.getElementById('expectedDate').value = order.expectedDate || '';
      document.getElementById('orderNotes').value = order.notes || '';

      document.getElementById('bundleCode').value = b.code || '';
      document.getElementById('bundleTracking').value = b.tracking || '';
      document.getElementById('bundleQty').value = b.qty || 1;
      document.getElementById('bundleCurrency').value = b.currency || state.displayCurrency;
      document.getElementById('orderFulfillment').value = window.sheinMoney.fulfillmentOf(order).key;
      // طلب قديم (مدفوع + باقي) يُفتح كدفعة واحدة وقيمة طلب تساوي مجموعهما
      document.getElementById('bundleTotal').value = window.sheinMoney.orderTotal(order) || '';
      document.getElementById('bundlePurchaseCost').value = b.purchaseCost || '';
      document.getElementById('bundlePurchaseCurrency').value = normalizeCurrency(b.purchaseCostCurrency || b.currency);
      draftPayments.splice(0, draftPayments.length, ...(window.sheinMoney.orderPayments(order).map(p => ({ ...p }))));
      document.getElementById('bundleShipping').value = b.shipping ?? '';
      document.getElementById('bundleDesc').value = b.description || '';

      draftImages.splice(0, draftImages.length, ...(Array.isArray(order.images) ? [...order.images] : []));
    } else {
      document.getElementById('orderModalTitle').textContent = 'إضافة طلب جديد';
      document.getElementById('editOrderId').value = '';
      document.getElementById('custName').value = '';
      document.getElementById('custPhone').value = '';
      document.getElementById('orderDate').value = getTodayStr();
      document.getElementById('expectedDate').value = '';
      document.getElementById('orderNotes').value = '';

      document.getElementById('bundleCode').value = '';
      document.getElementById('bundleTracking').value = '';
      document.getElementById('bundleQty').value = 1;
      document.getElementById('bundleCurrency').value = state.displayCurrency;
      document.getElementById('orderFulfillment').value = 'pending_upload';
      document.getElementById('bundleTotal').value = '';
      document.getElementById('bundlePurchaseCost').value = '';
      document.getElementById('bundlePurchaseCurrency').value = state.displayCurrency;
      draftPayments.length = 0;
      document.getElementById('bundleShipping').value = '';
      document.getElementById('bundleDesc').value = '';

      draftImages.length = 0;
    }

    document.getElementById('payAmount').value = '';
    document.getElementById('payNote').value = '';
    document.getElementById('payDate').value = getTodayStr();
    document.getElementById('payCurrency').value = normalizeCurrency(document.getElementById('bundleCurrency').value);
    renderDraftPayments();
    renderDraftImages();
    document.getElementById('orderModal').classList.add('open');
    if (focusPayments) {
      document.getElementById('paymentsSection').scrollIntoView({ block: 'center' });
      document.getElementById('payAmount').focus();
    }
  }

  function closeOrderModal() {
    document.getElementById('orderModal').classList.remove('open');
  }

  function saveOrder() {
    const editId = document.getElementById('editOrderId').value;
    const customerName = document.getElementById('custName').value.trim();
    const customerPhone = document.getElementById('custPhone').value.trim();
    const orderDate = document.getElementById('orderDate').value;
    const expectedDate = document.getElementById('expectedDate').value;
    const notes = document.getElementById('orderNotes').value.trim();

    const bundle = {
      code: document.getElementById('bundleCode').value.trim(),
      tracking: document.getElementById('bundleTracking').value.trim(),
      qty: Math.max(1, parseInt(document.getElementById('bundleQty').value, 10) || 1),
      currency: document.getElementById('bundleCurrency').value,
      total: parseFloat(document.getElementById('bundleTotal').value) || 0,
      purchaseCost: parseFloat(document.getElementById('bundlePurchaseCost').value) || 0,
      purchaseCostCurrency: document.getElementById('bundlePurchaseCurrency').value,
      shipping: parseFloat(document.getElementById('bundleShipping').value) || 0,
      description: document.getElementById('bundleDesc').value.trim()
    };

    // مبلغ مكتوب في خانة الدفعة ولم يُضغط "إضافة" يُحسب دفعة حتى لا يضيع
    addDraftPayment(true);
    const payments = draftPayments.map(p => ({ ...p }));
    const fulfillment = document.getElementById('orderFulfillment').value;

    const displayLabel = customerName || 'زبونة بدون اسم';

    if (editId) {
      const idx = state.orders.findIndex(o => o.id === editId);
      if (idx !== -1) {
        state.orders[idx] = {
          ...state.orders[idx],
          customerName,
          customerPhone,
          orderDate,
          expectedDate,
          notes,
          bundle,
          payments,
          fulfillment,
          images: [...draftImages]
        };
      }
      saveState();
      closeOrderModal();
      renderAll();
      triggerActionNotification(`تم تعديل وحفظ طلب "${displayLabel}"`);
    } else {
      state.orders.unshift({
        id: 'ord_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        createdAt: new Date().toISOString(),
        customerName,
        customerPhone,
        orderDate,
        expectedDate,
        notes,
        bundle,
        payments,
        fulfillment,
        images: [...draftImages]
      });
      saveState();
      closeOrderModal();
      renderAll();
      triggerActionNotification(`تمت إضافة طلب جديد باسم "${displayLabel}"`);
    }
  }

  function deleteOrder(orderId) {
    const target = state.orders.find(o => o.id === orderId);
    const label = target?.customerName || 'زبونة بدون اسم';
    if (!confirm(`هل أنتِ متأكدة من حذف طلب "${label}"؟`)) return;
    state.orders = state.orders.filter(o => o.id !== orderId);
    saveState();
    renderAll();
    triggerActionNotification(`تم حذف طلب "${label}"`);
  }

  function openInvoiceModal(orderId) {
    const order = state.orders.find(o => o.id === orderId);
    if (!order) return;
    // نص الفاتورة لا يحتوي تكلفة الشراء ولا الربح (src/lib/order-money.ts)
    const lines = window.sheinMoney.invoiceLines(order, state, state.displayCurrency);

    document.getElementById('invoiceText').textContent = lines.join('\n');
    document.getElementById('invoiceModal').classList.add('open');
  }

  function closeInvoiceModal() {
    document.getElementById('invoiceModal').classList.remove('open');
  }

  function copyInvoiceText() {
    const text = document.getElementById('invoiceText').textContent;
    navigator.clipboard?.writeText(text).then(() => {
      showToast('تم نسخ الفاتورة للواتساب');
    }).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('تم نسخ الفاتورة للواتساب');
    });
  }

  async function exportBackup() {
    if (!window.sheinCloud || !window.sheinBackup) {
      showToast('تعذر تصدير النسخة الاحتياطية، حدّثي الصفحة وحاولي مرة أخرى');
      return;
    }
    try {
      // ننتظر انتهاء رفع الصور حتى يحمل الملف مساراتها في التخزين وليس بياناتها
      await window.sheinCloud.idle();
      const name = window.sheinBackup.downloadBackup(window.sheinCloud.imageRefs(state));
      showToast(`تم تصدير البيانات إلى ملف JSON بنجاح: ${name}`);
    } catch (e) {
      console.error(e);
      showToast('فشل تصدير ملف JSON، حاولي مرة أخرى');
    }
  }

  async function downloadImagesZipFile() {
    const btn = document.getElementById('downloadZipBtn');
    const label = document.getElementById('downloadZipLabel');
    const bar = document.getElementById('downloadZipBar');
    if (!btn || btn.disabled) return;
    if (!window.sheinCloud || !window.sheinBackup) {
      showToast('تعذر تحميل الصور، حدّثي الصفحة وحاولي مرة أخرى');
      return;
    }
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.setAttribute('aria-busy', 'true');
    label.textContent = 'جاري التحميل 0%';
    bar.style.width = '0%';
    try {
      const result = await window.sheinBackup.downloadImagesZip(
        state,
        src => window.sheinCloud.imagePath(src),
        percent => {
          label.textContent = `جاري التحميل ${percent}%`;
          bar.style.width = percent + '%';
        }
      );
      if (!result.count) showToast('لا توجد صور لتحميلها');
      else if (result.failed) showToast(`تم تحميل ${result.count} صورة، وتعذر تحميل ${result.failed}`);
      else showToast(`تم تحميل ${result.count} صورة في الملف ${result.name}`);
    } catch (e) {
      console.error(e);
      showToast('فشل تحميل الصور، تحققي من الاتصال وحاولي مرة أخرى');
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      btn.removeAttribute('aria-busy');
      label.textContent = 'تحميل الصور (ZIP)';
      bar.style.width = '0%';
    }
  }

  async function exportExcelFile() {
    const btn = document.getElementById('exportExcelBtn');
    const label = document.getElementById('exportExcelLabel');
    if (!btn || btn.disabled) return;
    if (!window.sheinExcel) {
      showToast('تعذر تصدير ملف Excel، حدّثي الصفحة وحاولي مرة أخرى');
      return;
    }
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.setAttribute('aria-busy', 'true');
    label.textContent = 'جاري التصدير...';
    try {
      // مهلة قصيرة ليظهر مؤشر التحميل قبل بدء تجهيز الملف
      await new Promise(resolve => setTimeout(resolve, 30));
      const name = await window.sheinExcel.exportExcel(state);
      showToast(`تم تصدير ملف Excel بنجاح: ${name}`);
    } catch (e) {
      console.error(e);
      showToast('فشل تصدير ملف Excel، تحققي من الاتصال وحاولي مرة أخرى');
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      btn.removeAttribute('aria-busy');
      label.textContent = 'تصدير Excel';
    }
  }

  let pendingImport = null;
  let readyArchive = null;

  async function downloadFullBackupFile() {
    const btn = document.getElementById('downloadFullBackupBtn');
    if (!btn || btn.disabled || !window.sheinBackup || !window.sheinCloud) return;
    if (readyArchive) {
      const archive = readyArchive;
      readyArchive = null;
      btn.textContent = 'تنزيل الطلبات والشحنات مع الصور (ZIP)';
      await window.sheinBackup.deliverArchive(archive.blob, archive.name);
      return;
    }
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    try {
      const snapshot = structuredClone(state);
      readyArchive = await window.sheinBackup.prepareFullBackup(snapshot,
        src => window.sheinCloud.imagePath(src),
        percent => { btn.textContent = `جاري تجهيز النسخة ${percent}%`; });
      btn.textContent = 'النسخة جاهزة — تنزيل الملف';
      showToast(`النسخة جاهزة: ${snapshot.orders.length} طلب و${snapshot.shipments.length} شحنة و${readyArchive.count} صورة. اضغطي لتنزيل الملف`);
    } catch (err) {
      readyArchive = null;
      btn.textContent = 'تنزيل الطلبات والشحنات مع الصور (ZIP)';
      showToast(err instanceof Error ? err.message : 'تعذر تجهيز النسخة الكاملة');
    } finally {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
    }
  }

  function previewBackup(imported, name, hint) {
    pendingImport = imported;
    const preview = window.sheinBackup.previewImport(state, imported);
    const duplicates = preview.orders.duplicate + preview.shipments.duplicate;
    document.getElementById('importFileName').textContent = name;
    document.getElementById('importImagesHint').textContent = hint;
    document.getElementById('importPreview').innerHTML =
      cell(preview.orders.total, 'طلبات في الملف') + cell(preview.shipments.total, 'شحنات في الملف') +
      cell(preview.orders.fresh, 'طلبات جديدة') + cell(preview.shipments.fresh, 'شحنات جديدة') +
      cell(preview.orders.duplicate, 'طلبات مكررة') + cell(preview.shipments.duplicate, 'شحنات مكررة');
    document.getElementById('importDuplicateHint').textContent = duplicates
      ? `يوجد ${duplicates} سجل مكرر موجود عندك مسبقاً. ماذا نفعل به؟`
      : 'لا يوجد سجل مكرر، كل ما في الملف جديد.';
    document.getElementById('importModes').style.display = duplicates ? '' : 'none';
    document.querySelector('input[name="importMode"][value="skip"]').checked = true;
    document.getElementById('importModal').classList.add('open');
  }

  async function importImagesArchive(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    const btn = document.getElementById('importImagesBtn');
    if (!file || btn.disabled || !window.sheinBackup || !window.sheinCloud) return;
    btn.disabled = true;
    try {
      const result = await window.sheinBackup.readImageArchive(file, state,
        src => window.sheinCloud.imagePath(src),
        count => { btn.textContent = `جاري قراءة الصور ${count}`; });
      previewBackup(result.file, file.name, `يحتوي الملف على ${result.count} صورة. ستُرفع إلى حسابك وترتبط بطلباتها وشحناتها عند الدمج.` +
        (result.unmatched ? ` لم تُطابق ${result.unmatched} صورة؛ استوردي بياناتها JSON أولاً.` : ''));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر قراءة ملف ZIP');
    } finally {
      input.value = '';
      btn.disabled = false;
      btn.textContent = 'رفع الطلبات والصور (ZIP)';
    }
  }

  function cell(value, text) {
    return `<div><strong>${value}</strong><span>${text}</span></div>`;
  }

  function importBackup(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.addEventListener('error', () => {
      input.value = '';
      showToast('تعذر قراءة الملف، حاولي مرة أخرى');
    });
    reader.addEventListener('load', () => {
      input.value = '';
      if (!window.sheinBackup) {
        showToast('تعذر الاستيراد، حدّثي الصفحة وحاولي مرة أخرى');
        return;
      }
      let imported;
      try {
        imported = window.sheinBackup.parseBackup(typeof reader.result === 'string' ? reader.result : '');
      } catch {
        showToast('الملف ليس نسخة احتياطية صحيحة، اختاري ملف JSON مصدّراً من البرنامج');
        return;
      }
      if (!imported.orders.length && !imported.shipments.length) {
        showToast('الملف لا يحتوي على طلبات أو شحنات');
        return;
      }
      previewBackup(imported, file.name, 'ملف JSON وحده لا ينقل الصور بين الحسابات؛ استخدمي النسخة الكاملة ZIP لنقل الصور.');
    });
    reader.readAsText(file);
  }

  function closeImportModal() {
    pendingImport = null;
    document.getElementById('importModal').classList.remove('open');
  }

  async function confirmImport() {
    const btn = document.getElementById('importConfirmBtn');
    if (!pendingImport || btn.disabled) return;
    if (!window.sheinBackup || !window.sheinCloud) {
      showToast('تعذر الاستيراد، حدّثي الصفحة وحاولي مرة أخرى');
      return;
    }
    const checked = document.querySelector('input[name="importMode"]:checked');
    const mode = checked && checked.value === 'update' ? 'update' : 'skip';
    btn.disabled = true;
    btn.textContent = 'جاري الدمج...';
    try {
      const incoming = {
        orders: await window.sheinCloud.resolveImageRefs(pendingImport.orders),
        shipments: await window.sheinCloud.resolveImageRefs(pendingImport.shipments)
      };
      const result = window.sheinBackup.mergeImport(state, incoming, mode);
      state.orders = result.orders;
      state.shipments = result.shipments;
      saveState();
      renderAll();
      await window.sheinCloud.idle();
      closeImportModal();
      if (!result.added && !result.updated) {
        showToast(`لم يُضف شيء: كل السجلات (${result.skipped}) موجودة مسبقاً`);
      } else {
        triggerActionNotification(`تم الاستيراد: ${result.added} جديد، ${result.updated} محدَّث، ${result.skipped} متخطّى`);
      }
    } catch (err) {
      console.error(err);
      showToast('لم يكتمل حفظ الاستيراد في حسابك. تحققي من الاتصال ثم حاولي مجدداً؛ قد تظهر البيانات مؤقتاً قبل حفظها');
    } finally {
      btn.disabled = false;
      btn.textContent = 'دمج البيانات';
    }
  }


  // يُستدعى من الصفحة بعد تحميل بيانات الحساب
  function initSheinApp(initial) {
    document.getElementById('fxRateInput').addEventListener('input', onFxRateInput);
    document.getElementById('usdRateInput').addEventListener('input', onUsdRateInput);
    loadState(initial);
    renderAll();
  }

  // يُستدعى عند وصول تغييرات من جهاز آخر لنفس الحساب
  function sheinApplyRemote(remote) {
    applyLoadedState(remote);
    renderAll();
  }

  // الدوال التي تستدعيها أزرار الصفحة والملفات الأخرى
  Object.assign(window, {
    handleMultiImages,
    openOrderModal,
    saveOrder,
    deleteOrder,
    openInvoiceModal,
    closeInvoiceModal,
    copyInvoiceText,
    exportBackup,
    downloadImagesZipFile,
    downloadFullBackupFile,
    importImagesArchive,
    exportExcelFile,
    importBackup,
    confirmImport,
    closeImportModal,
    initSheinApp,
    sheinApplyRemote,
  });
