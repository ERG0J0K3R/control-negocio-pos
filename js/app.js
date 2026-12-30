/**
 * Control Negocio · PWA Móvil
 * Lógica completa: Login por usuario/PIN, Cobro de servicios con adelanto sin
 * duplicación, POS con escáner QR, Citas con adelantos opcionales (sugerencias
 * libres 10/15/20%), Pagos mixtos y Administración.
 */
(function () {
  const CFG = window.APP_CONFIG;
  const api = window.api;
  const qrScanner = new window.QRScanner();

  /* ==================== UTILIDADES ==================== */
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  const fmtMoney = (n) =>
    '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtMoneyShort = (n) =>
    '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  function toast(msg, type = 'default', ms = 3200) {
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'success' ? ' toast-success' : type === 'error' ? ' toast-error' : type === 'warn' ? ' toast-warn' : '');
    el.textContent = msg;
    $('toastContainer').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, ms);
  }

  function openModal(id) {
    $(id).classList.remove('hidden');
  }
  function closeModal(id) {
    $(id).classList.add('hidden');
    if (id === 'modalScanner') qrScanner.stop();
  }

  function createSvgIcon(method) {
    if (method === 'Efectivo') {
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>';
    }
    if (method === 'Tarjeta') {
      return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>';
    }
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>';
  }

  /* ==================== ESTADO GLOBAL ==================== */
  const state = {
    publicUsers: [],
    selectedLoginUserId: '',
    loginPin: '',
    data: null,
    activeTab: 'servicios',
    // Servicio
    srvTipo: 'Corte',
    srvDescMode: '$', // '$' | '%'
    srvMateriales: [], // [{ codigo, descripcion, costo, existencia, cantidad }]
    // POS
    posSearch: '',
    posCat: 'TODAS',
    posDescMode: '$', // '$' | '%'
    posCart: [], // [{ codigo, descripcion, categoria, precioVenta, existencia, cantidad }]
    // Citas
    citasFilter: 'activas',
    activeAdelantoCita: null,
    // Movs
    movsSub: 'pagos',
    // Admin
    adminUsers: [],
    // QR context
    scannerMode: 'pos', // 'pos' | 'material'
    // Payment builders state
    payments: {
      srv: { mixto: false, metodo: 'Efectivo', split: { Efectivo: '', Tarjeta: '', Transferencia: '' } },
      pos: { mixto: false, metodo: 'Efectivo', split: { Efectivo: '', Tarjeta: '', Transferencia: '' } },
      cita: { mixto: false, metodo: 'Efectivo', split: { Efectivo: '', Tarjeta: '', Transferencia: '' } },
      ad: { mixto: false, metodo: 'Efectivo', split: { Efectivo: '', Tarjeta: '', Transferencia: '' } },
    },
    busy: false,
  };

  /* ==================== PAYMENT BUILDER REUTILIZABLE ==================== */
  function getPaymentTargetTotal(key) {
    if (key === 'srv') return getServiceSummary().resto;
    if (key === 'pos') return getPosCheckoutSummary().total;
    if (key === 'cita') return round2(Number($('citaAdelantoMonto').value || 0));
    if (key === 'ad') return round2(Number($('adMonto').value || 0));
    return 0;
  }

  function resolvePagos(key, expectedTotal) {
    const ps = state.payments[key];
    if (expectedTotal <= 0) return [];
    if (!ps.mixto) {
      return [{ metodo: ps.metodo, monto: round2(expectedTotal) }];
    }
    return CFG.METODOS_PAGO
      .map((m) => ({ metodo: m, monto: round2(Number(ps.split[m] || 0)) }))
      .filter((p) => p.monto > 0);
  }

  function renderPaymentBuilder(containerId, key) {
    const wrap = $(containerId);
    if (!wrap) return;
    const ps = state.payments[key];
    const target = getPaymentTargetTotal(key);

    if (key === 'srv' && target === 0 && getServiceSummary().adelantoAplicado > 0) {
      wrap.innerHTML = `<div class="split-status ok"><span>Cubierto 100% con el adelanto registrado</span><span class="mono">$0.00</span></div>`;
      return;
    }

    let html = `
      <div class="payment-header">
        <span class="text-sm fw-700" style="color:var(--ink-secondary);">${ps.mixto ? 'Divide el monto entre métodos' : 'Selecciona método'}</span>
        <button type="button" class="toggle-mixto ${ps.mixto ? 'active' : ''}" data-mixto-toggle="${key}">
          ${ps.mixto ? '✓ Pago mixto activo' : '+ Pago mixto'}
        </button>
      </div>`;

    if (!ps.mixto) {
      html += `<div class="method-grid">`;
      CFG.METODOS_PAGO.forEach((m) => {
        html += `<button type="button" class="method-btn ${ps.metodo === m ? 'active' : ''}" data-pay-method="${key}:${m}">
          ${createSvgIcon(m)}
          <span>${m}</span>
        </button>`;
      });
      html += `</div>`;
    } else {
      const sum = round2(CFG.METODOS_PAGO.reduce((a, m) => a + Number(ps.split[m] || 0), 0));
      const diff = round2(target - sum);
      html += `<div class="split-rows">`;
      CFG.METODOS_PAGO.forEach((m) => {
        html += `
          <div class="split-row">
            <span class="split-method-label">${createSvgIcon(m)} ${m}</span>
            <div class="input-with-prefix">
              <span class="input-prefix">$</span>
              <input class="input mono" style="min-height:42px;padding:8px 10px 8px 26px;" type="number" inputmode="decimal" step="0.01" min="0"
                data-split-input="${key}:${m}" value="${esc(ps.split[m])}" placeholder="0.00" />
            </div>
            <button type="button" class="btn btn-outline btn-sm" style="padding:6px 9px;font-size:11.5px;" data-split-fill="${key}:${m}" title="Completar resto">Resto</button>
          </div>`;
      });
      html += `</div>`;
      const statusCls = target > 0 && Math.abs(diff) <= 0.01 ? 'ok' : diff > 0 ? 'warn' : 'err';
      const statusText =
        target <= 0
          ? 'Ingresa el monto total primero'
          : Math.abs(diff) <= 0.01
          ? 'Cuadra exacto ✓'
          : diff > 0
          ? `Faltan ${fmtMoney(diff)}`
          : `Se pasa por ${fmtMoney(Math.abs(diff))}`;
      html += `<div class="split-status ${statusCls}" data-split-status="${key}">
        <span>${statusText}</span>
        <span>${fmtMoney(sum)} / ${fmtMoney(target)}</span>
      </div>`;
    }

    wrap.innerHTML = html;

    wrap.querySelectorAll('[data-mixto-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ps.mixto = !ps.mixto;
        if (ps.mixto) {
          // Si estaba en método único, precargar vacío listo para dividir
          ps.split = { Efectivo: '', Tarjeta: '', Transferencia: '' };
          if (target > 0) ps.split[ps.metodo] = String(target);
        }
        renderPaymentBuilder(containerId, key);
      });
    });

    wrap.querySelectorAll('[data-pay-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [, m] = btn.dataset.payMethod.split(':');
        ps.metodo = m;
        renderPaymentBuilder(containerId, key);
      });
    });

    wrap.querySelectorAll('[data-split-input]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const [, m] = inp.dataset.splitInput.split(':');
        ps.split[m] = inp.value;
        updateSplitStatusOnly(wrap, key);
      });
    });

    wrap.querySelectorAll('[data-split-fill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [, m] = btn.dataset.splitFill.split(':');
        const t = getPaymentTargetTotal(key);
        const others = round2(
          CFG.METODOS_PAGO.filter((x) => x !== m).reduce((a, x) => a + Number(ps.split[x] || 0), 0)
        );
        const rem = Math.max(0, round2(t - others));
        ps.split[m] = rem > 0 ? String(rem) : '';
        renderPaymentBuilder(containerId, key);
      });
    });
  }

  function updateSplitStatusOnly(wrap, key) {
    const statusEl = wrap.querySelector(`[data-split-status="${key}"]`);
    if (!statusEl) return;
    const ps = state.payments[key];
    const target = getPaymentTargetTotal(key);
    const sum = round2(CFG.METODOS_PAGO.reduce((a, m) => a + Number(ps.split[m] || 0), 0));
    const diff = round2(target - sum);
    statusEl.className = 'split-status ' + (target > 0 && Math.abs(diff) <= 0.01 ? 'ok' : diff > 0 ? 'warn' : 'err');
    const txt =
      target <= 0
        ? 'Ingresa el monto total primero'
        : Math.abs(diff) <= 0.01
        ? 'Cuadra exacto ✓'
        : diff > 0
        ? `Faltan ${fmtMoney(diff)}`
        : `Se pasa por ${fmtMoney(Math.abs(diff))}`;
    statusEl.innerHTML = `<span>${txt}</span><span>${fmtMoney(sum)} / ${fmtMoney(target)}</span>`;
  }

  function validatePayments(key, expectedTotal) {
    if (expectedTotal <= 0) return [];
    const pagos = resolvePagos(key, expectedTotal);
    const sum = round2(pagos.reduce((a, p) => a + p.monto, 0));
    if (pagos.length === 0) throw new Error('Indica al menos un método de pago.');
    if (Math.abs(sum - round2(expectedTotal)) > 0.01) {
      throw new Error(`Los pagos (${fmtMoney(sum)}) no coinciden con el total a cobrar (${fmtMoney(expectedTotal)}).`);
    }
    return pagos;
  }

  /* ==================== LOGIN ==================== */
  async function initLoginScreen() {
    updateConnectionIndicators();
    state.loginPin = '';
    renderPinDots();
    $('loginScreen').classList.remove('hidden');
    $('mainApp').classList.add('hidden');
    $('loginDemoHint').classList.toggle('hidden', api.isLive());

    try {
      const users = await api.call('listUsersPublic');
      state.publicUsers = users || [];
      if (state.publicUsers.length && !state.selectedLoginUserId) {
        state.selectedLoginUserId = state.publicUsers[0].usuarioId;
      }
      renderLoginUsers();
    } catch (err) {
      toast('No se pudo cargar la lista de usuarios: ' + err.message, 'error', 4500);
      $('loginUserGrid').innerHTML = `<div class="text-sm text-muted" style="grid-column:1/-1;padding:10px 0;">Revisa tu conexión o la URL de Apps Script.</div>`;
    }
  }

  function renderLoginUsers() {
    const grid = $('loginUserGrid');
    grid.innerHTML = state.publicUsers
      .map((u) => {
        const shortName = u.nombre.split(' ').slice(0, 2).join(' ');
        const sel = u.usuarioId === state.selectedLoginUserId;
        return `
          <button type="button" class="user-tile ${sel ? 'selected' : ''}" data-uid="${esc(u.usuarioId)}">
            <span class="user-tile-id">${esc(u.usuarioId)}</span>
            <span class="user-tile-name">${esc(shortName)}</span>
            <span class="user-tile-role">${esc(u.rol)}</span>
          </button>`;
      })
      .join('');
    grid.querySelectorAll('.user-tile').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedLoginUserId = btn.dataset.uid;
        state.loginPin = '';
        renderPinDots();
        renderLoginUsers();
      });
    });
    const cur = state.publicUsers.find((u) => u.usuarioId === state.selectedLoginUserId);
    $('loginSelectedHint').textContent = cur ? cur.usuarioId : 'Elige usuario';
  }

  function renderPinDots() {
    const len = Math.max(4, state.loginPin.length);
    let html = '';
    for (let i = 0; i < len; i++) {
      html += `<span class="pin-dot ${i < state.loginPin.length ? 'filled' : ''}"></span>`;
    }
    $('pinDots').innerHTML = html;
  }

  async function submitLogin() {
    if (!state.selectedLoginUserId) return toast('Selecciona tu usuario.', 'warn');
    if (state.loginPin.length < 4) return toast('Ingresa tu PIN (mínimo 4 dígitos).', 'warn');
    const btn = $('btnLoginSubmit');
    btn.disabled = true;
    btn.textContent = 'Verificando...';
    try {
      const res = await api.call('login', { usuarioId: state.selectedLoginUserId, pin: state.loginPin });
      api.setSession(res);
      state.loginPin = '';
      await loadAppData(true);
      $('loginScreen').classList.add('hidden');
      $('mainApp').classList.remove('hidden');
      toast(`Bienvenido, ${res.user.nombre.split(' ')[0]}`, 'success');
    } catch (err) {
      state.loginPin = '';
      renderPinDots();
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Entrar';
    }
  }

  /* ==================== CONEXIÓN & CARGA DE DATOS ==================== */
  function updateConnectionIndicators() {
    const live = api.isLive();
    $('connectionDot').className = 'status-dot ' + (live ? 'live' : 'demo');
    $('connectionText').textContent = live ? 'Conectado a Google Sheets' : 'Modo demo local';
    $('loginStatusBadge').textContent = live ? 'En vivo' : 'Demo local';
    $('loginStatusBadge').className = 'badge ' + (live ? 'badge-green' : 'badge-amber');
    $('acctConnBadge').textContent = live ? 'En vivo' : 'Demo local';
    $('acctConnBadge').className = 'badge ' + (live ? 'badge-green' : 'badge-amber');
    $('demoResetWrap').classList.toggle('hidden', live);
  }

  async function loadAppData(showSpinner = false) {
    const syncBtn = $('btnSync');
    if (showSpinner) syncBtn.classList.add('spinning');
    try {
      const data = await api.call('bootstrap');
      state.data = data;
      updateConnectionIndicators();
      $('topbarUserBadge').textContent = data.user.usuarioId;
      $('acctNombre').textContent = data.user.nombre;
      $('acctId').textContent = `Usuario: ${data.user.usuarioId}${data.user.noEmpleado ? ' · Emp: ' + data.user.noEmpleado : ''}`;
      $('acctRolBadge').textContent = data.user.rol;
      $('adminCard').classList.toggle('hidden', data.user.rol !== 'ADMIN');

      // Render todas las vistas
      renderServicioView();
      renderPosView();
      renderCitasView();
      renderMovsView();
      updateBadges();

      if (data.user.rol === 'ADMIN') {
        loadAdminUsers();
      }
    } catch (err) {
      if (err.code === 'AUTH_REQUIRED') {
        api.clearSession();
        initLoginScreen();
      } else {
        toast('Error sincronizando: ' + err.message, 'error', 4500);
      }
    } finally {
      syncBtn.classList.remove('spinning');
    }
  }

  function updateBadges() {
    const cartCount = state.posCart.reduce((s, i) => s + i.cantidad, 0);
    const posBadge = $('navPosBadge');
    posBadge.textContent = cartCount;
    posBadge.classList.toggle('hidden', cartCount === 0);

    const activeCitas = (state.data?.citas || []).filter(
      (c) => !['Realizada', 'Cancelada', 'No asistió'].includes(c.estado)
    ).length;
    const citasBadge = $('navCitasBadge');
    citasBadge.textContent = activeCitas;
    citasBadge.classList.toggle('hidden', activeCitas === 0);
  }

  /* ==================== NAVEGACIÓN TABS ==================== */
  const TAB_TITLES = {
    servicios: 'Cobrar servicio',
    pos: 'POS · Productos QR',
    citas: 'Citas y adelantos',
    movs: 'Movimientos y caja',
    cuenta: 'Cuenta y ajustes',
  };

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach((el) => el.classList.remove('active'));
    $(`tab-${tabName}`).classList.add('active');
    document.querySelector(`.nav-item[data-tab="${tabName}"]`).classList.add('active');
    $('topbarTitle').textContent = TAB_TITLES[tabName] || 'Control Negocio';
    updateStickyBar();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function updateStickyBar() {
    const count = state.posCart.reduce((s, i) => s + i.cantidad, 0);
    const show = state.activeTab === 'pos' && count > 0;
    $('posStickyBar').classList.toggle('hidden', !show);
    if (show) {
      $('posStickyMeta').textContent = `${count} ${count === 1 ? 'artículo' : 'artículos'}`;
      $('posStickyTotal').textContent = fmtMoney(getPosTotal());
    }
  }

  /* ==================== TAB 1: SERVICIOS ==================== */
  function getActiveAppointments() {
    return (state.data?.citas || []).filter(
      (c) => !['Realizada', 'Cancelada', 'No asistió'].includes(c.estado)
    );
  }

  function computeDiscount(baseAmount, inputEl, mode) {
    const raw = Math.max(0, Number(inputEl?.value || 0));
    if (isNaN(raw) || raw <= 0 || baseAmount <= 0) return 0;
    const disc = mode === '%' ? round2((baseAmount * raw) / 100) : round2(raw);
    return disc;
  }

  function getServiceSummary() {
    const precioBruto = round2(Number($('srvPrecio').value || 0));
    const descuento = computeDiscount(precioBruto, $('srvDescuento'), state.srvDescMode);
    const descuentoExcede = descuento > precioBruto + 0.01;
    const precioNeto = Math.max(0, round2(precioBruto - descuento));
    const citaFolio = $('srvCitaSelect').value;
    const cita = citaFolio ? (state.data?.citas || []).find((c) => c.folio === citaFolio) : null;
    const aplicar = $('srvAplicarAdelanto').checked;
    const adelantoDisponible = cita ? round2(cita.adelantoVigente || 0) : 0;
    const adelantoAplicado = cita && aplicar ? adelantoDisponible : 0;
    const resto = Math.max(0, round2(precioNeto - adelantoAplicado));
    const emp = (state.data?.empleados || []).find((e) => e.no === $('srvEmpleado').value);
    const pctRaw = $('srvComision').value;
    const pct = pctRaw !== '' ? Number(pctRaw) : emp ? emp.pctComision : 0;
    const costoMat = round2(state.srvMateriales.reduce((s, m) => s + m.costo * m.cantidad, 0));
    const baseComisionable = Math.max(0, round2(precioNeto - costoMat));
    const comision = round2((baseComisionable * pct) / 100);
    return {
      precioBruto,
      descuento,
      descuentoExcede,
      precio: precioNeto,
      cita,
      adelantoDisponible,
      adelantoAplicado,
      resto,
      pct,
      baseComisionable,
      comision,
      costoMat,
    };
  }

  function renderServicioView() {
    const emps = (state.data?.empleados || []).filter((e) => e.activo === 'S');
    const prevEmp = $('srvEmpleado').value;
    $('srvEmpleado').innerHTML = emps
      .map((e) => {
        const short = e.nombre.split(' ').slice(0, 2).join(' ');
        return `<option value="${esc(e.no)}">${esc(short)} (${e.no} · ${e.pctComision}%)</option>`;
      })
      .join('');
    if (prevEmp && emps.some((e) => e.no === prevEmp)) {
      $('srvEmpleado').value = prevEmp;
    } else if (emps.some((e) => e.no === state.data?.user?.noEmpleado)) {
      $('srvEmpleado').value = state.data.user.noEmpleado;
    }

    // Citas activas dropdown
    const prevCita = $('srvCitaSelect').value;
    const activas = getActiveAppointments();
    $('srvCitaSelect').innerHTML =
      `<option value="">Sin cita (cliente directo)</option>` +
      activas
        .map((c) => {
          const depTxt = c.adelantoVigente > 0 ? ` · ${fmtMoneyShort(c.adelantoVigente)}` : '';
          return `<option value="${esc(c.folio)}">${esc(c.cliente)} · ${esc(c.servicio)}${depTxt} (${esc(c.fechaIso)})</option>`;
        })
        .join('');
    if (prevCita && activas.some((c) => c.folio === prevCita)) $('srvCitaSelect').value = prevCita;

    // Tipos de servicio chips
    const tipos = state.data?.serviciosCatalogo || CFG.SERVICIOS;
    $('srvTipoChips').innerHTML = tipos
      .map((t) => `<button type="button" class="chip ${state.srvTipo === t ? 'active' : ''}" data-srv-tipo="${esc(t)}">${esc(t)}</button>`)
      .join('');
    $('srvTipoChips').querySelectorAll('[data-srv-tipo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.srvTipo = btn.dataset.srvTipo;
        renderServicioView();
      });
    });

    // Materiales dropdown
    const inv = state.data?.inventario || [];
    $('srvMatSelect').innerHTML =
      `<option value="">Agregar desde inventario...</option>` +
      inv
        .map(
          (p) => `<option value="${esc(p.codigo)}">${esc(p.codigo)} · ${esc(p.descripcion)} (Stock: ${p.existencia})</option>`
        )
        .join('');

    renderServicioMateriales();
    updateServicioTotals();
  }

  function renderServicioMateriales() {
    const list = $('srvMatList');
    if (state.srvMateriales.length === 0) {
      list.innerHTML = `<div class="text-muted" style="font-size:12.5px;">Sin insumos agregados (opcional).</div>`;
      return;
    }
    list.innerHTML = state.srvMateriales
      .map(
        (m, idx) => `
      <div class="product-item mb-8" style="padding:9px 11px;">
        <div class="product-info">
          <div class="product-code">${esc(m.codigo)}</div>
          <div class="product-name" style="font-size:13.5px;">${esc(m.descripcion)}</div>
          <div class="product-meta">Costo u.: ${fmtMoney(m.costo)} · Disp.: ${m.existencia}</div>
        </div>
        <div class="qty-control">
          <button type="button" class="qty-btn" data-mat-dec="${idx}">−</button>
          <span class="qty-val">${m.cantidad}</span>
          <button type="button" class="qty-btn" data-mat-inc="${idx}">+</button>
        </div>
      </div>`
      )
      .join('');
    list.querySelectorAll('[data-mat-dec]').forEach((b) =>
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.matDec);
        if (state.srvMateriales[idx].cantidad <= 1) state.srvMateriales.splice(idx, 1);
        else state.srvMateriales[idx].cantidad--;
        renderServicioMateriales();
        updateServicioTotals();
      })
    );
    list.querySelectorAll('[data-mat-inc]').forEach((b) =>
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.matInc);
        const item = state.srvMateriales[idx];
        if (item.cantidad >= item.existencia) return toast(`Stock máximo disponible: ${item.existencia}`, 'warn');
        item.cantidad++;
        renderServicioMateriales();
        updateServicioTotals();
      })
    );
  }

  function addMaterialByCode(code) {
    const prod = (state.data?.inventario || []).find(
      (p) => p.codigo.toUpperCase() === String(code || '').trim().toUpperCase()
    );
    if (!prod) return toast(`Código "${code}" no encontrado en Inventario.`, 'error');
    if (prod.existencia <= 0) return toast(`"${prod.descripcion}" sin stock disponible.`, 'warn');
    const existing = state.srvMateriales.find((m) => m.codigo === prod.codigo);
    if (existing) {
      if (existing.cantidad >= prod.existencia) return toast(`Stock máximo disponible: ${prod.existencia}`, 'warn');
      existing.cantidad++;
    } else {
      state.srvMateriales.push({
        codigo: prod.codigo,
        descripcion: prod.descripcion,
        costo: prod.costo,
        existencia: prod.existencia,
        cantidad: 1,
      });
    }
    renderServicioMateriales();
    updateServicioTotals();
    toast(`Insumo agregado: ${prod.descripcion}`, 'success', 1800);
  }

  function updateServicioTotals() {
    const s = getServiceSummary();
    if (s.cita && s.adelantoDisponible > 0) {
      $('srvAdelantoBanner').classList.remove('hidden');
      $('srvAdelantoDesc').textContent = `${s.cita.cliente} · ${fmtMoney(s.adelantoDisponible)} (${s.cita.formaPagoAdelanto || 'Registrado'})`;
    } else {
      $('srvAdelantoBanner').classList.add('hidden');
    }

    $('srvDescPreview').textContent = s.descuento > 0
      ? (s.descuentoExcede ? 'Excede subtotal' : `−${fmtMoney(s.descuento)}`)
      : 'Opcional';
    $('srvComisionMonto').textContent = fmtMoney(s.comision);
    $('srvSumPrecio').textContent = fmtMoney(s.precioBruto);
    $('srvSumDescRow').classList.toggle('hidden', s.descuento <= 0);
    $('srvSumDesc').textContent = `-${fmtMoney(s.descuento)}`;
    $('srvSumMatRow').classList.toggle('hidden', s.costoMat <= 0);
    $('srvSumMat').textContent = `-${fmtMoney(s.costoMat)}`;
    $('srvSumBaseRow').classList.toggle('hidden', s.precioBruto <= 0);
    $('srvSumBase').textContent = `${fmtMoney(s.baseComisionable)} · ${fmtMoney(s.comision)} (${s.pct}%)`;
    $('srvSumAdelantoRow').classList.toggle('hidden', s.adelantoAplicado <= 0);
    $('srvSumAdelanto').textContent = `-${fmtMoney(s.adelantoAplicado)}`;
    $('srvSumResto').textContent = fmtMoney(s.resto);

    renderPaymentBuilder('srvPaymentBuilder', 'srv');
  }

  function clearServicioForm() {
    $('srvCitaSelect').value = '';
    $('srvPrecio').value = '';
    $('srvComision').value = '';
    $('srvDescuento').value = '';
    $('srvDescMotivo').value = '';
    $('srvDescripcion').value = '';
    $('srvAplicarAdelanto').checked = true;
    state.srvDescMode = '$';
    $('btnSrvDescMode').textContent = '$';
    state.srvMateriales = [];
    state.payments.srv = { mixto: false, metodo: 'Efectivo', split: { Efectivo: '', Tarjeta: '', Transferencia: '' } };
    renderServicioMateriales();
    updateServicioTotals();
  }

  async function submitCobrarServicio() {
    if (state.busy) return;
    const s = getServiceSummary();
    if (!$('srvEmpleado').value) return toast('Selecciona el empleado.', 'warn');
    if (s.precioBruto <= 0) return toast('Ingresa el precio total del servicio.', 'warn');
    if (s.descuentoExcede) {
      return toast('El descuento no puede superar el precio del servicio.', 'error');
    }
    if (s.adelantoAplicado > s.precio + 0.01) {
      return toast('El adelanto supera el total neto después de descuento.', 'error');
    }

    let pagos = [];
    try {
      pagos = validatePayments('srv', s.resto);
    } catch (err) {
      return toast(err.message, 'warn');
    }

    state.busy = true;
    const btn = $('btnCobrarServicio');
    btn.disabled = true;
    btn.textContent = 'Registrando...';
    const requestId = api.createRequestId();

    try {
      const res = await api.call(
        'cobrarServicio',
        {
          noEmp: $('srvEmpleado').value,
          servicio: state.srvTipo,
          descripcion: $('srvDescripcion').value.trim(),
          precioTotal: s.precioBruto,
          descuento: s.descuento,
          descuentoMotivo: $('srvDescMotivo').value.trim(),
          pctComision: $('srvComision').value,
          folioCita: $('srvCitaSelect').value,
          aplicarAdelanto: $('srvAplicarAdelanto').checked,
          materiales: state.srvMateriales.map((m) => ({ codigo: m.codigo, cantidad: m.cantidad })),
          pagos,
        },
        { requestId }
      );
      showReceipt('Servicio cobrado', [
        ['Folio servicio', `#${res.folioServicio}`],
        ...(res.folioCita ? [['Cita vinculada', res.folioCita]] : []),
        ['Servicio', state.srvTipo],
        ...(res.descuento > 0
          ? [
              ['Subtotal', fmtMoney(res.precioBruto)],
              ['Descuento', `-${fmtMoney(res.descuento)}`],
            ]
          : []),
        ['Total neto', fmtMoney(res.precioTotal)],
        ...(res.adelantoAplicado > 0 ? [['Adelanto aplicado', `-${fmtMoney(res.adelantoAplicado)}`]] : []),
        ['Cobrado al liquidar', fmtMoney(res.cobradoAlLiquidar)],
        ...(res.costoMaterial > 0 ? [['Costo material', fmtMoney(res.costoMaterial)]] : []),
        ['Base comisionable', fmtMoney(res.baseComisionable ?? Math.max(0, res.precioTotal - (res.costoMaterial || 0)))],
        ['Comisión emp.', fmtMoney(res.comision)],
        ['Registró', res.usuario],
      ], res.pagos);

      clearServicioForm();
      await loadAppData();
    } catch (err) {
      toast(err.message, 'error', 4500);
    } finally {
      state.busy = false;
      btn.disabled = false;
      btn.textContent = 'Cobrar servicio';
    }
  }

  /* ==================== TAB 2: POS QR PRODUCTOS ==================== */
  function getPosTotal() {
    return round2(state.posCart.reduce((s, i) => s + i.precioVenta * i.cantidad, 0));
  }

  function renderPosView() {
    const inv = state.data?.inventario || [];
    const cats = ['TODAS', ...new Set(inv.map((p) => p.categoria).filter(Boolean))];
    $('posCatChips').innerHTML = cats
      .map((c) => {
        const label = c === 'TODAS' ? 'Todas' : c.replace('PRODUCTOS ', 'Prod. ').replace('INSUMOS ', 'Ins. ');
        return `<button type="button" class="chip ${state.posCat === c ? 'active' : ''}" data-pos-cat="${esc(c)}" style="min-height:32px;font-size:12px;padding:4px 11px;">${esc(label)}</button>`;
      })
      .join('');
    $('posCatChips').querySelectorAll('[data-pos-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.posCat = btn.dataset.posCat;
        renderPosView();
      });
    });

    const q = state.posSearch.trim().toLowerCase();
    const filtered = inv.filter((p) => {
      if (state.posCat !== 'TODAS' && p.categoria !== state.posCat) return false;
      if (!q) return true;
      return (
        p.codigo.toLowerCase().includes(q) ||
        p.descripcion.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      $('posProductList').innerHTML = `<div class="empty-state"><strong>Sin productos</strong>No hay coincidencias con tu búsqueda.</div>`;
    } else {
      $('posProductList').innerHTML = filtered
        .map((p) => {
          const inCart = state.posCart.find((i) => i.codigo === p.codigo);
          const qty = inCart ? inCart.cantidad : 0;
          const stockBadge =
            p.existencia <= 0
              ? `<span class="badge badge-red">Agotado</span>`
              : p.existencia <= 2
              ? `<span class="badge badge-amber">Stock: ${p.existencia}</span>`
              : `<span class="badge badge-green">Stock: ${p.existencia}</span>`;
          return `
            <div class="product-item ${qty > 0 ? 'in-cart' : ''}">
              <div class="product-info">
                <div class="product-code">${esc(p.codigo)} · ${esc(p.tipo || 'Producto')}</div>
                <div class="product-name">${esc(p.descripcion)}</div>
                <div class="product-meta">
                  ${stockBadge}
                  <span class="product-price">${fmtMoney(p.precioVenta)}</span>
                </div>
              </div>
              <div>
                ${
                  qty === 0
                    ? `<button type="button" class="btn btn-primary btn-sm" data-pos-add="${esc(p.codigo)}" ${p.existencia <= 0 ? 'disabled' : ''}>+ Agregar</button>`
                    : `<div class="qty-control">
                        <button type="button" class="qty-btn" data-pos-dec="${esc(p.codigo)}">−</button>
                        <span class="qty-val">${qty}</span>
                        <button type="button" class="qty-btn" data-pos-add="${esc(p.codigo)}">+</button>
                      </div>`
                }
              </div>
            </div>`;
        })
        .join('');

      $('posProductList').querySelectorAll('[data-pos-add]').forEach((b) =>
        b.addEventListener('click', () => addProductToCart(b.dataset.posAdd))
      );
      $('posProductList').querySelectorAll('[data-pos-dec]').forEach((b) =>
        b.addEventListener('click', () => decProductFromCart(b.dataset.posDec))
      );
    }

    updateStickyBar();
    updateBadges();
  }

  function addProductToCart(code) {
    const prod = (state.data?.inventario || []).find(
      (p) => p.codigo.toUpperCase() === String(code || '').trim().toUpperCase()
    );
    if (!prod) {
      toast(`Código QR "${code}" no encontrado en Inventario.`, 'error');
      return false;
    }
    if (prod.existencia <= 0) {
      toast(`"${prod.descripcion}" está agotado.`, 'warn');
      return false;
    }
    const existing = state.posCart.find((i) => i.codigo === prod.codigo);
    if (existing) {
      if (existing.cantidad >= prod.existencia) {
        toast(`Stock máximo disponible de ${prod.codigo}: ${prod.existencia}`, 'warn');
        return false;
      }
      existing.cantidad++;
    } else {
      state.posCart.push({
        codigo: prod.codigo,
        descripcion: prod.descripcion,
        categoria: prod.categoria,
        precioVenta: prod.precioVenta,
        existencia: prod.existencia,
        cantidad: 1,
      });
    }
    renderPosView();
    return prod;
  }

  function decProductFromCart(code) {
    const idx = state.posCart.findIndex((i) => i.codigo === code);
    if (idx === -1) return;
    if (state.posCart[idx].cantidad <= 1) state.posCart.splice(idx, 1);
    else state.posCart[idx].cantidad--;
    renderPosView();
  }

  function getPosCheckoutSummary() {
    const subtotal = getPosTotal();
    const descuento = computeDiscount(subtotal, $('posDescuento'), state.posDescMode);
    const descuentoExcede = descuento > subtotal + 0.01;
    const total = Math.max(0, round2(subtotal - descuento));
    return { subtotal, descuento, descuentoExcede, total };
  }

  function updatePosCheckoutTotals() {
    const s = getPosCheckoutSummary();
    $('posDescPreview').textContent = s.descuento > 0
      ? (s.descuentoExcede ? 'Excede subtotal' : `−${fmtMoney(s.descuento)}`)
      : 'Opcional';
    $('posCheckoutSubtotal').textContent = fmtMoney(s.subtotal);
    $('posDescRow').classList.toggle('hidden', s.descuento <= 0);
    $('posCheckoutDesc').textContent = `-${fmtMoney(s.descuento)}`;
    $('posCheckoutTotal').textContent = fmtMoney(s.total);
    renderPaymentBuilder('posPaymentBuilder', 'pos');
  }

  function openPosCheckout() {
    if (state.posCart.length === 0) return;
    $('posCartSummaryList').innerHTML = state.posCart
      .map(
        (i) => `
      <div class="ledger-item" style="padding:8px 0;">
        <div>
          <div class="ledger-title">${esc(i.descripcion)}</div>
          <div class="ledger-meta mono">${esc(i.codigo)} · ${i.cantidad} × ${fmtMoney(i.precioVenta)}</div>
        </div>
        <div class="ledger-amount">${fmtMoney(i.cantidad * i.precioVenta)}</div>
      </div>`
      )
      .join('');
    $('posDescuento').value = '';
    $('posDescMotivo').value = '';
    state.posDescMode = '$';
    $('btnPosDescMode').textContent = '$';
    $('posNotas').value = '';
    state.payments.pos = { mixto: false, metodo: 'Efectivo', split: { Efectivo: '', Tarjeta: '', Transferencia: '' } };
    updatePosCheckoutTotals();
    openModal('modalPosCheckout');
  }

  async function submitPosSale() {
    if (state.busy) return;
    const s = getPosCheckoutSummary();
    if (s.descuentoExcede) {
      return toast('El descuento no puede superar el subtotal del carrito.', 'error');
    }
    let pagos = [];
    try {
      pagos = validatePayments('pos', s.total);
    } catch (err) {
      return toast(err.message, 'warn');
    }

    state.busy = true;
    const btn = $('btnConfirmPosSale');
    btn.disabled = true;
    btn.textContent = 'Cobrando...';
    const requestId = api.createRequestId();

    try {
      const res = await api.call(
        'cobrarPOS',
        {
          items: state.posCart.map((i) => ({ codigo: i.codigo, cantidad: i.cantidad })),
          descuento: s.descuento,
          descuentoMotivo: $('posDescMotivo').value.trim(),
          pagos,
          notas: $('posNotas').value.trim(),
        },
        { requestId }
      );
      closeModal('modalPosCheckout');
      state.posCart = [];
      showReceipt('Venta POS cobrada', [
        ['Ticket', res.idTicket],
        ['Artículos', String(res.totalArticulos)],
        ...(res.descuento > 0
          ? [
              ['Subtotal', fmtMoney(res.subtotalTicket)],
              ['Descuento', `-${fmtMoney(res.descuento)}`],
            ]
          : []),
        ['Total cobrado', fmtMoney(res.totalTicket)],
        ['Forma de pago', res.formaPago],
        ['Registró', res.usuario],
      ], res.pagos);
      await loadAppData();
    } catch (err) {
      toast(err.message, 'error', 4500);
    } finally {
      state.busy = false;
      btn.disabled = false;
      btn.textContent = 'Confirmar cobro';
    }
  }

  /* ==================== QR SCANNER ==================== */
  function openScanner(mode) {
    state.scannerMode = mode;
    $('scannerTitle').textContent = mode === 'pos' ? 'Escanear producto QR' : 'Escanear insumo QR';
    $('scannerFeedback').textContent = 'Apunta al QR de Etiquetas_QR';
    $('manualQrInput').value = '';
    openModal('modalScanner');
    qrScanner.start($('scannerVideo'), {
      continuous: mode === 'pos',
      onDetect: (code) => {
        if (mode === 'pos') {
          const prod = addProductToCart(code);
          if (prod) {
            $('scannerFeedback').textContent = `✓ +1 ${prod.descripcion} (${fmtMoney(prod.precioVenta)})`;
            toast(`Agregado: ${prod.descripcion}`, 'success', 1400);
          } else {
            $('scannerFeedback').textContent = `No encontrado: ${code}`;
          }
        } else {
          addMaterialByCode(code);
          closeModal('modalScanner');
        }
      },
      onError: (err) => {
        $('scannerFeedback').textContent = err.message;
      },
    });
  }

  /* ==================== TAB 3: CITAS Y ADELANTOS ==================== */
  function renderCitasView() {
    const filters = [
      { id: 'activas', label: 'Activas' },
      { id: 'adelanto', label: 'Con adelanto' },
      { id: 'realizadas', label: 'Realizadas' },
      { id: 'todas', label: 'Todas' },
    ];
    $('citasFilterChips').innerHTML = filters
      .map((f) => `<button type="button" class="chip ${state.citasFilter === f.id ? 'active' : ''}" data-citas-f="${f.id}" style="min-height:33px;font-size:12px;padding:4px 11px;flex-shrink:0;white-space:nowrap;">${f.label}</button>`)
      .join('');
    $('citasFilterChips').querySelectorAll('[data-citas-f]').forEach((b) =>
      b.addEventListener('click', () => {
        state.citasFilter = b.dataset.citasF;
        renderCitasView();
      })
    );

    const all = state.data?.citas || [];
    const filtered = all.filter((c) => {
      if (state.citasFilter === 'activas') return !['Realizada', 'Cancelada', 'No asistió'].includes(c.estado);
      if (state.citasFilter === 'adelanto') return c.adelantoVigente > 0 && c.estado !== 'Realizada';
      if (state.citasFilter === 'realizadas') return c.estado === 'Realizada';
      return true;
    });

    if (filtered.length === 0) {
      $('citasList').innerHTML = `<div class="empty-state"><strong>Sin citas en este filtro</strong>Toca "+ Cita" para agendar una nueva.</div>`;
      return;
    }

    $('citasList').innerHTML = filtered
      .map((c) => {
        const badgeCls =
          c.estado === 'Confirmada con Adelanto'
            ? 'badge-amber'
            : c.estado === 'Realizada'
            ? 'badge-green'
            : c.estado === 'Cancelada' || c.estado === 'No asistió'
            ? 'badge-red'
            : 'badge-neutral';
        const isClosed = ['Realizada', 'Cancelada', 'No asistió'].includes(c.estado);
        return `
          <div class="cita-card">
            <div class="cita-top">
              <div>
                <h3 class="cita-client">${esc(c.cliente)}</h3>
                <span class="cita-folio">Folio ${esc(c.folio)}${c.folioServicio ? ' · Srv #' + esc(c.folioServicio) : ''}</span>
              </div>
              <span class="badge ${badgeCls}">${esc(c.estado)}</span>
            </div>
            <div class="cita-details">
              <span><strong>${esc(c.servicio)}</strong></span>
              <span>${esc(c.fechaIso)} · ${esc(c.hora)}</span>
              <span>${c.duracion || 60} min</span>
              <span>${esc(c.noEmp)}</span>
              ${c.telefono ? `<span>Tel: ${esc(c.telefono)}</span>` : ''}
            </div>
            ${
              c.adelantoVigente > 0
                ? `<div class="cita-deposit-bar">
                    <span>Adelanto vigente (${esc(c.formaPagoAdelanto || 'Registrado')})</span>
                    <span class="mono">${fmtMoney(c.adelantoVigente)}</span>
                  </div>`
                : ''
            }
            ${
              !isClosed
                ? `<div class="cita-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-cita-cobrar="${esc(c.folio)}">Cobrar cita</button>
                    <button type="button" class="btn btn-outline btn-sm" data-cita-ad="${esc(c.folio)}">+ Adelanto</button>
                    <button type="button" class="btn btn-outline btn-sm" data-cita-edit="${esc(c.folio)}">Editar</button>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-cita-cancel="${esc(c.folio)}">Cancelar</button>
                  </div>`
                : ''
            }
          </div>`;
      })
      .join('');

    $('citasList').querySelectorAll('[data-cita-cobrar]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = all.find((x) => x.folio === b.dataset.citaCobrar);
        if (!c) return;
        $('srvCitaSelect').value = c.folio;
        if ((state.data?.empleados || []).some((e) => e.no === c.noEmp)) {
          $('srvEmpleado').value = c.noEmp;
        }
        state.srvTipo = c.servicio || state.srvTipo;
        $('srvDescripcion').value = `Cita ${c.folio} - ${c.cliente}`;
        $('srvAplicarAdelanto').checked = true;
        renderServicioView();
        switchTab('servicios');
        if (c.adelantoVigente > 0) {
          toast(`Adelanto de ${fmtMoney(c.adelantoVigente)} vinculado y listo para descontar.`, 'warn', 3500);
        }
      })
    );

    $('citasList').querySelectorAll('[data-cita-ad]').forEach((b) =>
      b.addEventListener('click', () => openAddAdelantoModal(b.dataset.citaAd))
    );

    $('citasList').querySelectorAll('[data-cita-edit]').forEach((b) =>
      b.addEventListener('click', () => openCitaModal(b.dataset.citaEdit))
    );

    $('citasList').querySelectorAll('[data-cita-cancel]').forEach((b) =>
      b.addEventListener('click', async () => {
        const folio = b.dataset.citaCancel;
        if (!confirm(`¿Cancelar la cita folio ${folio}?`)) return;
        try {
          await api.call('actualizarEstadoCita', { folioCita: folio, estado: 'Cancelada' }, { requestId: api.createRequestId() });
          toast('Cita cancelada.', 'success');
          await loadAppData();
        } catch (err) {
          toast(err.message, 'error');
        }
      })
    );
  }

  function renderSuggestionChips(containerId, refInputId, targetInputId, paymentKey, paymentWrapId) {
    const pcts = CFG.ADELANTO_SUGERENCIAS_PCT;
    $(containerId).innerHTML = pcts
      .map(
        (pct) => `<button type="button" class="chip chip-amber" style="min-height:31px;font-size:12px;padding:4px 10px;" data-sug-pct="${pct}">${pct}% sugerido</button>`
      )
      .join('');
    $(containerId).querySelectorAll('[data-sug-pct]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const refVal = Number($(refInputId).value || 0);
        if (refVal <= 0) return toast('Escribe primero un valor estimado (solo referencia).', 'warn');
        const suggested = Math.round((refVal * Number(btn.dataset.sugPct)) / 100);
        $(targetInputId).value = String(suggested);
        renderPaymentBuilder(paymentWrapId, paymentKey);
      });
    });
  }

  function openCitaModal(folio = '') {
    const emps = (state.data?.empleados || []).filter((e) => e.activo === 'S');
    $('citaServicio').innerHTML = (state.data?.serviciosCatalogo || CFG.SERVICIOS)
      .map((s) => `<option value="${esc(s)}">${esc(s)}</option>`)
      .join('');
    $('citaEmpleado').innerHTML = emps
      .map((e) => `<option value="${esc(e.no)}">${esc(e.nombre)}</option>`)
      .join('');

    const existing = folio ? (state.data?.citas || []).find((c) => c.folio === folio) : null;
    $('modalCitaTitle').textContent = existing ? `Editar cita ${existing.folio}` : 'Nueva cita';
    $('citaFolio').value = existing ? existing.folio : '';
    $('citaFecha').value = existing ? existing.fechaIso : state.data?.todayIso || '';
    $('citaHora').value = existing ? existing.hora : '13:00';
    $('citaCliente').value = existing ? existing.cliente : '';
    $('citaTelefono').value = existing ? existing.telefono : '';
    $('citaServicio').value = existing ? existing.servicio : 'Tatuaje';
    $('citaDuracion').value = existing ? existing.duracion || 60 : 60;
    $('citaEmpleado').value =
      existing && emps.some((e) => e.no === existing.noEmp) ? existing.noEmp : emps[0]?.no || '';

    $('citaConAdelanto').checked = false;
    $('citaAdelantoFields').classList.add('hidden');
    $('citaValorEstimado').value = '';
    $('citaAdelantoMonto').value = '';
    state.payments.cita = { mixto: false, metodo: 'Efectivo', split: { Efectivo: '', Tarjeta: '', Transferencia: '' } };

    renderSuggestionChips('citaSugChips', 'citaValorEstimado', 'citaAdelantoMonto', 'cita', 'citaAdelantoPaymentBuilder');
    renderPaymentBuilder('citaAdelantoPaymentBuilder', 'cita');
    openModal('modalCita');
  }

  async function submitGuardarCita() {
    if (state.busy) return;
    const cliente = $('citaCliente').value.trim();
    if (!cliente) return toast('Ingresa el nombre del cliente.', 'warn');
    if (!$('citaFecha').value || !$('citaHora').value) return toast('Indica fecha y hora.', 'warn');

    let adelantoPagos = [];
    if ($('citaConAdelanto').checked) {
      const monto = round2(Number($('citaAdelantoMonto').value || 0));
      if (monto > 0) {
        try {
          adelantoPagos = validatePayments('cita', monto);
        } catch (err) {
          return toast(err.message, 'warn');
        }
      }
    }

    state.busy = true;
    const btn = $('btnGuardarCita');
    btn.disabled = true;
    btn.textContent = 'Guardando...';
    const requestId = api.createRequestId();

    try {
      const res = await api.call(
        'guardarCita',
        {
          folio: $('citaFolio').value,
          fecha: $('citaFecha').value,
          hora: $('citaHora').value,
          duracion: Number($('citaDuracion').value || 60),
          cliente,
          telefono: $('citaTelefono').value.trim(),
          servicio: $('citaServicio').value,
          noEmp: $('citaEmpleado').value,
          adelantoPagos,
        },
        { requestId }
      );
      closeModal('modalCita');
      toast(
        res.adelantoNuevo > 0
          ? `Cita ${res.folio} guardada con adelanto de ${fmtMoney(res.adelantoNuevo)}.`
          : `Cita ${res.folio} guardada.`,
        'success'
      );
      await loadAppData();
    } catch (err) {
      toast(err.message, 'error', 4500);
    } finally {
      state.busy = false;
      btn.disabled = false;
      btn.textContent = 'Guardar cita';
    }
  }

  function openAddAdelantoModal(folio) {
    const c = (state.data?.citas || []).find((x) => x.folio === folio);
    if (!c) return;
    state.activeAdelantoCita = c;
    $('adCitaResumen').innerHTML = `
      <div style="font-weight:800;">${esc(c.cliente)} · ${esc(c.servicio)}</div>
      <div style="font-size:12.5px;margin-top:2px;">Folio ${esc(c.folio)} · Adelanto actual: <strong>${fmtMoney(c.adelantoVigente)}</strong></div>`;
    $('adValorRef').value = '';
    $('adMonto').value = '';
    state.payments.ad = { mixto: false, metodo: 'Efectivo', split: { Efectivo: '', Tarjeta: '', Transferencia: '' } };
    renderSuggestionChips('adSugChips', 'adValorRef', 'adMonto', 'ad', 'adPaymentBuilder');
    renderPaymentBuilder('adPaymentBuilder', 'ad');
    openModal('modalAdelanto');
  }

  async function submitRegistrarAdelanto() {
    if (state.busy || !state.activeAdelantoCita) return;
    const monto = round2(Number($('adMonto').value || 0));
    if (monto <= 0) return toast('Ingresa el monto del adelanto.', 'warn');
    let pagos = [];
    try {
      pagos = validatePayments('ad', monto);
    } catch (err) {
      return toast(err.message, 'warn');
    }

    state.busy = true;
    const btn = $('btnConfirmAdelanto');
    btn.disabled = true;
    btn.textContent = 'Registrando...';
    const requestId = api.createRequestId();

    try {
      const res = await api.call(
        'registrarAdelanto',
        { folioCita: state.activeAdelantoCita.folio, pagos },
        { requestId }
      );
      closeModal('modalAdelanto');
      showReceipt('Adelanto registrado', [
        ['Folio cita', res.folioCita],
        ['Cliente', state.activeAdelantoCita.cliente],
        ['Monto recibido', fmtMoney(res.montoRegistrado)],
        ['Adelanto vigente total', fmtMoney(res.adelantoTotalVigente)],
        ['Estado', 'Pendiente (se aplicará al cobrar)'],
      ], pagos);
      await loadAppData();
    } catch (err) {
      toast(err.message, 'error', 4500);
    } finally {
      state.busy = false;
      btn.disabled = false;
      btn.textContent = 'Registrar adelanto';
    }
  }

  /* ==================== TAB 4: MOVIMIENTOS Y ADELANTOS ==================== */
  function renderMovsView() {
    const today = state.data?.todayIso || '';
    const pagos = state.data?.pagosDetalle || [];
    const sumBy = (m) =>
      round2(pagos.filter((p) => p.fechaIso === today && p.metodo === m).reduce((a, p) => a + p.monto, 0));
    $('metricEfectivo').textContent = fmtMoneyShort(sumBy('Efectivo'));
    $('metricTarjeta').textContent = fmtMoneyShort(sumBy('Tarjeta'));
    $('metricTransf').textContent = fmtMoneyShort(sumBy('Transferencia'));

    const subs = [
      { id: 'pagos', label: 'Pagos' },
      { id: 'adelantos', label: 'Adelantos' },
      { id: 'servicios', label: 'Servicios' },
      { id: 'tickets', label: 'POS QR' },
    ];
    $('movsSubChips').innerHTML = subs
      .map((s) => `<button type="button" class="chip ${state.movsSub === s.id ? 'active' : ''}" data-mov-sub="${s.id}" style="min-height:33px;font-size:12px;padding:4px 12px;">${s.label}</button>`)
      .join('');
    $('movsSubChips').querySelectorAll('[data-mov-sub]').forEach((b) =>
      b.addEventListener('click', () => {
        state.movsSub = b.dataset.movSub;
        renderMovsView();
      })
    );

    const card = $('movsListCard');
    if (state.movsSub === 'pagos') {
      if (pagos.length === 0) {
        card.innerHTML = `<div class="empty-state"><strong>Sin pagos registrados aún</strong>Los cobros aparecerán aquí desglosados por método y usuario.</div>`;
        return;
      }
      card.innerHTML = pagos
        .slice(0, 40)
        .map(
          (p) => `
        <div class="ledger-item">
          <div>
            <div class="ledger-title">${esc(p.tipoOrigen)} · ${esc(p.idOrigen)}</div>
            <div class="ledger-meta">${esc(p.metodo)} · Por: <strong>${esc(p.usuarioId || '-')}</strong> · ${esc(p.fechaIso)}</div>
            ${p.notas ? `<div class="ledger-meta">${esc(p.notas)}</div>` : ''}
          </div>
          <div class="ledger-amount">${fmtMoney(p.monto)}</div>
        </div>`
        )
        .join('');
    } else if (state.movsSub === 'adelantos') {
      const ads = (state.data?.adelantos || []).slice().reverse();
      if (ads.length === 0) {
        card.innerHTML = `<div class="empty-state"><strong>Sin adelantos</strong>Los adelantos de citas aparecerán aquí.</div>`;
        return;
      }
      card.innerHTML = ads
        .map((a) => {
          const isActivo = ['pendiente', 'vigente'].includes(a.estado.toLowerCase());
          return `
          <div class="ledger-item">
            <div>
              <div class="ledger-title">${esc(a.cliente)} · ${esc(a.servicio)}</div>
              <div class="ledger-meta mono">Folio ${esc(a.folio)} · ${esc(a.formaPago)} · ${esc(a.fechaIso)}</div>
              <div style="margin-top:4px;">
                <span class="badge ${isActivo ? 'badge-amber' : 'badge-green'}">${esc(a.estado)}${a.folioServicio ? ' → Srv #' + esc(a.folioServicio) : ''}</span>
              </div>
            </div>
            <div class="ledger-amount">${fmtMoney(a.monto)}</div>
          </div>`;
        })
        .join('');
    } else if (state.movsSub === 'servicios') {
      const srvs = state.data?.serviciosRecientes || [];
      if (srvs.length === 0) {
        card.innerHTML = `<div class="empty-state"><strong>Sin servicios cobrados</strong>Los servicios registrados aparecerán aquí.</div>`;
        return;
      }
      card.innerHTML = srvs
        .map(
          (s) => `
        <div class="ledger-item">
          <div>
            <div class="ledger-title">#${esc(s.folio)} · ${esc(s.servicio)}</div>
          <div class="ledger-meta">${esc(s.noEmp)} · ${esc(s.formaPago)} · ${esc(s.fechaIso)}${s.adelantoAplicado > 0 ? ' · Adel. ' + fmtMoney(s.adelantoAplicado) : ''}${s.descuento > 0 ? ' · Desc. -' + fmtMoney(s.descuento) : ''}${s.comision > 0 ? ' · Com. ' + fmtMoney(s.comision) : ''}</div>
            ${s.descripcion ? `<div class="ledger-meta">${esc(s.descripcion)}</div>` : ''}
          </div>
          <div class="ledger-amount">
            ${fmtMoney(s.precioTotal > 0 ? s.precioTotal : s.cobradoAlLiquidar)}
            ${s.precioTotal === 0 && s.formaPago !== 'Cortesía' ? '<div class="ledger-meta">Pago mixto</div>' : ''}
          </div>
        </div>`
        )
        .join('');
    } else {
      const tks = state.data?.ticketsRecientes || [];
      if (tks.length === 0) {
        card.innerHTML = `<div class="empty-state"><strong>Sin tickets POS</strong>Las ventas con QR aparecerán aquí.</div>`;
        return;
      }
      card.innerHTML = tks
        .map(
          (t) => `
        <div class="ledger-item">
          <div>
            <div class="ledger-title">${esc(t.idTicket)} · ${esc(t.formaPago)}</div>
            <div class="ledger-meta">${esc(t.fechaHora)}${t.descuento > 0 ? ' · Desc. -' + fmtMoney(t.descuento) : ''}</div>
            ${t.notas ? `<div class="ledger-meta">${esc(t.notas)}</div>` : ''}
          </div>
          <div class="ledger-amount">${fmtMoney(t.totalTicket)}</div>
        </div>`
        )
        .join('');
    }
  }

  /* ==================== TAB 5: ADMIN & CONFIG ==================== */
  async function loadAdminUsers() {
    try {
      const users = await api.call('listarUsuarios');
      state.adminUsers = users || [];
      $('adminUsersList').innerHTML = state.adminUsers
        .map(
          (u) => `
        <div class="ledger-item" style="padding:9px 0;">
          <div>
            <div class="ledger-title">${esc(u.usuarioId)} · ${esc(u.nombre.split(' ').slice(0, 2).join(' '))}</div>
            <div class="ledger-meta">${esc(u.rol)} · ${u.activo ? 'Activo' : 'Inactivo'}${u.ultimoAcceso ? ' · ' + esc(u.ultimoAcceso) : ''}</div>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-adm-edit="${esc(u.usuarioId)}">Editar</button>
        </div>`
        )
        .join('');
      $('adminUsersList').querySelectorAll('[data-adm-edit]').forEach((b) =>
        b.addEventListener('click', () => openUserAdminModal(b.dataset.admEdit))
      );
    } catch (err) {
      $('adminUsersList').innerHTML = `<div class="text-muted">${esc(err.message)}</div>`;
    }
  }

  function openUserAdminModal(uid = '') {
    const u = uid ? state.adminUsers.find((x) => x.usuarioId === uid) : null;
    $('modalUserAdminTitle').textContent = u ? `Editar ${u.usuarioId}` : 'Nuevo usuario';
    $('admUserId').value = u ? u.usuarioId : '';
    $('admUserId').disabled = Boolean(u);
    $('admNoEmp').value = u ? u.noEmpleado : '';
    $('admNombre').value = u ? u.nombre : '';
    $('admRol').value = u ? u.rol : 'STAFF';
    $('admPin').value = '';
    $('admActivo').checked = u ? u.activo : true;
    openModal('modalUserAdmin');
  }

  async function submitAdminUser() {
    const uid = $('admUserId').value.trim().toUpperCase();
    const nombre = $('admNombre').value.trim();
    if (!uid || !nombre) return toast('ID y nombre son obligatorios.', 'warn');
    try {
      await api.call('guardarUsuario', {
        usuarioId: uid,
        noEmpleado: $('admNoEmp').value.trim().toUpperCase(),
        nombre,
        rol: $('admRol').value,
        pin: $('admPin').value.trim(),
        activo: $('admActivo').checked,
      });
      closeModal('modalUserAdmin');
      toast('Usuario guardado.', 'success');
      loadAdminUsers();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  /* ==================== RECEIPT ==================== */
  function showReceipt(title, rows, pagos = []) {
    const pagoLines =
      pagos && pagos.length
        ? pagos.map((p) => `<div class="summary-line"><span>Pago · ${esc(p.metodo)}</span><span class="mono">${fmtMoney(p.monto)}</span></div>`).join('')
        : '';
    $('receiptContent').innerHTML = `
      <div class="receipt-header">
        <div class="receipt-check">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
        </div>
        <h3 style="margin:0;font-size:18px;font-weight:800;">${esc(title)}</h3>
        <div class="text-muted" style="font-size:12px;">Registrado sin duplicación</div>
      </div>
      <div class="summary-lines">
        ${rows.map(([k, v]) => `<div class="summary-line"><span>${esc(k)}</span><span class="mono fw-700">${esc(v)}</span></div>`).join('')}
        ${pagoLines ? '<div class="divider" style="margin:8px 0;"></div>' + pagoLines : ''}
      </div>`;
    openModal('modalReceipt');
  }

  /* ==================== EVENTOS ==================== */
  function bindEvents() {
    // Cerrar modales
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd) closeModal(bd.id);
      });
    });

    // Keypad login
    $('loginKeypad').querySelectorAll('.key-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.key;
        if (k === 'clear') state.loginPin = '';
        else if (k === 'back') state.loginPin = state.loginPin.slice(0, -1);
        else if (state.loginPin.length < 8) state.loginPin += k;
        renderPinDots();
      });
    });
    $('btnLoginSubmit').addEventListener('click', submitLogin);

    // Conexión desde login o cuenta
    $('btnOpenConnectFromLogin').addEventListener('click', () => {
      $('inputApiUrl').value = api.getApiUrl();
      openModal('modalConnect');
    });
    $('btnOpenConnectModal').addEventListener('click', () => {
      $('inputApiUrl').value = api.getApiUrl();
      openModal('modalConnect');
    });
    $('btnTestAndSaveUrl').addEventListener('click', async () => {
      const url = $('inputApiUrl').value.trim();
      const btn = $('btnTestAndSaveUrl');
      btn.disabled = true;
      btn.textContent = 'Probando conexión...';
      try {
        await api.testConnection(url);
        api.setApiUrl(url);
        closeModal('modalConnect');
        toast('Conectado a Google Sheets. Inicia sesión.', 'success');
        initLoginScreen();
      } catch (err) {
        toast(err.message, 'error', 4500);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Probar y conectar';
      }
    });
    $('btnUseDemoMode').addEventListener('click', () => {
      api.setApiUrl('');
      closeModal('modalConnect');
      toast('Modo demo local activado.', 'warn');
      initLoginScreen();
    });

    // Sync
    $('btnSync').addEventListener('click', () => loadAppData(true));

    // Bottom Nav
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Servicio events
    $('srvCitaSelect').addEventListener('change', () => {
      const c = (state.data?.citas || []).find((x) => x.folio === $('srvCitaSelect').value);
      if (c) {
        if ((state.data?.empleados || []).some((e) => e.no === c.noEmp)) $('srvEmpleado').value = c.noEmp;
        state.srvTipo = c.servicio || state.srvTipo;
        $('srvDescripcion').value = `Cita ${c.folio} - ${c.cliente}`;
        $('srvAplicarAdelanto').checked = true;
        renderServicioView();
      } else {
        updateServicioTotals();
      }
    });
    $('srvAplicarAdelanto').addEventListener('change', updateServicioTotals);
    $('srvEmpleado').addEventListener('change', updateServicioTotals);
    $('srvPrecio').addEventListener('input', updateServicioTotals);
    $('srvComision').addEventListener('input', updateServicioTotals);
    $('srvDescuento').addEventListener('input', updateServicioTotals);
    $('btnSrvDescMode').addEventListener('click', () => {
      state.srvDescMode = state.srvDescMode === '$' ? '%' : '$';
      $('btnSrvDescMode').textContent = state.srvDescMode;
      updateServicioTotals();
    });
    $('btnClearServicio').addEventListener('click', clearServicioForm);
    $('btnAddMat').addEventListener('click', () => {
      const code = $('srvMatSelect').value;
      if (code) {
        addMaterialByCode(code);
        $('srvMatSelect').value = '';
      }
    });
    $('btnScanMatQR').addEventListener('click', () => openScanner('material'));
    $('btnCobrarServicio').addEventListener('click', submitCobrarServicio);

    // POS events
    $('btnOpenPosScanner').addEventListener('click', () => openScanner('pos'));
    $('btnClearCart').addEventListener('click', () => {
      state.posCart = [];
      renderPosView();
    });
    $('posSearch').addEventListener('input', (e) => {
      state.posSearch = e.target.value;
      renderPosView();
    });
    $('posDescuento').addEventListener('input', updatePosCheckoutTotals);
    $('btnPosDescMode').addEventListener('click', () => {
      state.posDescMode = state.posDescMode === '$' ? '%' : '$';
      $('btnPosDescMode').textContent = state.posDescMode;
      updatePosCheckoutTotals();
    });
    $('btnOpenPosCheckout').addEventListener('click', openPosCheckout);
    $('btnConfirmPosSale').addEventListener('click', submitPosSale);

    // Manual QR add
    $('btnManualQrAdd').addEventListener('click', () => {
      const code = $('manualQrInput').value.trim();
      if (!code) return;
      if (state.scannerMode === 'pos') {
        if (addProductToCart(code)) {
          toast(`Agregado: ${code.toUpperCase()}`, 'success', 1500);
          $('manualQrInput').value = '';
        }
      } else {
        addMaterialByCode(code);
        closeModal('modalScanner');
      }
    });

    // Citas events
    $('btnNuevaCita').addEventListener('click', () => openCitaModal(''));
    $('citaConAdelanto').addEventListener('change', (e) => {
      $('citaAdelantoFields').classList.toggle('hidden', !e.target.checked);
    });
    $('citaAdelantoMonto').addEventListener('input', () => renderPaymentBuilder('citaAdelantoPaymentBuilder', 'cita'));
    $('btnGuardarCita').addEventListener('click', submitGuardarCita);
    $('adMonto').addEventListener('input', () => renderPaymentBuilder('adPaymentBuilder', 'ad'));
    $('btnConfirmAdelanto').addEventListener('click', submitRegistrarAdelanto);

    // Cuenta / Admin
    $('btnOpenChangePin').addEventListener('click', () => {
      $('pinOld').value = '';
      $('pinNew').value = '';
      openModal('modalChangePin');
    });
    $('btnSaveNewPin').addEventListener('click', async () => {
      try {
        const res = await api.call('cambiarPin', {
          pinActual: $('pinOld').value.trim(),
          pinNuevo: $('pinNew').value.trim(),
        });
        closeModal('modalChangePin');
        toast(res.message || 'PIN actualizado.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    $('btnLogout').addEventListener('click', async () => {
      await api.call('logout').catch(() => {});
      api.clearSession();
      initLoginScreen();
    });
    $('btnResetDemo').addEventListener('click', () => {
      if (!confirm('¿Reiniciar los datos de prueba locales?')) return;
      api.resetDemoData();
      toast('Datos de prueba reiniciados.', 'success');
      loadAppData();
    });
    $('btnNewUser').addEventListener('click', () => openUserAdminModal(''));
    $('btnSaveAdminUser').addEventListener('click', submitAdminUser);
    $('btnFixBalance').addEventListener('click', async () => {
      if (!confirm('¿Actualizar las fórmulas Balance!C36:C38 ("Otros ingresos") y Balance!C42 ("Pendiente" + "Vigente")?')) return;
      try {
        const res = await api.call('repararFormulasBalance');
        toast(res.message || 'Fórmulas actualizadas.', 'success', 4000);
      } catch (err) {
        toast(err.message, 'error', 4500);
      }
    });
  }

  /* ==================== ARRANQUE ==================== */
  async function boot() {
    bindEvents();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    if (api.getUser() && api.getToken()) {
      $('loginScreen').classList.add('hidden');
      $('mainApp').classList.remove('hidden');
      await loadAppData(true);
    } else {
      await initLoginScreen();
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
