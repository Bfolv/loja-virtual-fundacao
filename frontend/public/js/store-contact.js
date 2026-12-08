(() => {
  "use strict";

  const DEFAULT_MESSAGE =
    "Olá! Encontrei sua loja pelo site e gostaria de mais informações.";

  let currentSettings = { whatsapp: null };
  let adminLoading = false;

  const escapeHtml = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));

  async function request(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });

    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : null;

    if (!response.ok) {
      throw new Error(data?.message || `Erro HTTP ${response.status}`);
    }

    return data;
  }

  function whatsappUrl(number) {
    const digits = String(number || "").replace(/\D/g, "");
    if (!digits) return "";
    return `https://wa.me/${digits}?text=${encodeURIComponent(DEFAULT_MESSAGE)}`;
  }

  function ensureStylesheet() {
    if (document.querySelector('link[data-store-contact-css]')) return;

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/css/store-contact.css";
    link.dataset.storeContactCss = "true";
    document.head.appendChild(link);
  }

  function renderPublicContact(settings) {
    currentSettings = settings || { whatsapp: null };

    // Expõe o número para que app.js possa usá-lo no checkout.
    window._storeWhatsapp = currentSettings.whatsapp || "";

    const storeView = document.querySelector("#storeView");
    if (!storeView) return;

    let floating = document.querySelector("#whatsappFloat");
    const url = whatsappUrl(currentSettings.whatsapp);

    if (url) {
      if (!floating) {
        floating = document.createElement("a");
        floating.id = "whatsappFloat";
        floating.className = "whatsapp-float";
        floating.target = "_blank";
        floating.rel = "noopener noreferrer";
        floating.setAttribute("aria-label", "Falar com a loja pelo WhatsApp");
        floating.innerHTML = `
          <span class="whatsapp-float-icon" aria-hidden="true">◔</span>
          <span>Fale conosco</span>`;
        storeView.appendChild(floating);
      }
      floating.href = url;
      floating.hidden = false;
    } else if (floating) {
      floating.hidden = true;
      floating.removeAttribute("href");
    }

    const footerGrid = storeView.querySelector(".footer-grid");
    const contactColumn = footerGrid?.children?.[1];

    if (contactColumn) {
      let link = contactColumn.querySelector("#footerWhatsappLink");
      let fallback = contactColumn.querySelector("#footerWhatsappFallback");

      if (url) {
        if (!link) {
          link = document.createElement("a");
          link.id = "footerWhatsappLink";
          link.className = "footer-whatsapp";
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "Conversar pelo WhatsApp";
          const oldSpan = contactColumn.querySelector("span");
          if (oldSpan) oldSpan.replaceWith(link);
          else contactColumn.appendChild(link);
        }
        link.href = url;
        link.hidden = false;
        if (fallback) fallback.hidden = true;
      } else {
        if (link) link.hidden = true;
        if (!fallback) {
          fallback = document.createElement("span");
          fallback.id = "footerWhatsappFallback";
          fallback.textContent = "Entre em contato pelos canais informados pela loja.";
          contactColumn.appendChild(fallback);
        }
        fallback.hidden = false;
      }
    }
  }

  async function loadPublicContact() {
    try {
      const settings = await request("/api/store-settings");
      renderPublicContact(settings);
    } catch {
      renderPublicContact({ whatsapp: null });
    }
  }

  function showAdminMessage(message, type = "error") {
    const node = document.querySelector("#storeSettingsMessage");
    if (!node) return;
    node.className = `alert ${type}`;
    node.textContent = message;
    node.hidden = false;
  }

  async function renderStoreSettings() {
    const content = document.querySelector("#adminContent");
    if (!content || adminLoading) return;

    adminLoading = true;
    content.innerHTML = '<div class="loading">Carregando configurações...</div>';

    try {
      const settings = await request("/api/admin/store-settings");
      content.innerHTML = `
        <div class="admin-title-row">
          <div>
            <h1>Configurações da loja</h1>
            <p>Defina o nome e o número de atendimento da sua loja.</p>
          </div>
        </div>
        <form class="panel" id="storeSettingsForm">
          <div class="panel-head">
            <h2>Informações da loja</h2>
          </div>
          <div class="form-grid">
            <div class="field full">
              <label for="storeNameInput">Nome da loja</label>
              <input
                id="storeNameInput"
                name="name"
                type="text"
                maxlength="160"
                autocomplete="organization"
                value="${escapeHtml(settings.name || "")}"
                placeholder="Ex.: Boutique da Maria"
                required
              >
              <span class="field-hint">Aparece no cabeçalho, rodapé e aba do navegador.</span>
            </div>
            <div class="field full">
              <label for="storeWhatsapp">Número do WhatsApp</label>
              <input
                id="storeWhatsapp"
                name="whatsapp"
                type="tel"
                inputmode="tel"
                maxlength="30"
                autocomplete="tel"
                value="${escapeHtml(settings.whatsapp || "")}"
                placeholder="Ex.: (31) 99999-9999"
              >
              <span class="field-hint">
                Informe DDD e telefone. Números brasileiros recebem o código 55 automaticamente.
                Para outros países, inclua o código do país.
              </span>
            </div>
          </div>
          <div id="storeSettingsMessage" class="alert" hidden></div>
          <div class="form-actions">
            <button class="button" type="submit">Salvar configurações</button>
          </div>
        </form>
        <div class="panel">
          <h2 style="margin:0 0 8px;font-size:15px">Como ficará para o cliente</h2>
          <p class="muted" style="font-size:12px;line-height:1.7;margin:0">
            O nome aparece no cabeçalho e aba do navegador. Quando o WhatsApp estiver configurado,
            o comprador verá um botão flutuante e um link no rodapé, e o checkout abrirá
            uma conversa direta com a loja.
          </p>
        </div>`;

      const form = document.querySelector("#storeSettingsForm");
      form.addEventListener("submit", saveStoreSettings);
    } catch (error) {
      content.innerHTML = `
        <div class="admin-title-row">
          <div><h1>Configurações da loja</h1><p>Não foi possível carregar as configurações.</p></div>
        </div>
        <div class="alert error">${escapeHtml(error.message)}</div>`;
    } finally {
      adminLoading = false;
    }
  }

  async function saveStoreSettings(event) {
    event.preventDefault();

    const button = event.currentTarget.querySelector('button[type="submit"]');
    const nameValue = (document.querySelector("#storeNameInput")?.value || "").trim();
    const whatsapp = (document.querySelector("#storeWhatsapp")?.value || "").trim();

    if (!nameValue) {
      showAdminMessage("O nome da loja é obrigatório.");
      return;
    }

    button.disabled = true;
    button.textContent = "Salvando...";

    try {
      const settings = await request("/api/admin/store-settings", {
        method: "PUT",
        body: JSON.stringify({ name: nameValue, whatsapp: whatsapp || null })
      });

      currentSettings = settings;
      renderPublicContact(settings);

      // Atualiza o nome visível na vitrine imediatamente.
      if (typeof setStoreName === "function") setStoreName(settings.name || nameValue);

      showAdminMessage("Configurações salvas com sucesso.", "success");
      button.disabled = false;
      button.textContent = "Salvar configurações";
    } catch (error) {
      showAdminMessage(error.message);
      button.disabled = false;
      button.textContent = "Salvar configurações";
    }
  }

  function canManageStore() {
    const label = document.querySelector("#adminUserLabel");
    return Boolean(
      label &&
      (label.textContent.includes("OWNER") ||
        label.textContent.includes("MANAGER"))
    );
  }

  function ensureAdminTab() {
    const sidebar = document.querySelector(".admin-sidebar");
    if (!sidebar || !canManageStore()) return;

    if (sidebar.querySelector('[data-tab="store-settings"]')) return;

    const button = document.createElement("button");
    button.className = "side-link";
    button.dataset.tab = "store-settings";
    button.type = "button";
    button.textContent = "⚙ Configurações da loja";

    const accountButton = sidebar.querySelector('[data-tab="account"]');
    if (accountButton) sidebar.insertBefore(button, accountButton);
    else sidebar.appendChild(button);
  }

  document.addEventListener("click", event => {
    const button = event.target.closest('[data-tab="store-settings"]');
    if (!button) return;

    event.preventDefault();
    ensureAdminTab();

    document.querySelectorAll(".side-link").forEach(item => {
      item.classList.toggle("active", item === button);
    });

    renderStoreSettings();
  });

  // O painel é recriado ao entrar e ao autenticar. O observador adiciona
  // a opção de configurações sempre que a navegação administrativa aparecer.
  const observer = new MutationObserver(() => ensureAdminTab());
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  window.addEventListener("hashchange", () => {
    if (location.hash !== "#admin") loadPublicContact();
  });

  ensureStylesheet();
  loadPublicContact();
  ensureAdminTab();
})();
