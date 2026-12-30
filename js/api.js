/**
 * Cliente API para Control Negocio POS.
 * - Modo EN VIVO: se comunica con Google Apps Script (/exec) usando
 *   text/plain;charset=utf-8 para evitar errores CORS preflight en iOS y Android.
 * - Modo DEMO: simula localmente el comportamiento exacto de Code.gs usando los
 *   datos reales de ejemplo de Control_Negocio para probar todo al instante.
 */
(function () {
  const CFG = window.APP_CONFIG;

  function uuid() {
    if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'req-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function round2(n) {
    return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function nowStamp() {
    return new Date().toLocaleString('es-MX', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  }

  function shortId(prefix) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return (prefix ? prefix + '-' : '') + s;
  }

  function createSeedDemoDb() {
    const today = todayIso();
    return {
      usuarios: [
        { usuarioId: 'ADMIN', nombre: 'Administrador Demo', noEmpleado: 'ADM1', rol: 'ADMIN', pin: '1234', activo: true, ultimoAcceso: '' },
        { usuarioId: 'BARB1', nombre: 'Barbero 1', noEmpleado: 'BARB1', rol: 'STAFF', pin: '1111', activo: true, ultimoAcceso: '' },
        { usuarioId: 'BARB2', nombre: 'Barbero 2', noEmpleado: 'BARB2', rol: 'STAFF', pin: '2222', activo: true, ultimoAcceso: '' },
        { usuarioId: 'TAT1', nombre: 'Tatuador 1', noEmpleado: 'TAT1', rol: 'STAFF', pin: '3333', activo: true, ultimoAcceso: '' },
      ],
      empleados: [
        { no: 'BARB1', nombre: 'Barbero 1', puesto: 'BARBERO', entrada: '12:30', salida: '19:30', dias: 'LUN-DOM', sueldoBase: 0, pctComision: 64, activo: 'S' },
        { no: 'BARB2', nombre: 'Barbero 2', puesto: 'BARBERO', entrada: '12:30', salida: '19:30', dias: 'LUN-DOM', sueldoBase: 0, pctComision: 64, activo: 'S' },
        { no: 'TAT1', nombre: 'Tatuador 1', puesto: 'TATUADOR', entrada: '12:30', salida: '21:00', dias: 'LUN-DOM', sueldoBase: 0, pctComision: 70, activo: 'S' },
        { no: 'ADM1', nombre: 'Administrador Demo', puesto: 'ADMON', entrada: '12:30', salida: '21:00', dias: 'LUN-DOM', sueldoBase: 0, pctComision: 90, activo: 'S' },
      ],
      inventario: [
        { codigo: 'CAR5', descripcion: 'CARTUCHO 5MM', categoria: 'INSUMOS TATUAJES', unidad: '1', existencia: 2, costo: 5, precioVenta: 10, tipo: 'Insumo' },
        { codigo: 'CAR7', descripcion: 'CARTUCHO 7MM', categoria: 'INSUMOS TATUAJES', unidad: '1', existencia: 4, costo: 8, precioVenta: 12, tipo: 'Insumo' },
      ],
      citas: [
        {
          folio: 'C-DEMO01',
          fechaIso: today,
          hora: '14:00',
          duracion: 60,
          cliente: 'Cliente Demo',
          telefono: '5500000000',
          servicio: 'Tatuaje',
          noEmp: 'ADM1',
          empleado: 'Administrador Demo',
          adelantoVigente: 500,
          estado: 'Confirmada con Adelanto',
          folioServicio: '',
          formaPagoAdelanto: 'Efectivo',
        },
        {
          folio: 'C-DEMO02',
          fechaIso: today,
          hora: '17:00',
          duracion: 60,
          cliente: 'Cliente Ejemplo 2',
          telefono: '',
          servicio: 'Corte',
          noEmp: 'BARB1',
          empleado: 'Barbero 1',
          adelantoVigente: 0,
          estado: 'Realizada',
          folioServicio: '1',
          formaPagoAdelanto: '',
        },
      ],
      adelantos: [
        {
          folio: 'C-DEMO01',
          fechaIso: today,
          cliente: 'Cliente Demo',
          servicio: 'Tatuaje',
          monto: 500,
          formaPago: 'Efectivo',
          estado: 'Vigente',
          folioServicio: '',
        },
      ],
      serviciosRecientes: [],
      ticketsRecientes: [
        {
          idTicket: 'T-DEMO01',
          fechaHora: nowStamp(),
          formaPago: 'Tarjeta',
          estado: 'Cobrado',
          totalTicket: 42,
          notas: 'Ejemplo demo (CAR7 x1, CAR5 x3)',
        },
      ],
      pagosDetalle: [
        {
          idPago: 'P-DEMO1',
          tipoOrigen: 'ADELANTO',
          idOrigen: 'C-DEMO01',
          fechaIso: today,
          fechaHora: nowStamp(),
          metodo: 'Efectivo',
          monto: 500,
          usuarioId: 'ADMIN',
          usuarioNombre: 'Administrador Demo',
          notas: 'Adelanto cita C-DEMO01 (Cliente Demo)',
        },
        {
          idPago: 'P-DEMO2',
          tipoOrigen: 'POS',
          idOrigen: 'T-DEMO01',
          fechaIso: today,
          fechaHora: nowStamp(),
          metodo: 'Tarjeta',
          monto: 42,
          usuarioId: 'ADMIN',
          usuarioNombre: 'Administrador Demo',
          notas: 'Ticket T-DEMO01 (2 arts.)',
        },
      ],
      logTx: {},
    };
  }

  function loadDemoDb() {
    try {
      const raw = localStorage.getItem(CFG.STORAGE_KEY_DEMO_DB);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    const seed = createSeedDemoDb();
    saveDemoDb(seed);
    return seed;
  }

  function saveDemoDb(db) {
    try {
      localStorage.setItem(CFG.STORAGE_KEY_DEMO_DB, JSON.stringify(db));
    } catch (e) {}
  }

  class ApiClient {
    constructor() {
      this.apiUrl = this._readApiUrl();
      this.session = this._readSession();
    }

    _readApiUrl() {
      const saved = (localStorage.getItem(CFG.STORAGE_KEY_API_URL) || '').trim();
      return saved || (CFG.DEFAULT_API_URL || '').trim();
    }

    _readSession() {
      try {
        const raw = localStorage.getItem(CFG.STORAGE_KEY_SESSION);
        if (!raw) return null;
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }

    isLive() {
      return Boolean(this.apiUrl && this.apiUrl.startsWith('https://'));
    }

    getApiUrl() {
      return this.apiUrl;
    }

    setApiUrl(url) {
      const clean = (url || '').trim();
      this.apiUrl = clean;
      if (clean) localStorage.setItem(CFG.STORAGE_KEY_API_URL, clean);
      else localStorage.removeItem(CFG.STORAGE_KEY_API_URL);
      // Limpiar sesión al cambiar de modo/servidor
      this.clearSession();
    }

    setSession(session) {
      this.session = session;
      if (session) localStorage.setItem(CFG.STORAGE_KEY_SESSION, JSON.stringify(session));
      else localStorage.removeItem(CFG.STORAGE_KEY_SESSION);
    }

    clearSession() {
      this.session = null;
      localStorage.removeItem(CFG.STORAGE_KEY_SESSION);
    }

    getUser() {
      return this.session ? this.session.user : null;
    }

    getToken() {
      return this.session ? this.session.token : '';
    }

    resetDemoData() {
      localStorage.removeItem(CFG.STORAGE_KEY_DEMO_DB);
      loadDemoDb();
    }

    createRequestId() {
      return uuid();
    }

    async testConnection(url) {
      const target = (url || '').trim();
      if (!target.startsWith('https://script.google.com/')) {
        throw new Error('La URL debe empezar con https://script.google.com/macros/s/...');
      }
      const res = await fetch(target, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'ping' }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Respuesta inválida de Apps Script.');
      return json;
    }

    async call(action, payload = {}, options = {}) {
      if (this.isLive()) {
        return this._callLive(action, payload, options);
      }
      return this._callDemo(action, payload);
    }

    async _callLive(action, payload, options) {
      const body = Object.assign(
        { action, token: this.getToken() || '' },
        payload
      );
      if (options.requestId) body.requestId = options.requestId;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const res = await fetch(this.apiUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        const text = await res.text();
        let json;
        try {
          json = JSON.parse(text);
        } catch (e) {
          throw new Error('El servidor respondió un formato inesperado. Verifica que la Web App sea pública ("Cualquier persona").');
        }
        if (!json.ok) {
          const err = new Error(json.error || 'Error en la operación.');
          err.code = json.code || 'ERROR';
          throw err;
        }
        return json.data;
      } catch (err) {
        if (err.name === 'AbortError') {
          throw new Error('La conexión tardó demasiado. Puedes reintentar sin riesgo de duplicar (protegido con ID único).');
        }
        throw err;
      } finally {
        clearTimeout(timeout);
      }
    }

    /* ---------------- MODO DEMO LOCAL ---------------- */
    async _callDemo(action, payload) {
      await new Promise((r) => setTimeout(r, 120));
      const db = loadDemoDb();
      const sessionUser = this.getUser();

      if (action === 'ping') {
        return { ok: true, service: 'Modo Demo Local', timestamp: nowStamp() };
      }

      if (action === 'listUsersPublic') {
        return db.usuarios
          .filter((u) => u.activo)
          .map((u) => ({ usuarioId: u.usuarioId, nombre: u.nombre, noEmpleado: u.noEmpleado, rol: u.rol }));
      }

      if (action === 'login') {
        const u = db.usuarios.find(
          (x) => x.usuarioId.toUpperCase() === String(payload.usuarioId || '').toUpperCase()
        );
        if (!u) throw new Error('Usuario no encontrado.');
        if (!u.activo) throw new Error('Usuario desactivado.');
        if (String(u.pin) !== String(payload.pin || '').trim()) {
          throw new Error('PIN incorrecto.');
        }
        u.ultimoAcceso = nowStamp();
        saveDemoDb(db);
        return {
          token: 'demo-' + uuid(),
          user: { usuarioId: u.usuarioId, nombre: u.nombre, noEmpleado: u.noEmpleado, rol: u.rol },
        };
      }

      if (action === 'logout') return { ok: true };

      if (!sessionUser) {
        const err = new Error('Inicia sesión para continuar.');
        err.code = 'AUTH_REQUIRED';
        throw err;
      }

      if (action === 'bootstrap') {
        return {
          user: sessionUser,
          serverTime: nowStamp(),
          todayIso: todayIso(),
          empleados: db.empleados,
          inventario: db.inventario,
          citas: db.citas,
          adelantos: db.adelantos,
          serviciosRecientes: db.serviciosRecientes,
          ticketsRecientes: db.ticketsRecientes,
          pagosDetalle: db.pagosDetalle,
          serviciosCatalogo: CFG.SERVICIOS,
          metodosPago: CFG.METODOS_PAGO,
        };
      }

      if (action === 'listarUsuarios') {
        if (sessionUser.rol !== 'ADMIN') throw new Error('Solo ADMIN puede ver usuarios.');
        return db.usuarios.map((u) => ({
          usuarioId: u.usuarioId,
          nombre: u.nombre,
          noEmpleado: u.noEmpleado,
          rol: u.rol,
          activo: u.activo,
          ultimoAcceso: u.ultimoAcceso,
        }));
      }

      if (action === 'cambiarPin') {
        const u = db.usuarios.find((x) => x.usuarioId === sessionUser.usuarioId);
        if (!u || String(u.pin) !== String(payload.pinActual)) {
          throw new Error('Tu PIN actual es incorrecto.');
        }
        if (!/^\d{4,8}$/.test(String(payload.pinNuevo || ''))) {
          throw new Error('El nuevo PIN debe tener entre 4 y 8 dígitos.');
        }
        u.pin = String(payload.pinNuevo);
        saveDemoDb(db);
        return { ok: true, message: 'PIN actualizado (Modo Demo).' };
      }

      if (action === 'guardarUsuario') {
        if (sessionUser.rol !== 'ADMIN') throw new Error('Solo ADMIN puede editar usuarios.');
        const uid = String(payload.usuarioId || '').trim().toUpperCase();
        const existing = db.usuarios.find((u) => u.usuarioId === uid);
        if (existing) {
          existing.nombre = payload.nombre || existing.nombre;
          existing.noEmpleado = payload.noEmpleado || existing.noEmpleado;
          existing.rol = payload.rol || existing.rol;
          existing.activo = payload.activo !== false;
          if (payload.pin) existing.pin = String(payload.pin);
        } else {
          if (!/^\d{4,8}$/.test(String(payload.pin || ''))) throw new Error('Indica un PIN de 4 a 8 dígitos.');
          db.usuarios.push({
            usuarioId: uid,
            nombre: payload.nombre,
            noEmpleado: payload.noEmpleado || uid,
            rol: payload.rol || 'STAFF',
            pin: String(payload.pin),
            activo: payload.activo !== false,
            ultimoAcceso: '',
          });
        }
        saveDemoDb(db);
        return { ok: true, usuarioId: uid };
      }

      // Idempotencia en demo
      const reqId = payload.requestId;
      if (reqId && db.logTx[reqId]) {
        return Object.assign({}, db.logTx[reqId], { duplicatePrevented: true });
      }

      if (action === 'guardarCita') {
        const emp = db.empleados.find((e) => e.no === String(payload.noEmp || '').toUpperCase());
        if (!emp) throw new Error('Selecciona un empleado válido.');
        if (!payload.cliente) throw new Error('El nombre del cliente es obligatorio.');

        const pagos = (payload.adelantoPagos || []).filter((p) => Number(p.monto) > 0);
        const nuevoAdelanto = round2(pagos.reduce((a, p) => a + Number(p.monto), 0));

        let cita = payload.folio ? db.citas.find((c) => c.folio === payload.folio) : null;
        const folio = cita ? cita.folio : shortId('C');
        if (cita && cita.estado === 'Realizada') throw new Error('Esta cita ya fue cobrada.');

        if (pagos.length > 0) {
          pagos.forEach((p) => {
            db.adelantos.push({
              folio,
              fechaIso: payload.fecha || todayIso(),
              cliente: payload.cliente,
              servicio: payload.servicio,
              monto: round2(p.monto),
              formaPago: p.metodo,
              estado: 'Pendiente',
              folioServicio: '',
            });
            db.pagosDetalle.unshift({
              idPago: shortId('P'),
              tipoOrigen: 'ADELANTO',
              idOrigen: folio,
              fechaIso: payload.fecha || todayIso(),
              fechaHora: nowStamp(),
              metodo: p.metodo,
              monto: round2(p.monto),
              usuarioId: sessionUser.usuarioId,
              usuarioNombre: sessionUser.nombre,
              notas: `Adelanto cita ${folio} (${payload.cliente})`,
            });
          });
        }

        const activos = db.adelantos.filter(
          (a) => a.folio === folio && ['pendiente', 'vigente'].includes(a.estado.toLowerCase())
        );
        const totalAd = round2(activos.reduce((s, a) => s + a.monto, 0));
        const metodosUnicos = [...new Set(activos.map((a) => a.formaPago))];
        const formaRes = metodosUnicos.length > 1 ? 'Mixto' : metodosUnicos[0] || '';
        const estado = totalAd > 0 ? 'Confirmada con Adelanto' : 'Agendada';

        const obj = {
          folio,
          fechaIso: payload.fecha || todayIso(),
          hora: payload.hora || '13:00',
          duracion: Number(payload.duracion || 60),
          cliente: payload.cliente,
          telefono: payload.telefono || '',
          servicio: payload.servicio,
          noEmp: emp.no,
          empleado: emp.nombre,
          adelantoVigente: totalAd,
          estado,
          folioServicio: cita ? cita.folioServicio : '',
          formaPagoAdelanto: formaRes,
        };
        if (cita) Object.assign(cita, obj);
        else db.citas.unshift(obj);

        const res = { refId: folio, folio, estado, adelantoVigente: totalAd, adelantoNuevo: nuevoAdelanto, formaPagoAdelanto: formaRes };
        if (reqId) db.logTx[reqId] = res;
        saveDemoDb(db);
        return res;
      }

      if (action === 'registrarAdelanto') {
        const cita = db.citas.find((c) => c.folio === payload.folioCita);
        if (!cita) throw new Error('Cita no encontrada.');
        if (['Realizada', 'Cancelada', 'No asistió'].includes(cita.estado)) {
          throw new Error(`No se pueden registrar adelantos en cita ${cita.estado}.`);
        }
        const pagos = (payload.pagos || []).filter((p) => Number(p.monto) > 0);
        if (pagos.length === 0) throw new Error('Ingresa un monto mayor a $0.');
        const fecha = payload.fecha || todayIso();
        pagos.forEach((p) => {
          db.adelantos.push({
            folio: cita.folio,
            fechaIso: fecha,
            cliente: cita.cliente,
            servicio: cita.servicio,
            monto: round2(p.monto),
            formaPago: p.metodo,
            estado: 'Pendiente',
            folioServicio: '',
          });
          db.pagosDetalle.unshift({
            idPago: shortId('P'),
            tipoOrigen: 'ADELANTO',
            idOrigen: cita.folio,
            fechaIso: fecha,
            fechaHora: nowStamp(),
            metodo: p.metodo,
            monto: round2(p.monto),
            usuarioId: sessionUser.usuarioId,
            usuarioNombre: sessionUser.nombre,
            notas: `Adelanto cita ${cita.folio} (${cita.cliente})`,
          });
        });
        const activos = db.adelantos.filter(
          (a) => a.folio === cita.folio && ['pendiente', 'vigente'].includes(a.estado.toLowerCase())
        );
        cita.adelantoVigente = round2(activos.reduce((s, a) => s + a.monto, 0));
        const ms = [...new Set(activos.map((a) => a.formaPago))];
        cita.formaPagoAdelanto = ms.length > 1 ? 'Mixto' : ms[0] || '';
        cita.estado = 'Confirmada con Adelanto';
        const res = {
          refId: cita.folio,
          folioCita: cita.folio,
          montoRegistrado: round2(pagos.reduce((s, p) => s + Number(p.monto), 0)),
          adelantoTotalVigente: cita.adelantoVigente,
        };
        if (reqId) db.logTx[reqId] = res;
        saveDemoDb(db);
        return res;
      }

      if (action === 'actualizarEstadoCita') {
        const cita = db.citas.find((c) => c.folio === payload.folioCita);
        if (!cita) throw new Error('Cita no encontrada.');
        if (cita.estado === 'Realizada') throw new Error('Cita ya cobrada.');
        cita.estado = payload.estado;
        const res = { refId: cita.folio, folioCita: cita.folio, estado: cita.estado };
        if (reqId) db.logTx[reqId] = res;
        saveDemoDb(db);
        return res;
      }

      if (action === 'cobrarServicio') {
        const emp = db.empleados.find((e) => e.no === String(payload.noEmp || '').toUpperCase());
        if (!emp) throw new Error('Selecciona un empleado válido.');
        const precioBruto = round2(payload.precioTotal);
        if (precioBruto <= 0) throw new Error('El precio total debe ser mayor a $0.');
        const descuento = round2(Math.max(0, Number(payload.descuento || 0)));
        if (descuento > precioBruto + 0.01) throw new Error('El descuento no puede superar el precio del servicio.');
        const precioTotal = round2(Math.max(0, precioBruto - descuento));
        const pct = payload.pctComision !== '' && payload.pctComision !== undefined ? round2(payload.pctComision) : emp.pctComision;

        let cita = null;
        let adelantoAplicado = 0;
        let activos = [];
        if (payload.folioCita) {
          cita = db.citas.find((c) => c.folio === payload.folioCita);
          if (!cita) throw new Error('Folio de cita no encontrado.');
          if (cita.estado === 'Realizada') throw new Error('Esta cita ya fue cobrada anteriormente.');
          activos = db.adelantos.filter(
            (a) => a.folio === cita.folio && ['pendiente', 'vigente'].includes(a.estado.toLowerCase())
          );
          if (payload.aplicarAdelanto !== false && activos.length > 0) {
            adelantoAplicado = round2(activos.reduce((s, a) => s + a.monto, 0));
            if (adelantoAplicado > precioTotal + 0.01) {
              throw new Error('El adelanto supera el total neto después de descuento.');
            }
          }
        }
        const saldo = round2(Math.max(0, precioTotal - adelantoAplicado));
        const pagos = (payload.pagos || []).filter((p) => Number(p.monto) > 0);
        const sumPagos = round2(pagos.reduce((s, p) => s + Number(p.monto), 0));
        if (saldo > 0 && Math.abs(sumPagos - saldo) > 0.01) {
          throw new Error(`La suma de pagos ($${sumPagos.toFixed(2)}) debe coincidir con el saldo ($${saldo.toFixed(2)}).`);
        }

        // Materiales
        const mats = payload.materiales || [];
        let matTxt = [];
        let costoMat = 0;
        for (const m of mats) {
          const prod = db.inventario.find((p) => p.codigo.toUpperCase() === m.codigo.toUpperCase());
          if (!prod) throw new Error(`Material no encontrado: ${m.codigo}`);
          if (prod.existencia < m.cantidad) throw new Error(`Stock insuficiente de ${prod.descripcion}`);
        }
        for (const m of mats) {
          const prod = db.inventario.find((p) => p.codigo.toUpperCase() === m.codigo.toUpperCase());
          prod.existencia = round2(prod.existencia - m.cantidad);
          costoMat = round2(costoMat + prod.costo * m.cantidad);
          matTxt.push(`${prod.codigo} x${m.cantidad}`);
        }

        const baseComisionable = round2(Math.max(0, precioTotal - costoMat));
        const comision = round2(baseComisionable * pct / 100);
        const descTag = descuento > 0
          ? ` [Desc: -$${descuento.toFixed(2)}${payload.descuentoMotivo ? ' ' + payload.descuentoMotivo : ''}]`
          : '';
        const descFinal = ((payload.descripcion || '') + descTag).trim();

        const nextFolio = String(
          db.serviciosRecientes.reduce((mx, s) => Math.max(mx, /^\d+$/.test(s.folio) ? Number(s.folio) : 0), 1) + 1
        );
        const fecha = todayIso();
        db.serviciosRecientes.unshift({
          folio: nextFolio,
          fechaIso: fecha,
          noEmp: emp.no,
          empleado: emp.nombre,
          servicio: payload.servicio,
          descripcion: descFinal,
          precioTotal,
          pctComision: pct,
          comision,
          materialUsado: matTxt.join(', '),
          costoMaterial: costoMat,
          adelantoAplicado,
          cobradoAlLiquidar: saldo,
          formaPago: pagos.length === 0 ? (adelantoAplicado > 0 ? 'Adelanto' : 'Cortesía') : (pagos.length > 1 ? 'Mixto' : pagos[0].metodo),
          folioCita: cita ? cita.folio : '',
          descuento,
          baseComisionable,
        });

        pagos.forEach((p) => {
          db.pagosDetalle.unshift({
            idPago: shortId('P'),
            tipoOrigen: 'SERVICIO',
            idOrigen: nextFolio,
            fechaIso: fecha,
            fechaHora: nowStamp(),
            metodo: p.metodo,
            monto: round2(p.monto),
            usuarioId: sessionUser.usuarioId,
            usuarioNombre: sessionUser.nombre,
            notas: `${payload.servicio}${descFinal ? ' - ' + descFinal : ''}${cita ? ' (Cita ' + cita.folio + ')' : ''}`,
          });
        });

        if (cita) {
          activos.forEach((a) => {
            a.estado = 'Aplicado';
            a.folioServicio = nextFolio;
          });
          cita.adelantoVigente = 0;
          cita.estado = 'Realizada';
          cita.folioServicio = nextFolio;
        }

        const res = {
          refId: nextFolio,
          folioServicio: nextFolio,
          folioCita: cita ? cita.folio : '',
          precioBruto,
          descuento,
          precioTotal,
          baseComisionable,
          adelantoAplicado,
          cobradoAlLiquidar: saldo,
          comision,
          costoMaterial: costoMat,
          pagos,
          usuario: sessionUser.nombre,
          fecha,
        };
        if (reqId) db.logTx[reqId] = res;
        saveDemoDb(db);
        return res;
      }

      if (action === 'cobrarPOS') {
        const items = payload.items || [];
        if (items.length === 0) throw new Error('El carrito está vacío.');
        let subtotal = 0;
        const details = [];
        for (const it of items) {
          const prod = db.inventario.find((p) => p.codigo.toUpperCase() === it.codigo.toUpperCase());
          if (!prod) throw new Error(`Código no encontrado: ${it.codigo}`);
          if (prod.existencia < it.cantidad) throw new Error(`Stock insuficiente de ${prod.descripcion} (disponible: ${prod.existencia})`);
          const lineTotal = round2(prod.precioVenta * it.cantidad);
          subtotal = round2(subtotal + lineTotal);
          details.push({ codigo: prod.codigo, descripcion: prod.descripcion, cantidad: it.cantidad, precioUnitario: prod.precioVenta, total: lineTotal });
        }
        const descuento = round2(Math.max(0, Number(payload.descuento || 0)));
        if (descuento > subtotal + 0.01) throw new Error('El descuento no puede superar el subtotal.');
        const total = round2(Math.max(0, subtotal - descuento));
        const pagos = (payload.pagos || []).filter((p) => Number(p.monto) > 0);
        const sumPagos = round2(pagos.reduce((s, p) => s + Number(p.monto), 0));
        if (total > 0 && Math.abs(sumPagos - total) > 0.01) {
          throw new Error(`La suma de pagos ($${sumPagos.toFixed(2)}) no coincide con el total ($${total.toFixed(2)}).`);
        }
        for (const it of items) {
          const prod = db.inventario.find((p) => p.codigo.toUpperCase() === it.codigo.toUpperCase());
          prod.existencia = round2(prod.existencia - it.cantidad);
        }
        const idTicket = shortId('T');
        const formaPago = pagos.length === 0 ? 'Cortesía' : (pagos.length > 1 ? 'Mixto' : pagos[0].metodo);
        const fechaHora = nowStamp();
        const descNote = descuento > 0 ? `Desc: -$${descuento.toFixed(2)}${payload.descuentoMotivo ? ' (' + payload.descuentoMotivo + ')' : ''}` : '';
        db.ticketsRecientes.unshift({
          idTicket,
          fechaHora,
          formaPago,
          estado: 'Cobrado',
          totalTicket: total,
          subtotalTicket: subtotal,
          descuento,
          notas: [`Usuario: ${sessionUser.usuarioId}`, pagos.length ? pagos.map((p) => p.metodo + ' $' + p.monto.toFixed(2)).join(', ') : 'Cortesía', descNote].filter(Boolean).join(' | '),
        });
        pagos.forEach((p) => {
          db.pagosDetalle.unshift({
            idPago: shortId('P'),
            tipoOrigen: 'POS',
            idOrigen: idTicket,
            fechaIso: todayIso(),
            fechaHora,
            metodo: p.metodo,
            monto: round2(p.monto),
            usuarioId: sessionUser.usuarioId,
            usuarioNombre: sessionUser.nombre,
            notas: `Ticket ${idTicket} (${items.length} arts.)${descuento > 0 ? ' [Desc -$' + descuento.toFixed(2) + ']' : ''}`,
          });
        });
        const res = {
          refId: idTicket,
          idTicket,
          subtotalTicket: subtotal,
          descuento,
          totalTicket: total,
          totalArticulos: items.reduce((s, i) => s + i.cantidad, 0),
          formaPago,
          pagos,
          items: details,
          usuario: sessionUser.nombre,
          fechaHora,
        };
        if (reqId) db.logTx[reqId] = res;
        saveDemoDb(db);
        return res;
      }

      if (action === 'repararFormulasBalance') {
        return { ok: true, message: 'En modo en vivo ejecuta esta acción para corregir Balance!C36:C38 y C42.' };
      }

      throw new Error('Acción no soportada: ' + action);
    }
  }

  window.api = new ApiClient();
})();
