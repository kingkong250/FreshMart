import { useCallback, useEffect, useState } from "react";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const TOKEN_STORAGE_KEY = "freshmart_auth_token";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "inventory", label: "Inventory" },
  { id: "products", label: "Products" },
  { id: "sales", label: "Sales" },
  { id: "customers", label: "Customers" },
  { id: "suppliers", label: "Suppliers" },
  { id: "reports", label: "Reports" },
];

const BRANCHES = ["Kigali Main", "Nyarugenge", "Kimironko"];

function getInitialTab() {
  const hash = window.location.hash.replace("#", "").toLowerCase();
  return NAV_ITEMS.some((item) => item.id === hash) ? hash : "dashboard";
}

async function apiRequest(path, options = {}, token = null) {
  const headers = { ...(options.headers || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    throw err;
  }
  return data;
}

async function fetchAllData(token) {
  const [products, sales, customers, suppliers, supplierOrders, reportSummary] =
    await Promise.all([
      apiRequest("/api/products", {}, token),
      apiRequest("/api/sales", {}, token),
      apiRequest("/api/customers", {}, token),
      apiRequest("/api/suppliers", {}, token),
      apiRequest("/api/supplier-orders", {}, token),
      apiRequest("/api/reports/summary", {}, token),
    ]);

  return {
    products,
    sales,
    customers,
    suppliers,
    supplierOrders,
    reportSummary,
  };
}

function getStockBadge(quantity) {
  if (quantity <= 0) return { label: "Out of Stock", cls: "badge badge-danger" };
  if (quantity <= 15) return { label: "Low Stock", cls: "badge badge-warn" };
  return { label: "In Stock", cls: "badge badge-ok" };
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY) || "");
  const [user, setUser] = useState(null);
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [loginSubmitting, setLoginSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState(getInitialTab);
  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierOrders, setSupplierOrders] = useState([]);
  const [reportSummary, setReportSummary] = useState({
    totals: { total_transactions: 0, total_revenue: 0, total_units_sold: 0 },
    byBranch: [],
    lowStock: [],
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");

  const [productForm, setProductForm] = useState({
    name: "",
    price: "",
    quantity: "",
  });
  const [editingProduct, setEditingProduct] = useState(null);

  const [saleForm, setSaleForm] = useState({
    productId: "",
    quantity: "1",
    branch: "Kigali Main",
    customerId: "",
  });

  const [customerForm, setCustomerForm] = useState({
    name: "",
    phone: "",
  });

  const [supplierForm, setSupplierForm] = useState({
    name: "",
    contact: "",
    category: "Grains & Staples",
  });

  const [orderForm, setOrderForm] = useState({
    supplierId: "",
    productId: "",
    quantity: "10",
  });

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken("");
    setUser(null);
    setProducts([]);
    setSales([]);
    setCustomers([]);
    setSuppliers([]);
    setSupplierOrders([]);
    setFeedback(null);
    setError("");
  }, []);

  const applyDashboardData = useCallback((data) => {
    setProducts(data.products);
    setSales(data.sales);
    setCustomers(data.customers);
    setSuppliers(data.suppliers);
    setSupplierOrders(data.supplierOrders);
    setReportSummary(data.reportSummary);
  }, []);

  const refreshData = useCallback(async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError("");
      const data = await fetchAllData(token);
      applyDashboardData(data);
    } catch (err) {
      if (err.status === 401) {
        clearSession();
        setLoginError("Your session expired. Please sign in again.");
        return;
      }
      setError("Cannot load FreshMart data. Check that the API and database are running.");
    } finally {
      setLoading(false);
    }
  }, [token, applyDashboardData, clearSession]);

  useEffect(() => {
    const handleHashChange = () => setActiveTab(getInitialTab());
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  useEffect(() => {
    if (!token) return;

    let active = true;

    const loadSessionAndData = async () => {
      try {
        setLoading(true);
        const me = await apiRequest("/api/auth/me", {}, token);
        if (!active) return;
        setUser(me.user);
        const data = await fetchAllData(token);
        if (!active) return;
        applyDashboardData(data);
        setError("");
      } catch (err) {
        if (!active) return;
        if (err.status === 401) {
          clearSession();
        } else {
          setError("Cannot load FreshMart data. Check that the API and database are running.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadSessionAndData();

    return () => {
      active = false;
    };
  }, [token, applyDashboardData, clearSession]);

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError("");
    setLoginSubmitting(true);

    try {
      const data = await apiRequest("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginForm),
      });
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setToken(data.token);
      setUser(data.user);
      setLoginForm({ username: "", password: "" });
    } catch (err) {
      setLoginError(err.message || "Invalid username or password");
    } finally {
      setLoginSubmitting(false);
    }
  }

  async function handleLogout() {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" }, token);
    } catch {
      // Clear local session regardless of network response
    } finally {
      clearSession();
    }
  }

  function navigateTo(tabId) {
    setActiveTab(tabId);
    setFeedback(null);
    window.location.hash = tabId;
  }

  function handleActionError(err) {
    if (err.status === 401) {
      clearSession();
      setLoginError("Your session expired. Please sign in again.");
      return;
    }
    setFeedback({ type: "error", text: err.message });
  }

  async function handleAddProduct(e) {
    e.preventDefault();
    setFeedback(null);

    try {
      await apiRequest(
        "/api/products",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: productForm.name,
            price: Number(productForm.price),
            quantity: Number(productForm.quantity),
          }),
        },
        token
      );
      setProductForm({ name: "", price: "", quantity: "" });
      await refreshData();
      setFeedback({ type: "success", text: "Product added successfully!" });
    } catch (err) {
      handleActionError(err);
    }
  }

  async function handleSaveProductEdit(e) {
    e.preventDefault();
    if (!editingProduct) return;
    setFeedback(null);

    try {
      await apiRequest(
        `/api/products/${editingProduct.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editingProduct.name,
            price: Number(editingProduct.price),
            quantity: Number(editingProduct.quantity),
          }),
        },
        token
      );
      setEditingProduct(null);
      await refreshData();
      setFeedback({ type: "success", text: "Product updated successfully!" });
    } catch (err) {
      handleActionError(err);
    }
  }

  async function handleQuickRestock(product, delta) {
    setFeedback(null);
    try {
      await apiRequest(
        `/api/products/${product.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: product.name,
            price: Number(product.price),
            quantity: Math.max(0, Number(product.quantity) + delta),
          }),
        },
        token
      );
      await refreshData();
      setFeedback({ type: "success", text: `Restocked ${product.name} (+${delta}).` });
    } catch (err) {
      handleActionError(err);
    }
  }

  async function handleDeleteProduct(product) {
    setFeedback(null);
    try {
      await apiRequest(`/api/products/${product.id}`, { method: "DELETE" }, token);
      await refreshData();
      setFeedback({ type: "success", text: `Removed "${product.name}".` });
    } catch (err) {
      handleActionError(err);
    }
  }

  async function handleRecordSale(e) {
    e.preventDefault();
    setFeedback(null);

    try {
      const created = await apiRequest(
        "/api/sales",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId: Number(saleForm.productId),
            quantity: Number(saleForm.quantity),
            branch: saleForm.branch,
            customerId: saleForm.customerId ? Number(saleForm.customerId) : null,
          }),
        },
        token
      );
      setSaleForm({ ...saleForm, quantity: "1" });
      await refreshData();
      setFeedback({
        type: "success",
        text: `Sale #${created.id} recorded (${Number(created.total_amount).toLocaleString()} RWF).`,
      });
    } catch (err) {
      handleActionError(err);
    }
  }

  async function handleAddCustomer(e) {
    e.preventDefault();
    setFeedback(null);

    try {
      await apiRequest(
        "/api/customers",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(customerForm),
        },
        token
      );
      setCustomerForm({ name: "", phone: "" });
      await refreshData();
      setFeedback({ type: "success", text: "Customer registered for loyalty rewards!" });
    } catch (err) {
      handleActionError(err);
    }
  }

  async function handleAddSupplier(e) {
    e.preventDefault();
    setFeedback(null);

    try {
      await apiRequest(
        "/api/suppliers",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(supplierForm),
        },
        token
      );
      setSupplierForm({ name: "", contact: "", category: "Grains & Staples" });
      await refreshData();
      setFeedback({ type: "success", text: "Supplier added!" });
    } catch (err) {
      handleActionError(err);
    }
  }

  async function handlePlaceSupplierOrder(e) {
    e.preventDefault();
    setFeedback(null);

    try {
      await apiRequest(
        "/api/supplier-orders",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            supplierId: Number(orderForm.supplierId),
            productId: Number(orderForm.productId),
            quantity: Number(orderForm.quantity),
          }),
        },
        token
      );
      setOrderForm({ ...orderForm, quantity: "10" });
      await refreshData();
      setFeedback({ type: "success", text: "Restock order received and inventory updated!" });
    } catch (err) {
      handleActionError(err);
    }
  }

  function exportSalesCsv() {
    const header = "ID,Product,Quantity,Unit Price (RWF),Total (RWF),Branch,Customer,Date";
    const rows = sales.map((sale) =>
      [
        sale.id,
        `"${String(sale.product_name).replaceAll('"', '""')}"`,
        sale.quantity,
        sale.unit_price,
        sale.total_amount,
        `"${sale.branch}"`,
        `"${sale.customer_name || "Walk-in"}"`,
        sale.created_at,
      ].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "freshmart-sales-report.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const authChecking = Boolean(token) && !user && !error;

  if (authChecking) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>FreshMart</h1>
          <p className="login-subtitle">Verifying your session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="login-page">
        <div className="login-card">
          <div className="login-header">
            <span className="login-logo" aria-hidden="true">🛒</span>
            <h1>FreshMart</h1>
            <p className="login-subtitle">Supermarket Management System — Sign In</p>
          </div>

          {loginError && <p className="error banner">{loginError}</p>}

          <form onSubmit={handleLogin} className="product-form">
            <label htmlFor="login-username">Username</label>
            <input
              id="login-username"
              type="text"
              placeholder="Enter username (e.g. admin)"
              value={loginForm.username}
              onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
              autoComplete="username"
              required
            />

            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              placeholder="Enter password"
              value={loginForm.password}
              onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
              autoComplete="current-password"
              required
            />

            <button type="submit" disabled={loginSubmitting}>
              {loginSubmitting ? "Signing In..." : "Sign In"}
            </button>
          </form>

          <div className="login-hint">
            <strong>Demo Accounts:</strong>
            <span>Admin: <code>admin</code> / <code>admin123</code></span>
            <span>Cashier: <code>cashier</code> / <code>cashier123</code></span>
          </div>
        </div>
      </div>
    );
  }

  const totalProducts = products.length;
  const totalStock = products.reduce((sum, p) => sum + Number(p.quantity), 0);
  const inventoryValue = products.reduce(
    (sum, p) => sum + Number(p.price) * Number(p.quantity),
    0
  );
  const totalRevenue = Number(reportSummary.totals?.total_revenue || 0);

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  const selectedSaleProduct = products.find(
    (p) => String(p.id) === String(saleForm.productId)
  );
  const estimatedSaleTotal = selectedSaleProduct
    ? Number(selectedSaleProduct.price) * Math.max(0, Number(saleForm.quantity || 0))
    : 0;

  const activeNav = NAV_ITEMS.find((item) => item.id === activeTab) || NAV_ITEMS[0];
  const avatarInitial = (user.fullName || user.username || "A").charAt(0).toUpperCase();

  return (
    <div className="app">
      <aside className="sidebar">
        <h2>FreshMart</h2>
        <p className="brand-subtitle">Management System</p>

        <nav>
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              className={activeTab === item.id ? "active" : ""}
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault();
                navigateTo(item.id);
              }}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span>FreshMart Supermarket</span>
          <small>Kigali, Rwanda (3 Branches)</small>
          <button type="button" className="btn-logout-sidebar" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1>{activeNav.label}</h1>
            <p>Welcome to FreshMart Management System</p>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn-secondary" onClick={refreshData}>
              Refresh Data
            </button>
            <div className="admin">
              <div className="admin-info">
                <span>{user.fullName}</span>
                <small>{user.role}</small>
              </div>
              <div className="avatar">{avatarInitial}</div>
            </div>
            <button type="button" className="btn-danger" onClick={handleLogout}>
              Logout
            </button>
          </div>
        </header>

        {error && <p className="error banner">{error}</p>}
        {feedback && (
          <p className={feedback.type === "error" ? "error banner" : "success banner"}>
            {feedback.text}
          </p>
        )}

        {activeTab === "dashboard" && (
          <>
            <section className="welcome">
              <div>
                <h2>Welcome, {user.fullName}!</h2>
                <p>Manage POS sales, inventory, suppliers, loyalty, and reports in one place.</p>
              </div>
              <span className="welcome-icon" aria-hidden="true">🛒</span>
            </section>

            <section className="stats">
              <div className="stat-card">
                <span>Total Products</span>
                <h2>{loading ? "..." : totalProducts}</h2>
                <small>Registered SKUs</small>
              </div>

              <div className="stat-card">
                <span>Total Stock</span>
                <h2>{loading ? "..." : totalStock}</h2>
                <small>Units available</small>
              </div>

              <div className="stat-card">
                <span>Inventory Value</span>
                <h2>{loading ? "..." : `${inventoryValue.toLocaleString()} RWF`}</h2>
                <small>Current stock value</small>
              </div>

              <div className="stat-card">
                <span>Recorded Sales</span>
                <h2>{loading ? "..." : `${totalRevenue.toLocaleString()} RWF`}</h2>
                <small>{reportSummary.totals?.total_transactions || 0} POS transactions</small>
              </div>
            </section>

            <section className="content-grid">
              <div className="panel">
                <div className="panel-heading">
                  <h2>Product Inventory</h2>
                  <button type="button" onClick={() => navigateTo("inventory")}>
                    Manage Stock
                  </button>
                </div>

                {loading ? (
                  <p>Loading products...</p>
                ) : (
                  <div className="table-container">
                    <table>
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Product</th>
                          <th>Price (RWF)</th>
                          <th>Quantity</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {products.map((product) => {
                          const badge = getStockBadge(product.quantity);
                          return (
                            <tr key={product.id}>
                              <td>{product.id}</td>
                              <td>{product.name}</td>
                              <td>{Number(product.price).toLocaleString()}</td>
                              <td>{product.quantity}</td>
                              <td>
                                <span className={badge.cls}>{badge.label}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="panel">
                <h2>Add New Product</h2>
                <form onSubmit={handleAddProduct} className="product-form">
                  <label>Product Name</label>
                  <input
                    type="text"
                    placeholder="Enter product name"
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    required
                  />

                  <label>Price (RWF)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Enter price"
                    value={productForm.price}
                    onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                    required
                  />

                  <label>Quantity</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Enter quantity"
                    value={productForm.quantity}
                    onChange={(e) => setProductForm({ ...productForm, quantity: e.target.value })}
                    required
                  />

                  <button type="submit">Add Product</button>
                </form>
              </div>
            </section>
          </>
        )}

        {(activeTab === "inventory" || activeTab === "products") && (
          <section className="content-grid">
            <div className="panel">
              <div className="panel-heading">
                <h2>{activeTab === "inventory" ? "Inventory Control" : "Product Catalog"}</h2>
                <input
                  type="search"
                  className="search-input"
                  placeholder="Search products..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Product</th>
                      <th>Price (RWF)</th>
                      <th>Stock</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((product) => {
                      const badge = getStockBadge(product.quantity);
                      return (
                        <tr key={product.id}>
                          <td>{product.id}</td>
                          <td>{product.name}</td>
                          <td>{Number(product.price).toLocaleString()}</td>
                          <td>{product.quantity}</td>
                          <td>
                            <span className={badge.cls}>{badge.label}</span>
                          </td>
                          <td className="action-cell">
                            <button
                              type="button"
                              className="btn-sm"
                              onClick={() => handleQuickRestock(product, 10)}
                            >
                              +10
                            </button>
                            <button
                              type="button"
                              className="btn-sm btn-secondary"
                              onClick={() =>
                                setEditingProduct({
                                  id: product.id,
                                  name: product.name,
                                  price: String(product.price),
                                  quantity: String(product.quantity),
                                })
                              }
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn-sm btn-danger"
                              onClick={() => handleDeleteProduct(product)}
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              {editingProduct ? (
                <>
                  <h2>Edit Product #{editingProduct.id}</h2>
                  <form onSubmit={handleSaveProductEdit} className="product-form">
                    <label>Product Name</label>
                    <input
                      type="text"
                      value={editingProduct.name}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, name: e.target.value })
                      }
                      required
                    />
                    <label>Price (RWF)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editingProduct.price}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, price: e.target.value })
                      }
                      required
                    />
                    <label>Quantity</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={editingProduct.quantity}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, quantity: e.target.value })
                      }
                      required
                    />
                    <div className="form-row">
                      <button type="submit">Save Changes</button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setEditingProduct(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <>
                  <h2>Add New Product</h2>
                  <form onSubmit={handleAddProduct} className="product-form">
                    <label>Product Name</label>
                    <input
                      type="text"
                      placeholder="Enter product name"
                      value={productForm.name}
                      onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                      required
                    />
                    <label>Price (RWF)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Enter price"
                      value={productForm.price}
                      onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                      required
                    />
                    <label>Quantity</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="Enter quantity"
                      value={productForm.quantity}
                      onChange={(e) =>
                        setProductForm({ ...productForm, quantity: e.target.value })
                      }
                      required
                    />
                    <button type="submit">Add Product</button>
                  </form>
                </>
              )}
            </div>
          </section>
        )}

        {activeTab === "sales" && (
          <section className="content-grid">
            <div className="panel">
              <h2>Recent POS Sales</h2>
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Product</th>
                      <th>Qty</th>
                      <th>Total (RWF)</th>
                      <th>Branch</th>
                      <th>Customer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sales.length === 0 ? (
                      <tr>
                        <td colSpan="6">No sales recorded yet. Use the POS checkout form to record one.</td>
                      </tr>
                    ) : (
                      sales.map((sale) => (
                        <tr key={sale.id}>
                          <td>#{sale.id}</td>
                          <td>{sale.product_name}</td>
                          <td>{sale.quantity}</td>
                          <td>{Number(sale.total_amount).toLocaleString()}</td>
                          <td>{sale.branch}</td>
                          <td>{sale.customer_name || "Walk-in"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <h2>Point of Sale (POS) Checkout</h2>
              <form onSubmit={handleRecordSale} className="product-form">
                <label>Branch</label>
                <select
                  value={saleForm.branch}
                  onChange={(e) => setSaleForm({ ...saleForm, branch: e.target.value })}
                >
                  {BRANCHES.map((branch) => (
                    <option key={branch} value={branch}>
                      {branch}
                    </option>
                  ))}
                </select>

                <label>Product</label>
                <select
                  value={saleForm.productId}
                  onChange={(e) => setSaleForm({ ...saleForm, productId: e.target.value })}
                  required
                >
                  <option value="">Select a product...</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id} disabled={product.quantity <= 0}>
                      {product.name} — {Number(product.price).toLocaleString()} RWF ({product.quantity} left)
                    </option>
                  ))}
                </select>

                <label>Quantity</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={saleForm.quantity}
                  onChange={(e) => setSaleForm({ ...saleForm, quantity: e.target.value })}
                  required
                />

                <label>Loyalty Customer (Optional)</label>
                <select
                  value={saleForm.customerId}
                  onChange={(e) => setSaleForm({ ...saleForm, customerId: e.target.value })}
                >
                  <option value="">Walk-in Customer</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name} ({customer.loyalty_points} pts)
                    </option>
                  ))}
                </select>

                <div className="checkout-total">
                  <span>Estimated Total</span>
                  <strong>{estimatedSaleTotal.toLocaleString()} RWF</strong>
                </div>

                <button type="submit">Complete Sale</button>
              </form>
            </div>
          </section>
        )}

        {activeTab === "customers" && (
          <section className="content-grid">
            <div className="panel">
              <h2>Customer Loyalty Directory</h2>
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Loyalty Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((customer) => (
                      <tr key={customer.id}>
                        <td>{customer.id}</td>
                        <td>{customer.name}</td>
                        <td>{customer.phone}</td>
                        <td>
                          <span className="badge badge-ok">{customer.loyalty_points} pts</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <h2>Register Loyalty Customer</h2>
              <form onSubmit={handleAddCustomer} className="product-form">
                <label>Full Name</label>
                <input
                  type="text"
                  placeholder="Enter customer name"
                  value={customerForm.name}
                  onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                  required
                />
                <label>Phone Number</label>
                <input
                  type="text"
                  placeholder="+250 788 000 000"
                  value={customerForm.phone}
                  onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                  required
                />
                <button type="submit">Register Customer</button>
              </form>
            </div>
          </section>
        )}

        {activeTab === "suppliers" && (
          <>
            <section className="content-grid">
              <div className="panel">
                <h2>Suppliers</h2>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Supplier</th>
                        <th>Contact</th>
                        <th>Category</th>
                      </tr>
                    </thead>
                    <tbody>
                      {suppliers.map((supplier) => (
                        <tr key={supplier.id}>
                          <td>{supplier.id}</td>
                          <td>{supplier.name}</td>
                          <td>{supplier.contact}</td>
                          <td>{supplier.category}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="panel">
                <h2>Place Restock Order</h2>
                <form onSubmit={handlePlaceSupplierOrder} className="product-form">
                  <label>Supplier</label>
                  <select
                    value={orderForm.supplierId}
                    onChange={(e) => setOrderForm({ ...orderForm, supplierId: e.target.value })}
                    required
                  >
                    <option value="">Select supplier...</option>
                    {suppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name}
                      </option>
                    ))}
                  </select>

                  <label>Product</label>
                  <select
                    value={orderForm.productId}
                    onChange={(e) => setOrderForm({ ...orderForm, productId: e.target.value })}
                    required
                  >
                    <option value="">Select product...</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} (Current: {product.quantity})
                      </option>
                    ))}
                  </select>

                  <label>Order Quantity</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={orderForm.quantity}
                    onChange={(e) => setOrderForm({ ...orderForm, quantity: e.target.value })}
                    required
                  />
                  <button type="submit">Receive Stock Order</button>
                </form>
              </div>
            </section>

            <section className="content-grid spaced-top">
              <div className="panel">
                <h2>Recent Supplier Orders</h2>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Supplier</th>
                        <th>Product</th>
                        <th>Quantity</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {supplierOrders.length === 0 ? (
                        <tr>
                          <td colSpan="5">No supplier orders placed yet.</td>
                        </tr>
                      ) : (
                        supplierOrders.map((order) => (
                          <tr key={order.id}>
                            <td>#{order.id}</td>
                            <td>{order.supplier_name}</td>
                            <td>{order.product_name}</td>
                            <td>+{order.quantity}</td>
                            <td>
                              <span className="badge badge-ok">{order.status}</span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="panel">
                <h2>Add New Supplier</h2>
                <form onSubmit={handleAddSupplier} className="product-form">
                  <label>Supplier Name</label>
                  <input
                    type="text"
                    placeholder="Enter supplier name"
                    value={supplierForm.name}
                    onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                    required
                  />
                  <label>Contact</label>
                  <input
                    type="text"
                    placeholder="+250 788 000 000"
                    value={supplierForm.contact}
                    onChange={(e) => setSupplierForm({ ...supplierForm, contact: e.target.value })}
                    required
                  />
                  <label>Category</label>
                  <input
                    type="text"
                    value={supplierForm.category}
                    onChange={(e) => setSupplierForm({ ...supplierForm, category: e.target.value })}
                    required
                  />
                  <button type="submit">Add Supplier</button>
                </form>
              </div>
            </section>
          </>
        )}

        {activeTab === "reports" && (
          <>
            <section className="stats">
              <div className="stat-card">
                <span>Total Revenue</span>
                <h2>{totalRevenue.toLocaleString()} RWF</h2>
                <small>All branches combined</small>
              </div>
              <div className="stat-card">
                <span>POS Transactions</span>
                <h2>{reportSummary.totals?.total_transactions || 0}</h2>
                <small>Completed sales</small>
              </div>
              <div className="stat-card">
                <span>Units Sold</span>
                <h2>{reportSummary.totals?.total_units_sold || 0}</h2>
                <small>Total items checked out</small>
              </div>
              <div className="stat-card">
                <span>Low-Stock Alerts</span>
                <h2>{reportSummary.lowStock?.length || 0}</h2>
                <small>Products ≤ 15 units</small>
              </div>
            </section>

            <section className="content-grid">
              <div className="panel">
                <div className="panel-heading">
                  <h2>Revenue by Branch</h2>
                  <button type="button" onClick={exportSalesCsv}>
                    Export Sales CSV
                  </button>
                </div>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Branch</th>
                        <th>Transactions</th>
                        <th>Revenue (RWF)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportSummary.byBranch.length === 0 ? (
                        <tr>
                          <td colSpan="3">No sales recorded yet.</td>
                        </tr>
                      ) : (
                        reportSummary.byBranch.map((row) => (
                          <tr key={row.branch}>
                            <td>{row.branch}</td>
                            <td>{row.transactions}</td>
                            <td>{Number(row.revenue).toLocaleString()}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="panel">
                <h2>Low-Stock Restock Alerts</h2>
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Remaining Qty</th>
                        <th>Unit Price (RWF)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportSummary.lowStock.length === 0 ? (
                        <tr>
                          <td colSpan="3">All products are well stocked (&gt; 15 units).</td>
                        </tr>
                      ) : (
                        reportSummary.lowStock.map((item) => (
                          <tr key={item.id}>
                            <td>{item.name}</td>
                            <td>
                              <span className="badge badge-warn">{item.quantity}</span>
                            </td>
                            <td>{Number(item.price).toLocaleString()}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </>
        )}

        <footer>
          FreshMart Supermarket Management System © 2026
        </footer>
      </main>
    </div>
  );
}

export default App;
