// store.js
// Interfaz para comunicarse con Supabase (Cloud Native)

class Store {
    constructor() {
        // Inicializar cliente Supabase usando la URL y Key proporcionadas por el usuario
        const SUPABASE_URL = 'https://sjmzvkgvghjobqvrgvzz.supabase.co';
        const SUPABASE_KEY = 'sb_publishable_CnT_nMVcymI6HK_lVj_X-g_qj2YpMm6';
        
        // El cliente viene del script CDN cargado en index.html
        this.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
        
        this.currentUser = JSON.parse(localStorage.getItem('abarrotes_currentUser')) || null;
    }

    // --- Autenticación ---
    async login(username, password) {
        try {
            // Buscamos al usuario en la tabla y su tienda asociada
            const { data, error } = await this.supabase
                .from('users')
                .select('username, role, store_id, stores(name, logo_url, theme_color)')
                .eq('username', username)
                .eq('password', password)
                .single();
                
            if (error || !data) {
                console.error('Credenciales inválidas', error);
                return null;
            }
            
            const user = { 
                username: data.username, 
                role: data.role, 
                store_id: data.store_id,
                store_name: data.stores?.name || 'Tienda',
                store_logo: data.stores?.logo_url || 'Logo_Miguel.jpg',
                store_color: data.stores?.theme_color || '#4a90e2'
            };
            this.currentUser = user;
            localStorage.setItem('abarrotes_currentUser', JSON.stringify(user));
            return user;
        } catch (error) {
            console.error('Error en login:', error);
            return null;
        }
    }

    logout() {
        this.currentUser = null;
        localStorage.removeItem('abarrotes_currentUser');
    }

    getCurrentUser() {
        return this.currentUser;
    }

    // --- Gestión de Usuarios (CRUD Admin) ---
    async getUsers() {
        if (!this.currentUser) return [];
        const { data, error } = await this.supabase
            .from('users')
            .select('username, role')
            .eq('store_id', this.currentUser.store_id);
        return error ? [] : data;
    }

    async saveUser(username, password, role) {
        if (username === 'admin') return false; 
        if (!this.currentUser) return false;
        
        const { error } = await this.supabase.from('users').upsert({ 
            username, 
            password, 
            role,
            store_id: this.currentUser.store_id 
        });
        return !error;
    }

    async deleteUser(username) {
        if (username === 'admin') return false; 
        if (!this.currentUser) return false;
        
        const { error } = await this.supabase.from('users')
            .delete()
            .eq('username', username)
            .eq('store_id', this.currentUser.store_id);
        return !error;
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
                if (!item.is_expense && item.code) { // Si tiene código, es un producto del catálogo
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
                this.supabase.from('users').select('*').eq('store_id', storeId),
                this.supabase.from('products').select('*').eq('store_id', storeId),
                this.supabase.from('sales').select('*').eq('store_id', storeId),
                this.supabase.from('sale_items').select('*, sales!inner(store_id)').eq('sales.store_id', storeId),
                this.supabase.from('purchase_invoices').select('*').eq('store_id', storeId),
                this.supabase.from('purchase_invoice_items').select('*, purchase_invoices!inner(store_id)').eq('purchase_invoices.store_id', storeId)
            ]);
            
            const backupData = {
                users: users.data || [],
                products: products.data || [],
                sales: sales.data || [],
                sale_items: saleItems.data || [],
                purchase_invoices: purchaseInvoices.data || [],
                purchase_invoice_items: purchaseItems.data || []
            };
            
            return backupData;
        } catch (e) {
            console.error("Backup error", e);
            return null;
        }
    }

    async restoreBackup(data) {
        try {
            if (!this.currentUser) return false;
            // Al restaurar, forzamos que todos los items pertenezcan a la tienda actual
            const storeId = this.currentUser.store_id;

            if (data.users && data.users.length) {
                const usersToRestore = data.users.map(u => ({ ...u, store_id: storeId }));
                await this.supabase.from('users').upsert(usersToRestore);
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
                // Al restaurar items de facturas, asumimos que los IDs de facturas coinciden con el objeto principal (upserted)
                const itemsToRestore = data.purchase_invoice_items.map(item => {
                    // Quitamos cualquier propiedad extraña que vino del JOIN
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
