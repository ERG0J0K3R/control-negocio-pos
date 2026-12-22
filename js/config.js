/**
 * Configuración central de Control Negocio POS.
 *
 * Para conectar permanentemente tu hoja de cálculo sin que cada celular tenga
 * que pegarla manualmente, pega tu URL /exec de Google Apps Script aquí abajo:
 */
window.APP_CONFIG = {
  // Ejemplo: 'https://script.google.com/macros/s/AKfycb.../exec'
  DEFAULT_API_URL: '',
  STORAGE_KEY_API_URL: 'cn_api_url_v1',
  STORAGE_KEY_SESSION: 'cn_session_v1',
  STORAGE_KEY_DEMO_DB: 'cn_demo_db_v1',
  APP_NAME: 'Control Negocio',
  CURRENCY_SYMBOL: '$',
  METODOS_PAGO: ['Efectivo', 'Tarjeta', 'Transferencia'],
  SERVICIOS: ['Perforación', 'Tatuaje', 'Corte', 'Otro'],
  // Sugerencias rápidas y opcionales para adelantos de citas largas (nunca obligatorias)
  ADELANTO_SUGERENCIAS_PCT: [10, 15, 20],
};
