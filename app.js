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
    
    // Elementos Móvil
    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    const sidebar = document.getElementById('sidebar');
    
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
        const btn = loginForm.querySelector('button');
        
        btn.disabled = true;
        btn.textContent = "Conectando...";
        
        const user = await db.login(userInp, passInp);
        
        btn.disabled = false;
        btn.textContent = "Iniciar Sesión";
        
        if (user) {
            loginError.classList.add('hidden');
            showMainLayout(user);
        } else {
            loginError.classList.remove('hidden');
        }
    });

    logoutBtn.addEventListener('click', () => {
        db.logout();
        mainLayout.classList.add('hidden');
        loginView.classList.remove('hidden');
        document.getElementById('password').value = '';
        
        // Resetear estilos visuales al salir
        document.body.style.backgroundImage = 'none';
        document.documentElement.style.setProperty('--primary-color', '#1a73e8'); // Azul por defecto
    });

    function showMainLayout(user) {
        loginView.classList.add('hidden');
        mainLayout.classList.remove('hidden');
        currentUserRoleBadge.textContent = user.role === 'admin' ? 'Administrador' : 'Cajero';
        
        // --- NUBE / MULTI-TENANT ---
        // Aplicar configuraciones de la tienda (Color, Logo y Nombre)
        if (user.store_color) {
            document.documentElement.style.setProperty('--primary-color', user.store_color);
            
            // Reemplazar el degradado fijo por un degradado sutil usando el color de la tienda
            document.body.style.backgroundImage = `radial-gradient(at 0% 0%, ${user.store_color}33 0px, transparent 50%), radial-gradient(at 100% 100%, ${user.store_color}33 0px, transparent 50%)`;
        }
        if (user.store_logo) {
            const sidebarImg = document.querySelector('#sidebar img');
            if(sidebarImg) sidebarImg.src = user.store_logo;
        }
        if (user.store_name) {
            const sidebarTitle = document.querySelector('.sidebar-header h2');
            if(sidebarTitle) sidebarTitle.textContent = user.store_name;
        }

        // Control de accesos
        document.querySelectorAll('.admin-only').forEach(el => {
            el.style.display = user.role === 'admin' ? 'block' : 'none';
        });
        
        // Refrescar vistas
        refreshCatalog();
        if(user.role === 'admin') refreshUsers();
    }

    // --- Navegación ---
    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            navBtns.forEach(b => b.classList.remove('active'));
            subViews.forEach(v => v.classList.add('hidden'));
            
            btn.classList.add('active');
            const targetId = btn.getAttribute('data-target');
            document.getElementById(targetId).classList.remove('hidden');
            
            // Auto focus
            if (targetId === 'pos-view') setTimeout(() => document.getElementById('pos-barcode-input').focus(), 100);
            if (targetId === 'price-checker-view') setTimeout(() => document.getElementById('checker-barcode-input').focus(), 100);
            
            // Cerrar sidebar en móvil
            sidebar.classList.remove('open');
        });
    });
    
    mobileMenuBtn.addEventListener('click', () => {
        sidebar.classList.toggle('open');
    });

    // --- Lógica HID Barcode Scanner Global ---
    // Si el usuario teclea rápido (scanner HID) y no está en un input, enfocamos el buscador POS
    let barcodeBuffer = "";
    let lastKeyTime = Date.now();
    
    window.addEventListener('keypress', (e) => {
        const tag = e.target.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return; // Si ya está en un input, ignorar
        
        const currentTime = Date.now();
        if (currentTime - lastKeyTime > 50) {
            barcodeBuffer = ""; // Reset si pasó mucho tiempo (escribió a mano)
        }
        
        if (e.key === 'Enter') {
            if (barcodeBuffer.length > 3) {
                // Forzar proceso de escaneo en la vista actual
                const activeViewId = document.querySelector('.sub-view.active').id;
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
                        <div style="font-weight: 600;">${item.product.name}</div>
                        <div style="font-size: 0.8rem; color: var(--text-muted);">${item.product.code}</div>
                    </td>
                    <td>
                        <input type="number" class="qty-input" value="${item.quantity}" min="1" data-code="${item.product.code}">
                    </td>
                    <td>$${item.product.price.toFixed(2)}</td>
                    <td style="font-weight: 600;">$${rowTotal.toFixed(2)}</td>
                    <td>
                        <button class="btn-remove-cat" data-code="${item.product.code}">❌</button>
                    </td>
                `;
                posTableBody.appendChild(tr);
            });
        }

        posSubtotal.textContent = `$${total.toFixed(2)}`;
        posTotal.textContent = `$${total.toFixed(2)}`;
        calculateChange();

        // Listeners for inputs/buttons inside table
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

    // --- Catálogo (Admin) ---
    const catalogTableBody = document.getElementById('catalog-items');
    
    async function refreshCatalog() {
        if (!db.getCurrentUser() || db.getCurrentUser().role !== 'admin') return;
        
        const products = await db.getProducts();
        catalogTableBody.innerHTML = '';
        
        const searchVal = document.getElementById('catalog-search').value.toLowerCase();
        
        products.filter(p => p.name.toLowerCase().includes(searchVal) || p.code.includes(searchVal)).forEach(p => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-family: monospace; color: var(--text-muted);">${p.code}</td>
                <td>${p.name}</td>
                <td>
                    <div class="editable-price" data-field="supplier_price" data-code="${p.code}" title="Clic para editar">$${(p.supplier_price || 0).toFixed(2)}</div>
                </td>
                <td>
                    <div class="editable-price" data-field="profit_margin" data-code="${p.code}" title="Clic para editar">$${(p.profit_margin || 0).toFixed(2)}</div>
                </td>
                <td>
                    <div class="editable-price" data-field="price" data-code="${p.code}" title="Clic para editar">$${p.price.toFixed(2)}</div>
                </td>
                <td>
                    <span class="badge ${p.stock <= 5 ? 'danger' : ''}">${p.stock}</span>
                </td>
                <td class="item-actions">
                    <button class="btn-edit" data-code="${p.code}" title="Editar Todo">✏️</button>
                    <button class="btn-remove-cat" data-code="${p.code}" title="Eliminar">❌</button>
                </td>
            `;
            catalogTableBody.appendChild(tr);
        });

        // Eventos Editar rápido precio
        document.querySelectorAll('.editable-price').forEach(el => {
            el.addEventListener('click', function() {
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
                        
                        // Auto-cálculo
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

        // Eventos modal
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

        // Borrar
        document.querySelectorAll('#catalog-items .btn-remove-cat').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const code = e.currentTarget.getAttribute('data-code');
                if(confirm('¿Seguro que deseas eliminar este producto?')) {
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

    // Auto-calculo en Modal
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
            // Si cambió el código, borrar viejo y guardar nuevo (simplificación)
            await db.deleteProduct(originalCode);
        }

        await db.saveProduct({ code, name, supplier_price, profit_margin, price, stock });
        document.getElementById('product-modal').classList.add('hidden');
        refreshCatalog();
    });
    
    // --- Gestión de Usuarios ---
    const usersTableBody = document.getElementById('users-items');
    
    async function refreshUsers() {
        const users = await db.getUsers();
        usersTableBody.innerHTML = '';
        users.forEach(u => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${u.username} ${u.username === 'admin' ? '🛡️' : ''}</td>
                <td style="text-transform: capitalize;">${u.role}</td>
                <td>
                    ${u.username !== 'admin' ? `<button class="btn-remove-cat" data-user="${u.username}" title="Eliminar">❌</button>` : ''}
                </td>
            `;
            usersTableBody.appendChild(tr);
        });
        
        document.querySelectorAll('#users-items .btn-remove-cat').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const un = e.currentTarget.getAttribute('data-user');
                if(confirm(`¿Seguro que deseas eliminar al usuario ${un}?`)) {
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
        const p = document.getElementById('user-password').value.trim();
        const r = document.getElementById('user-role').value;
        await db.saveUser(u, p, r);
        document.getElementById('user-modal').classList.add('hidden');
        refreshUsers();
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
                if(confirm('¿Estás SEGURO de restaurar este respaldo? Puede sobrescribir los datos actuales.')) {
                    const btn = document.getElementById('btn-backup-restore');
                    btn.textContent = "Restaurando...";
                    const ok = await db.restoreBackup(data);
                    if(ok) {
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
                // Obtener datos del backend Supabase para la tienda actual
                const { sales, sale_items, products } = await db.createBackup(); // Reutilizamos el query del backup que ya trae lo de la tienda
                
                // Formatear datos para el Excel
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
                div.innerHTML = `<strong>${p.name}</strong> <small>(${p.code})</small>`;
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

    // Ocultar resultados al hacer clic fuera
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

        // Si se seleccionó del catálogo, usamos su código y nombre exacto, de lo contrario usamos lo que escribió libremente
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

        // Limpiar formulario rápido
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
                    <div style="font-weight: 600;">${item.product_name}</div>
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

        const invoiceData = {
            folio,
            provider,
            base_16,
            base_0,
            iva_16,
            total
        };

        btnSavePurchase.disabled = true;
        btnSavePurchase.textContent = "Guardando...";

        const success = await db.savePurchaseInvoice(invoiceData, purchaseCart);

        btnSavePurchase.textContent = "Guardar Factura";
        
        if (success) {
            alert('¡Factura registrada exitosamente! El inventario ha sido actualizado.');
            // Limpiar todo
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

                    // Añadir fila de totales al final
                    rows.push({}); // fila vacía de separación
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
