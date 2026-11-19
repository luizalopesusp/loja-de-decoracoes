/* ═══════════════════════════════════════════════════════════════════════════
   CONFIGURAÇÃO DO FRONTEND
   ═══════════════════════════════════════════════════════════════════════════ */

/** Endereço da API. Como o próprio servidor Flask entrega o frontend,
 *  basta o caminho relativo. Se o frontend for servido de outro lugar,
 *  use o endereço completo, ex.: 'http://localhost:8000/api'. */
export const API_BASE = '/api';

/** De onde vêm os dados:
 *   'auto'     → usa o servidor se GET /api/saude responder; senão, o mock
 *   'servidor' → sempre o servidor (mostra erro se estiver fora do ar)
 *   'mock'     → sempre os dados simulados em memória (js/mock.js)
 *  Pode ser trocado sem editar o código: index.html?modo=mock */
export const MODO = new URLSearchParams(location.search).get('modo') || 'auto';
