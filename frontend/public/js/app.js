
"use strict";

const API = "";
const state = {
  products: [],
  categories: [],
  category: "all",
  search: "",
  sort: "recent",
  cart: new Map(),
  user: null,
  adminProducts: [],
  adminCategories: [],
  adminTab: "overview",
  editingProduct: null,
  editingCategory: null,
  productImages: []
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const money = cents => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((Number(cents) || 0) / 100);
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
const slugify = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const imageUrl = image => {
  if (!image?.filePath) return "";
  return "/uploads/" + image.filePath.split("/").map(encodeURIComponent).join("/");
};
const firstImage = product => product?.images?.[0] ? imageUrl(product.images[0]) : "";
const conditionLabel = value => ({ NEW: "Novo", REFURBISHED: "Recondicionado", USED: "Usado" }[value] || value || "");
const statusLabel = value => ({ ACTIVE: "Ativo", DRAFT: "Rascunho", ARCHIVED: "Arquivado" }[value] || value || "");
const toast = message => {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2800);
};

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(options.headers || {}) }
  });
  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) {
    const error = new Error(data?.message || data?.error || `Erro HTTP ${response.status}`);
    error.status = response.status;
    error.code = data?.error;
    throw error;
  }
  return data;
}

function setStoreName(name) {
  const clean = name || "Minha Loja";
  document.title = clean;
  ["storeName","footerStoreName","copyrightName"].forEach(id => {
    const node = document.getElementById(id);
    if (node) node.textContent = clean;
  });
  ["brandMark","footerMark"].forEach(id => {
    const node = document.getElementById(id);
    if (node) node.textContent = clean.trim().charAt(0).toUpperCase() || "L";
  });
}

async function loadStorefront() {
  $("#productGrid").innerHTML = '<div class="loading">Carregando produtos...</div>';
  try {
    const [products, categories, settings] = await Promise.all([
      api("/api/products"),
      api("/api/categories"),
      api("/api/store-settings").catch(() => null)
    ]);
    state.products = Array.isArray(products) ? products : [];
    state.categories = Array.isArray(categories) ? categories : [];
    if (settings?.name) setStoreName(settings.name);
    renderCategories();
    renderProducts();
  } catch (error) {
    $("#productGrid").innerHTML = `<div class="empty-state"><strong>Não foi possível carregar a loja.</strong>${escapeHtml(error.message)}<br><button class="button secondary small" data-action="retry-storefront" style="margin-top:14px">Tentar novamente</button></div>`;
    $("#resultCount").textContent = "Falha ao carregar catálogo";
  }
}

function renderCategories() {
  const entries = [{ id: "all", name: "Todos os produtos" }, ...state.categories];
  $("#categoryNav").innerHTML = entries.map(item => `<button data-category="${escapeHtml(item.id)}" class="${String(state.category) === String(item.id) ? "active" : ""}">${escapeHtml(item.name)}</button>`).join("");
  $("#categoryChips").innerHTML = entries.map(item => `<button class="chip ${String(state.category) === String(item.id) ? "active" : ""}" data-category="${escapeHtml(item.id)}">${escapeHtml(item.name)}</button>`).join("");
}

function visibleProducts() {
  let products = state.products.filter(product => {
    const categoryMatch = state.category === "all" || String(product.categoryId || product.category?.id || "") === String(state.category);
    const query = state.search.toLocaleLowerCase("pt-BR");
    const searchMatch = !query || `${product.name} ${product.description || ""} ${product.category?.name || ""} ${product.sku || ""}`.toLocaleLowerCase("pt-BR").includes(query);
    return categoryMatch && searchMatch;
  });

  if (state.sort === "price-asc") products.sort((a,b) => a.priceCents-b.priceCents);
  if (state.sort === "price-desc") products.sort((a,b) => b.priceCents-a.priceCents);
  if (state.sort === "name") products.sort((a,b) => a.name.localeCompare(b.name, "pt-BR"));
  if (state.sort === "recent") products.sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt));
  return products;
}

function renderProducts() {
  const products = visibleProducts();
  $("#resultCount").textContent = `${products.length} ${products.length === 1 ? "produto encontrado" : "produtos encontrados"}`;
  $("#productGrid").innerHTML = products.length ? products.map(product => {
    const src = firstImage(product);
    const category = product.category?.name || "Produto";
    const oldPrice = product.compareAtCents && product.compareAtCents > product.priceCents ? `<span class="old-price">${money(product.compareAtCents)}</span>` : "";
    const tag = product.condition && product.condition !== "NEW" ? `<span class="tag">${conditionLabel(product.condition)}</span>` : "";
    return `<article class="product-card">
      <div class="product-photo" data-detail="${product.id}">${src ? `<img src="${src}" alt="${escapeHtml(product.images?.[0]?.altText || product.name)}" loading="lazy">` : '<div class="photo-placeholder">◇</div>'}${tag}</div>
      <div class="product-info"><div class="product-category">${escapeHtml(category)}</div><h3 class="product-name">${escapeHtml(product.name)}</h3>
      <div class="price-line"><span class="price">${money(product.priceCents)}</span>${oldPrice}</div>
      <div class="stock-note">${product.stockQuantity > 0 ? "Disponível para consulta" : "Consulte disponibilidade"}</div>
      <div class="product-actions"><button class="button" data-add="${product.id}" ${product.stockQuantity <= 0 ? "disabled" : ""}>Adicionar</button><button class="button secondary" data-detail="${product.id}">Detalhes</button></div></div>
    </article>`;
  }).join("") : '<div class="empty-state"><strong>Nenhum produto encontrado.</strong>Tente outra busca ou selecione outra categoria.</div>';
}

function openProduct(id) {
  const product = state.products.find(item => item.id === id);
  if (!product) return;

  const images = Array.isArray(product.images) ? product.images : [];
  let activeIndex = 0;

  function buildModalHtml(currentIndex) {
    const active = images[currentIndex];
    const activeSrc = active ? imageUrl(active) : "";
    const activeAlt = escapeHtml(active?.altText || product.name);
    const oldPriceHtml = product.compareAtCents && product.compareAtCents > product.priceCents
      ? `<span class="old-price">${money(product.compareAtCents)}</span>` : "";

    const mainHtml = images.length
      ? `<img id="detailMainImg" src="${activeSrc}" alt="${activeAlt}">`
      : `<div class="photo-placeholder" id="detailMainImg">◇</div>`;

    const thumbsHtml = images.length > 1
      ? `<div class="detail-thumbs">${images.map((img, i) =>
          `<button class="detail-thumb${i === currentIndex ? " active" : ""}" data-thumb="${i}" aria-label="Imagem ${i + 1}">
            <img src="${imageUrl(img)}" alt="${escapeHtml(img.altText || product.name)}" loading="lazy">
          </button>`
        ).join("")}</div>`
      : "";

    return `<div class="product-detail">
      <div class="detail-gallery">
        <div class="detail-image">${mainHtml}</div>
        ${thumbsHtml}
      </div>
      <div class="detail-copy">
        <div class="product-category">${escapeHtml(product.category?.name || "Produto")} · ${escapeHtml(conditionLabel(product.condition))}</div>
        <h2>${escapeHtml(product.name)}</h2>
        <div class="price-line"><span class="price">${money(product.priceCents)}</span>${oldPriceHtml}</div>
        <p>${escapeHtml(product.description || "Entre em contato com a loja para saber mais sobre este produto.")}</p>
        <p class="muted">Disponibilidade: ${product.stockQuantity > 0 ? "consulte a loja" : "sob consulta"}.</p>
        <button class="button" data-add="${product.id}" ${product.stockQuantity <= 0 ? "disabled" : ""}>Adicionar à sacola</button>
      </div>
    </div>`;
  }

  const content = $("#productModalContent");
  content.innerHTML = buildModalHtml(activeIndex);

  content.addEventListener("click", function handleThumb(event) {
    const btn = event.target.closest("[data-thumb]");
    if (!btn) return;
    activeIndex = Number(btn.dataset.thumb);
    const img = images[activeIndex];
    if (!img) return;
    const mainImg = content.querySelector("#detailMainImg");
    if (mainImg && mainImg.tagName === "IMG") {
      mainImg.src = imageUrl(img);
      mainImg.alt = escapeHtml(img.altText || product.name);
    }
    content.querySelectorAll(".detail-thumb").forEach((b, i) =>
      b.classList.toggle("active", i === activeIndex)
    );
  });

  document.title = `${product.name} — ${document.getElementById("storeName")?.textContent || "Minha Loja"}`;
  $("#productModal").classList.add("open");
}

function addToCart(id) {
  const product = state.products.find(item => item.id === id);
  if (!product || product.stockQuantity <= 0) return toast("Produto indisponível no momento.");
  const current = state.cart.get(id) || 0;
  if (current >= product.stockQuantity) return toast("Quantidade máxima disponível atingida.");
  state.cart.set(id, current + 1);
  renderCart();
  toast("Produto adicionado à sacola.");
}

function changeQuantity(id, delta) {
  const product = state.products.find(item => item.id === id);
  const next = (state.cart.get(id) || 0) + delta;
  if (next <= 0) state.cart.delete(id);
  else if (product && next <= product.stockQuantity) state.cart.set(id, next);
  else return toast("Quantidade máxima disponível atingida.");
  renderCart();
}

function renderCart() {
  const entries = [...state.cart.entries()];
  const count = entries.reduce((sum, [,qty]) => sum+qty, 0);
  const total = entries.reduce((sum, [id,qty]) => sum + (state.products.find(p => p.id === id)?.priceCents || 0)*qty, 0);
  $("#cartCount").textContent = count;
  $("#cartTotal").textContent = money(total);
  $("#cartItems").innerHTML = entries.length ? entries.map(([id,qty]) => {
    const product = state.products.find(p => p.id === id);
    if (!product) return "";
    const src = firstImage(product);
    return `<div class="cart-row">${src ? `<img src="${src}" alt="">` : '<div class="cart-thumb"></div>'}<div><strong>${escapeHtml(product.name)}</strong><small>${money(product.priceCents)} cada</small><div class="qty"><button data-qty="${id}" data-delta="-1">−</button><span>${qty}</span><button data-qty="${id}" data-delta="1">+</button></div></div><button class="remove-item" data-remove="${id}">Remover</button></div>`;
  }).join("") : '<div class="empty-state" style="margin-top:20px"><strong>Sua sacola está vazia.</strong>Adicione produtos para montar seu pedido.</div>';
}

function openCart() {
  $("#cartDrawer").classList.add("open");
  $("#drawerBackdrop").classList.add("open");
}

function closeCart() {
  $("#cartDrawer").classList.remove("open");
  $("#drawerBackdrop").classList.remove("open");
}

function prepareOrder() {
  const entries = [...state.cart.entries()];
  if (!entries.length) return toast("Adicione pelo menos um produto.");
  const total = entries.reduce((sum,[id,qty]) => sum + (state.products.find(p=>p.id===id)?.priceCents || 0)*qty,0);
  const lines = entries.map(([id,qty]) => {
    const p=state.products.find(item=>item.id===id);
    return `${qty}x ${p.name} — ${money(p.priceCents*qty)}`;
  });
  const message = `Olá! Gostaria de consultar este pedido:\n\n${lines.join("\n")}\n\nTotal: ${money(total)}\n\nPoderiam confirmar disponibilidade e condições?`;

  const whatsappDigits = (typeof window._storeWhatsapp === "string")
    ? window._storeWhatsapp.replace(/\D/g, "") : "";
  const waUrl = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(message)}` : "";

  const actionHtml = waUrl
    ? `<a class="button" href="${waUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Enviar pelo WhatsApp</a>`
    : `<p class="muted" style="font-size:12px;margin:0">Número de WhatsApp não configurado. Copie o resumo e entre em contato pelo canal informado pela loja.</p>`;

  $("#orderModalContent").innerHTML = `
    <p style="font-size:13px;color:var(--muted);line-height:1.6">Confira os itens antes de enviar o pedido.</p>
    <div class="panel" style="padding:14px;margin:15px 0"><pre style="white-space:pre-wrap;font:12px/1.7 inherit;margin:0">${escapeHtml(message)}</pre></div>
    <div class="form-actions">
      <button class="button secondary" id="copyOrder">Copiar resumo</button>
      ${actionHtml}
    </div>`;
  $("#orderModal").classList.add("open");
  $("#copyOrder").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast("Resumo copiado.");
    } catch {
      toast("Não foi possível copiar automaticamente.");
    }
  });
}

function showModal(id) { $(id).classList.add("open"); }
function closeModals() {
  $$(".modal-backdrop").forEach(node => node.classList.remove("open"));
  document.title = document.getElementById("storeName")?.textContent || "Minha Loja";
}

function renderAdminShell() {
  const storeMark = (document.getElementById("brandMark")?.textContent || "L").charAt(0).toUpperCase() || "L";
  const storeTitle = document.getElementById("storeName")?.textContent || "Minha Loja";
  document.title = `Administração — ${storeTitle}`;
  $("#storeView").classList.add("hidden");
  $("#adminView").classList.remove("hidden");
  $("#adminView").innerHTML = `
    <header class="admin-top"><a href="#" class="admin-brand"><span class="brand-mark">${escapeHtml(storeMark)}</span><span>${escapeHtml(storeTitle)} · Administração</span></a><div style="display:flex;align-items:center;gap:12px"><span class="muted" id="adminUserLabel" style="font-size:11px"></span><button class="button secondary small" id="backToStore">Ver loja</button><button class="button outline small" id="logoutButton">Sair</button></div></header>
    <div class="admin-layout"><aside class="admin-sidebar"><div class="sidebar-label">Workspace</div>
      <button class="side-link active" data-tab="overview">▦ Visão geral</button><button class="side-link" data-tab="products">▣ Produtos</button><button class="side-link" data-tab="categories">◇ Categorias</button>
      <div class="sidebar-label" style="margin-top:28px">Conta</div><button class="side-link" data-tab="account">◎ Minha conta</button>
    </aside><main class="admin-main" id="adminContent"><div class="loading">Carregando painel...</div></main></div>`;
  $("#backToStore").addEventListener("click", () => { location.hash = ""; });
  $("#logoutButton").addEventListener("click", logout);
  $$(".side-link").forEach(button => button.addEventListener("click", () => setAdminTab(button.dataset.tab)));
  $("#adminUserLabel").textContent = state.user ? `${state.user.name} · ${state.user.role}` : "";
}

async function enterAdmin() {
  // Garante que o nome da loja está carregado antes de renderizar o painel.
  if (!document.getElementById("storeName")?.textContent || document.getElementById("storeName").textContent === "Minha Loja") {
    try {
      const settings = await api("/api/store-settings");
      if (settings?.name) setStoreName(settings.name);
    } catch { /* mantém o padrão */ }
  }
  renderAdminShell();
  try {
    const result = await api("/api/auth/me");
    state.user = result.user;
    $("#adminUserLabel").textContent = `${state.user.name} · ${state.user.role}`;
    if (!["OWNER","MANAGER"].includes(state.user.role)) {
      $("#adminContent").innerHTML = '<div class="panel"><h2>Acesso administrativo limitado</h2><p class="muted">Seu perfil não possui permissão para gerenciar produtos e categorias. Solicite acesso ao responsável pela loja.</p></div>';
      $$(".side-link[data-tab]").forEach(button => button.disabled = true);
      return;
    }
    await setAdminTab("overview");
  } catch {
    renderLogin();
  }
}

function renderLogin(message = "") {
  const storeMark = (document.getElementById("brandMark")?.textContent || "L").charAt(0).toUpperCase() || "L";
  const storeTitle = document.getElementById("storeName")?.textContent || "Minha Loja";
  $("#adminView").innerHTML = `<div class="login-screen"><form class="login-card" id="loginForm">
    <a href="#" class="admin-brand"><span class="brand-mark">${escapeHtml(storeMark)}</span><span>${escapeHtml(storeTitle)} · Área administrativa</span></a>
    <h1>Bem-vindo de volta.</h1><p>Acesse sua conta para gerenciar os produtos e as categorias da loja.</p>
    ${message ? `<div class="alert error">${escapeHtml(message)}</div>` : ""}
    <div class="field"><label for="loginEmail">E-mail</label><input id="loginEmail" name="email" type="email" autocomplete="username" required placeholder="seu@email.com"></div>
    <div class="field"><label for="loginPassword">Senha</label><input id="loginPassword" name="password" type="password" autocomplete="current-password" required placeholder="Sua senha"></div>
    <button class="button" type="submit">Entrar no painel</button><button type="button" class="button secondary" id="loginBack" style="width:100%;margin-top:9px">Voltar para a loja</button>
  </form></div>`;
  $("#loginBack").addEventListener("click", () => { location.hash = ""; });
  $("#loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    const button = $("button[type=submit]", event.currentTarget);
    button.disabled = true;
    button.textContent = "Entrando...";
    try {
      await api("/api/auth/login", { method:"POST", body: JSON.stringify({ email: $("#loginEmail").value.trim(), password: $("#loginPassword").value }) });
      const result = await api("/api/auth/me");
      state.user = result.user;
      renderAdminShell();
      await enterAdmin();
    } catch (error) {
      renderLogin(error.message || "Não foi possível entrar.");
    }
  });
}

async function logout() {
  try { await api("/api/auth/logout", { method:"POST", body: "{}" }); } catch {}
  state.user = null;
  location.hash = "";
  toast("Sessão encerrada.");
}

async function setAdminTab(tab) {
  state.adminTab = tab;
  $$(".side-link").forEach(button => button.classList.toggle("active", button.dataset.tab === tab));
  const content = $("#adminContent");
  content.innerHTML = '<div class="loading">Carregando informações...</div>';
  if (tab === "overview" || tab === "products") {
    try { state.adminProducts = await api("/api/admin/products"); }
    catch (error) { content.innerHTML = `<div class="alert error">${escapeHtml(error.message)}</div>`; return; }
  }
  if (tab === "overview" || tab === "categories") {
    try { state.adminCategories = await api("/api/admin/categories"); }
    catch (error) { content.innerHTML = `<div class="alert error">${escapeHtml(error.message)}</div>`; return; }
  }
  if (tab === "overview") renderOverview();
  if (tab === "products") renderProductAdmin();
  if (tab === "categories") renderCategoryAdmin();
  if (tab === "account") renderAccount();
}

function renderOverview() {
  const products = state.adminProducts;
  const active = products.filter(p=>p.status==="ACTIVE").length;
  const drafts = products.filter(p=>p.status==="DRAFT").length;
  const lowStock = products.filter(p=>p.stockQuantity<=3 && p.status!=="ARCHIVED").length;
  $("#adminContent").innerHTML = `<div class="admin-title-row"><div><h1>Visão geral</h1><p>Acompanhe os principais dados do catálogo.</p></div><button class="button" id="quickAddProduct">+ Novo produto</button></div>
    <div class="stats-grid"><div class="stat-card"><span>Total de produtos</span><strong>${products.length}</strong></div><div class="stat-card"><span>Produtos ativos</span><strong>${active}</strong></div><div class="stat-card"><span>Estoque baixo (até 3)</span><strong>${lowStock}</strong></div></div>
    <div class="panel"><div class="panel-head"><h2>Produtos recentes</h2><button class="button secondary small" id="goProducts">Ver todos</button></div>${products.length ? `<div class="table-wrap"><table><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Estoque</th><th>Status</th></tr></thead><tbody>${products.slice(0,6).map(productTableRow).join("")}</tbody></table></div>` : '<div class="empty-state"><strong>Seu catálogo está vazio.</strong>Cadastre o primeiro produto para começar.</div>'}</div>
    <div class="panel"><div class="panel-head"><h2>Resumo do catálogo</h2></div><p class="muted" style="font-size:12px">Você tem ${drafts} ${drafts===1?"rascunho":"rascunhos"} e ${state.adminCategories.length} ${state.adminCategories.length===1?"categoria":"categorias"} cadastradas.</p></div>`;
  $("#quickAddProduct").addEventListener("click", () => openProductForm());
  $("#goProducts").addEventListener("click", () => setAdminTab("products"));
}

function productTableRow(product) {
  const src = firstImage(product);
  return `<tr><td><div class="table-product">${src ? `<img src="${src}" alt="">` : '<span class="thumb"></span>'}<div><strong>${escapeHtml(product.name)}</strong><small>${escapeHtml(product.sku || product.slug)}</small></div></div></td><td>${escapeHtml(product.category?.name || "Sem categoria")}</td><td><strong>${money(product.priceCents)}</strong></td><td>${product.stockQuantity}</td><td><span class="status ${product.status}">${statusLabel(product.status)}</span></td></tr>`;
}

function renderProductAdmin() {
  $("#adminContent").innerHTML = `<div class="admin-title-row"><div><h1>Produtos</h1><p>Cadastre, edite e organize os produtos da sua loja.</p></div><button class="button" id="newProduct">+ Novo produto</button></div>
    <div class="panel"><div class="panel-head"><h2>Catálogo (${state.adminProducts.length})</h2><input id="adminProductSearch" placeholder="Buscar produto..." style="max-width:230px;border:1px solid var(--line);border-radius:9px;padding:9px 11px;font-size:11px"></div><div class="table-wrap"><table><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Estoque</th><th>Status</th><th>Ações</th></tr></thead><tbody id="adminProductRows"></tbody></table></div></div>`;
  const draw = () => {
    const query = $("#adminProductSearch").value.toLowerCase();
    const products = state.adminProducts.filter(p => `${p.name} ${p.sku||""}`.toLowerCase().includes(query));
    $("#adminProductRows").innerHTML = products.length ? products.map(p => {
      const src = firstImage(p);
      return `<tr><td><div class="table-product">${src ? `<img src="${src}" alt="">` : '<span class="thumb"></span>'}<div><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(p.sku || p.slug)}</small></div></div></td><td>${escapeHtml(p.category?.name || "—")}</td><td>${money(p.priceCents)}</td><td>${p.stockQuantity}</td><td><span class="status ${p.status}">${statusLabel(p.status)}</span></td><td><div class="table-actions"><button class="button secondary small" data-edit-product="${p.id}">Editar</button>${state.user.role==="OWNER" ? `<button class="button danger small" data-delete-product="${p.id}">Excluir</button>` : ""}</div></td></tr>`;
    }).join("") : '<tr><td colspan="6" class="muted">Nenhum produto encontrado.</td></tr>';
  };
  $("#adminProductSearch").addEventListener("input", draw);
  draw();
  $("#newProduct").addEventListener("click", () => openProductForm());
}

function openProductForm(product = null) {
  state.editingProduct = product;
  const isEdit = !!product;
  const categoryOptions = state.adminCategories.map(c => `<option value="${c.id}" ${product?.categoryId===c.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("");
  $("#adminContent").innerHTML = `<div class="admin-title-row"><div><h1>${isEdit ? "Editar produto" : "Novo produto"}</h1><p>Preencha as informações do produto. O slug é gerado automaticamente.</p></div><button class="button secondary" id="cancelProduct">← Voltar</button></div>
    <form class="panel" id="productForm">
      <div class="panel-head"><h2>Informações do produto</h2></div>
      <div class="form-grid">
        <div class="field full"><label for="pName">Nome do produto *</label><input id="pName" maxlength="150" required value="${escapeHtml(product?.name || "")}" placeholder="Ex.: Camiseta básica premium"></div>
        <div class="field"><label for="pSku">SKU</label><input id="pSku" maxlength="80" value="${escapeHtml(product?.sku || "")}" placeholder="Código interno (opcional)"></div>
        <div class="field"><label for="pCategory">Categoria</label><select id="pCategory"><option value="">Sem categoria</option>${categoryOptions}</select></div>
        <div class="field"><label for="pPrice">Preço (R$) *</label><input id="pPrice" type="number" min="0" step="0.01" required value="${product ? (product.priceCents/100).toFixed(2) : ""}" placeholder="0,00"></div>
        <div class="field"><label for="pCompare">Preço anterior (R$)</label><input id="pCompare" type="number" min="0" step="0.01" value="${product?.compareAtCents != null ? (product.compareAtCents/100).toFixed(2) : ""}" placeholder="Opcional"></div>
        <div class="field"><label for="pStock">Estoque *</label><input id="pStock" type="number" min="0" step="1" required value="${product?.stockQuantity ?? 0}"></div>
        <div class="field"><label for="pCondition">Condição</label><select id="pCondition"><option value="NEW" ${product?.condition==="NEW"?"selected":""}>Novo</option><option value="REFURBISHED" ${product?.condition==="REFURBISHED"?"selected":""}>Recondicionado</option><option value="USED" ${product?.condition==="USED"?"selected":""}>Usado</option></select></div>
        <div class="field"><label for="pStatus">Status</label><select id="pStatus"><option value="DRAFT" ${product?.status==="DRAFT"?"selected":""}>Rascunho</option><option value="ACTIVE" ${product?.status==="ACTIVE"?"selected":""}>Ativo</option><option value="ARCHIVED" ${product?.status==="ARCHIVED"?"selected":""}>Arquivado</option></select></div>
        <div class="field full"><label for="pDescription">Descrição</label><textarea id="pDescription" maxlength="5000" placeholder="Descreva os detalhes do produto...">${escapeHtml(product?.description || "")}</textarea></div>
      </div>
      <div class="form-actions"><button type="button" class="button secondary" id="cancelProductBottom">Cancelar</button><button class="button" type="submit">${isEdit ? "Salvar alterações" : "Cadastrar produto"}</button></div>
    </form>
    ${isEdit ? `<section class="panel"><div class="panel-head"><div><h2>Imagens do produto</h2><p class="muted" style="font-size:11px;margin:5px 0 0">Até 8 imagens por produto · JPG, PNG, WebP ou AVIF · máximo 5 MB por arquivo.</p></div></div>
      <form id="imageUploadForm" class="form-grid"><div class="field"><label for="imageFile">Selecionar imagem</label><input id="imageFile" type="file" accept="image/jpeg,image/png,image/webp,image/avif" required></div><div class="field"><label for="imageAlt">Texto alternativo</label><input id="imageAlt" maxlength="180" placeholder="Descrição da imagem"></div><div class="field full"><button class="button" type="submit" style="align-self:flex-start">Enviar imagem</button></div></form><div class="image-manager" id="imageManager"><div class="loading">Carregando imagens...</div></div></section>` : ""}
  `;
  $("#cancelProduct").addEventListener("click", () => setAdminTab("products"));
  $("#cancelProductBottom").addEventListener("click", () => setAdminTab("products"));
  $("#productForm").addEventListener("submit", saveProduct);
  if (isEdit) loadProductImages(product.id);
  if (isEdit) $("#imageUploadForm").addEventListener("submit", uploadProductImage);
}

async function saveProduct(event) {
  event.preventDefault();
  const product = state.editingProduct;
  const price = Number($("#pPrice").value);
  const compare = $("#pCompare").value === "" ? null : Number($("#pCompare").value);
  if (!Number.isFinite(price) || price < 0 || (compare !== null && (!Number.isFinite(compare) || compare < 0))) return toast("Informe preços válidos.");
  const payload = {
    name: $("#pName").value.trim(),
    sku: $("#pSku").value.trim() || null,
    categoryId: $("#pCategory").value || null,
    priceCents: Math.round(price*100),
    compareAtCents: compare === null ? null : Math.round(compare*100),
    stockQuantity: Number($("#pStock").value),
    condition: $("#pCondition").value,
    status: $("#pStatus").value,
    description: $("#pDescription").value.trim() || null
  };
  const button = $("button[type=submit]", event.currentTarget);
  button.disabled = true;
  try {
    await api(product ? `/api/products/${product.id}` : "/api/products", { method: product ? "PATCH" : "POST", body: JSON.stringify(payload) });
    toast(product ? "Produto atualizado." : "Produto cadastrado.");
    await setAdminTab("products");
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

async function loadProductImages(productId) {
  const node = $("#imageManager");
  try {
    state.productImages = await api(`/api/admin/products/${productId}/images`);
    renderImageManager(productId);
  } catch (error) {
    node.innerHTML = `<div class="alert error">${escapeHtml(error.message)}</div>`;
  }
}

function renderImageManager(productId) {
  const images = state.productImages;
  $("#imageManager").innerHTML = images.length ? images.map((image,index) => `<div class="image-item">
    <img src="${imageUrl(image)}" alt="${escapeHtml(image.altText || "")}">
    <input data-alt-image="${image.id}" maxlength="180" value="${escapeHtml(image.altText || "")}" placeholder="Texto alternativo">
    <div class="image-item-actions"><button data-save-alt="${image.id}">Salvar texto</button><button data-move-image="${image.id}" data-direction="-1" ${index===0?"disabled":""}>←</button><button data-move-image="${image.id}" data-direction="1" ${index===images.length-1?"disabled":""}>→</button><button class="delete" data-delete-image="${image.id}">Excluir</button></div>
  </div>`).join("") : '<div class="empty-state" style="grid-column:1/-1;padding:25px"><strong>Nenhuma imagem cadastrada.</strong>Envie a primeira imagem deste produto.</div>';
}

async function uploadProductImage(event) {
  event.preventDefault();
  const file = $("#imageFile").files[0];
  if (!file) return;
  if (file.size > 5*1024*1024) return toast("A imagem deve ter no máximo 5 MB.");
  const form = new FormData();
  form.append("file",file);
  form.append("altText",$("#imageAlt").value.trim());
  const button = $("button[type=submit]",event.currentTarget);
  button.disabled = true;
  try {
    await api(`/api/products/${state.editingProduct.id}/images`, { method:"POST", body:form });
    $("#imageUploadForm").reset();
    await loadProductImages(state.editingProduct.id);
    toast("Imagem enviada e processada.");
  } catch(error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
}

async function renderCategoryAdmin() {
  $("#adminContent").innerHTML = `<div class="admin-title-row"><div><h1>Categorias</h1><p>Organize os produtos em grupos para facilitar a navegação.</p></div><button class="button" id="newCategory">+ Nova categoria</button></div>
    <div class="panel"><div class="panel-head"><h2>Categorias cadastradas (${state.adminCategories.length})</h2></div><div class="table-wrap"><table><thead><tr><th>Nome</th><th>Slug</th><th>Posição</th><th>Status</th><th>Ações</th></tr></thead><tbody>${state.adminCategories.length ? state.adminCategories.map(c=>`<tr><td><strong>${escapeHtml(c.name)}</strong></td><td>${escapeHtml(c.slug)}</td><td>${c.position}</td><td><span class="status ${c.isActive?"ACTIVE":"inactive"}">${c.isActive?"Ativa":"Inativa"}</span></td><td><div class="table-actions"><button class="button secondary small" data-edit-category="${c.id}">Editar</button>${state.user.role==="OWNER"?`<button class="button danger small" data-delete-category="${c.id}">Excluir</button>`:""}</div></td></tr>`).join("") : '<tr><td colspan="5" class="muted">Nenhuma categoria cadastrada.</td></tr>'}</tbody></table></div></div>`;
  $("#newCategory").addEventListener("click",()=>openCategoryForm());
}

function openCategoryForm(category = null) {
  state.editingCategory = category;
  $("#adminContent").innerHTML = `<div class="admin-title-row"><div><h1>${category?"Editar categoria":"Nova categoria"}</h1><p>Defina o nome, a ordem e a disponibilidade da categoria.</p></div><button class="button secondary" id="cancelCategory">← Voltar</button></div>
    <form class="panel" id="categoryForm"><div class="form-grid">
      <div class="field full"><label for="cName">Nome *</label><input id="cName" maxlength="100" required value="${escapeHtml(category?.name||"")}" placeholder="Ex.: Acessórios"></div>
      <div class="field"><label for="cPosition">Posição</label><input id="cPosition" type="number" min="0" step="1" value="${category?.position??0}"></div>
      ${category?`<div class="field"><label for="cActive">Disponibilidade</label><select id="cActive"><option value="true" ${category.isActive?"selected":""}>Ativa</option><option value="false" ${!category.isActive?"selected":""}>Inativa</option></select></div>`:""}
    </div><div class="form-actions"><button type="button" class="button secondary" id="cancelCategoryBottom">Cancelar</button><button class="button" type="submit">Salvar categoria</button></div></form>`;
  $("#cancelCategory").addEventListener("click",()=>setAdminTab("categories"));
  $("#cancelCategoryBottom").addEventListener("click",()=>setAdminTab("categories"));
  $("#categoryForm").addEventListener("submit",saveCategory);
}

async function saveCategory(event) {
  event.preventDefault();
  const category = state.editingCategory;
  const payload = { name:$("#cName").value.trim(), position:Number($("#cPosition").value) };
  if (category) payload.isActive = $("#cActive").value === "true";
  const button = $("button[type=submit]",event.currentTarget);
  button.disabled = true;
  try {
    await api(category?`/api/categories/${category.id}`:"/api/categories",{method:category?"PATCH":"POST",body:JSON.stringify(payload)});
    toast("Categoria salva.");
    await setAdminTab("categories");
  } catch(error) {
    toast(error.message);
    button.disabled = false;
  }
}

function renderAccount() {
  $("#adminContent").innerHTML = `<div class="admin-title-row"><div><h1>Minha conta</h1><p>Informações da sessão atual.</p></div></div><div class="panel"><div class="form-grid">
    <div class="field"><label>Nome</label><input readonly value="${escapeHtml(state.user?.name||"")}"></div>
    <div class="field"><label>E-mail</label><input readonly value="${escapeHtml(state.user?.email||"")}"></div>
    <div class="field"><label>Perfil</label><input readonly value="${escapeHtml(state.user?.role||"")}"></div>
  </div><p class="muted" style="font-size:11px;margin-top:17px">A autenticação é mantida pelo servidor por meio de cookie de sessão HttpOnly.</p></div>`;
}

async function handleAdminAction(target) {
  if (target.dataset.editProduct) {
    try {
      const product = await api(`/api/admin/products/${target.dataset.editProduct}`);
      state.adminCategories = await api("/api/admin/categories");
      openProductForm(product);
    } catch(error) {
      toast(error.message);
    }
  }
  if (target.dataset.deleteProduct) {
    if (!confirm("Excluir este produto e suas imagens? Esta ação não pode ser desfeita.")) return;
    try {
      await api(`/api/products/${target.dataset.deleteProduct}`,{method:"DELETE"});
      toast("Produto excluído.");
      await setAdminTab("products");
    } catch(error) {
      toast(error.message);
    }
  }
  if (target.dataset.editCategory) {
    const category = state.adminCategories.find(c=>c.id===target.dataset.editCategory);
    if(category) openCategoryForm(category);
  }
  if (target.dataset.deleteCategory) {
    if(!confirm("Excluir esta categoria? Categorias vinculadas a produtos não podem ser removidas."))return;
    try {
      await api(`/api/categories/${target.dataset.deleteCategory}`,{method:"DELETE"});
      toast("Categoria excluída.");
      await setAdminTab("categories");
    } catch(error) {
      toast(error.message);
    }
  }
  if (target.dataset.saveAlt) {
    const id=target.dataset.saveAlt;
    const altText=$(`[data-alt-image="${id}"]`).value.trim();
    try {
      await api(`/api/products/${state.editingProduct.id}/images/${id}`,{method:"PATCH",body:JSON.stringify({altText:altText||null})});
      toast("Texto alternativo atualizado.");
    } catch(error) {
      toast(error.message);
    }
  }
  if (target.dataset.moveImage) {
    const id=target.dataset.moveImage;
    const index=state.productImages.findIndex(i=>i.id===id);
    const next=index+Number(target.dataset.direction);
    if(next<0||next>=state.productImages.length)return;
    const ordered=[...state.productImages];
    [ordered[index],ordered[next]]=[ordered[next],ordered[index]];
    try {
      state.productImages=await api(`/api/products/${state.editingProduct.id}/images/reorder`,{method:"PATCH",body:JSON.stringify({imageIds:ordered.map(i=>i.id)})});
      renderImageManager(state.editingProduct.id);
    } catch(error) {
      toast(error.message);
    }
  }
  if (target.dataset.deleteImage) {
    if(!confirm("Excluir esta imagem?"))return;
    try {
      await api(`/api/products/${state.editingProduct.id}/images/${target.dataset.deleteImage}`,{method:"DELETE"});
      await loadProductImages(state.editingProduct.id);
      toast("Imagem excluída.");
    } catch(error) {
      toast(error.message);
    }
  }
}

document.addEventListener("click", event => {
  const target = event.target.closest("button,[data-detail]");
  if (!target) return;

  if (target.dataset.action === "retry-storefront") loadStorefront();

  if (target.dataset.category !== undefined) {
    state.category = target.dataset.category;
    renderCategories();
    renderProducts();

    // Leva o usuário até o catálogo depois de escolher uma categoria.
    const catalog = $("#products");
    if (catalog) {
      catalog.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  if (target.dataset.add) addToCart(target.dataset.add);
  if (target.dataset.detail) openProduct(target.dataset.detail);
  if (target.dataset.qty) changeQuantity(target.dataset.qty,Number(target.dataset.delta));
  if (target.dataset.remove) {
    state.cart.delete(target.dataset.remove);
    renderCart();
  }
  if (target.hasAttribute("data-close-modal")) closeModals();

  if (target.dataset.editProduct || target.dataset.deleteProduct || target.dataset.editCategory || target.dataset.deleteCategory || target.dataset.saveAlt || target.dataset.moveImage || target.dataset.deleteImage) {
    handleAdminAction(target);
  }
});

$("#searchInput").addEventListener("input",event=>{
  state.search=event.target.value;
  $("#mobileSearchInput").value=state.search;
  renderProducts();
});
$("#mobileSearchInput").addEventListener("input",event=>{
  state.search=event.target.value;
  $("#searchInput").value=state.search;
  renderProducts();
});
$("#sortSelect").addEventListener("change",event=>{
  state.sort=event.target.value;
  renderProducts();
});
$("#cartOpen").addEventListener("click",openCart);
$("#cartClose").addEventListener("click",closeCart);
$("#drawerBackdrop").addEventListener("click",closeCart);
$("#checkoutButton").addEventListener("click",()=>{
  closeCart();
  prepareOrder();
});
$("#year").textContent=new Date().getFullYear();

window.addEventListener("hashchange",()=> {
  const admin=location.hash==="#admin";
  $("#storeView").classList.toggle("hidden",admin);
  $("#adminView").classList.toggle("hidden",!admin);
  if(admin) enterAdmin();
  else {
    state.user=null;
    document.title = document.getElementById("storeName")?.textContent || "Minha Loja";
    loadStorefront();
  }
});

window.addEventListener("keydown",event=>{
  if(event.key==="Escape") {
    closeCart();
    closeModals();
  }
});

document.addEventListener("click",event=>{
  if(event.target.closest("#adminContent") && event.target.closest("[data-edit-product],[data-delete-product],[data-edit-category],[data-delete-category],[data-save-alt],[data-move-image],[data-delete-image]")) return;
});

setStoreName("Minha Loja");
renderCart();
if(location.hash==="#admin") enterAdmin();
else loadStorefront();
