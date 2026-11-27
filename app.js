document.addEventListener('DOMContentLoaded', () => {
    // Referencias DOM principales
    const loginView = document.getElementById('login-view');
    const mainLayout = document.getElementById('main-layout');
    const loginForm = document.getElementById('login-form');
    const loginError = document.getElementById('login-error');
    const logoutBtn = document.getElementById('logout-btn');
    const currentUserRoleBadge = document.getElementById('current-user-role');
    const navBtns = document.querySelectorAll('.nav-btn');
    const subViews = document.querySelectorAll('.sub-view');

    // Navegación Tienda vs Super Admin
    const storeNavLinks = document.getElementById('store-nav-links');
    const superAdminNavLinks = document.getElementById('superadmin-nav-links');
    const impersonationBanner = document.getElementById('impersonation-banner');
    const impersonationStoreName = document.getElementById('impersonation-store-name');
    const btnExitStoreView = document.getElementById('btn-exit-store-view');
    const btnBackToSuperAdminSidebar = document.getElementById('btn-back-to-superadmin-sidebar');
    const pendingResetsBadge = document.getElementById('pending-resets-badge');

    // Elementos Móvil
    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    const sidebar = document.getElementById('sidebar');

    // Cache temporal para filtros de Super Admin
    let cachedStores = [];
    let cachedAllUsers = [];
    let lastResetMessageText = '';

    // --- Utilidades ---
    function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function generateFriendlyPassword(length = 8) {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
        let pass = '';
        for (let i = 0; i < length; i++) {
            pass += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return pass;
    }

    function clearStoreScreenState() {
        // Limpiar Checador de precios
        const chkInput = document.getElementById('checker-barcode-input');
        const chkResult = document.getElementById('checker-result');
        const chkNotFound = document.getElementById('checker-not-found');
        const chkName = document.getElementById('checker-name');
        const chkPrice = document.getElementById('checker-price');
        const chkStock = document.getElementById('checker-stock-val');
        if (chkInput) chkInput.value = '';
        if (chkResult) chkResult.classList.add('hidden');
        if (chkNotFound) chkNotFound.classList.add('hidden');
        if (chkName) chkName.textContent = 'Producto';
        if (chkPrice) chkPrice.textContent = '$0.00';
        if (chkStock) chkStock.textContent = '0';

        // Limpiar Punto de Venta y búsquedas
        const posIn = document.getElementById('pos-barcode-input');
        const amtRec = document.getElementById('amount-received');
        const catSearch = document.getElementById('catalog-search');
        const catItems = document.getElementById('catalog-items');
        const usrItems = document.getElementById('users-items');
        if (posIn) posIn.value = '';
        if (amtRec) amtRec.value = '';
        if (catSearch) catSearch.value = '';
        if (catItems) catItems.innerHTML = '';
        if (usrItems) usrItems.innerHTML = '';

        // Limpiar Facturas de Compras
        const pFolio = document.getElementById('purchase-folio');
        const pProv = document.getElementById('purchase-provider');
        const pSearch = document.getElementById('purchase-product-search');
        const pResults = document.getElementById('purchase-search-results');
        if (pFolio) pFolio.value = '';
        if (pProv) pProv.value = '';
        if (pSearch) pSearch.value = '';
        if (pResults) {
            pResults.innerHTML = '';
            pResults.classList.add('hidden');
        }
    }

    function activateView(targetId) {
        subViews.forEach(v => {
            v.classList.add('hidden');
            v.classList.remove('active');
        });
        navBtns.forEach(b => b.classList.remove('active'));

        // Limpiar el último resultado del Checador al entrar o salir de esa vista
        if (targetId === 'price-checker-view') {
            const chkInput = document.getElementById('checker-barcode-input');
            const chkResult = document.getElementById('checker-result');
            const chkNotFound = document.getElementById('checker-not-found');
            if (chkInput) chkInput.value = '';
            if (chkResult) chkResult.classList.add('hidden');
            if (chkNotFound) chkNotFound.classList.add('hidden');
        }

        const targetEl = document.getElementById(targetId);
        if (targetEl) {
            targetEl.classList.remove('hidden');
            targetEl.classList.add('active');
        }
        const activeBtn = document.querySelector(`.nav-btn[data-target="${targetId}"]`);
        if (activeBtn) activeBtn.classList.add('active');

        // Auto focus para escáner
        if (targetId === 'pos-view') setTimeout(() => document.getElementById('pos-barcode-input')?.focus(), 100);
        if (targetId === 'price-checker-view') setTimeout(() => document.getElementById('checker-barcode-input')?.focus(), 100);

        // Recargar datos al cambiar de pestaña en Super Admin
        if (targetId === 'superadmin-stores-view') refreshSuperAdminStores();
        if (targetId === 'superadmin-resets-view') refreshResetRequests();
        if (targetId === 'superadmin-users-view') refreshSuperAdminUsers();
        if (targetId === 'superadmin-email-view') loadEmailSettings();
        if (targetId === 'superadmin-account-view') loadSuperAdminAccount();
    }

    // --- Autenticación ---
    async function checkAuth() {
        const user = db.getCurrentUser();
        if (user) {
            showMainLayout(user);
        }
    }

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const userInp = document.getElementById('username').value.trim();
        const passInp = document.getElementById('password').value;
        const btn = loginForm.querySelector('button[type="submit"]');

        btn.disabled = true;
        btn.textContent = "Conectando...";
        loginError.classList.add('hidden');

        const result = await db.login(userInp, passInp);

        btn.disabled = false;
        btn.textContent = "Iniciar Sesión";

        if (result && result.user) {
            loginError.classList.add('hidden');
            showMainLayout(result.user);
        } else {
            loginError.textContent = result?.message || 'Credenciales incorrectas.';
            loginError.classList.remove('hidden');
        }
    });

    // --- Recuperación de contraseña desde el Login ---
    const forgotModal = document.getElementById('forgot-password-modal');
    const forgotForm = document.getElementById('forgot-password-form');
    const forgotFeedback = document.getElementById('forgot-feedback');

    document.getElementById('btn-open-forgot-password').addEventListener('click', () => {
        forgotForm.reset();
        forgotFeedback.classList.add('hidden');
        forgotFeedback.textContent = '';
        forgotModal.classList.remove('hidden');
    });

    forgotForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const identifier = document.getElementById('forgot-identifier').value.trim();
        const notes = document.getElementById('forgot-notes').value.trim();
        const btn = document.getElementById('btn-submit-forgot');

        btn.disabled = true;
        btn.textContent = 'Enviando solicitud...';
        forgotFeedback.classList.add('hidden');

        const res = await db.createPasswordResetRequest(identifier, notes);

        btn.disabled = false;
        btn.textContent = 'Solicitar Nueva Contraseña';

        forgotFeedback.classList.remove('hidden');
        if (res.ok) {
            forgotFeedback.style.color = 'var(--success-color)';
            forgotFeedback.textContent = '✅ ¡Solicitud registrada! El Administrador del Sistema ya recibió tu aviso y te enviará una nueva contraseña a tu correo.';
            forgotForm.reset();
        } else {
            forgotFeedback.style.color = 'var(--danger-color)';
            forgotFeedback.textContent = '❌ ' + (res.error || 'No se pudo enviar la solicitud.');
        }
    });

    logoutBtn.addEventListener('click', () => {
        db.logout();
        clearStoreScreenState();
        posCart = [];
        renderPosCart();
        purchaseCart = [];
        renderPurchaseCart();

        mainLayout.classList.add('hidden');
        loginView.classList.remove('hidden');
        document.getElementById('password').value = '';

        // Resetear estilos visuales al salir
        document.body.style.backgroundImage = 'none';
        document.documentElement.style.setProperty('--primary-color', '#1a73e8');
    });

    function showMainLayout(user) {
        loginView.classList.add('hidden');
        mainLayout.classList.remove('hidden');

        const isSuper = db.isSuperAdmin();
        const viewingStore = db.isViewingStore();

        // Aplicar configuraciones visuales (Color, Logo y Nombre)
        const themeColor = user.store_color || '#1a73e8';
        document.documentElement.style.setProperty('--primary-color', themeColor);
        document.body.style.backgroundImage = `radial-gradient(at 0% 0%, ${themeColor}33 0px, transparent 50%), radial-gradient(at 100% 100%, ${themeColor}33 0px, transparent 50%)`;

        const sidebarImg = document.querySelector('#sidebar img');
        if (sidebarImg) sidebarImg.src = user.store_logo || 'Logo_Global.jpg';

        const sidebarTitle = document.querySelector('.sidebar-header h2');
        if (sidebarTitle) sidebarTitle.textContent = user.store_name || 'Sistema';

        if (isSuper && !viewingStore) {
            // --- MODO PANEL SUPER ADMINISTRADOR ---
            currentUserRoleBadge.textContent = 'Super Administrador';
            storeNavLinks.classList.add('hidden');
            superAdminNavLinks.classList.remove('hidden');
            impersonationBanner.classList.add('hidden');
            btnBackToSuperAdminSidebar.classList.add('hidden');

            activateView('superadmin-stores-view');
            refreshResetRequests(); // Para actualizar el badge de solicitudes pendientes
        } else {
            // --- MODO TIENDA (Admin, Cajero, o Super Admin viendo una tienda) ---
            currentUserRoleBadge.textContent = isSuper
                ? 'Super Admin (Viendo Tienda)'
                : (user.role === 'admin' ? 'Administrador' : 'Cajero');

            storeNavLinks.classList.remove('hidden');
            superAdminNavLinks.classList.add('hidden');

            if (isSuper && viewingStore) {
                impersonationBanner.classList.remove('hidden');
                impersonationStoreName.textContent = user.store_name;
                btnBackToSuperAdminSidebar.classList.remove('hidden');
            } else {
                impersonationBanner.classList.add('hidden');
                btnBackToSuperAdminSidebar.classList.add('hidden');
            }

            const canManage = db.canManageCurrentStore();
            document.querySelectorAll('.admin-only').forEach(el => {
                el.style.display = canManage ? 'block' : 'none';
            });

            // Limpiar pantallas, Checador y carritos al cambiar de tienda
            clearStoreScreenState();
            posCart = [];
            renderPosCart();
            purchaseCart = [];
            renderPurchaseCart();

            activateView('pos-view');

            if (canManage) {
                refreshCatalog();
                refreshUsers();
            }
        }
    }

    // Volver al panel de Super Admin desde una tienda
    function handleExitStoreView() {
        clearStoreScreenState();
        db.exitStore();
        showMainLayout(db.getCurrentUser());
    }
    btnExitStoreView.addEventListener('click', handleExitStoreView);
    btnBackToSuperAdminSidebar.addEventListener('click', handleExitStoreView);

    // --- Navegación ---
    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-target');
            activateView(targetId);
            sidebar.classList.remove('open');
        });
    });

    mobileMenuBtn.addEventListener('click', () => {
        sidebar.classList.toggle('open');
    });

    // =========================================================================
    // SECCIÓN SUPER ADMINISTRADOR
    // =========================================================================

    const saStoresBody = document.getElementById('sa-stores-items');
    const saStoreSearch = document.getElementById('sa-store-search');
    const saStoreModal = document.getElementById('sa-store-modal');
    const saStoreForm = document.getElementById('sa-store-form');
    const saInitialAdminSection = document.getElementById('sa-initial-admin-section');

    async function refreshSuperAdminStores() {
        if (!db.isSuperAdmin()) return;
        saStoresBody.innerHTML = '<tr><td colspan="6" style="color: var(--text-muted);">Cargando tiendas...</td></tr>';

        const [stores, requests] = await Promise.all([
            db.getAllStoresWithStats(),
            db.getPasswordResetRequests()
        ]);
        cachedStores = stores;

        // Actualizar KPIs
        const activeCount = stores.filter(s => s.is_active).length;
        const totalUsers = stores.reduce((acc, s) => acc + s.users_count, 0);
        const pendingResets = requests.filter(r => r.status === 'pending').length;

        document.getElementById('kpi-total-stores').textContent = stores.length;
        document.getElementById('kpi-active-stores').textContent = activeCount;
        document.getElementById('kpi-total-users').textContent = totalUsers;
        document.getElementById('kpi-pending-resets').textContent = pendingResets;
        updatePendingBadge(pendingResets);

        // Actualizar filtro de tiendas en pestaña de usuarios
        populateStoreDropdowns(stores);
        renderSuperAdminStoresTable();
    }

    function updatePendingBadge(count) {
        if (count > 0) {
            pendingResetsBadge.textContent = count;
            pendingResetsBadge.classList.remove('hidden');
        } else {
            pendingResetsBadge.classList.add('hidden');
        }
    }

    function populateStoreDropdowns(stores) {
        const filterSel = document.getElementById('sa-users-store-filter');
        const userStoreSel = document.getElementById('sa-user-store');
        const currentFilter = filterSel.value;

        filterSel.innerHTML = '<option value="all">Todas las tiendas</option>';
        userStoreSel.innerHTML = '';

        stores.forEach(s => {
            const opt1 = document.createElement('option');
            opt1.value = s.id;
            opt1.textContent = `${s.name} (#${s.id})`;
            filterSel.appendChild(opt1);

            const opt2 = document.createElement('option');
            opt2.value = s.id;
            opt2.textContent = `${s.name} (#${s.id})`;
            userStoreSel.appendChild(opt2);
        });

        if ([...filterSel.options].some(o => o.value === currentFilter)) {
            filterSel.value = currentFilter;
        }
    }

    function renderSuperAdminStoresTable() {
        const q = (saStoreSearch.value || '').toLowerCase().trim();
        const filtered = cachedStores.filter(s =>
            (s.name || '').toLowerCase().includes(q) ||
            (s.owner_name || '').toLowerCase().includes(q) ||
            (s.email || '').toLowerCase().includes(q) ||
            (s.phone || '').toLowerCase().includes(q)
        );

        saStoresBody.innerHTML = '';
        if (filtered.length === 0) {
            saStoresBody.innerHTML = '<tr><td colspan="6" style="color: var(--text-muted);">No se encontraron tiendas.</td></tr>';
            return;
        }

        filtered.forEach(s => {
            const tr = document.createElement('tr');
            const createdStr = s.created_at ? new Date(s.created_at).toLocaleDateString() : '—';
            tr.innerHTML = `
                <td style="font-weight: 700; color: var(--text-muted);">#${s.id}</td>
                <td style="text-align: left;">
                    <div style="font-weight: 700;">
                        <span class="store-color-dot" style="background:${escapeHtml(s.theme_color || '#1a73e8')};"></span>
                        ${escapeHtml(s.name)}
                    </div>
                    <div style="font-size: 0.8rem; color: var(--text-muted);">
                        ${s.address ? escapeHtml(s.address) + ' • ' : ''}Alta: ${createdStr}
                    </div>
                </td>
                <td style="text-align: left;">
                    <div style="font-weight: 600;">${escapeHtml(s.owner_name || 'Sin encargado')}</div>
                    <div style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(s.email || 'Sin correo')}</div>
                    ${s.phone ? `<div style="font-size: 0.8rem; color: var(--text-muted);">📞 ${escapeHtml(s.phone)}</div>` : ''}
                </td>
                <td>
                    <div style="font-size: 0.85rem;">👥 ${s.users_count} usuarios • 📦 ${s.products_count} prod.</div>
                    <div style="font-size: 0.85rem; font-weight: 600; color: var(--success-color);">💰 ${s.sales_count} ventas ($${s.total_revenue.toFixed(2)})</div>
                </td>
                <td>
                    <span class="badge ${s.is_active ? 'success' : 'danger'}">
                        ${s.is_active ? 'Activa' : 'Suspendida'}
                    </span>
                </td>
                <td>
                    <div class="action-btn-group">
                        <button class="btn btn-primary btn-sm btn-enter-store" data-id="${s.id}" title="Entrar a revisar esta tienda">👁️ Entrar</button>
                        <button class="btn btn-secondary btn-sm btn-edit-store" data-id="${s.id}" title="Editar datos de la tienda">✏️</button>
                        <button class="btn btn-secondary btn-sm btn-toggle-store" data-id="${s.id}" data-active="${s.is_active}" title="${s.is_active ? 'Suspender tienda' : 'Reactivar tienda'}">
                            ${s.is_active ? '⏸️' : '▶️'}
                        </button>
                        <button class="btn btn-danger btn-sm btn-delete-store" data-id="${s.id}" title="Eliminar tienda">🗑️</button>
                    </div>
                </td>
            `;
            saStoresBody.appendChild(tr);
        });

        // Botón Entrar a tienda
        document.querySelectorAll('.btn-enter-store').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = parseInt(e.currentTarget.getAttribute('data-id'), 10);
                const store = cachedStores.find(st => st.id === id);
                if (store) {
                    db.enterStore(store);
                    showMainLayout(db.getCurrentUser());
                }
            });
        });

        // Botón Editar tienda
        document.querySelectorAll('.btn-edit-store').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = parseInt(e.currentTarget.getAttribute('data-id'), 10);
                const store = cachedStores.find(st => st.id === id);
                if (!store) return;

                document.getElementById('sa-store-modal-title').textContent = `Editar Tienda #${store.id}`;
                document.getElementById('sa-store-id').value = store.id;
                document.getElementById('sa-store-name').value = store.name || '';
                document.getElementById('sa-store-owner').value = store.owner_name || '';
                document.getElementById('sa-store-phone').value = store.phone || '';
                document.getElementById('sa-store-email').value = store.email || '';
                document.getElementById('sa-store-address').value = store.address || '';
                document.getElementById('sa-store-color').value = store.theme_color || '#1a73e8';
                document.getElementById('sa-store-logo').value = store.logo_url || 'Logo_Miguel.jpg';

                // Ocultar sección de usuario inicial al editar
                saInitialAdminSection.classList.add('hidden');
                document.getElementById('sa-init-username').required = false;
                document.getElementById('sa-init-password').required = false;

                saStoreModal.classList.remove('hidden');
            });
        });

        // Botón Activar / Suspender tienda
        document.querySelectorAll('.btn-toggle-store').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = parseInt(e.currentTarget.getAttribute('data-id'), 10);
                const isActive = e.currentTarget.getAttribute('data-active') === 'true';
                const store = cachedStores.find(st => st.id === id);
                const actionText = isActive ? 'suspender' : 'reactivar';

                if (confirm(`¿Seguro que deseas ${actionText} la tienda "${store?.name}"?`)) {
                    const res = await db.toggleStoreActive(id, !isActive);
                    if (!res.ok) alert('Error actualizando estado: ' + res.error);
                    refreshSuperAdminStores();
                }
            });
        });

        // Botón Eliminar tienda
        document.querySelectorAll('.btn-delete-store').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = parseInt(e.currentTarget.getAttribute('data-id'), 10);
                const store = cachedStores.find(st => st.id === id);
                if (!store) return;

                const confirmation = prompt(
                    `⚠️ ADVERTENCIA: Eliminar "${store.name}" borrará TODOS sus usuarios, productos, ventas y facturas.\n\nEscribe el nombre exacto de la tienda para confirmar:`
                );
                if (confirmation === store.name) {
                    const res = await db.deleteStore(id);
                    if (res.ok) {
                        alert('Tienda eliminada.');
                        refreshSuperAdminStores();
                    } else {
                        alert('No se pudo eliminar: ' + res.error);
                    }
                } else if (confirmation !== null) {
                    alert('El nombre no coincidió. Operación cancelada.');
                }
            });
        });
    }

    saStoreSearch.addEventListener('input', renderSuperAdminStoresTable);

    // Abrir modal Nueva Tienda
    document.getElementById('btn-sa-add-store').addEventListener('click', () => {
        saStoreForm.reset();
        document.getElementById('sa-store-modal-title').textContent = 'Registrar Nueva Tienda';
        document.getElementById('sa-store-id').value = '';
        document.getElementById('sa-store-color').value = '#1a73e8';
        document.getElementById('sa-store-logo').value = 'Logo_Miguel.jpg';
        document.getElementById('sa-init-password').value = generateFriendlyPassword();

        saInitialAdminSection.classList.remove('hidden');
        document.getElementById('sa-init-username').required = true;
        document.getElementById('sa-init-password').required = true;

        saStoreModal.classList.remove('hidden');
    });

    document.getElementById('btn-gen-init-pass').addEventListener('click', () => {
        document.getElementById('sa-init-password').value = generateFriendlyPassword();
    });

    saStoreForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const storeIdVal = document.getElementById('sa-store-id').value;
        const btn = document.getElementById('btn-sa-save-store');

        const storeData = {
            name: document.getElementById('sa-store-name').value.trim(),
            owner_name: document.getElementById('sa-store-owner').value.trim(),
            phone: document.getElementById('sa-store-phone').value.trim(),
            email: document.getElementById('sa-store-email').value.trim(),
            address: document.getElementById('sa-store-address').value.trim(),
            theme_color: document.getElementById('sa-store-color').value,
            logo_url: document.getElementById('sa-store-logo').value.trim() || 'Logo_Miguel.jpg'
        };

        btn.disabled = true;
        btn.textContent = 'Guardando...';

        let res;
        if (storeIdVal) {
            res = await db.updateStore(parseInt(storeIdVal, 10), storeData);
        } else {
            const initialAdmin = {
                username: document.getElementById('sa-init-username').value.trim(),
                password: document.getElementById('sa-init-password').value.trim(),
                email: document.getElementById('sa-init-email').value.trim() || storeData.email
            };
            res = await db.createStore(storeData, initialAdmin);
        }

        btn.disabled = false;
        btn.textContent = 'Guardar Tienda';

        if (res.ok) {
            saStoreModal.classList.add('hidden');
            if (res.warning) {
                alert('⚠️ ' + res.warning);
            } else if (!storeIdVal) {
                alert(`✅ ¡Tienda "${storeData.name}" creada con éxito!\n\nUsuario administrador: ${document.getElementById('sa-init-username').value.trim()}\nContraseña inicial: ${document.getElementById('sa-init-password').value.trim()}`);
            }
            refreshSuperAdminStores();
        } else {
            alert('❌ Error guardando tienda: ' + (res.error || 'Error desconocido'));
        }
    });

    // --- Super Admin: Solicitudes de Recuperación de Contraseña ---
    const saResetsBody = document.getElementById('sa-resets-items');
    const saResetsEmpty = document.getElementById('sa-resets-empty');

    async function refreshResetRequests() {
        if (!db.isSuperAdmin()) return;
        const requests = await db.getPasswordResetRequests();
        const pendingCount = requests.filter(r => r.status === 'pending').length;
        updatePendingBadge(pendingCount);
        const kpiPending = document.getElementById('kpi-pending-resets');
        if (kpiPending) kpiPending.textContent = pendingCount;

        saResetsBody.innerHTML = '';
        if (requests.length === 0) {
            saResetsEmpty.classList.remove('hidden');
            document.getElementById('sa-resets-table').style.display = 'none';
            return;
        }

        saResetsEmpty.classList.add('hidden');
        document.getElementById('sa-resets-table').style.display = 'table';

        requests.forEach(req => {
            const isPending = req.status === 'pending';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-size: 0.85rem;">${new Date(req.created_at).toLocaleString()}</td>
                <td style="font-weight: 600;">${escapeHtml(req.store_name || 'Tienda')}</td>
                <td><code>${escapeHtml(req.username)}</code></td>
                <td>${escapeHtml(req.email || 'Sin correo')}</td>
                <td style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(req.notes || '—')}</td>
                <td>
                    <span class="badge ${isPending ? 'warning' : 'success'}">
                        ${isPending ? 'Pendiente' : 'Atendida'}
                    </span>
                </td>
                <td>
                    <div class="action-btn-group">
                        <button class="btn btn-primary btn-sm btn-attend-reset"
                            data-req-id="${req.id}"
                            data-store-id="${req.store_id}"
                            data-store-name="${escapeHtml(req.store_name || 'Tienda')}"
                            data-username="${escapeHtml(req.username)}"
                            data-email="${escapeHtml(req.email || '')}">
                            🔑 ${isPending ? 'Asignar y Enviar' : 'Reenviar'}
                        </button>
                        <button class="btn btn-danger btn-sm btn-del-reset" data-req-id="${req.id}" title="Borrar registro">🗑️</button>
                    </div>
                </td>
            `;
            saResetsBody.appendChild(tr);
        });

        document.querySelectorAll('.btn-attend-reset').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const el = e.currentTarget;
                openResetPasswordModal({
                    requestId: parseInt(el.getAttribute('data-req-id'), 10),
                    storeId: parseInt(el.getAttribute('data-store-id'), 10),
                    storeName: el.getAttribute('data-store-name'),
                    username: el.getAttribute('data-username'),
                    email: el.getAttribute('data-email')
                });
            });
        });

        document.querySelectorAll('.btn-del-reset').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = parseInt(e.currentTarget.getAttribute('data-req-id'), 10);
                if (confirm('¿Eliminar este registro de solicitud?')) {
                    await db.deletePasswordResetRequest(id);
                    refreshResetRequests();
                }
            });
        });
    }

    document.getElementById('btn-sa-refresh-resets').addEventListener('click', refreshResetRequests);

    // --- Super Admin: Todos los Usuarios ---
    const saUsersBody = document.getElementById('sa-users-items');
    const saUsersStoreFilter = document.getElementById('sa-users-store-filter');
    const saUsersSearch = document.getElementById('sa-users-search');
    const saUserModal = document.getElementById('sa-user-modal');
    const saUserForm = document.getElementById('sa-user-form');

    async function refreshSuperAdminUsers() {
        if (!db.isSuperAdmin()) return;
        if (cachedStores.length === 0) {
            cachedStores = await db.getAllStoresWithStats();
            populateStoreDropdowns(cachedStores);
        }
        cachedAllUsers = await db.getAllUsers();
        renderSuperAdminUsersTable();
    }

    function renderSuperAdminUsersTable() {
        const storeFilter = saUsersStoreFilter.value;
        const q = (saUsersSearch.value || '').toLowerCase().trim();

        const filtered = cachedAllUsers.filter(u => {
            const matchStore = storeFilter === 'all' || String(u.store_id) === String(storeFilter);
            const matchSearch =
                (u.username || '').toLowerCase().includes(q) ||
                (u.email || '').toLowerCase().includes(q) ||
                (u.stores?.name || '').toLowerCase().includes(q);
            return matchStore && matchSearch;
        });

        saUsersBody.innerHTML = '';
        if (filtered.length === 0) {
            saUsersBody.innerHTML = '<tr><td colspan="5" style="color: var(--text-muted);">No hay usuarios que coincidan.</td></tr>';
            return;
        }

        filtered.forEach(u => {
            const storeName = u.stores?.name || `Tienda #${u.store_id}`;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-weight: 600;">${escapeHtml(storeName)}</td>
                <td><code>${escapeHtml(u.username)}</code></td>
                <td>${u.email ? escapeHtml(u.email) : '<span style="color: var(--danger-color); font-size: 0.85rem;">Sin correo registrado</span>'}</td>
                <td style="text-transform: capitalize;">
                    <span class="badge ${u.role === 'admin' ? '' : 'success'}">${escapeHtml(u.role)}</span>
                </td>
                <td>
                    <div class="action-btn-group">
                        <button class="btn btn-primary btn-sm btn-sa-reset-user"
                            data-store-id="${u.store_id}"
                            data-store-name="${escapeHtml(storeName)}"
                            data-username="${escapeHtml(u.username)}"
                            data-email="${escapeHtml(u.email || '')}">
                            🔑 Nueva Contraseña
                        </button>
                        <button class="btn btn-secondary btn-sm btn-sa-edit-user"
                            data-store-id="${u.store_id}"
                            data-username="${escapeHtml(u.username)}"
                            data-email="${escapeHtml(u.email || '')}"
                            data-role="${escapeHtml(u.role)}"
                            title="Editar correo o rol">✏️</button>
                        <button class="btn btn-danger btn-sm btn-sa-del-user"
                            data-store-id="${u.store_id}"
                            data-username="${escapeHtml(u.username)}"
                            title="Eliminar usuario">❌</button>
                    </div>
                </td>
            `;
            saUsersBody.appendChild(tr);
        });

        document.querySelectorAll('.btn-sa-reset-user').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const el = e.currentTarget;
                openResetPasswordModal({
                    requestId: null,
                    storeId: parseInt(el.getAttribute('data-store-id'), 10),
                    storeName: el.getAttribute('data-store-name'),
                    username: el.getAttribute('data-username'),
                    email: el.getAttribute('data-email')
                });
            });
        });

        document.querySelectorAll('.btn-sa-edit-user').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const el = e.currentTarget;
                document.getElementById('sa-user-modal-title').textContent = 'Editar Usuario';
                document.getElementById('sa-user-is-edit').value = 'true';
                document.getElementById('sa-user-store').value = el.getAttribute('data-store-id');
                document.getElementById('sa-user-store').disabled = true;
                document.getElementById('sa-user-username').value = el.getAttribute('data-username');
                document.getElementById('sa-user-username').disabled = true;
                document.getElementById('sa-user-email').value = el.getAttribute('data-email');
                document.getElementById('sa-user-role').value = el.getAttribute('data-role');
                document.getElementById('sa-user-password').value = '';
                document.getElementById('sa-user-password').required = false;
                document.getElementById('sa-user-password-label').textContent = 'Nueva Contraseña (opcional, déjala vacía para mantener la actual)';
                saUserModal.classList.remove('hidden');
            });
        });

        document.querySelectorAll('.btn-sa-del-user').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const storeId = parseInt(e.currentTarget.getAttribute('data-store-id'), 10);
                const username = e.currentTarget.getAttribute('data-username');
                if (confirm(`¿Seguro que deseas eliminar al usuario "${username}"?`)) {
                    const res = await db.deleteUserForStore(storeId, username);
                    if (!res.ok) alert('Error eliminando usuario: ' + res.error);
                    refreshSuperAdminUsers();
                }
            });
        });
    }

    saUsersStoreFilter.addEventListener('change', renderSuperAdminUsersTable);
    saUsersSearch.addEventListener('input', renderSuperAdminUsersTable);

    document.getElementById('btn-sa-add-user').addEventListener('click', () => {
        saUserForm.reset();
        document.getElementById('sa-user-modal-title').textContent = 'Nuevo Usuario';
        document.getElementById('sa-user-is-edit').value = 'false';
        document.getElementById('sa-user-store').disabled = false;
        document.getElementById('sa-user-username').disabled = false;
        document.getElementById('sa-user-password').required = true;
        document.getElementById('sa-user-password').value = generateFriendlyPassword();
        document.getElementById('sa-user-password-label').textContent = 'Contraseña *';
        saUserModal.classList.remove('hidden');
    });

    document.getElementById('btn-gen-sa-user-pass').addEventListener('click', () => {
        document.getElementById('sa-user-password').value = generateFriendlyPassword();
    });

    saUserForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const isEdit = document.getElementById('sa-user-is-edit').value === 'true';
        const storeId = document.getElementById('sa-user-store').value;
        const username = document.getElementById('sa-user-username').value.trim();
        const email = document.getElementById('sa-user-email').value.trim();
        const password = document.getElementById('sa-user-password').value.trim();
        const role = document.getElementById('sa-user-role').value;

        const res = await db.saveUserForStore({ storeId, username, password, role, email, isEdit });
        if (res.ok) {
            saUserModal.classList.add('hidden');
            refreshSuperAdminUsers();
            refreshSuperAdminStores();
        } else {
            alert('❌ ' + (res.error || 'No se pudo guardar el usuario.'));
        }
    });

    // --- Super Admin: Modal de Asignación y Envío de Nueva Contraseña ---
    const resetModal = document.getElementById('sa-reset-password-modal');
    const resetForm = document.getElementById('sa-reset-password-form');
    const resetResultBox = document.getElementById('reset-result-box');
    const resetResultMsg = document.getElementById('reset-result-msg');
    const btnOpenMailto = document.getElementById('btn-open-mailto');

    function openResetPasswordModal({ storeId, storeName, username, email, requestId }) {
        document.getElementById('reset-modal-store-id').value = storeId;
        document.getElementById('reset-modal-user-val').value = username;
        document.getElementById('reset-modal-request-id').value = requestId || '';
        document.getElementById('reset-modal-store-name').textContent = storeName;
        document.getElementById('reset-modal-username').textContent = username;
        document.getElementById('reset-modal-email').value = email || '';
        document.getElementById('reset-modal-new-password').value = generateFriendlyPassword();

        resetResultBox.classList.add('hidden');
        resetModal.classList.remove('hidden');
    }

    document.getElementById('btn-gen-reset-pass').addEventListener('click', () => {
        document.getElementById('reset-modal-new-password').value = generateFriendlyPassword();
    });

    resetForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const storeId = parseInt(document.getElementById('reset-modal-store-id').value, 10);
        const storeName = document.getElementById('reset-modal-store-name').textContent;
        const username = document.getElementById('reset-modal-user-val').value;
        const requestId = document.getElementById('reset-modal-request-id').value;
        const email = document.getElementById('reset-modal-email').value.trim();
        const newPassword = document.getElementById('reset-modal-new-password').value.trim();
        const btn = document.getElementById('btn-confirm-reset-pass');

        if (!newPassword) return alert('Escribe o genera una nueva contraseña.');

        btn.disabled = true;
        btn.textContent = 'Guardando y enviando...';

        // 1. Actualizar contraseña y correo en Supabase
        const saveRes = await db.resetUserPassword(storeId, username, newPassword, email);
        if (!saveRes.ok) {
            btn.disabled = false;
            btn.textContent = '💾 Guardar y Enviar por Correo';
            return alert('❌ Error actualizando contraseña: ' + saveRes.error);
        }

        // 2. Si venía de una solicitud, marcarla como atendida
        if (requestId) {
            await db.resolvePasswordResetRequest(parseInt(requestId, 10));
        }

        // 3. Preparar enlace mailto y texto para copiar (siempre disponibles como respaldo)
        const subject = `Nueva contraseña de acceso - ${storeName}`;
        const body = `Hola,\n\nSe ha asignado una nueva contraseña para tu cuenta en el sistema de Punto de Venta.\n\nTienda: ${storeName}\nUsuario: ${username}\nNueva contraseña: ${newPassword}\n\nPor seguridad, guarda estos datos en un lugar seguro.\n\nSaludos,\nAdministrador del Sistema`;
        lastResetMessageText = body;
        btnOpenMailto.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

        // 4. Intentar envío automático por EmailJS
        const mailRes = await db.sendPasswordEmail({
            toEmail: email,
            username,
            newPassword,
            storeName
        });

        btn.disabled = false;
        btn.textContent = '💾 Guardar y Enviar por Correo';

        resetResultBox.classList.remove('hidden');
        if (mailRes.sent) {
            resetResultMsg.style.color = 'var(--success-color)';
            resetResultMsg.textContent = `✅ ¡Listo! La nueva contraseña se guardó y se envió automáticamente a ${email}.`;
        } else if (mailRes.reason === 'not_configured') {
            resetResultMsg.style.color = '#9a6e00';
            resetResultMsg.textContent = `✅ Contraseña guardada en el sistema. Para enviarla ahora, haz clic en "Abrir en mi Correo" o "Copiar Mensaje" (o activa el envío automático en "Configurar Correo").`;
        } else {
            resetResultMsg.style.color = 'var(--danger-color)';
            resetResultMsg.textContent = `✅ Contraseña guardada, pero el envío automático falló (${mailRes.error}). Usa "Abrir en mi Correo" para enviarla manualmente.`;
        }

        refreshResetRequests();
        refreshSuperAdminUsers();
    });

    document.getElementById('btn-copy-reset-msg').addEventListener('click', async () => {
        if (!lastResetMessageText) return;
        try {
            await navigator.clipboard.writeText(lastResetMessageText);
            alert('✅ Mensaje copiado. Ya puedes pegarlo en tu correo o WhatsApp.');
        } catch {
            prompt('Copia este mensaje:', lastResetMessageText);
        }
    });

    // --- Super Admin: Configuración de Correo (EmailJS) ---
    async function loadEmailSettings() {
        if (!db.isSuperAdmin()) return;
        const settings = await db.getSystemSettings();
        document.getElementById('cfg-system-name').value = settings.system_name || 'Abarrotes Miguel - Punto de Venta';
        document.getElementById('cfg-emailjs-public-key').value = settings.emailjs_public_key || '';
        document.getElementById('cfg-emailjs-service-id').value = settings.emailjs_service_id || '';
        document.getElementById('cfg-emailjs-template-id').value = settings.emailjs_template_id || '';

        const banner = document.getElementById('emailjs-status-banner');
        const configured = Boolean(settings.emailjs_public_key && settings.emailjs_service_id && settings.emailjs_template_id);
        banner.className = 'info-banner ' + (configured ? 'ok' : 'warn');
        banner.innerHTML = configured
            ? '✅ <strong>Envío automático ACTIVO:</strong> Cuando asignes una nueva contraseña, el sistema la enviará directamente al correo del usuario.'
            : '⚠️ <strong>Envío automático pendiente de configurar:</strong> Completa los 3 datos de EmailJS abajo para enviar correos con 1 clic (mientras tanto puedes usar "Abrir en mi Correo").';
    }

    document.getElementById('sa-email-settings-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await db.saveSystemSettings({
            system_name: document.getElementById('cfg-system-name').value.trim(),
            emailjs_public_key: document.getElementById('cfg-emailjs-public-key').value.trim(),
            emailjs_service_id: document.getElementById('cfg-emailjs-service-id').value.trim(),
            emailjs_template_id: document.getElementById('cfg-emailjs-template-id').value.trim()
        });
        if (res.ok) {
            alert('✅ Configuración de correo guardada en la nube.');
            loadEmailSettings();
        } else {
            alert('❌ Error guardando configuración: ' + res.error);
        }
    });

    document.getElementById('btn-test-email').addEventListener('click', async () => {
        const testEmail = prompt('Escribe el correo electrónico donde quieres recibir el mensaje de prueba:');
        if (!testEmail || !testEmail.includes('@')) return;

        const btn = document.getElementById('btn-test-email');
        btn.disabled = true;
        btn.textContent = 'Enviando prueba...';

        const res = await db.sendPasswordEmail({
            toEmail: testEmail.trim(),
            username: 'usuario_prueba',
            newPassword: 'Prueba123',
            storeName: 'Tienda de Prueba'
        });

        btn.disabled = false;
        btn.textContent = '📨 Enviar Correo de Prueba';

        if (res.sent) {
            alert(`✅ ¡Correo de prueba enviado a ${testEmail}! Revisa tu bandeja de entrada (o Spam).`);
        } else if (res.reason === 'not_configured') {
            alert('⚠️ Primero guarda tu Public Key, Service ID y Template ID de EmailJS.');
        } else {
            alert('❌ No se pudo enviar el correo de prueba: ' + res.error);
        }
    });

    // --- Super Admin: Mi Cuenta ---
    function loadSuperAdminAccount() {
        const user = db.getCurrentUser();
        if (!user) return;
        document.getElementById('sa-acc-username').value = user.username;
        document.getElementById('sa-acc-email').value = user.email || '';
        document.getElementById('sa-acc-password').value = '';
        document.getElementById('sa-acc-password-confirm').value = '';
    }

    document.getElementById('sa-account-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('sa-acc-email').value.trim();
        const pass = document.getElementById('sa-acc-password').value;
        const passConfirm = document.getElementById('sa-acc-password-confirm').value;

        if (pass && pass !== passConfirm) {
            return alert('❌ Las contraseñas no coinciden.');
        }

        const res = await db.updateSuperAdminAccount({
            newPassword: pass,
            newEmail: email
        });

        if (res.ok) {
            alert('✅ Datos de tu cuenta Super Administrador actualizados.');
            loadSuperAdminAccount();
        } else {
            alert('❌ Error actualizando cuenta: ' + res.error);
        }
    });

    // =========================================================================
    // SECCIÓN DE TIENDA (POS, CHECADOR, CATÁLOGO, USUARIOS, FACTURAS, REPORTES)
    // =========================================================================

    // --- Lógica HID Barcode Scanner Global ---
    let barcodeBuffer = "";
    let lastKeyTime = Date.now();

    window.addEventListener('keypress', (e) => {
        const tag = e.target.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

        const currentTime = Date.now();
        if (currentTime - lastKeyTime > 50) {
            barcodeBuffer = "";
        }

        if (e.key === 'Enter') {
            if (barcodeBuffer.length > 3) {
                const activeView = document.querySelector('.sub-view:not(.hidden)');
                const activeViewId = activeView ? activeView.id : '';
                if (activeViewId === 'pos-view') {
                    document.getElementById('pos-barcode-input').value = barcodeBuffer;
                    processPosBarcode(barcodeBuffer);
                } else if (activeViewId === 'price-checker-view') {
                    document.getElementById('checker-barcode-input').value = barcodeBuffer;
                    processCheckerBarcode(barcodeBuffer);
                }
                barcodeBuffer = "";
            }
        } else {
            barcodeBuffer += e.key;
        }
        lastKeyTime = currentTime;
    });

    // --- Punto de Venta (POS) ---
    let posCart = [];
    const posInput = document.getElementById('pos-barcode-input');
    const posTableBody = document.getElementById('pos-items');
    const posEmptyState = document.getElementById('pos-empty-state');
    const posSubtotal = document.getElementById('pos-subtotal');
    const posTotal = document.getElementById('pos-total');
    const btnCheckout = document.getElementById('btn-checkout');
    const amountReceivedInp = document.getElementById('amount-received');
    const posChange = document.getElementById('pos-change');

    const posForm = document.getElementById('pos-barcode-form');
    posForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = posInput.value.trim();
        if (code) {
            await processPosBarcode(code);
            posInput.value = '';
        }
    });

    async function processPosBarcode(code) {
        const product = await db.getProductByCode(code);
        if (product) {
            const existingItem = posCart.find(i => i.product.code === product.code);
            if (existingItem) {
                existingItem.quantity++;
            } else {
                posCart.push({ product, quantity: 1 });
            }
            renderPosCart();
        } else {
            alert('Producto no encontrado en la base de datos.');
        }
    }

    function renderPosCart() {
        posTableBody.innerHTML = '';
        let total = 0;

        if (posCart.length === 0) {
            posEmptyState.style.display = 'block';
            document.getElementById('pos-table').style.display = 'none';
            btnCheckout.disabled = true;
        } else {
            posEmptyState.style.display = 'none';
            document.getElementById('pos-table').style.display = 'table';
            btnCheckout.disabled = false;

            posCart.forEach(item => {
                const rowTotal = item.product.price * item.quantity;
                total += rowTotal;

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>
                        <div style="font-weight: 600;">${escapeHtml(item.product.name)}</div>
                        <div style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(item.product.code)}</div>
                    </td>
                    <td>
                        <input type="number" class="qty-input" value="${item.quantity}" min="1" data-code="${escapeHtml(item.product.code)}">
                    </td>
                    <td>$${item.product.price.toFixed(2)}</td>
                    <td style="font-weight: 600;">$${rowTotal.toFixed(2)}</td>
                    <td>
                        <button class="btn-remove-cat" data-code="${escapeHtml(item.product.code)}">❌</button>
                    </td>
                `;
                posTableBody.appendChild(tr);
            });
        }

        posSubtotal.textContent = `$${total.toFixed(2)}`;
        posTotal.textContent = `$${total.toFixed(2)}`;
        calculateChange();

        document.querySelectorAll('.qty-input').forEach(inp => {
            inp.addEventListener('change', (e) => {
                const code = e.target.getAttribute('data-code');
                const newQty = parseInt(e.target.value);
                const cartItem = posCart.find(i => i.product.code === code);
                if (cartItem && newQty > 0) {
                    cartItem.quantity = newQty;
                    renderPosCart();
                }
            });
        });

        document.querySelectorAll('#pos-items .btn-remove-cat').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const code = e.currentTarget.getAttribute('data-code');
                posCart = posCart.filter(i => i.product.code !== code);
                renderPosCart();
            });
        });
    }

    amountReceivedInp.addEventListener('input', calculateChange);

    function calculateChange() {
        const totalStr = posTotal.textContent.replace('$', '');
        const total = parseFloat(totalStr) || 0;
        const received = parseFloat(amountReceivedInp.value) || 0;
        const change = received - total;

        if (change >= 0 && posCart.length > 0) {
            posChange.textContent = `$${change.toFixed(2)}`;
            posChange.style.color = 'var(--success-color)';
        } else {
            posChange.textContent = '$0.00';
            posChange.style.color = 'var(--text-main)';
        }
    }

    btnCheckout.addEventListener('click', async () => {
        const totalStr = posTotal.textContent.replace('$', '');
        const total = parseFloat(totalStr);

        btnCheckout.disabled = true;
        btnCheckout.textContent = "Procesando...";

        const success = await db.registerSale(posCart.map(i => ({ code: i.product.code, quantity: i.quantity, price: i.product.price })), total);
        if (success) {
            alert('¡Venta registrada con éxito!');
            posCart = [];
            amountReceivedInp.value = '';
            renderPosCart();
            refreshCatalog();
        } else {
            alert('Error al procesar la venta. Inténtalo de nuevo.');
        }
        btnCheckout.disabled = false;
        btnCheckout.textContent = "Finalizar Venta";
        posInput.focus();
    });

    // --- Checador ---
    const checkerInput = document.getElementById('checker-barcode-input');
    const checkerResult = document.getElementById('checker-result');
    const checkerNotFound = document.getElementById('checker-not-found');

    const checkerForm = document.getElementById('checker-barcode-form');
    checkerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = checkerInput.value.trim();
        if (code) {
            await processCheckerBarcode(code);
            checkerInput.value = '';
        }
    });

    async function processCheckerBarcode(code) {
        checkerResult.classList.add('hidden');
        checkerNotFound.classList.add('hidden');

        const product = await db.getProductByCode(code);
        if (product) {
            document.getElementById('checker-name').textContent = product.name;
            document.getElementById('checker-price').textContent = `$${product.price.toFixed(2)}`;
            document.getElementById('checker-stock-val').textContent = product.stock;
            checkerResult.classList.remove('hidden');
        } else {
            checkerNotFound.classList.remove('hidden');
        }
    }

    // --- Catálogo (Admin de Tienda o Super Admin viendo tienda) ---
    const catalogTableBody = document.getElementById('catalog-items');

    async function refreshCatalog() {
        if (!db.canManageCurrentStore()) return;

        const products = await db.getProducts();
        catalogTableBody.innerHTML = '';

        const searchVal = document.getElementById('catalog-search').value.toLowerCase();

        products.filter(p => p.name.toLowerCase().includes(searchVal) || p.code.includes(searchVal)).forEach(p => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-family: monospace; color: var(--text-muted);">${escapeHtml(p.code)}</td>
                <td>${escapeHtml(p.name)}</td>
                <td>
                    <div class="editable-price" data-field="supplier_price" data-code="${escapeHtml(p.code)}" title="Clic para editar">$${(p.supplier_price || 0).toFixed(2)}</div>
                </td>
                <td>
                    <div class="editable-price" data-field="profit_margin" data-code="${escapeHtml(p.code)}" title="Clic para editar">$${(p.profit_margin || 0).toFixed(2)}</div>
                </td>
                <td>
                    <div class="editable-price" data-field="price" data-code="${escapeHtml(p.code)}" title="Clic para editar">$${p.price.toFixed(2)}</div>
                </td>
                <td>
                    <span class="badge ${p.stock <= 5 ? 'danger' : ''}">${p.stock}</span>
                </td>
                <td class="item-actions">
                    <button class="btn-edit" data-code="${escapeHtml(p.code)}" title="Editar Todo">✏️</button>
                    <button class="btn-remove-cat" data-code="${escapeHtml(p.code)}" title="Eliminar">❌</button>
                </td>
            `;
            catalogTableBody.appendChild(tr);
        });

        document.querySelectorAll('.editable-price').forEach(el => {
            el.addEventListener('click', function () {
                const field = this.getAttribute('data-field') || 'price';
                const currentVal = parseFloat(this.textContent.replace('$', '').replace('%', ''));
                this.innerHTML = `<input type="number" class="editing-input" value="${currentVal}" step="0.01" min="0">`;
                const input = this.querySelector('input');
                input.focus();

                const saveInline = async () => {
                    const code = this.getAttribute('data-code');
                    const newVal = parseFloat(input.value);
                    if (!isNaN(newVal)) {
                        this.innerHTML = "Guardando...";
                        const p = await db.getProductByCode(code);
                        p[field] = newVal;

                        if (field === 'supplier_price' || field === 'profit_margin') {
                            const cost = p.supplier_price || 0;
                            const margin = p.profit_margin || 0;
                            p.price = cost + margin;
                        } else if (field === 'price') {
                            const cost = p.supplier_price || 0;
                            p.profit_margin = Math.max(0, p.price - cost);
                        }

                        await db.saveProduct(p);
                        refreshCatalog();
                    }
                };

                input.addEventListener('blur', saveInline);
                input.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter') {
                        input.blur();
                    }
                });
            });
        });

        document.querySelectorAll('.btn-edit').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const code = e.currentTarget.getAttribute('data-code');
                const p = await db.getProductByCode(code);
                if (p) {
                    document.getElementById('prod-original-code').value = p.code;
                    document.getElementById('prod-code').value = p.code;
                    document.getElementById('prod-name').value = p.name;
                    document.getElementById('prod-supplier-price').value = p.supplier_price || 0;
                    document.getElementById('prod-profit-margin').value = p.profit_margin || 0;
                    document.getElementById('prod-price').value = p.price;
                    document.getElementById('prod-stock').value = p.stock;
                    document.getElementById('modal-title').textContent = 'Editar Producto';
                    document.getElementById('product-modal').classList.remove('hidden');
                }
            });
        });

        document.querySelectorAll('#catalog-items .btn-remove-cat').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const code = e.currentTarget.getAttribute('data-code');
                if (confirm('¿Seguro que deseas eliminar este producto?')) {
                    await db.deleteProduct(code);
                    refreshCatalog();
                }
            });
        });
    }

    document.getElementById('catalog-search').addEventListener('input', refreshCatalog);

    document.getElementById('btn-add-product').addEventListener('click', () => {
        document.getElementById('product-form').reset();
        document.getElementById('prod-original-code').value = '';
        document.getElementById('modal-title').textContent = 'Nuevo Producto';
        document.getElementById('product-modal').classList.remove('hidden');
    });

    const inCost = document.getElementById('prod-supplier-price');
    const inMargin = document.getElementById('prod-profit-margin');
    const inPrice = document.getElementById('prod-price');

    const updatePrice = () => {
        const cost = parseFloat(inCost.value) || 0;
        const margin = parseFloat(inMargin.value) || 0;
        inPrice.value = (cost + margin).toFixed(2);
    };

    const updateMargin = () => {
        const cost = parseFloat(inCost.value) || 0;
        const price = parseFloat(inPrice.value) || 0;
        inMargin.value = Math.max(0, price - cost).toFixed(2);
    };

    inCost.addEventListener('input', updatePrice);
    inMargin.addEventListener('input', updatePrice);
    inPrice.addEventListener('input', updateMargin);

    document.getElementById('product-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = document.getElementById('prod-code').value.trim();
        const originalCode = document.getElementById('prod-original-code').value;
        const name = document.getElementById('prod-name').value.trim();
        const supplier_price = parseFloat(document.getElementById('prod-supplier-price').value) || 0;
        const profit_margin = parseFloat(document.getElementById('prod-profit-margin').value) || 0;
        const price = parseFloat(document.getElementById('prod-price').value) || 0;
        const stock = parseInt(document.getElementById('prod-stock').value) || 0;

        if (originalCode && originalCode !== code) {
            await db.deleteProduct(originalCode);
        }

        await db.saveProduct({ code, name, supplier_price, profit_margin, price, stock });
        document.getElementById('product-modal').classList.add('hidden');
        refreshCatalog();
    });

    // --- Gestión de Usuarios (Tienda) ---
    const usersTableBody = document.getElementById('users-items');

    async function refreshUsers() {
        if (!db.canManageCurrentStore()) return;
        const users = await db.getUsers();
        usersTableBody.innerHTML = '';
        users.forEach(u => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${escapeHtml(u.username)} ${u.username === 'admin' ? '🛡️' : ''}</td>
                <td>${u.email ? escapeHtml(u.email) : '<span style="color: var(--text-muted);">Sin correo</span>'}</td>
                <td style="text-transform: capitalize;">${escapeHtml(u.role)}</td>
                <td>
                    ${(u.username !== 'admin' || db.isSuperAdmin()) ? `<button class="btn-remove-cat" data-user="${escapeHtml(u.username)}" title="Eliminar">❌</button>` : ''}
                </td>
            `;
            usersTableBody.appendChild(tr);
        });

        document.querySelectorAll('#users-items .btn-remove-cat').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const un = e.currentTarget.getAttribute('data-user');
                if (confirm(`¿Seguro que deseas eliminar al usuario ${un}?`)) {
                    await db.deleteUser(un);
                    refreshUsers();
                }
            });
        });
    }

    document.getElementById('btn-add-user').addEventListener('click', () => {
        document.getElementById('user-form').reset();
        document.getElementById('user-modal').classList.remove('hidden');
    });

    document.getElementById('user-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const u = document.getElementById('user-username').value.trim();
        const email = document.getElementById('user-email').value.trim();
        const p = document.getElementById('user-password').value.trim();
        const r = document.getElementById('user-role').value;
        const res = await db.saveUser(u, p, r, email);
        if (res.ok) {
            document.getElementById('user-modal').classList.add('hidden');
            refreshUsers();
        } else {
            alert('❌ ' + (res.error || 'No se pudo guardar el usuario.'));
        }
    });

    // --- Backups ---
    document.getElementById('btn-backup-download').addEventListener('click', async () => {
        const btn = document.getElementById('btn-backup-download');
        btn.textContent = "Generando...";
        const data = await db.createBackup();
        if (data) {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `respaldo_abarrotes_${new Date().toISOString().split('T')[0]}.json`;
            a.click();
            URL.revokeObjectURL(url);
        } else {
            alert('Error generando respaldo.');
        }
        btn.textContent = "Descargar Respaldo JSON";
    });

    document.getElementById('btn-backup-restore').addEventListener('click', () => {
        const fileInput = document.getElementById('backup-file-input');
        if (!fileInput.files.length) return alert('Selecciona un archivo .json primero');

        const file = fileInput.files[0];
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const data = JSON.parse(e.target.result);
                if (confirm('¿Estás SEGURO de restaurar este respaldo? Puede sobrescribir los datos actuales.')) {
                    const btn = document.getElementById('btn-backup-restore');
                    btn.textContent = "Restaurando...";
                    const ok = await db.restoreBackup(data);
                    if (ok) {
                        alert('Restauración completada con éxito.');
                        refreshCatalog();
                        refreshUsers();
                    } else {
                        alert('Hubo errores durante la restauración.');
                    }
                    btn.textContent = "Restaurar desde archivo";
                }
            } catch (err) {
                alert('El archivo no es válido.');
            }
        };
        reader.readAsText(file);
    });

    // --- Reportes (Excel) ---
    const btnDownloadExcel = document.getElementById('btn-download-excel');
    if (btnDownloadExcel) {
        btnDownloadExcel.addEventListener('click', async () => {
            btnDownloadExcel.textContent = "Generando...";
            btnDownloadExcel.disabled = true;

            try {
                const { sales, sale_items, products } = await db.createBackup();

                const rows = [];
                sales.forEach(sale => {
                    const items = sale_items.filter(i => i.sale_id === sale.id);
                    items.forEach(item => {
                        const product = products.find(p => p.code === item.product_code);
                        rows.push({
                            'ID Venta': sale.id,
                            'Fecha': new Date(sale.date).toLocaleString(),
                            'Cajero': sale.cashier,
                            'Total Venta': sale.total,
                            'Cod Producto': item.product_code,
                            'Nombre Producto': product ? product.name : 'Desconocido',
                            'Cantidad': item.quantity,
                            'Precio Unitario': item.price
                        });
                    });
                });

                if (rows.length === 0) {
                    alert('No hay ventas registradas en esta tienda.');
                } else {
                    const worksheet = XLSX.utils.json_to_sheet(rows);
                    const workbook = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(workbook, worksheet, "Ventas");

                    const storeName = db.getCurrentUser().store_name || 'Tienda';
                    XLSX.writeFile(workbook, `Ventas_${storeName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`);
                }
            } catch (err) {
                console.error('Error generando Excel:', err);
                alert('Hubo un error al generar el reporte.');
            }

            btnDownloadExcel.textContent = "Descargar Reporte en Excel";
            btnDownloadExcel.disabled = false;
        });
    }

    // --- Facturas de Compras (Invoice Control) ---
    let purchaseCart = [];
    const purchaseFolio = document.getElementById('purchase-folio');
    const purchaseProvider = document.getElementById('purchase-provider');
    const purchaseSearch = document.getElementById('purchase-product-search');
    const purchaseSearchResults = document.getElementById('purchase-search-results');
    const purchaseQty = document.getElementById('purchase-qty');
    const purchasePrice = document.getElementById('purchase-price');
    const purchaseTaxRate = document.getElementById('purchase-tax-rate');
    const purchaseIsExpense = document.getElementById('purchase-is-expense');
    const btnAddPurchaseItem = document.getElementById('btn-add-purchase-item');

    const purchaseTableBody = document.getElementById('purchases-items');
    const purchaseBase16El = document.getElementById('purchase-base-16');
    const purchaseBase0El = document.getElementById('purchase-base-0');
    const purchaseIva16El = document.getElementById('purchase-iva-16');
    const purchaseTotalEl = document.getElementById('purchase-total');
    const btnSavePurchase = document.getElementById('btn-save-purchase');

    let currentSelectedProduct = null;

    purchaseSearch.addEventListener('input', async (e) => {
        const val = e.target.value.toLowerCase().trim();
        purchaseSearchResults.innerHTML = '';
        currentSelectedProduct = null;

        if (val.length < 2) {
            purchaseSearchResults.classList.add('hidden');
            return;
        }

        const products = await db.getProducts();
        const matches = products.filter(p => p.name.toLowerCase().includes(val) || p.code.toLowerCase().includes(val));

        if (matches.length > 0) {
            matches.forEach(p => {
                const div = document.createElement('div');
                div.style.padding = '0.5rem';
                div.style.cursor = 'pointer';
                div.style.borderBottom = '1px solid var(--surface-border)';
                div.innerHTML = `<strong>${escapeHtml(p.name)}</strong> <small>(${escapeHtml(p.code)})</small>`;
                div.addEventListener('click', () => {
                    purchaseSearch.value = p.name;
                    currentSelectedProduct = p;
                    purchaseSearchResults.classList.add('hidden');
                });
                purchaseSearchResults.appendChild(div);
            });
            purchaseSearchResults.classList.remove('hidden');
        } else {
            purchaseSearchResults.classList.add('hidden');
        }
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#purchase-product-search') && !e.target.closest('#purchase-search-results')) {
            purchaseSearchResults.classList.add('hidden');
        }
    });

    btnAddPurchaseItem.addEventListener('click', () => {
        const nameOrCode = purchaseSearch.value.trim();
        const qty = parseInt(purchaseQty.value) || 1;
        const price = parseFloat(purchasePrice.value) || 0;
        const taxRate = parseFloat(purchaseTaxRate.value) || 0;
        const isExpense = purchaseIsExpense.value === "true";

        if (!nameOrCode) return alert('Especifica un producto.');

        const product_name = currentSelectedProduct ? currentSelectedProduct.name : nameOrCode;
        const code = currentSelectedProduct ? currentSelectedProduct.code : null;

        purchaseCart.push({
            id: Date.now(),
            code: code,
            product_name: product_name,
            quantity: qty,
            unit_price: price,
            tax_rate: taxRate,
            is_expense: isExpense
        });

        purchaseSearch.value = '';
        currentSelectedProduct = null;
        purchaseQty.value = 1;
        purchasePrice.value = 0;
        purchaseSearch.focus();

        renderPurchaseCart();
    });

    function renderPurchaseCart() {
        purchaseTableBody.innerHTML = '';
        let base_16 = 0;
        let base_0 = 0;

        purchaseCart.forEach(item => {
            const rowTotal = item.quantity * item.unit_price;
            if (item.tax_rate === 16) base_16 += rowTotal;
            else base_0 += rowTotal;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>
                    <div style="font-weight: 600;">${escapeHtml(item.product_name)}</div>
                    ${item.is_expense ? '<span class="badge danger" style="font-size: 0.6rem;">Gasto</span>' : '<span class="badge" style="font-size: 0.6rem; background: var(--success-color); color: white;">Almacén</span>'}
                </td>
                <td>${item.quantity}</td>
                <td>$${item.unit_price.toFixed(2)}</td>
                <td style="font-weight: 600;">$${rowTotal.toFixed(2)}</td>
                <td>${item.tax_rate}%</td>
                <td>
                    <button class="btn-remove-purchase" data-id="${item.id}" style="background:transparent; border:none; color:var(--danger-color); cursor:pointer;">❌</button>
                </td>
            `;
            purchaseTableBody.appendChild(tr);
        });

        const iva_16 = base_16 * 0.16;
        const total = base_16 + base_0 + iva_16;

        purchaseBase16El.textContent = `$${base_16.toFixed(2)}`;
        purchaseBase0El.textContent = `$${base_0.toFixed(2)}`;
        purchaseIva16El.textContent = `$${iva_16.toFixed(2)}`;
        purchaseTotalEl.textContent = `$${total.toFixed(2)}`;

        btnSavePurchase.disabled = purchaseCart.length === 0;

        document.querySelectorAll('.btn-remove-purchase').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = parseInt(e.currentTarget.getAttribute('data-id'));
                purchaseCart = purchaseCart.filter(i => i.id !== id);
                renderPurchaseCart();
            });
        });
    }

    btnSavePurchase.addEventListener('click', async () => {
        const folio = purchaseFolio.value.trim();
        const provider = purchaseProvider.value.trim();

        if (!folio || !provider) return alert('Por favor, ingresa el Folio y el Proveedor de la factura.');
        if (purchaseCart.length === 0) return alert('No hay productos en la factura.');

        let base_16 = 0;
        let base_0 = 0;
        purchaseCart.forEach(item => {
            const t = item.quantity * item.unit_price;
            if (item.tax_rate === 16) base_16 += t; else base_0 += t;
        });
        const iva_16 = base_16 * 0.16;
        const total = base_16 + base_0 + iva_16;

        const invoiceData = { folio, provider, base_16, base_0, iva_16, total };

        btnSavePurchase.disabled = true;
        btnSavePurchase.textContent = "Guardando...";

        const success = await db.savePurchaseInvoice(invoiceData, purchaseCart);

        btnSavePurchase.textContent = "Guardar Factura";

        if (success) {
            alert('¡Factura registrada exitosamente! El inventario ha sido actualizado.');
            purchaseFolio.value = '';
            purchaseProvider.value = '';
            purchaseCart = [];
            renderPurchaseCart();
            refreshCatalog();
        } else {
            alert('Hubo un error al guardar la factura o el folio ya existe para este proveedor.');
            btnSavePurchase.disabled = false;
        }
    });

    // Reporte de Facturas en Excel
    const btnDownloadPurchasesExcel = document.getElementById('btn-download-purchases-excel');
    if (btnDownloadPurchasesExcel) {
        btnDownloadPurchasesExcel.addEventListener('click', async () => {
            btnDownloadPurchasesExcel.textContent = "Generando...";
            btnDownloadPurchasesExcel.disabled = true;

            try {
                const invoices = await db.getPurchaseInvoices();

                if (!invoices || invoices.length === 0) {
                    alert('No hay facturas registradas.');
                } else {
                    const rows = [];
                    let sumTotalIva = 0;
                    let sumTotalFacturas = 0;

                    invoices.forEach(inv => {
                        rows.push({
                            'Folio': inv.folio,
                            'Proveedor': inv.provider,
                            'Fecha': new Date(inv.date).toLocaleString(),
                            'Compras Tasa 16% (Base)': inv.base_16,
                            'Compras Tasa 0% (Base)': inv.base_0,
                            'IVA Acreditable (16%)': inv.iva_16,
                            'Total Factura': inv.total
                        });
                        sumTotalIva += parseFloat(inv.iva_16 || 0);
                        sumTotalFacturas += parseFloat(inv.total || 0);
                    });

                    rows.push({});
                    rows.push({
                        'Folio': 'TOTALES GLOBALES',
                        'IVA Acreditable (16%)': sumTotalIva,
                        'Total Factura': sumTotalFacturas
                    });

                    const worksheet = XLSX.utils.json_to_sheet(rows);
                    const workbook = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(workbook, worksheet, "Facturas");

                    const storeName = db.getCurrentUser().store_name || 'Tienda';
                    XLSX.writeFile(workbook, `Reporte_Facturas_${storeName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`);
                }
            } catch (err) {
                console.error('Error generando Excel Facturas:', err);
                alert('Hubo un error al generar el reporte.');
            }

            btnDownloadPurchasesExcel.textContent = "Descargar Reporte de Facturas";
            btnDownloadPurchasesExcel.disabled = false;
        });
    }

    // Inicializar auth al cargar
    checkAuth();
});
