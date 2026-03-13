// ============================================
// КОНФИГУРАЦИЯ API
// ============================================
const API_URL = 'http://localhost:3001/api';

// ============================================
// КЭШИРОВАНИЕ
// ============================================
const dataCache = {
    products: null,
    timestamp: null
};

function isCacheValid() {
    if (!dataCache.timestamp) return false;
    return Date.now() - dataCache.timestamp < 5 * 60 * 1000;
}

// ============================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ============================================
function getToken() {
    return localStorage.getItem('token');
}

function setToken(token) {
    localStorage.setItem('token', token);
}

function removeToken() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
}

function getCurrentUser() {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
}

function isAuthenticated() {
    return !!getToken();
}

function formatPriceForCatalog(amount) {
    return amount.toLocaleString('ru-RU') + ' Р';
}

function formatPrice(amount) {
    return amount.toLocaleString('ru-RU') + ' ₽';
}

function formatDate(isoDate) {
    const date = new Date(isoDate);
    return date.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
}

function getStatusInfo(status) {
    const statuses = {
        'pending':    { text: 'Ожидает', class: 'order-status--pending' },
        'processing': { text: 'В обработке', class: 'order-status--processing' },
        'shipped':    { text: 'Отправлен', class: 'order-status--shipped' },
        'completed':  { text: 'Доставлен', class: 'order-status--completed' },
        'cancelled':  { text: 'Отменен', class: 'order-status--cancelled' }
    };

    return statuses[status] || { text: 'Неизвестно', class: 'order-status--unknown' };
}

// SVG заглушка для изображений
const PLACEHOLDER_SVG = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22400%22%3E%3Crect fill=%22%230a0f1d%22 width=%22400%22 height=%22400%22/%3E%3Ctext fill=%22%2300f3ff%22 font-family=%22Arial%22 font-size=%2224%22 x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22%3ENo%20Image%3C/text%3E%3C/svg%3E';
const PLACEHOLDER_SVG_SMALL = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%22100%22%3E%3Crect fill=%22%230a0f1d%22 width=%22100%22 height=%22100%22/%3E%3Ctext fill=%22%2300f3ff%22 font-family=%22Arial%22 font-size=%2214%22 x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22%3ENo%20Image%3C/text%3E%3C/svg%3E';

// ✅ Функция для получения правильного URL картинки товара
function getProductImageUrl(imgUrl) {
    if (!imgUrl || imgUrl === 'null' || imgUrl === null || imgUrl === '') {
        return PLACEHOLDER_SVG;
    }

    // Если уже URL Supabase — возвращаем как есть
    if (imgUrl.includes('supabase.co')) {
        return imgUrl;
    }

    // Если локальный путь — конвертируем в URL Supabase
    // Было: /img/products-img/xboxseriesx.webp
    // Стало: https://.../storage/v1/object/public/products/xboxseriesx.webp
    if (imgUrl.startsWith('/img/products-img/')) {
        const fileName = imgUrl.replace('/img/products-img/', '');
        return `https://hehzsmgorxpkuozsrsjd.supabase.co/storage/v1/object/public/products/${fileName}`;
    }

    // Если просто имя файла
    if (imgUrl.startsWith('/')) {
        return `https://hehzsmgorxpkuozsrsjd.supabase.co/storage/v1/object/public/products/${imgUrl.substring(1)}`;
    }

    // Для любых других случаев
    return `https://hehzsmgorxpkuozsrsjd.supabase.co/storage/v1/object/public/products/${imgUrl}`;
}

// ✅ Функция для получения URL аватара с cache busting
function getAvatarUrl(avatarUrl) {
    if (!avatarUrl || avatarUrl.trim() === '' || avatarUrl.includes('img/')) {
        return PLACEHOLDER_SVG;
    }
    // Добавляем timestamp для обхода кэша
    const separator = avatarUrl.includes('?') ? '&' : '?';
    return `${avatarUrl}${separator}t=${Date.now()}`;
}

// ============================================
// API ЗАПРОСЫ
// ============================================
async function apiGet(endpoint) {
    const options = {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
    };
    const token = getToken();
    if (token) {
        options.headers['Authorization'] = `Bearer ${token}`;
    }
    const response = await fetch(`${API_URL}${endpoint}`, options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Ошибка запроса');
    return data;
}

async function apiPost(endpoint, body = {}) {
    const maxRetries = 2;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            console.log(`📡 Attempt ${attempt}/${maxRetries} to ${endpoint}`);
            console.log('📦 Request body:', JSON.stringify(body, null, 2).substring(0, 200) + '...');

            const options = {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            };

            const token = getToken();
            console.log('🔑 Token:', token ? token.substring(0, 20) + '...' : 'MISSING!');
            if (token) {
                options.headers['Authorization'] = `Bearer ${token}`;
            }

            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);

            const response = await fetch(`${API_URL}${endpoint}`, {
                ...options,
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            const responseText = await response.text();
            console.log(`📥 Response status: ${response.status}`);
            console.log('📥 Response body:', responseText);

            let data;
            try {
                data = JSON.parse(responseText);
            } catch {
                data = { error: 'Invalid JSON response', raw: responseText };
            }

            if (!response.ok) {
                console.error('❌ Server error:', data);
                throw new Error(data.error || data.message || `HTTP ${response.status}`);
            }

            console.log(`✅ Request successful on attempt ${attempt}`);
            return data;
        } catch (error) {
            console.error(`❌ Attempt ${attempt} failed:`, error.message);
            console.error('Full error:', error);

            if (error.name === 'AbortError') {
                console.error('⏰ Request timeout!');
            }

            if (attempt === maxRetries) {
                throw error;
            }

            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
}

async function apiPut(endpoint, body = {}) {
    console.log(`🔵 PUT request to ${endpoint}`);

    const options = {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    };

    const token = getToken();
    console.log('🔑 PUT Token:', token ? token.substring(0, 20) + '...' : 'MISSING!');

    if (token) {
        options.headers['Authorization'] = `Bearer ${token}`;
    } else {
        console.error('❌ No token for PUT request!');
    }

    const response = await fetch(`${API_URL}${endpoint}`, options);
    const data = await response.json();

    console.log(`📥 PUT Response status: ${response.status}`);
    console.log('📥 PUT Response:', data);

    if (!response.ok) {
        console.error('❌ PUT error:', response.status, data);
        throw new Error(data.error || 'Ошибка запроса');
    }

    return data;
}

async function apiDelete(endpoint) {
    const options = {
        method: 'DELETE',
        headers: {}
    };
    const token = getToken();
    if (token) {
        options.headers['Authorization'] = `Bearer ${token}`;
    }
    const response = await fetch(`${API_URL}${endpoint}`, options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Ошибка запроса');
    return data;
}

// ============================================
// ЗАГРУЗКА ДАННЫХ
// ============================================
async function loadProducts(filters = {}) {
    if (dataCache.products && isCacheValid() && Object.keys(filters).length === 0) {
        console.log('📦 Loading products from cache');
        return dataCache.products;
    }

    try {
        const params = new URLSearchParams();
        if (filters.category) params.append('category', filters.category);
        if (filters.brand) params.append('brand', filters.brand);
        if (filters.minPrice) params.append('minPrice', filters.minPrice);
        if (filters.maxPrice) params.append('maxPrice', filters.maxPrice);
        if (filters.search) params.append('search', filters.search);

        const queryString = params.toString();
        const products = await apiGet(`/products${queryString ? '?' + queryString : ''}`);

        if (Object.keys(filters).length === 0) {
            dataCache.products = products;
            dataCache.timestamp = Date.now();
        }

        return products;
    } catch (error) {
        console.error('❌ Load products error:', error);
        return [];
    }
}

async function loadCart() {
    if (!isAuthenticated()) return [];
    try {
        const data = await apiGet('/cart');
        return data.items || [];
    } catch (error) {
        console.error('❌ Load cart error:', error);
        return [];
    }
}

async function loadOrders() {
    try {
        return await apiGet('/orders');
    } catch (error) {
        console.error('❌ Load orders error:', error);
        return [];
    }
}

// ============================================
// АВТОРИЗАЦИЯ
// ============================================
let currentUser = null;
let isAddingToCart = false;

async function checkAuth() {
    console.log('🔐 Checking auth...');
    const token = getToken();
    console.log('Token exists:', !!token);

    if (!token) {
        currentUser = null;
        console.log('❌ No token, user logged out');
        updateUI();
        return;
    }

    const userData = localStorage.getItem('user');
    if (userData) {
        try {
            currentUser = JSON.parse(userData);
            console.log('✅ User restored from localStorage:', currentUser.email);
            updateUI();
        } catch (e) {
            console.error('Failed to parse user data:', e);
            localStorage.removeItem('user');
        }
    }

    try {
        const data = await apiGet('/auth/me');
        currentUser = data.user;
        localStorage.setItem('user', JSON.stringify(data.user));
        console.log('✅ Token valid, user:', currentUser.email);
    } catch (error) {
        console.error('❌ Token invalid:', error.message);
        removeToken();
        currentUser = null;
    }

    updateUI();
}

async function login(email, password) {
    try {
        const data = await apiPost('/auth/login', { email, password });
        if (data.token) {
            setToken(data.token);
            localStorage.setItem('user', JSON.stringify(data.user));
            currentUser = data.user;
            console.log('✅ Login successful:', currentUser.email);
            updateUI();
        }
        return { success: true, user: data.user };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

async function register(firstName, lastName, email, password) {
    try {
        const data = await apiPost('/auth/register', { firstName, lastName, email, password });
        if (data.token) {
            setToken(data.token);
            localStorage.setItem('user', JSON.stringify(data.user));
            currentUser = data.user;
            console.log('✅ Register successful:', currentUser.email);
            updateUI();
        }
        return { success: true, user: data.user };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

function logout() {
    console.log('🚪 Logging out...');
    removeToken();
    currentUser = null;
    updateUI();
    window.location.reload();
}

// ============================================
// КОРЗИНА (С БЛОКИРОВКОЙ КНОПКИ)
// ============================================
let cartItems = [];

async function addToCart(productId, quantity = 1) {
    console.log('🛒 addToCart called:', productId, quantity);

    if (isAddingToCart) {
        console.log('⏳ Already adding to cart, ignoring...');
        return false;
    }

    if (!isAuthenticated()) {
        alert('Пожалуйста, войдите в аккаунт');
        window.location.href = 'profile.html';
        return false;
    }

    const addToCartButton = document.querySelector(`.btn-add-to-cart[data-product-id="${productId}"]`);
    console.log('🔘 Found button:', !!addToCartButton);

    isAddingToCart = true;

    if (addToCartButton) {
        addToCartButton.dataset.originalText = addToCartButton.textContent;
        addToCartButton.textContent = 'Добавление...';
        addToCartButton.disabled = true;
        addToCartButton.style.opacity = '0.6';
        addToCartButton.style.cursor = 'not-allowed';
        console.log('🔒 Button blocked');
    }

    try {
        console.log('📡 Sending request to API...');
        const startTime = Date.now();
        const response = await apiPost('/cart', { productId, quantity });
        const totalTime = Date.now() - startTime;
        console.log(`✅ API responded in ${totalTime}ms`);
        console.log('Response:', response);

        await loadCart();
        updateCartCount();

        console.log('✅ Товар добавлен в корзину');
        showNotification('Товар добавлен в корзину!', 'success');

        return true;
    } catch (error) {
        console.error('❌ Add to cart error:', error);
        console.error('Error details:', error.message);
        showNotification('Ошибка: ' + error.message, 'error');
        return false;
    } finally {
        console.log('🔓 Finally block executed');
        isAddingToCart = false;

        if (addToCartButton) {
            const originalText = addToCartButton.dataset.originalText || 'В корзину';
            addToCartButton.textContent = originalText;
            addToCartButton.disabled = false;
            addToCartButton.style.opacity = '1';
            addToCartButton.style.cursor = 'pointer';
            delete addToCartButton.dataset.originalText;
            console.log('🔓 Button unlocked, text restored to:', originalText);
        }
    }
}

function showNotification(message, type = 'success') {
    const notification = document.createElement('div');
    notification.textContent = message;
    notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    padding: 15px 25px;
    background: ${type === 'success' ? '#10b981' : '#ef4444'};
    color: white;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    z-index: 10000;
    animation: slideIn 0.3s ease;
  `;

    document.body.appendChild(notification);

    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from { transform: translateX(400px); opacity: 0; }
    to { transform: translateX(0); opacity: 1; }
  }
  @keyframes slideOut {
    from { transform: translateX(0); opacity: 1; }
    to { transform: translateX(400px); opacity: 0; }
  }
`;
document.head.appendChild(style);

async function updateCartItem(productId, quantity) {
    try {
        await apiPut(`/cart/${productId}`, { quantity });
        await loadCart();
        return true;
    } catch (error) {
        console.error('Update cart error:', error);
        return false;
    }
}

async function removeFromCart(productId) {
    try {
        await apiDelete(`/cart/${productId}`);
        await loadCart();
        updateCartCount();
        return true;
    } catch (error) {
        console.error('Remove from cart error:', error);
        return false;
    }
}

async function clearCart() {
    try {
        await apiDelete('/cart');
        return true;
    } catch (error) {
        console.error('Clear cart error:', error);
        return false;
    }
}

function updateCartCount() {
    const count = cartItems.reduce((sum, item) => sum + item.quantity, 0);
    const badge = document.querySelector('.cart-count');
    if (badge) {
        badge.textContent = count;
        badge.style.display = count > 0 ? 'block' : 'none';
    }
}

// ============================================
// ОТРИСОВКА
// ============================================
function renderProducts(products) {
    const container = document.querySelector('.catalog-products');
    if (!container) return;

    container.innerHTML = '';

    if (!products || products.length === 0) {
        container.innerHTML = '<p>Товары не найдены</p>';
        return;
    }

    products.forEach(product => {
        const card = document.createElement('div');
        card.className = 'product-card';
        // ✅ Получаем правильный URL картинки
        const imgUrl = getProductImageUrl(product.img_url);
        
        card.innerHTML = `
            <div class="product-info">
                <img src="${getProductImageUrl(product.img_url)}"
                    alt="${product.name}"
                    loading="lazy"
                    onerror="this.onerror=null; this.src='${PLACEHOLDER_SVG}';"
                    onload="this.classList.add('loaded')">
                <h3 class="product-name">${product.name}</h3>
                <p class="product-price">${formatPriceForCatalog(product.price)}</p>
            </div>
            <button class="btn-add-to-cart" data-product-id="${product.id_product}">В корзину</button>
        `;

        card.addEventListener('click', function (e) {
            if (!e.target.classList.contains('btn-add-to-cart')) {
                window.location.href = `product.html?id=${product.id_product}`;
            }
        });

        container.appendChild(card);
    });
}
function renderCart() {
    const container = document.querySelector('.cart-items');
    if (!container) return;

    if (!cartItems || cartItems.length === 0) {
        container.innerHTML = '<p>Корзина пуста</p>';
        updateCartTotal(0);
        return;
    }

    const total = cartItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    container.innerHTML = cartItems.map(item => {
        // ✅ Получаем правильный URL картинки
        const imgUrl = getProductImageUrl(item.img_url);
        
        return `
            <div class="cart-item">
                <img src="${imgUrl}" 
                     alt="${item.name}" 
                     onerror="this.onerror=null; this.src='${PLACEHOLDER_SVG_SMALL}'">
                <div class="cart-item-info">
                    <h4>${item.name}</h4>
                    <p>${formatPrice(item.price)}</p>
                </div>
                <div class="cart-item-qty">
                    <button onclick="updateQuantity(${item.id_product}, ${item.quantity - 1})">-</button>
                    <span>${item.quantity}</span>
                    <button onclick="updateQuantity(${item.id_product}, ${item.quantity + 1})">+</button>
                </div>
                <div class="cart-item-total">${formatPrice(item.price * item.quantity)}</div>
                <button class="cart-item-remove" onclick="removeFromCartHandler(${item.id_product})">✕</button>
            </div>
        `;
    }).join('');

    updateCartTotal(total);
}

function updateCartTotal(total) {
    const el = document.querySelector('.cart-total');
    if (el) el.textContent = `Итого: ${formatPrice(total)}`;
}

function renderOrders(orders) {
    const container = document.getElementById('orders-container');
    if (!container) {
        console.warn('⚠️ orders-container not found');
        return;
    }

    console.log('📋 Rendering orders:', orders);
    container.innerHTML = '<h2>История заказов</h2>';

    if (!orders || orders.length === 0) {
        container.innerHTML += '<p>У вас пока нет заказов</p>';
        console.log('✅ No orders to render');
        return;
    }

    orders.forEach(order => {
        console.log('📦 Rendering order:', order);
        const { text: statusText, class: statusClass } = getStatusInfo(order.status);

        const orderDate = order.created_at ? new Date(order.created_at).toLocaleDateString('ru-RU', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        }) : 'Дата не указана';

        const el = document.createElement('div');
        el.className = 'order-item';
        el.dataset.orderId = order.id_order;
        // ✅ Сохраняем полные данные заказа для быстрого доступа
        el.dataset.orderData = JSON.stringify(order);

        el.innerHTML = `
            <div class="order-header">
                <span class="order-id">#${order.id_order}</span>
                <span class="order-date">${orderDate}</span>
            </div>
            <div class="order-details">
                <div class="order-row">
                    <span class="order-label">Сумма:</span>
                    <span class="order-value">${formatPrice(order.total_amount)}</span>
                </div>
                <div class="order-row">
                    <span class="order-label">Статус:</span>
                    <span class="order-status ${statusClass}">${statusText}</span>
                </div>
                <div class="order-row">
                    <span class="order-label">Адрес:</span>
                    <span class="order-value">${order.shipping_address || 'Не указан'}</span>
                </div>
            </div>
            <button class="order-details-btn" data-order-id="${order.id_order}">Подробнее</button>
        `;

        container.appendChild(el);
    });

    console.log('✅ Orders rendered:', orders.length);
}

// ✅ Показ деталей заказа
function showOrderDetails(orderId) {
    const orderElement = document.querySelector(`.order-item[data-order-id="${orderId}"]`);
    if (!orderElement) {
        console.error('Order not found:', orderId);
        return;
    }

    try {
        const orderData = JSON.parse(orderElement.dataset.orderData);
        console.log('📦 Showing order details:', orderData);

        document.getElementById('orderDetailsId').textContent = orderId;

        const items = orderData.items || [];
        let itemsHtml = '';

        if (items.length > 0) {
            itemsHtml = '<h4 style="color: #00f3ff; margin: 16px 0 12px;">Товары в заказе:</h4>';

            items.forEach(item => {
                const imgUrl = getProductImageUrl(item.img_url);

                itemsHtml += `
            <div class="order-item-detail">
                <img src="${imgUrl}" 
                     alt="${item.name || item.product_name}" 
                     onerror="this.onerror=null; this.src='${PLACEHOLDER_SVG_SMALL}'"
                     style="width: 80px; height: 80px; object-fit: cover; border-radius: 8px;">
                <div class="order-item-detail-info">
                    <div class="order-item-detail-name">${item.name || item.product_name}</div>
                    <div class="order-item-detail-price">${formatPrice(item.price || item.price_at_purchase)}</div>
                    <div class="order-item-detail-qty">Количество: ${item.qty || item.quantity} шт.</div>
                    <div class="order-item-detail-qty">Итого: ${formatPrice(item.subtotal)}</div>
                </div>
            </div>
        `;
            });


            itemsHtml += `
                <div class="order-summary">
                    <div class="order-summary-row">
                        <span>Сумма заказа:</span>
                        <span>${formatPrice(orderData.total_amount)}</span>
                    </div>
                    <div class="order-summary-row">
                        <span>Адрес доставки:</span>
                        <span>${orderData.shipping_address || 'Не указан'}</span>
                    </div>
                    <div class="order-summary-row">
                        <span>Статус:</span>
                        <span>${getStatusInfo(orderData.status).text}</span>
                    </div>
                    <div class="order-summary-row order-summary-total">
                        <span>Итого:</span>
                        <span>${formatPrice(orderData.total_amount)}</span>
                    </div>
                </div>
            `;
        } else {
            itemsHtml = '<p style="color: #a0aec0; text-align: center; padding: 40px;">Информация о товарах недоступна</p>';
        }

        document.getElementById('orderDetailsContent').innerHTML = itemsHtml;
        document.getElementById('orderDetailsModal').style.display = 'block';

    } catch (error) {
        console.error('❌ Error showing order details:', error);
        alert('Ошибка при загрузке деталей заказа');
    }
}

function renderLoginForm() {
    const html = `
    <div class="auth-form">
      <h2>Вход</h2>
      <form id="loginForm">
        <div class="form-group">
          <label>Email</label>
          <input type="email" id="loginEmail" required>
        </div>
        <div class="form-group">
          <label>Пароль</label>
          <input type="password" id="loginPassword" required>
        </div>
        <button type="submit" class="btn-primary">Войти</button>
        <p class="auth-switch">Нет аккаунта? <a href="#" id="showRegisterLink">Зарегистрироваться</a></p>
        <p id="loginError" style="color:#ff4444;margin-top:10px;display:none;"></p>
      </form>
    </div>`;

    const authContainer = document.getElementById('authOrProfile');
    if (authContainer) {
        authContainer.innerHTML = html;
        const ordersContainer = document.getElementById('orders-container');
        if (ordersContainer) ordersContainer.style.display = 'none';
    }
}

function renderRegisterForm() {
    const html = `
    <div class="auth-form">
      <h2>Регистрация</h2>
      <form id="registerForm">
        <div class="form-group"><label>Имя</label><input type="text" id="regFirstName" required></div>
        <div class="form-group"><label>Фамилия</label><input type="text" id="regLastName" required></div>
        <div class="form-group"><label>Email</label><input type="email" id="regEmail" required></div>
        <div class="form-group"><label>Пароль (мин. 6 символов)</label><input type="password" id="regPassword" required minlength="6"></div>
        <button type="submit" class="btn-primary">Зарегистрироваться</button>
        <p class="auth-switch">Уже есть аккаунт? <a href="#" id="showLoginLink">Войти</a></p>
        <p id="registerError" style="color:#ff4444;margin-top:10px;display:none;"></p>
      </form>
    </div>`;

    const authContainer = document.getElementById('authOrProfile');
    if (authContainer) {
        authContainer.innerHTML = html;
        const ordersContainer = document.getElementById('orders-container');
        if (ordersContainer) ordersContainer.style.display = 'none';
    }
}

function renderProfile(user) {
    // ✅ Добавляем cache busting только при отображении
    const avatarSrc = user.avatar && user.avatar.trim() !== '' && !user.avatar.includes('img/')
        ? user.avatar + '?t=' + Date.now()
        : PLACEHOLDER_SVG;

    const html = `
        <div class="profile-info">
            <h2>Профиль</h2>
            <img src="${avatarSrc}"
                alt="Аватар"
                class="profile-avatar"
                onerror="this.src='${PLACEHOLDER_SVG}'">
            <div class="profile-details">
                <h3>${user.firstName} ${user.lastName}</h3>
                <p>${user.email}</p>
            </div>
            <hr>
            <div class="profile-actions">
                <button id="editProfileBtn">Редактировать профиль</button>
                <button id="logoutBtn">Выход</button>
            </div>
        </div>`;

    const authContainer = document.getElementById('authOrProfile');
    if (authContainer) {
        authContainer.innerHTML = html;
        const ordersContainer = document.getElementById('orders-container');
        if (ordersContainer) ordersContainer.style.display = 'block';
    }

    const editBtn = document.getElementById('editProfileBtn');
    if (editBtn) {
        editBtn.addEventListener('click', function () {
            const modal = document.getElementById('editProfileModal');
            if (!modal) return;

            document.getElementById('firstName').value = user.firstName || '';
            document.getElementById('lastName').value = user.lastName || '';
            document.getElementById('email').value = user.email || '';

            // ✅ Используем чистый URL без timestamp для превью
            const avatarPreview = document.getElementById('avatarPreview');
            if (user.avatar && user.avatar.trim() !== '') {
                avatarPreview.src = user.avatar;
            } else {
                avatarPreview.src = PLACEHOLDER_SVG;
            }

            modal.style.display = 'block';
        });
    }
}

function updateUI() {
    const authElements = document.querySelectorAll('.auth-element');
    const userElements = document.querySelectorAll('.user-element');

    if (currentUser) {
        authElements.forEach(el => el.style.display = 'none');
        userElements.forEach(el => el.style.display = 'block');
        document.querySelectorAll('.user-name').forEach(el => {
            el.textContent = `${currentUser.firstName} ${currentUser.lastName}`;
        });
    } else {
        authElements.forEach(el => el.style.display = 'block');
        userElements.forEach(el => el.style.display = 'none');
    }
}

// ============================================
// ФИЛЬТРЫ
// ============================================
function updateFiltersCount() {
    const selectedBrands = document.querySelectorAll('.catalog-filter input[name="brand"]:checked').length;
    const selectedCategories = document.querySelectorAll('.catalog-filter input[name="category"]:checked').length;
    const minPrice = document.getElementById('minPrice')?.value;
    const maxPrice = document.getElementById('maxPrice')?.value;

    let count = selectedBrands + selectedCategories;
    if (minPrice) count++;
    if (maxPrice) count++;

    const badge = document.querySelector('#activeFiltersCount .count-badge');
    const container = document.getElementById('activeFiltersCount');

    if (badge) badge.textContent = count;
    if (container) {
        container.classList.toggle('hidden', count === 0);
    }
}

async function resetFilters() {
    console.log('🔄 Resetting filters...');

    document.querySelectorAll('.catalog-filter input[type="checkbox"]').forEach(cb => {
        cb.checked = false;
    });

    const minPriceInput = document.getElementById('minPrice');
    const maxPriceInput = document.getElementById('maxPrice');
    if (minPriceInput) minPriceInput.value = '';
    if (maxPriceInput) maxPriceInput.value = '';

    updateFiltersCount();

    const products = await loadProducts();
    renderProducts(products);

    console.log('✅ Filters reset');
}

async function applyFilters() {
    console.log('🔍 Applying filters...');
    const applyBtn = document.getElementById('applyFiltersBtn');

    if (applyBtn) {
        applyBtn.classList.add('loading');
        applyBtn.disabled = true;
        applyBtn.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"></circle>
        <path d="M12 6v6l4 2"></path>
      </svg>
      Загрузка...
    `;
    }

    try {
        const minPriceInput = document.getElementById('minPrice');
        const maxPriceInput = document.getElementById('maxPrice');
        const minPrice = parseInt(minPriceInput?.value) || 0;
        const maxPrice = parseInt(maxPriceInput?.value) || 1000000;

        const selectedBrands = Array.from(document.querySelectorAll('.catalog-filter input[name="brand"]:checked'))
            .map(cb => cb.value);
        const selectedCategories = Array.from(document.querySelectorAll('.catalog-filter input[name="category"]:checked'))
            .map(cb => cb.value);

        console.log('Filters:', { minPrice, maxPrice, selectedBrands, selectedCategories });

        const params = new URLSearchParams();
        selectedCategories.forEach(cat => params.append('category', cat));
        selectedBrands.forEach(brand => params.append('brand', brand));

        if (minPrice > 0) params.append('minPrice', minPrice);
        if (maxPrice < 1000000) params.append('maxPrice', maxPrice);

        const queryString = params.toString();
        console.log('📡 API Query:', `/products?${queryString || '(no filters)'}`);

        const products = await apiGet(`/products${queryString ? '?' + queryString : ''}`);
        console.log('✅ Products found:', products.length);
        renderProducts(products);

    } catch (error) {
        console.error('❌ Filter error:', error);
        showNotification('Ошибка фильтрации: ' + error.message, 'error');
    } finally {
        if (applyBtn) {
            applyBtn.classList.remove('loading');
            applyBtn.disabled = false;
            applyBtn.innerHTML = `
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
        </svg>
        Применить фильтры
      `;
        }
    }
}

function setupFilters() {
    console.log('🎛️ Setting up filters (button mode)...');

    const filterInputs = document.querySelectorAll('.catalog-filter input[name="brand"], .catalog-filter input[name="category"], .catalog-filter input[type="number"]');

    filterInputs.forEach(input => {
        const newInput = input.cloneNode(true);
        input.parentNode?.replaceChild(newInput, input);
    });

    const newInputs = document.querySelectorAll('.catalog-filter input[name="brand"], .catalog-filter input[name="category"], .catalog-filter input[type="number"]');
    newInputs.forEach(input => {
        input.addEventListener('change', updateFiltersCount);
        input.addEventListener('input', updateFiltersCount);
    });

    const applyBtn = document.getElementById('applyFiltersBtn');
    if (applyBtn) {
        applyBtn.addEventListener('click', applyFilters);
    }

    const resetBtn = document.getElementById('resetFiltersBtn');
    if (resetBtn) {
        resetBtn.addEventListener('click', resetFilters);
    }

    const priceInputs = document.querySelectorAll('.catalog-filter input[type="number"]');
    priceInputs.forEach(input => {
        input.addEventListener('keypress', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                applyFilters();
            }
        });
    });

    updateFiltersCount();
    console.log('✅ Filters setup complete (button mode)');
}

// ============================================
// ПРОФИЛЬ — ОБНОВЛЕНИЕ ДАННЫХ
// ============================================
async function updateProfile(firstName, lastName, email) {
    try {
        const response = await apiPut('/auth/profile', { firstName, lastName, email });

        if (response.user) {
            currentUser = response.user;
            localStorage.setItem('user', JSON.stringify(response.user));
            updateUI();
        }

        return { success: true, message: response.message };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// ✅ ЗАГРУЗКА АВАТАРКИ С CACHE BUSTING
// Загрузка аватарки
async function uploadAvatar(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = async function (e) {
            try {
                const base64 = e.target.result;

                // Проверка размера (5MB)
                if (base64.length > 5 * 1024 * 1024 * 1.37) {
                    throw new Error('Файл слишком большой (макс. 5MB)');
                }

                const response = await apiPost('/auth/avatar', { avatarData: base64 });

                // ✅ Обновляем аватарку в UI — НЕ добавляем timestamp в localStorage
                if (response.avatarUrl) {
                    // Сохраняем чистый URL без timestamp
                    currentUser.avatar = response.avatarUrl;
                    localStorage.setItem('user', JSON.stringify(currentUser));

                    // Обновляем превью с timestamp (для обхода кэша)
                    const avatarPreview = document.getElementById('avatarPreview');
                    if (avatarPreview) {
                        avatarPreview.src = response.avatarUrl + '?t=' + Date.now();
                    }

                    // Обновляем аватарку в хедере
                    const headerAvatar = document.querySelector('.header-avatar');
                    if (headerAvatar) {
                        headerAvatar.src = response.avatarUrl + '?t=' + Date.now();
                    }
                }

                resolve({ success: true, message: response.message });
            } catch (error) {
                reject(error);
            }
        };

        reader.onerror = () => reject(new Error('Ошибка чтения файла'));
        reader.readAsDataURL(file);
    });
}

async function changePassword(currentPassword, newPassword, confirmPassword) {
    if (newPassword !== confirmPassword) {
        return { success: false, error: 'Пароли не совпадают' };
    }

    if (newPassword.length < 6) {
        return { success: false, error: 'Пароль должен быть минимум 6 символов' };
    }

    try {
        const response = await apiPut('/auth/password', {
            currentPassword,
            newPassword
        });

        return { success: true, message: response.message };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

function showProfileMessage(message, type = 'success') {
    const el = document.getElementById('profileMessage');
    if (el) {
        el.textContent = message;
        el.className = `profile-message ${type}`;

        setTimeout(() => {
            el.style.display = 'none';
        }, 4000);
    }
}

// ============================================
// ЗАГРУЗКА КАТАЛОГА
// ============================================
let catalogLoaded = false;

async function loadCatalogWithRetry(maxRetries = 3) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        console.log(`🔄 Загрузка каталога (попытка ${attempt}/${maxRetries})`);

        try {
            const catalogContainer = document.querySelector('.catalog-products');
            if (!catalogContainer) {
                console.log('⏳ Контейнер каталога ещё не готов');
                await new Promise(resolve => setTimeout(resolve, 300));
                continue;
            }

            if (attempt === 1) {
                catalogContainer.innerHTML = '<div class="loading">Загрузка товаров...</div>';
            }

            const products = await loadProducts();

            if (!products || products.length === 0) {
                console.warn('⚠️ Товары не загружены, пробуем ещё раз...');
                await new Promise(resolve => setTimeout(resolve, 500));
                continue;
            }

            renderProducts(products);
            setupFilters();
            catalogLoaded = true;

            console.log('✅ Каталог успешно загружен');
            return true;

        } catch (error) {
            console.error(`❌ Ошибка загрузки (попытка ${attempt}):`, error);

            if (attempt === maxRetries) {
                const container = document.querySelector('.catalog-products');
                if (container) {
                    container.innerHTML = `
            <div class="error-message">
              <p>❌ Не удалось загрузить товары</p>
              <button id="retryCatalogBtn" class="btn-primary">Попробовать ещё раз</button>
            </div>`;
                    document.getElementById('retryCatalogBtn')?.addEventListener('click', () => {
                        catalogLoaded = false;
                        loadCatalogWithRetry();
                    });
                }
            }

            await new Promise(resolve => setTimeout(resolve, 500 * attempt));
        }
    }

    return false;
}

// ============================================
// ОБРАБОТЧИКИ СОБЫТИЙ
// ============================================
function setupEventDelegation() {
    document.addEventListener('click', function (e) {
        if (e.target.id === 'showRegisterLink') {
            e.preventDefault();
            renderRegisterForm();
        }

        if (e.target.id === 'showLoginLink') {
            e.preventDefault();
            renderLoginForm();
        }

        if (e.target.id === 'logoutBtn') {
            e.preventDefault();
            if (confirm('Выйти из аккаунта?')) {
                logout();
            }
        }

        if (e.target.classList.contains('btn-add-to-cart')) {
            e.preventDefault();

            if (e.target.disabled || isAddingToCart) {
                console.log('⏳ Button is disabled, ignoring click');
                return;
            }

            const productId = Number(e.target.dataset.productId);
            if (productId) {
                addToCart(productId);
            }
        }

        if (e.target.classList.contains('order-details-btn')) {
            const orderId = Number(e.target.dataset.orderId);
            console.log('🔍 Order details button clicked:', orderId);
            showOrderDetails(orderId);
        }

        if (e.target.id === 'editProfileBtn') {
            const user = getCurrentUser();
            if (!user) return;

            const modal = document.getElementById('editProfileModal');
            if (!modal) return;

            document.getElementById('firstName').value = user.firstName || '';
            document.getElementById('lastName').value = user.lastName || '';
            document.getElementById('email').value = user.email || '';

            const avatarPreview = document.getElementById('avatarPreview');
            if (user.avatar && user.avatar.trim() !== '') {
                avatarPreview.src = getAvatarUrl(user.avatar);
            } else {
                avatarPreview.src = 'img/default.webp';
            }

            modal.style.display = 'block';
        }
    });
}

function setupFormHandlers() {
    document.addEventListener('submit', function (e) {
        // Форма входа
        if (e.target.id === 'loginForm') {
            e.preventDefault();
            const email = document.getElementById('loginEmail')?.value.trim();
            const password = document.getElementById('loginPassword')?.value;

            if (!email || !password) {
                const err = document.getElementById('loginError');
                if (err) { err.textContent = 'Заполните все поля'; err.style.display = 'block'; }
                return;
            }

            login(email, password).then(result => {
                if (result.success) {
                    window.location.href = '/profile.html';
                } else {
                    const err = document.getElementById('loginError');
                    if (err) { err.textContent = result.error; err.style.display = 'block'; }
                }
            });
        }

        // Форма регистрации
        if (e.target.id === 'registerForm') {
            e.preventDefault();
            const firstName = document.getElementById('regFirstName')?.value.trim();
            const lastName = document.getElementById('regLastName')?.value.trim();
            const email = document.getElementById('regEmail')?.value.trim();
            const password = document.getElementById('regPassword')?.value;

            if (!firstName || !lastName || !email || !password) {
                const err = document.getElementById('registerError');
                if (err) { err.textContent = 'Заполните все поля'; err.style.display = 'block'; }
                return;
            }

            register(firstName, lastName, email, password).then(result => {
                if (result.success) {
                    window.location.href = '/profile.html';
                } else {
                    const err = document.getElementById('registerError');
                    if (err) { err.textContent = result.error; err.style.display = 'block'; }
                }
            });
        }

        // ✅ Форма обновления профиля (ОДИН обработчик)
        // Форма обновления профиля
        if (e.target.id === 'profileForm') {
            e.preventDefault();
            const firstName = document.getElementById('firstName')?.value.trim();
            const lastName = document.getElementById('lastName')?.value.trim();
            const email = document.getElementById('email')?.value.trim();
            const password = document.getElementById('password')?.value;

            if (!firstName || !lastName || !email) {
                showProfileMessage('Заполните все обязательные поля', 'error');
                return;
            }

            // 1. Сначала обновляем профиль (имя, фамилия, email)
            apiPut('/auth/profile', { firstName, lastName, email })
                .then(result => {
                    // Обновляем данные в localStorage
                    currentUser = {
                        ...currentUser,
                        firstName: result.user.firstName,
                        lastName: result.user.lastName,
                        email: result.user.email,
                        avatar: result.user.avatar
                    };
                    localStorage.setItem('user', JSON.stringify(currentUser));

                    // Показываем успешное сообщение
                    showProfileMessage(result.message || 'Профиль обновлён', 'success');

                    // Обновляем отображение имени в хедере
                    document.querySelectorAll('.user-name').forEach(el => {
                        el.textContent = `${firstName} ${lastName}`;
                    });

                    // 2. Если указан пароль — меняем его отдельно
                    if (password && password.length >= 6) {
                        const currentPassword = prompt('Для смены пароля введите текущий пароль:');
                        if (currentPassword) {
                            apiPut('/auth/password', {
                                currentPassword,
                                newPassword: password
                            })
                                .then(() => {
                                    showProfileMessage('Пароль также изменён!', 'success');
                                })
                                .catch(err => {
                                    showProfileMessage('Пароль не изменён: ' + err.message, 'error');
                                });
                        }
                    }

                    // ✅ ЗАКРЫВАЕМ МОДАЛЬНОЕ ОКНО БЕЗ ПЕРЕЗАГРУЗКИ
                    setTimeout(() => {
                        document.getElementById('editProfileModal').style.display = 'none';
                        // НЕ делаем window.location.reload() — это выкидывает из аккаунта
                        // Вместо этого просто обновляем отображение
                        if (currentUser) {
                            renderProfile(currentUser);
                        }
                    }, 1500);
                })
                .catch(error => {
                    showProfileMessage('Ошибка: ' + error.message, 'error');
                });
        }

        // ✅ Форма смены пароля (ОДИН обработчик)
        if (e.target.id === 'passwordForm') {
            e.preventDefault();
            const currentPassword = document.getElementById('currentPassword')?.value;
            const newPassword = document.getElementById('newPassword')?.value;
            const confirmPassword = document.getElementById('confirmPassword')?.value;

            if (newPassword !== confirmPassword) {
                showProfileMessage('Пароли не совпадают', 'error');
                return;
            }

            if (newPassword.length < 6) {
                showProfileMessage('Пароль должен быть минимум 6 символов', 'error');
                return;
            }

            apiPut('/auth/password', { currentPassword, newPassword })
                .then(result => {
                    showProfileMessage(result.message || 'Пароль изменён', 'success');
                    e.target.reset();
                    setTimeout(() => {
                        document.getElementById('editProfileModal').style.display = 'none';
                    }, 1000);
                })
                .catch(error => {
                    showProfileMessage('Ошибка: ' + error.message, 'error');
                });
        }
    });

    // ✅ Обработчик загрузки аватарки (ИСПРАВЛЕННЫЙ)
    const avatarInput = document.getElementById('avatarInput');
    if (avatarInput) {
        avatarInput.addEventListener('change', async function (e) {
            const file = e.target.files?.[0];
            if (!file) return;

            // Проверка типа файла
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                showProfileMessage('Только JPG, PNG или WebP', 'error');
                return;
            }

            // Показываем превью сразу (локально)
            const reader = new FileReader();
            reader.onload = function (e) {
                const preview = document.getElementById('avatarPreview');
                if (preview) {
                    preview.src = e.target.result + '?t=' + Date.now(); // ← Cache busting
                }
            };
            reader.readAsDataURL(file);

            // Загружаем на сервер
            try {
                const result = await uploadAvatar(file);
                if (result.success) {
                    showProfileMessage(result.message, 'success');
                } else {
                    showProfileMessage(result.error, 'error');
                }
            } catch (error) {
                showProfileMessage('Ошибка загрузки: ' + error.message, 'error');
            }

            // ✅ Сбрасываем input ЧЕРЕЗ ТАЙМАУТ (чтобы можно было выбрать тот же файл)
            setTimeout(() => {
                e.target.value = '';
            }, 100);
        });
    }
}

function setupModals() {
    document.querySelectorAll('.modal-close').forEach(el => {
        el.addEventListener('click', () => {
            el.closest('.modal').style.display = 'none';
        });
    });

    window.addEventListener('click', (e) => {
        if (e.target.classList.contains('modal')) {
            e.target.style.display = 'none';
        }
    });
    // Закрытие модального окна деталей заказа
    const orderModalClose = document.querySelector('#orderDetailsModal .modal-close');
    if (orderModalClose) {
        orderModalClose.addEventListener('click', () => {
            document.getElementById('orderDetailsModal').style.display = 'none';
        });
    }

    // Закрытие по клику вне окна
    window.addEventListener('click', (e) => {
        if (e.target.id === 'orderDetailsModal') {
            document.getElementById('orderDetailsModal').style.display = 'none';
        }
    });
}

// ============================================
// ГЛОБАЛЬНЫЕ ФУНКЦИИ ДЛЯ HTML
// ============================================
window.updateQuantity = async function (productId, quantity) {
    if (quantity < 1) return;
    await updateCartItem(productId, quantity);
    renderCart();
};

window.removeFromCartHandler = async function (productId) {
    if (confirm('Удалить товар из корзины?')) {
        await removeFromCart(productId);
        renderCart();
    }
};

window.handleAddToCart = async function (productId) {
    await addToCart(productId, 1);
};

// ============================================
// ИНИЦИАЛИЗАЦИЯ
// ============================================
document.addEventListener('DOMContentLoaded', async function () {
    console.log('🚀 App initialized');
    console.log('📄 Page:', window.location.pathname);
    console.log('🔑 Token:', getToken() ? 'exists' : 'not found');
    console.log('👤 User:', localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user')).email : 'not logged in');

    const burgerIcon = document.querySelector('.burger-icon');
    const nav = document.querySelector('nav');
    if (burgerIcon && nav) {
        burgerIcon.addEventListener('click', function () {
            this.classList.toggle('active-burger');
            nav.classList.toggle('mobile-menu');
        });
    }

    await checkAuth();

    if (isAuthenticated()) {
        cartItems = await loadCart();
        updateCartCount();
    }

    const path = window.location.pathname;

    if (path === '/' || path === '/index.html' || path.includes('catalog')) {
        const container = document.querySelector('.catalog-products');
        if (container && !catalogLoaded) {
            await loadCatalogWithRetry();
        }
    }

    if (path.includes('basket.html') || path.includes('cart')) {
        if (document.querySelector('.cart-items')) {
            cartItems = await loadCart();
            renderCart();
        }
    }

    if (path.includes('profile.html')) {
        const user = getCurrentUser();
        if (user) {
            renderProfile(user);
            loadOrders()
                .then(orders => {
                    console.log('✅ Orders loaded:', orders.length);
                    renderOrders(orders);
                })
                .catch(error => {
                    console.error('❌ Failed to load orders:', error);
                    const container = document.getElementById('orders-container');
                    if (container) {
                        container.innerHTML = '<p>Ошибка загрузки заказов</p>';
                    }
                });
        } else {
            renderLoginForm();
        }
    }

    setupEventDelegation();
    setupFormHandlers();
    setupModals();

    console.log('✅ App ready');
});