// store.js
// Interfaz para comunicarse con Supabase (Cloud Native + Multi-Tienda + Super Admin)

class Store {
    constructor() {
        // Inicializar cliente Supabase usando la URL y Key proporcionadas por el usuario
        const SUPABASE_URL = 'https://sjmzvkgvghjobqvrgvzz.supabase.co';
        const SUPABASE_KEY = 'sb_publishable_CnT_nMVcymI6HK_lVj_X-g_qj2YpMm6';

        // El cliente viene del script CDN cargado en index.html
        this.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        this.currentUser = JSON.parse(localStorage.getItem('abarrotes_currentUser')) || null;
    }

    // --- Helpers de Rol y Sesión ---
    isSuperAdmin() {
        return Boolean(
            this.currentUser &&
            (this.currentUser.is_superadmin || this.currentUser.role === 'superadmin')
        );
    }

    isViewingStore() {
        return Boolean(this.currentUser && this.currentUser.viewing_store);
    }

    canManageCurrentStore() {
        if (!this.currentUser) return false;
        return this.currentUser.role === 'admin' || this.isSuperAdmin();
    }

    saveSession() {
        if (this.currentUser) {
            localStorage.setItem('abarrotes_currentUser', JSON.stringify(this.currentUser));
        } else {
            localStorage.removeItem('abarrotes_currentUser');
        }
    }

    // --- Autenticación ---
    async login(identifier, password) {
        try {
            const cleanId = identifier.trim();
            const cleanPass = password.trim();
            const selectFields = 'username, role, store_id, email, stores(id, name, logo_url, theme_color, is_active)';

            // 1. Buscar primero por nombre de usuario exacto
            let { data, error } = await this.supabase
                .from('users')
                .select(selectFields)
                .eq('username', cleanId)
                .eq('password', cleanPass)
                .limit(1);

            // 2. Si no encontró, buscar sin distinguir mayúsculas/minúsculas (ej. Jefa vs jefa)
            if (!error && (!data || data.length === 0)) {
                const ciRes = await this.supabase
                    .from('users')
                    .select(selectFields)
                    .ilike('username', cleanId)
                    .eq('password', cleanPass)
                    .limit(5);
                if (!ciRes.error && ciRes.data) {
                    data = ciRes.data.filter(u => (u.username || '').toLowerCase() === cleanId.toLowerCase());
                }
                error = ciRes.error;
            }

            // 3. Si no encontró y parece un correo electrónico, buscar por correo
            if (!error && (!data || data.length === 0) && cleanId.includes('@')) {
                const emailRes = await this.supabase
                    .from('users')
                    .select(selectFields)
                    .ilike('email', cleanId)
                    .eq('password', cleanPass)
                    .limit(1);
                data = emailRes.data;
                error = emailRes.error;
            }

            if (error || !data || data.length === 0) {
                console.error('Credenciales inválidas', error);
                return { error: 'invalid_credentials', message: 'Usuario o contraseña incorrectos.' };
            }

            const row = data[0];

            // Verificar si la tienda está suspendida (no aplica al superadmin)
            if (row.role !== 'superadmin' && row.stores && row.stores.is_active === false) {
                return {
                    error: 'store_inactive',
                    message: 'Esta tienda se encuentra suspendida temporalmente. Contacta al administrador del sistema.'
                };
            }

            const isSuper = row.role === 'superadmin';
            const user = {
                username: row.username,
                email: row.email || '',
                role: row.role,
                is_superadmin: isSuper,
                store_id: row.store_id,
                original_store_id: row.store_id,
                store_name: isSuper ? 'Administrador del Sistema' : (row.stores?.name || 'Tienda'),
                store_logo: isSuper ? 'Logo_Global.jpg' : (row.stores?.logo_url || 'Logo_Miguel.jpg'),
                store_color: isSuper ? '#1a73e8' : (row.stores?.theme_color || '#4a90e2'),
                viewing_store: null
            };

            this.currentUser = user;
            this.saveSession();
            return { user };
        } catch (error) {
            console.error('Error en login:', error);
            return { error: 'connection_error', message: 'No se pudo conectar con la nube. Revisa tu conexión a internet.' };
        }
    }

    logout() {
        this.currentUser = null;
        this.saveSession();
    }

    getCurrentUser() {
        return this.currentUser;
    }

    // Permitir al Super Admin entrar a ver/administrar una tienda específica
    enterStore(store) {
        if (!this.isSuperAdmin() || !store) return false;
        this.currentUser.viewing_store = {
            id: store.id,
            name: store.name,
            logo_url: store.logo_url || 'Logo_Miguel.jpg',
            theme_color: store.theme_color || '#1a73e8'
        };
        this.currentUser.store_id = store.id;
        this.currentUser.store_name = store.name;
        this.currentUser.store_logo = store.logo_url || 'Logo_Miguel.jpg';
        this.currentUser.store_color = store.theme_color || '#1a73e8';
        this.saveSession();
        return true;
    }

    exitStore() {
        if (!this.isSuperAdmin()) return false;
        this.currentUser.viewing_store = null;
        this.currentUser.store_id = this.currentUser.original_store_id || 1;
        this.currentUser.store_name = 'Administrador del Sistema';
        this.currentUser.store_logo = 'Logo_Global.jpg';
        this.currentUser.store_color = '#1a73e8';
        this.saveSession();
        return true;
    }

    // --- Gestión de Usuarios de la Tienda Actual (CRUD Admin de Tienda) ---
    async getUsers() {
        if (!this.currentUser) return [];
        const { data, error } = await this.supabase
            .from('users')
            .select('username, role, email, store_id')
            .eq('store_id', this.currentUser.store_id)
            .neq('role', 'superadmin');
        return error ? [] : data;
    }

    async checkUsernameInOtherStore(username, storeId) {
        const { data } = await this.supabase
            .from('users')
            .select('username, store_id')
            .eq('username', username)
            .neq('store_id', storeId);
        return Boolean(data && data.length > 0);
    }

    async saveUser(username, password, role, email = '') {
        if (!this.currentUser) return { ok: false, error: 'Sin sesión activa.' };
        if (username === 'admin' && !this.isSuperAdmin()) {
            return { ok: false, error: 'No se puede modificar el usuario admin principal desde aquí.' };
        }
        if (role === 'superadmin') {
            return { ok: false, error: 'Rol no permitido.' };
        }

        const inOtherStore = await this.checkUsernameInOtherStore(username, this.currentUser.store_id);
        if (inOtherStore) {
            return {
                ok: false,
                error: `El nombre de usuario "${username}" ya está usado en otra tienda. Por favor elige otro.`
            };
        }

        const { error } = await this.supabase.from('users').upsert({
            username,
            password,
            role,
            email: email ? email.trim() : null,
            store_id: this.currentUser.store_id
        });
        return { ok: !error, error: error?.message };
    }

    async deleteUser(username) {
        if (username === 'admin' && !this.isSuperAdmin()) return false;
        if (!this.currentUser) return false;

        const { error } = await this.supabase.from('users')
            .delete()
            .eq('username', username)
            .eq('store_id', this.currentUser.store_id)
            .neq('role', 'superadmin');
        return !error;
    }

    // --- SUPER ADMIN: Registro y Gestión de Tiendas ---
    async getAllStoresWithStats() {
        if (!this.isSuperAdmin()) return [];
        try {
            const [storesRes, usersRes, productsRes, salesRes] = await Promise.all([
                this.supabase.from('stores').select('*').order('id', { ascending: true }),
                this.supabase.from('users').select('username, role, email, store_id').neq('role', 'superadmin'),
                this.supabase.from('products').select('code, store_id'),
                this.supabase.from('sales').select('id, total, store_id')
            ]);

            if (storesRes.error) {
                console.error('Error cargando tiendas:', storesRes.error);
                return [];
            }

            const stores = storesRes.data || [];
            const users = usersRes.data || [];
            const products = productsRes.data || [];
            const sales = salesRes.data || [];

            return stores.map(store => {
                const storeUsers = users.filter(u => u.store_id === store.id);
                const storeProducts = products.filter(p => p.store_id === store.id);
                const storeSales = sales.filter(s => s.store_id === store.id);
                const totalRevenue = storeSales.reduce((acc, s) => acc + parseFloat(s.total || 0), 0);

                return {
                    ...store,
                    is_active: store.is_active !== false,
                    users_count: storeUsers.length,
                    products_count: storeProducts.length,
                    sales_count: storeSales.length,
                    total_revenue: totalRevenue,
                    users: storeUsers
                };
            });
        } catch (err) {
            console.error('Error en getAllStoresWithStats:', err);
            return [];
        }
    }

    async createStore(storeData, initialAdmin = null) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };
        try {
            // Si se creará usuario inicial, verificar primero que no exista en ninguna tienda
            if (initialAdmin && initialAdmin.username) {
                const { data: existingUser } = await this.supabase
                    .from('users')
                    .select('username')
                    .eq('username', initialAdmin.username.trim());
                if (existingUser && existingUser.length > 0) {
                    return {
                        ok: false,
                        error: `El usuario "${initialAdmin.username}" ya existe en el sistema. Elige otro nombre de usuario para esta tienda.`
                    };
                }
            }

            const payload = {
                name: storeData.name.trim(),
                owner_name: storeData.owner_name?.trim() || null,
                email: storeData.email?.trim() || null,
                phone: storeData.phone?.trim() || null,
                address: storeData.address?.trim() || null,
                logo_url: storeData.logo_url?.trim() || 'Logo_Miguel.jpg',
                theme_color: storeData.theme_color || '#1a73e8',
                is_active: true
            };

            const { data: newStore, error: storeErr } = await this.supabase
                .from('stores')
                .insert(payload)
                .select('*')
                .single();

            if (storeErr) {
                console.error('Error creando tienda:', storeErr);
                return { ok: false, error: storeErr.message };
            }

            if (initialAdmin && initialAdmin.username && initialAdmin.password) {
                const { error: userErr } = await this.supabase
                    .from('users')
                    .insert({
                        username: initialAdmin.username.trim(),
                        password: initialAdmin.password,
                        role: 'admin',
                        email: (initialAdmin.email || storeData.email || '').trim() || null,
                        store_id: newStore.id
                    });

                if (userErr) {
                    console.error('Tienda creada, pero error creando usuario:', userErr);
                    return {
                        ok: true,
                        store: newStore,
                        warning: `La tienda se creó, pero hubo un error al crear su usuario inicial: ${userErr.message}`
                    };
                }
            }

            return { ok: true, store: newStore };
        } catch (err) {
            console.error('Error en createStore:', err);
            return { ok: false, error: err.message };
        }
    }

    async updateStore(storeId, storeData) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };
        const payload = {
            name: storeData.name.trim(),
            owner_name: storeData.owner_name?.trim() || null,
            email: storeData.email?.trim() || null,
            phone: storeData.phone?.trim() || null,
            address: storeData.address?.trim() || null,
            logo_url: storeData.logo_url?.trim() || 'Logo_Miguel.jpg',
            theme_color: storeData.theme_color || '#1a73e8'
        };
        if (typeof storeData.is_active === 'boolean') {
            payload.is_active = storeData.is_active;
        }

        const { error } = await this.supabase
            .from('stores')
            .update(payload)
            .eq('id', storeId);
        return { ok: !error, error: error?.message };
    }

    async toggleStoreActive(storeId, isActive) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };
        const { error } = await this.supabase
            .from('stores')
            .update({ is_active: isActive })
            .eq('id', storeId);
        return { ok: !error, error: error?.message };
    }

    async deleteStore(storeId) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };

        // Verificar que no sea la única tienda existente
        const { data: allStores } = await this.supabase.from('stores').select('id');
        if (!allStores || allStores.length <= 1) {
            return { ok: false, error: 'No puedes eliminar la última tienda del sistema.' };
        }

        // Si el superadmin está anclado a esta tienda, reasignarlo primero a otra tienda para que el CASCADE no lo borre
        const otherStore = allStores.find(s => s.id !== storeId);
        if (otherStore) {
            await this.supabase
                .from('users')
                .update({ store_id: otherStore.id })
                .eq('role', 'superadmin')
                .eq('store_id', storeId);
            if (this.currentUser.original_store_id === storeId) {
                this.currentUser.original_store_id = otherStore.id;
                this.saveSession();
            }
        }

        const { error } = await this.supabase.from('stores').delete().eq('id', storeId);
        return { ok: !error, error: error?.message };
    }

    // --- SUPER ADMIN: Gestión Global de Usuarios y Contraseñas ---
    async getAllUsers() {
        if (!this.isSuperAdmin()) return [];
        const { data, error } = await this.supabase
            .from('users')
            .select('username, role, email, store_id, created_at, stores(name, is_active)')
            .neq('role', 'superadmin')
            .order('store_id', { ascending: true })
            .order('username', { ascending: true });
        if (error) {
            console.error('Error cargando usuarios:', error);
            return [];
        }
        return data || [];
    }

    async saveUserForStore({ storeId, username, password, role, email, isEdit = false }) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };
        const cleanUser = username.trim();
        const parsedStoreId = parseInt(storeId, 10);

        const inOtherStore = await this.checkUsernameInOtherStore(cleanUser, parsedStoreId);
        if (inOtherStore) {
            return {
                ok: false,
                error: `El usuario "${cleanUser}" ya existe en otra tienda. Usa un nombre único (ej. ${cleanUser}_suc2).`
            };
        }

        if (isEdit && !password) {
            const { error } = await this.supabase
                .from('users')
                .update({ role, email: email ? email.trim() : null })
                .eq('username', cleanUser)
                .eq('store_id', parsedStoreId);
            return { ok: !error, error: error?.message };
        }

        const { error } = await this.supabase
            .from('users')
            .upsert({
                username: cleanUser,
                password,
                role,
                email: email ? email.trim() : null,
                store_id: parsedStoreId
            });
        return { ok: !error, error: error?.message };
    }

    async deleteUserForStore(storeId, username) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };
        const { error } = await this.supabase
            .from('users')
            .delete()
            .eq('username', username)
            .eq('store_id', storeId)
            .neq('role', 'superadmin');
        return { ok: !error, error: error?.message };
    }

    async resetUserPassword(storeId, username, newPassword, newEmail = null) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };
        const updates = { password: newPassword.trim() };
        if (newEmail !== null && newEmail !== undefined) {
            updates.email = newEmail.trim() || null;
        }
        const { data, error } = await this.supabase
            .from('users')
            .update(updates)
            .eq('username', username)
            .eq('store_id', storeId)
            .neq('role', 'superadmin')
            .select('username');
        if (error) return { ok: false, error: error.message };
        if (!data || data.length === 0) {
            return {
                ok: false,
                error: 'Supabase no actualizó ningún registro. Verifica que el usuario exista y que la tabla "users" no tenga bloqueado el permiso de edición (RLS).'
            };
        }
        return { ok: true };
    }

    async updateSuperAdminAccount({ newPassword, newEmail }) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };
        const updates = {};
        if (newPassword && newPassword.trim()) updates.password = newPassword.trim();
        if (newEmail !== undefined) updates.email = newEmail.trim() || null;

        if (Object.keys(updates).length === 0) {
            return { ok: false, error: 'No hay cambios para guardar.' };
        }

        const { error } = await this.supabase
            .from('users')
            .update(updates)
            .eq('username', this.currentUser.username)
            .eq('role', 'superadmin');

        if (!error && newEmail !== undefined) {
            this.currentUser.email = newEmail.trim();
            this.saveSession();
        }
        return { ok: !error, error: error?.message };
    }

    // --- Solicitudes de Recuperación de Contraseña ---
    async createPasswordResetRequest(identifier, notes = '') {
        try {
            const cleanId = identifier.trim();
            if (!cleanId) return { ok: false, error: 'Ingresa tu usuario o correo electrónico.' };

            // Buscar por username
            let { data: users } = await this.supabase
                .from('users')
                .select('username, email, store_id, role, stores(name)')
                .eq('username', cleanId)
                .neq('role', 'superadmin')
                .limit(1);

            // Si no encontró, buscar por correo electrónico
            if ((!users || users.length === 0) && cleanId.includes('@')) {
                const emailRes = await this.supabase
                    .from('users')
                    .select('username, email, store_id, role, stores(name)')
                    .ilike('email', cleanId)
                    .neq('role', 'superadmin')
                    .limit(1);
                users = emailRes.data;
            }

            if (!users || users.length === 0) {
                return {
                    ok: false,
                    error: 'No encontramos ninguna cuenta con ese usuario o correo. Verifica los datos o contacta al administrador.'
                };
            }

            const u = users[0];
            const { error } = await this.supabase
                .from('password_reset_requests')
                .insert({
                    username: u.username,
                    email: u.email || (cleanId.includes('@') ? cleanId : null),
                    store_id: u.store_id,
                    store_name: u.stores?.name || 'Tienda',
                    status: 'pending',
                    notes: notes ? notes.trim() : null
                });

            if (error) {
                console.error('Error creando solicitud de recuperación:', error);
                return { ok: false, error: 'No se pudo registrar la solicitud. Verifica que la migración de base de datos esté ejecutada.' };
            }

            return { ok: true, user: u };
        } catch (err) {
            console.error('Error en createPasswordResetRequest:', err);
            return { ok: false, error: 'Error de conexión. Intenta de nuevo.' };
        }
    }

    async getPasswordResetRequests() {
        if (!this.isSuperAdmin()) return [];
        const { data, error } = await this.supabase
            .from('password_reset_requests')
            .select('*')
            .order('created_at', { ascending: false });
        if (error) {
            console.error('Error cargando solicitudes:', error);
            return [];
        }
        return data || [];
    }

    async resolvePasswordResetRequest(requestId) {
        if (!this.isSuperAdmin()) return false;
        const { error } = await this.supabase
            .from('password_reset_requests')
            .update({ status: 'resolved', resolved_at: new Date().toISOString() })
            .eq('id', requestId);
        return !error;
    }

    async deletePasswordResetRequest(requestId) {
        if (!this.isSuperAdmin()) return false;
        const { error } = await this.supabase
            .from('password_reset_requests')
            .delete()
            .eq('id', requestId);
        return !error;
    }

    // --- Configuración de Correo Automático (EmailJS) ---
    async getSystemSettings() {
        const { data, error } = await this.supabase.from('system_settings').select('key, value');
        if (error || !data) return {};
        const result = {};
        data.forEach(row => {
            result[row.key] = row.value || '';
        });
        return result;
    }

    async saveSystemSettings(settingsObj) {
        if (!this.isSuperAdmin()) return { ok: false, error: 'Sin permisos.' };
        const rows = Object.entries(settingsObj).map(([key, value]) => ({
            key,
            value: value ? String(value).trim() : ''
        }));
        const { error } = await this.supabase.from('system_settings').upsert(rows);
        return { ok: !error, error: error?.message };
    }

    async sendPasswordEmail({ toEmail, username, newPassword, storeName }) {
        if (!toEmail || !toEmail.includes('@')) {
            return { sent: false, reason: 'no_email', error: 'El usuario no tiene un correo electrónico válido.' };
        }

        const settings = await this.getSystemSettings();
        const publicKey = settings.emailjs_public_key;
        const serviceId = settings.emailjs_service_id;
        const templateId = settings.emailjs_template_id;
        const systemName = settings.system_name || 'Abarrotes Miguel - Punto de Venta';

        if (!publicKey || !serviceId || !templateId) {
            return { sent: false, reason: 'not_configured' };
        }

        if (typeof window.emailjs === 'undefined') {
            return { sent: false, reason: 'sdk_missing', error: 'No se cargó el servicio de EmailJS (revisa tu internet).' };
        }

        try {
            const templateParams = {
                to_email: toEmail,
                user_name: username,
                new_password: newPassword,
                store_name: storeName || 'Tu Tienda',
                system_name: systemName,
                login_url: window.location.href
            };

            await window.emailjs.send(serviceId, templateId, templateParams, {
                publicKey: publicKey
            });
            return { sent: true, method: 'emailjs' };
        } catch (err) {
            console.error('Error enviando correo vía EmailJS:', err);
            return {
                sent: false,
                reason: 'error',
                error: err?.text || err?.message || 'Error al enviar correo con EmailJS.'
            };
        }
    }

    // --- Productos ---
    async getProducts() {
        if (!this.currentUser) return [];
        const { data, error } = await this.supabase
            .from('products')
            .select('*')
            .eq('store_id', this.currentUser.store_id);
        if (error) console.error('Error obteniendo productos:', error);
        return data || [];
    }

    async getProductByCode(code) {
        if (!this.currentUser) return null;
        const { data, error } = await this.supabase
            .from('products')
            .select('*')
            .eq('code', code)
            .eq('store_id', this.currentUser.store_id)
            .maybeSingle();
        if (error) console.error('Error buscando producto:', error);
        return data || null;
    }

    async saveProduct(product) {
        if (!this.currentUser) return false;
        product.store_id = this.currentUser.store_id; // Asignar automáticamente a la tienda actual
        const { error } = await this.supabase.from('products').upsert(product);
        if (error) console.error('Error guardando producto:', error);
        return !error;
    }

    async deleteProduct(code) {
        if (!this.currentUser) return false;
        const { error } = await this.supabase.from('products')
            .delete()
            .eq('code', code)
            .eq('store_id', this.currentUser.store_id);
        if (error) console.error('Error eliminando producto:', error);
        return !error;
    }

    // --- Ventas ---
    async registerSale(items, total) {
        try {
            if (!this.currentUser) return false;
            const cashier = this.currentUser.username;
            const store_id = this.currentUser.store_id;

            // Iniciar inserción de venta
            const { data: saleData, error: saleError } = await this.supabase
                .from('sales')
                .insert({ total, cashier, store_id })
                .select('id')
                .single();

            if (saleError) throw saleError;

            const saleId = saleData.id;

            // Preparar items
            const saleItems = items.map(item => ({
                sale_id: saleId,
                product_code: item.code,
                quantity: item.quantity,
                price: item.price
            }));

            // Insertar items
            const { error: itemsError } = await this.supabase.from('sale_items').insert(saleItems);
            if (itemsError) throw itemsError;

            // Actualizar inventario individualmente
            for (const item of items) {
                const { data: prod } = await this.supabase
                    .from('products')
                    .select('stock')
                    .eq('code', item.code)
                    .eq('store_id', store_id)
                    .single();
                if (prod) {
                    await this.supabase.from('products')
                        .update({ stock: prod.stock - item.quantity })
                        .eq('code', item.code)
                        .eq('store_id', store_id);
                }
            }

            return true;
        } catch (error) {
            console.error('Error registrando venta:', error);
            return false;
        }
    }

    // --- Facturas de Compras (Invoice Control) ---
    async savePurchaseInvoice(invoice, items) {
        try {
            if (!this.currentUser) return false;
            const store_id = this.currentUser.store_id;

            // Insertar factura maestra
            const { data: invData, error: invError } = await this.supabase
                .from('purchase_invoices')
                .insert({
                    store_id: store_id,
                    folio: invoice.folio,
                    provider: invoice.provider,
                    base_16: invoice.base_16,
                    base_0: invoice.base_0,
                    iva_16: invoice.iva_16,
                    total: invoice.total
                })
                .select('id')
                .single();

            if (invError) {
                console.error('Error insertando factura:', invError);
                return false;
            }

            const invoiceId = invData.id;

            // Preparar e insertar items
            const invoiceItems = items.map(item => ({
                invoice_id: invoiceId,
                product_name: item.product_name,
                quantity: item.quantity,
                unit_price: item.unit_price,
                tax_rate: item.tax_rate,
                is_expense: item.is_expense || false
            }));

            const { error: itemsError } = await this.supabase.from('purchase_invoice_items').insert(invoiceItems);
            if (itemsError) {
                console.error('Error insertando detalle factura:', itemsError);
                return false;
            }

            // Actualizar inventario para los que no son gasto
            for (const item of items) {
                if (!item.is_expense && item.code) {
                    const { data: prod } = await this.supabase
                        .from('products')
                        .select('stock')
                        .eq('code', item.code)
                        .eq('store_id', store_id)
                        .single();

                    if (prod) {
                        await this.supabase.from('products')
                            .update({ stock: prod.stock + parseInt(item.quantity) })
                            .eq('code', item.code)
                            .eq('store_id', store_id);
                    }
                }
            }

            return true;
        } catch (error) {
            console.error('Error guardando factura:', error);
            return false;
        }
    }

    async getPurchaseInvoices() {
        if (!this.currentUser) return [];
        const { data, error } = await this.supabase
            .from('purchase_invoices')
            .select('*')
            .eq('store_id', this.currentUser.store_id)
            .order('date', { ascending: false });

        if (error) {
            console.error('Error obteniendo facturas:', error);
            return [];
        }
        return data || [];
    }

    // --- Respaldo y Restauración ---
    async createBackup() {
        try {
            if (!this.currentUser) return null;
            const storeId = this.currentUser.store_id;
            const [users, products, sales, saleItems, purchaseInvoices, purchaseItems] = await Promise.all([
                this.supabase.from('users').select('*').eq('store_id', storeId).neq('role', 'superadmin'),
                this.supabase.from('products').select('*').eq('store_id', storeId),
                this.supabase.from('sales').select('*').eq('store_id', storeId),
                this.supabase.from('sale_items').select('*, sales!inner(store_id)').eq('sales.store_id', storeId),
                this.supabase.from('purchase_invoices').select('*').eq('store_id', storeId),
                this.supabase.from('purchase_invoice_items').select('*, purchase_invoices!inner(store_id)').eq('purchase_invoices.store_id', storeId)
            ]);

            return {
                users: users.data || [],
                products: products.data || [],
                sales: sales.data || [],
                sale_items: saleItems.data || [],
                purchase_invoices: purchaseInvoices.data || [],
                purchase_invoice_items: purchaseItems.data || []
            };
        } catch (e) {
            console.error("Backup error", e);
            return null;
        }
    }

    async restoreBackup(data) {
        try {
            if (!this.currentUser) return false;
            const storeId = this.currentUser.store_id;

            if (data.users && data.users.length) {
                const usersToRestore = data.users
                    .filter(u => u.role !== 'superadmin')
                    .map(u => ({ ...u, store_id: storeId }));
                if (usersToRestore.length) {
                    await this.supabase.from('users').upsert(usersToRestore);
                }
            }
            if (data.products && data.products.length) {
                const productsToRestore = data.products.map(p => ({ ...p, store_id: storeId }));
                await this.supabase.from('products').upsert(productsToRestore);
            }
            if (data.purchase_invoices && data.purchase_invoices.length) {
                const invoicesToRestore = data.purchase_invoices.map(inv => ({ ...inv, store_id: storeId }));
                await this.supabase.from('purchase_invoices').upsert(invoicesToRestore);
            }
            if (data.purchase_invoice_items && data.purchase_invoice_items.length) {
                const itemsToRestore = data.purchase_invoice_items.map(item => {
                    const { purchase_invoices, ...cleanItem } = item;
                    return cleanItem;
                });
                await this.supabase.from('purchase_invoice_items').upsert(itemsToRestore);
            }

            return true;
        } catch (e) {
            console.error("Restore error", e);
            return false;
        }
    }
}

const db = new Store();
