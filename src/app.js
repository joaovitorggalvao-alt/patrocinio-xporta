/* ====== CONFIGURE AQUI ====== */
const SUPABASE_URL = 'https://uixpgpokpoarxzasnowa.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_6Ji6TdUnMA4tSzxT_PZMKw_oHpD61Sb';
/* ============================= */

supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const STATUS = {
  nao_contatado: { label: 'Não contatado', text: 'text-slate', bg: 'bg-slate/15' },
  aguardando: { label: 'Aguardando resposta', text: 'text-amber', bg: 'bg-amber/15' },
  confirmado: { label: 'Confirmado', text: 'text-green', bg: 'bg-green/15' },
  recusado: { label: 'Não vai patrocinar/doar', text: 'text-red', bg: 'bg-red/15' },
};
const BAR_COLOR = { nao_contatado: 'bg-slate', aguardando: 'bg-amber', confirmado: 'bg-green', recusado: 'bg-red' };
const DOT_COLOR = BAR_COLOR;

let state = {
  loaded: false,
  session: null,
  profile: null,
  authError: '',
  sponsors: [],
  plans: [],
  team: [],
  eventName: 'Nome do Evento',
  goalValue: 5000,
  tab: 'equipe',
  filter: 'todos',
  search: '',
  editingSponsor: null,
  fullPlans: [],
};

function fmtMoney(v) { return 'R$ ' + Number(v || 0).toLocaleString('pt-BR'); }
function escapeHtml(str) { if (!str) return ''; return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
function planName(id) { const p = state.plans.find(x => x.id === id); return p ? p.name : '—'; }
function planValue(id) { const p = state.plans.find(x => x.id === id); return p ? p.value : 0; }

// Valor de UM patrocinador, seja ele do plano único ou doador com valor livre
function sponsorValue(s) {
  return s.type === 'doador' ? Number(s.donation_value || 0) : planValue(s.plan_id);
}
// Como esse patrocinador aparece descrito (pra listas e cards)
function sponsorPlanLabel(s) {
  return s.type === 'doador' ? 'Doação' : planName(s.plan_id);
}

// Rótulo do status: específico por tipo quando conhecido, genérico
// ("Não vai patrocinar/doar") nos lugares que somam os dois tipos juntos
function statusLabel(status, type) {
  if (status === 'recusado') {
    if (type === 'doador') return 'Não vai doar';
    if (type === 'patrocinador') return 'Não vai patrocinar';
  }
  return STATUS[status].label;
}

// Campo de pagamento: só faz sentido depois que o status é "confirmado"
function paymentFieldHtml(status, paymentStatus) {
  if (status !== 'confirmado') {
    return `<p class="text-muted text-xs">O status de pagamento libera depois que o patrocinador estiver confirmado.</p>`;
  }
  return `
    <label class="block text-xs text-muted mb-1.5 font-medium">Pagamento</label>
    <select id="f_payment" class="${inputCls}">
      <option value="nao_pago" ${paymentStatus !== 'pago' ? 'selected' : ''}>Não pago</option>
      <option value="pago" ${paymentStatus === 'pago' ? 'selected' : ''}>Pago</option>
    </select>
  `;
}

// Gera o conteúdo do campo "plano ou doação" conforme o tipo escolhido
function planOrDonationFieldHtml(type, s) {
  if (type === 'doador') {
    return `
      <label class="block text-xs text-muted mb-1.5 font-medium">Valor da doação (R$)</label>
      <input id="f_donation" type="number" min="0" step="10" class="${inputCls}" value="${s.donation_value || ''}" placeholder="0">
    `;
  }
  if (type === 'patrocinador') {
    return `
      <label class="block text-xs text-muted mb-1.5 font-medium">Plano</label>
      <select id="f_plan" class="${inputCls}">
        <option value="">Nenhum / a definir</option>
        ${state.plans.map(p => `<option value="${p.id}" ${s.plan_id === p.id ? 'selected' : ''}>${p.name} — ${fmtMoney(p.value)}</option>`).join('')}
      </select>
    `;
  }
  return `<p class="text-muted text-xs">Escolha o tipo acima pra liberar o plano ou o valor da doação.</p>`;
}

const inputCls = "w-full bg-surface2 border border-line text-white text-sm px-3 py-2 rounded-md focus:border-gold placeholder:text-muted";
const btnPrimary = "bg-gold text-ink font-semibold text-sm px-4 py-2 rounded-md hover:bg-gold/90";
const btnSecondary = "bg-surface2 border border-line text-white text-sm px-4 py-2 rounded-md hover:border-lineStrong";
const btnGhost = "text-muted text-xs px-2 py-1 rounded hover:text-white hover:bg-surface2";

async function init() {
  const { data: { session } } = await supabase.auth.getSession();
  state.session = session;
  if (session) { await loadProfileAndData(); }
  state.loaded = true;
  render();

  supabase.auth.onAuthStateChange(async (event, session) => {
    state.session = session;
    if (session && !state.profile) { await loadProfileAndData(); render(); }
    if (!session) { state.profile = null; state.sponsors = []; state.plans = []; render(); }
  });
}

async function loadProfileAndData() {
  try {
    const { data: profile, error: pErr } = await supabase
      .from('profiles').select('*').eq('id', state.session.user.id).single();
    if (pErr) throw pErr;
    state.profile = profile;
    await Promise.all([loadSponsors(), loadPlansPublic(), loadSettings(), loadTeam()]);
    if (profile.role === 'coordenador') { await loadFullPlans(); }
  } catch (e) {
    console.error('Erro ao carregar dados', e);
    state.authError = 'Não foi possível carregar seu perfil. Fale com o coordenador.';
  }
}

async function loadSponsors() {
  const { data, error } = await supabase.from('sponsors').select('*').order('updated_at', { ascending: false });
  if (!error) state.sponsors = data || [];
}
async function loadPlansPublic() {
  const { data, error } = await supabase.from('plans_public').select('*');
  if (!error) state.plans = data || [];
}
async function loadFullPlans() {
  const { data, error } = await supabase.from('plans').select('*');
  if (!error) state.fullPlans = data || [];
}
async function loadSettings() {
  const { data, error } = await supabase.from('settings').select('*').eq('id', 1).single();
  if (!error && data) {
    state.eventName = data.event_name;
    state.goalValue = data.goal_value ?? 5000;
  }
}

// Soma o valor de todos os patrocinadores confirmados, considerando
// tanto plano único quanto doação com valor livre
function confirmedTotal() {
  return state.sponsors
    .filter(s => s.status === 'confirmado')
    .reduce((sum, s) => sum + sponsorValue(s), 0);
}
async function loadTeam() {
  const { data, error } = await supabase.from('profiles').select('name');
  if (!error) state.team = (data || []).map(p => p.name).filter(Boolean);
}

async function login(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) { state.authError = 'E-mail ou senha incorretos.'; render(); return; }
  state.authError = '';
  await loadProfileAndData();
  render();
}
async function logout() {
  await supabase.auth.signOut();
  state.profile = null; state.tab = 'equipe';
  render();
}

function render() {
  const app = document.getElementById('app');
  if (!state.loaded) { app.innerHTML = '<div class="text-center text-muted py-20">Carregando...</div>'; return; }
  if (!state.session || !state.profile) { renderLogin(app); return; }

  const counts = { nao_contatado: 0, aguardando: 0, confirmado: 0, recusado: 0 };
  state.sponsors.forEach(s => counts[s.status]++);
  const total = state.sponsors.length || 1;
  const isCoord = state.profile.role === 'coordenador';

  app.innerHTML = `
    <div class="flex justify-between items-end gap-6 flex-wrap mb-7">
      <div>
        <h1 class="font-display font-bold text-2xl tracking-tight">${escapeHtml(state.eventName)}</h1>
        <p class="text-muted text-sm mt-1">Painel de acompanhamento de patrocínio</p>
      </div>
      <div class="flex items-center gap-3">
        <div class="text-right">
          <div class="text-sm font-medium">${escapeHtml(state.profile.name || state.profile.email)}</div>
          <div class="text-xs text-muted">${isCoord ? 'Coordenador' : 'Equipe'}</div>
        </div>
        <button id="logoutBtn" class="${btnGhost} border border-line">Sair</button>
      </div>
    </div>

    <div class="mb-7">
      <div class="flex h-2.5 rounded-full overflow-hidden bg-surface2">
        ${Object.keys(STATUS).map(k => `<div class="${BAR_COLOR[k]} h-full transition-all" style="width:${(counts[k] / total * 100)}%"></div>`).join('')}
      </div>
      <div class="flex gap-5 flex-wrap mt-2.5">
        ${Object.keys(STATUS).map(k => `<div class="flex items-center gap-1.5 text-xs text-muted"><span class="w-2 h-2 rounded-full ${DOT_COLOR[k]}"></span>${STATUS[k].label}: ${counts[k]}</div>`).join('')}
      </div>
    </div>

    <div class="mb-7">
      <div class="flex justify-between items-baseline mb-1.5">
        <span class="text-xs text-muted">Meta de patrocínio</span>
        <span class="text-xs font-mono text-muted">${fmtMoney(confirmedTotal())} <span class="text-muted/60">de</span> ${fmtMoney(state.goalValue)}</span>
      </div>
      <div class="h-2.5 rounded-full overflow-hidden bg-surface2">
        <div class="bg-gold h-full transition-all" style="width:${Math.min(100, (confirmedTotal() / (state.goalValue || 1)) * 100)}%"></div>
      </div>
      ${confirmedTotal() >= state.goalValue ? '<div class="text-xs text-green font-medium mt-1.5">Meta atingida! 🎉</div>' : ''}
    </div>

    <div class="flex gap-5 border-b border-line mb-6">
      <button data-tab="equipe" class="tab-btn text-sm font-medium pb-2.5 border-b-2 ${state.tab === 'equipe' ? 'text-white border-gold' : 'text-muted border-transparent'}">Equipe</button>
      ${isCoord ? `<button data-tab="coord" class="tab-btn text-sm font-medium pb-2.5 border-b-2 ${state.tab === 'coord' ? 'text-white border-gold' : 'text-muted border-transparent'}">Coordenação</button>` : ''}
    </div>

    <div id="tabContent"></div>
  `;

  document.getElementById('logoutBtn').addEventListener('click', logout);
  app.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => { state.tab = b.dataset.tab; render(); }));

  if (state.tab === 'coord' && isCoord) renderCoord();
  else renderEquipe();

  if (state.editingSponsor !== null) renderModal();
}

function renderLogin(app) {
  app.innerHTML = `
    <div class="max-w-sm mx-auto mt-24">
      <h1 class="font-display font-bold text-xl text-center mb-1">Painel de Patrocínio</h1>
      <p class="text-muted text-sm text-center mb-6">Entre com seu e-mail e senha</p>
      ${state.authError ? `<div class="text-red text-xs text-center mb-3">${escapeHtml(state.authError)}</div>` : ''}
      <div class="mb-3"><input id="loginEmail" type="email" class="${inputCls}" placeholder="seu@email.com"></div>
      <div class="mb-4"><input id="loginPass" type="password" class="${inputCls}" placeholder="Senha"></div>
      <button id="loginBtn" class="${btnPrimary} w-full">Entrar</button>
      <p class="text-muted text-xs text-center mt-4">Não tem acesso? Fale com o coordenador do evento.</p>
    </div>
  `;
  const doLogin = () => {
    const email = document.getElementById('loginEmail').value.trim();
    const pass = document.getElementById('loginPass').value;
    if (!email || !pass) { state.authError = 'Preencha e-mail e senha.'; render(); return; }
    login(email, pass);
  };
  document.getElementById('loginBtn').addEventListener('click', doLogin);
  document.getElementById('loginPass').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
}

function renderEquipe() {
  const el = document.getElementById('tabContent');
  if (!el) return;

  // Renderiza a estrutura fixa (Input e Filtros)
  el.innerHTML = `
    <div class="flex justify-between items-center gap-3 flex-wrap mb-4">
      <div class="flex gap-2 flex-wrap items-center">
        <input id="searchInput" class="${inputCls} w-52" placeholder="Buscar por nome ou empresa" value="${escapeHtml(state.search || '')}">
        <button data-filter="todos" class="chip-btn text-xs px-3 py-1.5 rounded-full border ${state.filter === 'todos' ? 'border-lineStrong text-white bg-surface' : 'border-line text-muted'}">Todos</button>
        ${Object.keys(STATUS).map(k => `<button data-filter="${k}" class="chip-btn text-xs px-3 py-1.5 rounded-full border ${state.filter === k ? 'border-lineStrong text-white bg-surface' : 'border-line text-muted'}">${STATUS[k].label}</button>`).join('')}
        <span class="w-px h-4 bg-line mx-0.5"></span>
        <button data-filter="pago" class="chip-btn text-xs px-3 py-1.5 rounded-full border ${state.filter === 'pago' ? 'border-lineStrong text-white bg-surface' : 'border-line text-muted'}">Pagos</button>
        <button data-filter="nao_pago" class="chip-btn text-xs px-3 py-1.5 rounded-full border ${state.filter === 'nao_pago' ? 'border-lineStrong text-white bg-surface' : 'border-line text-muted'}">Não pagos</button>
      </div>
      ${state.profile?.role === 'coordenador' ? `<button id="addSponsorBtn" class="${btnPrimary}">+ Novo contato</button>` : ''}
    </div>
    <div id="sponsorList" class="space-y-2"></div>
  `;

  // Função interna encarregada de filtrar e atualizar SOMENTE a lista
  function updateListOnly() {
    const listEl = document.getElementById('sponsorList');
    if (!listEl) return;

    const q = (state.search || '').toLowerCase();
    const isCoord = state.profile?.role === 'coordenador';
    const sponsorsArray = Array.isArray(state.sponsors) ? state.sponsors : [];

    const list = sponsorsArray.filter(s => {
      let matchesFilter;
      if (!state.filter || state.filter === 'todos') {
        matchesFilter = true;
      } else if (state.filter === 'pago') {
        matchesFilter = s.status === 'confirmado' && s.payment_status === 'pago';
      } else if (state.filter === 'nao_pago') {
        matchesFilter = s.status === 'confirmado' && s.payment_status !== 'pago';
      } else {
        matchesFilter = s.status === state.filter;
      }
      const matchesSearch = !q || (s.name || '').toLowerCase().includes(q) || (s.company || '').toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });

    listEl.innerHTML = list.length === 0
      ? '<div class="text-center text-muted py-12 border border-dashed border-line rounded-xl text-sm">Nenhum patrocinador encontrado.</div>'
      : list.map(s => sponsorRowHtml(s, isCoord)).join('');

    // Re-aplica os eventos de clique nas linhas filtradas
    listEl.querySelectorAll('.sponsor-row').forEach(r => r.addEventListener('click', () => {
      const s = state.sponsors?.find(x => x.id === r.dataset.id);
      if (s) {
        state.editingSponsor = Object.assign({}, s);
        render();
      }
    }));
  }

  // Preenche a lista inicialmente
  updateListOnly();

  // Evento da busca: atualiza o estado e filtra SEM re-renderizar o input de busca
  const input = document.getElementById('searchInput');
  if (input) {
    input.addEventListener('input', e => {
      state.search = e.target.value;
      updateListOnly();
    });
  }

  // Evento dos botões de filtro
  el.querySelectorAll('.chip-btn').forEach(c => c.addEventListener('click', () => {
    state.filter = c.dataset.filter;
    renderEquipe();
  }));

  // Evento do botão de novo contato (só existe pra coordenador)
  document.getElementById('addSponsorBtn')?.addEventListener('click', () => {
    state.editingSponsor = {
      id: null, name: '', company: '', phone: '', email: '',
      status: 'nao_contatado', plan_id: '', type: '', donation_value: null, payment_status: 'nao_pago',
      responsible: state.profile?.name || '', notes: ''
    };
    render();
  });
}


function sponsorRowHtml(s, isCoord) {
  const st = STATUS[s.status];
  const isPaid = s.status === 'confirmado' && s.payment_status === 'pago';
  return `
    <div data-id="${s.id}" class="sponsor-row bg-surface border border-line rounded-xl p-4 cursor-pointer hover:border-lineStrong transition-colors">
      <div class="flex justify-between items-center gap-3">
        <div>
          <div class="flex items-center gap-2">
            <div class="font-semibold text-sm ${isPaid ? 'text-green' : ''}">${escapeHtml(s.name)}</div>
            <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${!s.type ? 'text-muted bg-surface2' : s.type === 'doador' ? 'text-gold bg-gold/15' : 'text-green bg-green/15'}">${!s.type ? 'Tipo a definir' : s.type === 'doador' ? 'Doador' : 'Patrocinador'}</span>
            ${s.status === 'confirmado' ? `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${isPaid ? 'text-green bg-green/15' : 'text-amber bg-amber/15'}">${isPaid ? 'Pago' : 'Pendente'}</span>` : ''}
          </div>
          <div class="text-muted text-xs mt-0.5">${escapeHtml(s.company)}</div>
        </div>
        <span class="text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${st.text} ${st.bg}">${statusLabel(s.status, s.type)}</span>
      </div>
      <div class="flex gap-4 flex-wrap mt-2 text-xs text-muted">
        ${s.status === 'confirmado' ? `<span>${sponsorPlanLabel(s)}: ${fmtMoney(sponsorValue(s))}</span>` : ''}
        ${s.responsible ? `<span>Responsável: ${escapeHtml(s.responsible)}</span>` : ''}
        ${s.phone ? `<span>${escapeHtml(s.phone)}</span>` : ''}
      </div>
    </div>
  `;
}

function renderSponsorList() {
  const listEl = document.getElementById('sponsorList');
  if (!listEl) return;

  const q = state.search.toLowerCase();
  const isCoord = state.profile.role === 'coordenador';

  const list = state.sponsors.filter(s => {
    const matchesFilter = state.filter === 'todos' || s.status === state.filter;
    const matchesSearch = !q || s.name.toLowerCase().includes(q) || (s.company || '').toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  listEl.innerHTML = list.length === 0
    ? '<div class="text-center text-muted py-12 border border-dashed border-line rounded-xl text-sm">Nenhum patrocinador encontrado.</div>'
    : list.map(s => sponsorRowHtml(s, isCoord)).join('');

  // Reanexa o evento de clique nos cards
  listEl.querySelectorAll('.sponsor-row').forEach(r => r.addEventListener('click', () => {
    const s = state.sponsors.find(x => x.id === r.dataset.id);
    state.editingSponsor = Object.assign({}, s);
    render();
  }));
}

function renderModal() {
  const s = state.editingSponsor;
  const isCoord = state.profile.role === 'coordenador';
  if (isCoord) renderModalCoord(s);
  else renderModalEquipe(s);
}

function renderModalCoord(s) {
  const overlay = document.createElement('div');
  overlay.id = 'modalOverlay';
  overlay.className = 'fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-5';
  const isNew = s.id === null;

  overlay.innerHTML = `
    <div class="bg-surface border border-line rounded-2xl p-6 w-full max-w-md max-h-[88vh] overflow-y-auto">
      <h3 class="font-display text-lg font-semibold mb-4">${isNew ? 'Novo contato' : 'Editar contato'}</h3>
      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Nome</label><input id="f_name" class="${inputCls}" value="${escapeHtml(s.name)}" placeholder="Nome do contato"></div>
      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Empresa</label><input id="f_company" class="${inputCls}" value="${escapeHtml(s.company)}" placeholder="Nome da empresa"></div>
      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Telefone</label><input id="f_phone" class="${inputCls}" value="${escapeHtml(s.phone)}" placeholder="(00) 00000-0000"></div>
      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Status</label>
        <select id="f_status" class="${inputCls}">
          ${Object.keys(STATUS).map(k => `<option value="${k}" ${s.status === k ? 'selected' : ''}>${statusLabel(k, s.type)}</option>`).join('')}
        </select>
      </div>
      <div id="paymentField" class="mb-3">
        ${paymentFieldHtml(s.status, s.payment_status)}
      </div>
      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Tipo</label>
        <select id="f_type" class="${inputCls}">
          <option value="" ${!s.type ? 'selected' : ''}>A definir (equipe escolhe depois)</option>
          <option value="patrocinador" ${s.type === 'patrocinador' ? 'selected' : ''}>Patrocinador (plano único)</option>
          <option value="doador" ${s.type === 'doador' ? 'selected' : ''}>Doador (valor livre)</option>
        </select>
      </div>
      <div id="planOrDonationField" class="mb-3">
        ${planOrDonationFieldHtml(s.type, s)}
      </div>
      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Responsável pelo contato</label>
        <input id="f_responsible" list="teamList" class="${inputCls}" value="${escapeHtml(s.responsible)}" placeholder="Nome de quem está cuidando">
        <datalist id="teamList">${state.team.map(t => `<option value="${escapeHtml(t)}">`).join('')}</datalist>
      </div>
      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Anotações</label><textarea id="f_notes" class="${inputCls} min-h-[70px]" placeholder="Histórico de conversas, combinados, prazos...">${escapeHtml(s.notes)}</textarea></div>
      <div class="flex justify-between items-center gap-2 mt-5">
        <div>${!isNew ? `<button id="deleteBtn" class="${btnGhost}">Excluir</button>` : ''}</div>
        <div class="flex gap-2">
          <button id="cancelBtn" class="${btnSecondary}">Cancelar</button>
          <button id="saveBtn" class="${btnPrimary}">Salvar</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.addEventListener('click', e => { if (e.target.id === 'modalOverlay') { closeModal(); } });
  document.getElementById('cancelBtn').addEventListener('click', closeModal);
  document.getElementById('f_type').addEventListener('change', e => {
    document.getElementById('planOrDonationField').innerHTML = planOrDonationFieldHtml(e.target.value, s);
    const statusSelect = document.getElementById('f_status');
    const currentStatus = statusSelect.value;
    statusSelect.innerHTML = Object.keys(STATUS).map(k => `<option value="${k}" ${currentStatus === k ? 'selected' : ''}>${statusLabel(k, e.target.value)}</option>`).join('');
    document.getElementById('paymentField').innerHTML = paymentFieldHtml(statusSelect.value, s.payment_status);
  });
  document.getElementById('f_status').addEventListener('change', e => {
    document.getElementById('paymentField').innerHTML = paymentFieldHtml(e.target.value, s.payment_status);
  });
  if (!isNew) document.getElementById('deleteBtn').addEventListener('click', async () => {
    const { error } = await supabase.from('sponsors').delete().eq('id', s.id);
    if (error) { alert('Não foi possível excluir: ' + error.message); return; }
    await loadSponsors();
    closeModal();
  });
  document.getElementById('saveBtn').addEventListener('click', async () => {
    const name = document.getElementById('f_name').value.trim();
    if (!name) { alert('Informe o nome do contato.'); return; }
    const type = document.getElementById('f_type').value;
    const status = document.getElementById('f_status').value;
    const paymentField = document.getElementById('f_payment');
    const payload = {
      name,
      company: document.getElementById('f_company').value.trim(),
      phone: document.getElementById('f_phone').value.trim(),
      status,
      payment_status: (status === 'confirmado' && paymentField) ? paymentField.value : 'nao_pago',
      type: type || null,
      plan_id: type === 'patrocinador' ? (document.getElementById('f_plan').value || null) : null,
      donation_value: type === 'doador' ? (Number(document.getElementById('f_donation').value) || 0) : null,
      responsible: document.getElementById('f_responsible').value.trim(),
      notes: document.getElementById('f_notes').value.trim(),
      updated_at: new Date().toISOString()
    };
    let error;
    if (isNew) {
      ({ error } = await supabase.from('sponsors').insert(payload));
    } else {
      ({ error } = await supabase.from('sponsors').update(payload).eq('id', s.id));
    }
    if (error) { alert('Não foi possível salvar: ' + error.message); return; }
    await loadSponsors();
    closeModal();
  });
}

// Modal simplificado pra equipe: só o status é editável, o resto é só leitura.
// A trava de verdade fica no banco (trigger), isso aqui é só a interface.
function renderModalEquipe(s) {
  const overlay = document.createElement('div');
  overlay.id = 'modalOverlay';
  overlay.className = 'fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-5';

  const isDoador = s.type === 'doador';
  const isUnset = !s.type;
  const isLocked = s.status === 'confirmado';

  overlay.innerHTML = `
    <div class="bg-surface border border-line rounded-2xl p-6 w-full max-w-md max-h-[88vh] overflow-y-auto">
      <div class="flex items-center gap-2 mb-1">
        <h3 class="font-display text-lg font-semibold">${escapeHtml(s.name)}</h3>
        <span class="text-xs font-semibold px-2 py-0.5 rounded-full ${isUnset ? 'text-muted bg-surface2' : isDoador ? 'text-gold bg-gold/15' : 'text-slate bg-slate/15'}">${isUnset ? 'Tipo a definir' : isDoador ? 'Doador' : 'Patrocinador'}</span>
      </div>
      <p class="text-muted text-sm mb-4">${escapeHtml(s.company || 'Sem empresa informada')}</p>

      <div class="bg-surface2 border border-line rounded-lg p-3 mb-4 space-y-1.5 text-xs text-muted">
        ${(!isUnset && !isDoador) ? `<div>Plano: <span class="text-white">${escapeHtml(planName(s.plan_id))} — ${fmtMoney(planValue(s.plan_id))}</span></div>` : ''}
        ${(isDoador && isLocked) ? `<div>Valor da doação: <span class="text-white">${fmtMoney(s.donation_value)}</span></div>` : ''}
        ${isLocked ? `<div>Pagamento: <span class="${s.payment_status === 'pago' ? 'text-green' : 'text-amber'}">${s.payment_status === 'pago' ? 'Pago' : 'Pendente'}</span></div>` : ''}
        ${s.phone ? `<div>Telefone: <span class="text-white">${escapeHtml(s.phone)}</span></div>` : ''}
        ${s.responsible ? `<div>Responsável: <span class="text-white">${escapeHtml(s.responsible)}</span></div>` : ''}
      </div>

      ${isUnset ? `
        <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Tipo</label>
          <select id="f_type_equipe" class="${inputCls}">
            <option value="" selected disabled>Selecione o tipo</option>
            <option value="patrocinador">Patrocinador (plano único)</option>
            <option value="doador">Doador (valor livre)</option>
          </select>
        </div>
        <div id="equipeTypeExtra"></div>
      ` : ''}

      ${(isDoador && !isLocked) ? `
        <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Valor da doação (R$)</label>
          <input id="f_donation" type="number" min="0" step="10" class="${inputCls}" value="${s.donation_value || ''}" placeholder="0">
        </div>
      ` : ''}

      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Status</label>
        ${isLocked ? `
          <div class="flex items-center gap-2 text-sm font-semibold px-3 py-2 rounded-md ${STATUS.confirmado.text} ${STATUS.confirmado.bg}">
            ${STATUS.confirmado.label} 🔒
          </div>
          <p class="text-muted text-xs mt-1.5">Já confirmado — só a coordenação pode alterar isso a partir daqui.</p>
        ` : `
          <select id="f_status" class="${inputCls}">
            ${Object.keys(STATUS).map(k => `<option value="${k}" ${s.status === k ? 'selected' : ''}>${statusLabel(k, s.type)}</option>`).join('')}
          </select>
        `}
      </div>

      <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Anotações</label>
        <textarea id="f_notes" class="${inputCls} min-h-[70px]" placeholder="Histórico de conversas, combinados, prazos...">${escapeHtml(s.notes)}</textarea>
      </div>

      <p class="text-muted text-xs mb-4">Nome e contato são definidos pela coordenação. Fale com ela se precisar corrigir algo.</p>

      <div class="flex justify-end gap-2">
        <button id="cancelBtn" class="${btnSecondary}">Cancelar</button>
        <button id="saveBtn" class="${btnPrimary}">Salvar</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.addEventListener('click', e => { if (e.target.id === 'modalOverlay') { closeModal(); } });
  document.getElementById('cancelBtn').addEventListener('click', closeModal);

  if (isUnset) {
    document.getElementById('f_type_equipe').addEventListener('change', e => {
      const extra = document.getElementById('equipeTypeExtra');
      extra.innerHTML = e.target.value === 'doador' ? `
        <div class="mb-3"><label class="block text-xs text-muted mb-1.5 font-medium">Valor da doação (R$)</label>
          <input id="f_donation" type="number" min="0" step="10" class="${inputCls}" placeholder="0">
        </div>
      ` : '';
    });
  }

  document.getElementById('saveBtn').addEventListener('click', async () => {
    const statusField = document.getElementById('f_status');
    const donationField = document.getElementById('f_donation');
    const payload = {
      status: statusField ? statusField.value : s.status,
      notes: document.getElementById('f_notes').value.trim(),
      updated_at: new Date().toISOString()
    };
    if (isUnset) {
      const chosenType = document.getElementById('f_type_equipe').value;
      if (!chosenType) { alert('Selecione o tipo (Patrocinador ou Doador) antes de salvar.'); return; }
      payload.type = chosenType;
      if (chosenType === 'doador' && donationField) {
        payload.donation_value = Number(donationField.value) || 0;
      }
    } else if (donationField) {
      payload.donation_value = Number(donationField.value) || 0;
    }
    const { error } = await supabase.from('sponsors').update(payload).eq('id', s.id);
    if (error) { alert('Não foi possível salvar: ' + error.message); return; }
    await loadSponsors();
    closeModal();
  });
}

function closeModal() {
  const o = document.getElementById('modalOverlay');
  if (o) o.remove();
  state.editingSponsor = null;
  render();
}

function renderCoord() {
  const el = document.getElementById('tabContent');
  const confirmed = state.sponsors.filter(s => s.status === 'confirmado');
  const confirmedPatrocinadores = confirmed.filter(s => s.type !== 'doador');
  const confirmedDoadores = confirmed.filter(s => s.type === 'doador');
  const totalConfirmed = confirmed.reduce((sum, s) => sum + sponsorValue(s), 0);
  const totalDoacoes = confirmedDoadores.reduce((sum, s) => sum + sponsorValue(s), 0);
  const byPlan = state.fullPlans.map(p => {
    const list = confirmedPatrocinadores.filter(s => s.plan_id === p.id);
    return { plan: p, count: list.length, total: list.length * p.value };
  });
  const counts = { nao_contatado: 0, aguardando: 0, confirmado: 0, recusado: 0 };
  state.sponsors.forEach(s => counts[s.status]++);

  el.innerHTML = `
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-7">
      <div class="bg-surface border border-line rounded-xl p-4"><div class="text-xs text-muted mb-1.5">Total confirmado</div><div class="font-display text-2xl font-bold font-mono">${fmtMoney(totalConfirmed)}</div></div>
      <div class="bg-surface border border-line rounded-xl p-4"><div class="text-xs text-muted mb-1.5">Confirmados (total)</div><div class="font-display text-2xl font-bold font-mono">${confirmed.length}</div></div>
      <div class="bg-surface border border-line rounded-xl p-4"><div class="text-xs text-muted mb-1.5">Aguardando resposta</div><div class="font-display text-2xl font-bold font-mono">${counts.aguardando}</div></div>
      <div class="bg-surface border border-line rounded-xl p-4"><div class="text-xs text-muted mb-1.5">Não vão patrocinar</div><div class="font-display text-2xl font-bold font-mono">${counts.recusado}</div></div>
    </div>

    <div class="text-sm font-semibold mb-3 mt-7">Por plano</div>
    ${byPlan.length === 0 ? '<div class="text-muted text-xs">Nenhum plano cadastrado.</div>' : byPlan.map(b => `
      <div class="flex justify-between items-center bg-surface border border-line rounded-lg px-3.5 py-3 mb-1.5 text-sm">
        <span class="font-medium">${b.plan.name} <span class="text-muted font-normal">— ${fmtMoney(b.plan.value)} cada</span></span>
        <span class="font-mono">${b.count} confirmados · ${fmtMoney(b.total)}</span>
      </div>
    `).join('')}

    <div class="text-sm font-semibold mb-3 mt-7">Doações</div>
    <div class="flex justify-between items-center bg-surface border border-line rounded-lg px-3.5 py-3 mb-1.5 text-sm">
      <span class="font-medium">Total em doações</span>
      <span class="font-mono">${confirmedDoadores.length} confirmados · ${fmtMoney(totalDoacoes)}</span>
    </div>

    <div class="text-sm font-semibold mb-3 mt-7">Confirmados</div>
    ${confirmed.length === 0 ? '<div class="text-center text-muted py-12 border border-dashed border-line rounded-xl text-sm">Nenhum patrocinador confirmado ainda.</div>' :
      confirmed.sort((a, b) => sponsorValue(b) - sponsorValue(a)).map(s => `
        <div class="flex justify-between items-center bg-surface border border-line rounded-lg px-3.5 py-2.5 mb-1.5 text-xs">
          <span>${escapeHtml(s.name)} <span class="text-muted">— ${escapeHtml(s.company)}</span></span>
          <span class="font-mono">${sponsorPlanLabel(s)} · ${fmtMoney(sponsorValue(s))}</span>
        </div>
      `).join('')
    }

    <div class="bg-surface border border-line rounded-xl p-4 mt-7">
      <div class="text-sm font-semibold mb-3">Configurações</div>
      <div class="mb-3 max-w-xs"><label class="block text-xs text-muted mb-1.5 font-medium">Nome do evento</label><input id="eventNameField" class="${inputCls}" value="${escapeHtml(state.eventName)}"></div>
      <div class="mb-3 max-w-xs"><label class="block text-xs text-muted mb-1.5 font-medium">Meta de patrocínio (R$)</label><input id="goalValueField" type="number" min="0" step="100" class="${inputCls}" value="${state.goalValue}"></div>
      <button id="saveSettingsBtn" class="${btnSecondary}">Salvar configurações</button>
    </div>
  `;

  document.getElementById('saveSettingsBtn').addEventListener('click', async () => {
    const newName = document.getElementById('eventNameField').value.trim() || 'Nome do Evento';
    const newGoal = Number(document.getElementById('goalValueField').value) || 0;
    const { error } = await supabase.from('settings').update({ event_name: newName, goal_value: newGoal }).eq('id', 1);
    if (error) { alert('Não foi possível salvar: ' + error.message); return; }
    state.eventName = newName;
    state.goalValue = newGoal;
    render();
  });
}

init();