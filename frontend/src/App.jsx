
import { useEffect, useState } from "react";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

async function fetchProducts() {
  const response = await fetch(`${API_URL}/api/products`);
  if (!response.ok) {
    throw new Error("Could not load products");
  }
  return response.json();
}

function App() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [form, setForm] = useState({
    name: "",
    price: "",
    quantity: "",
  });

  async function loadProducts() {
    try {
      setLoading(true);
      setError("");

      const data = await fetchProducts();
      setProducts(data);
    } catch {
      setError("Cannot load products. Check that the API and database are running.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    fetchProducts()
      .then((data) => {
        if (active) {
          setProducts(data);
          setError("");
        }
      })
      .catch(() => {
        if (active) {
          setError("Cannot load products. Check that the API and database are running.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function addProduct(e) {
    e.preventDefault();
    setFeedback(null);

    try {
      const response = await fetch(`${API_URL}/api/products`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: form.name,
          price: Number(form.price),
          quantity: Number(form.quantity),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to add product");
      }

      setForm({ name: "", price: "", quantity: "" });
      await loadProducts();
      setFeedback({ type: "success", text: "Product added successfully!" });
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    }
  }

  const totalProducts = products.length;

  const totalStock = products.reduce(
    (sum, product) => sum + Number(product.quantity),
    0
  );

  const inventoryValue = products.reduce(
    (sum, product) =>
      sum + Number(product.price) * Number(product.quantity),
    0
  );

  return (
    <div className="app">
      <aside className="sidebar">
        <h2>FreshMart</h2>
        <p className="brand-subtitle">Management System</p>

        <nav>
          <a className="active" href="#dashboard">Dashboard</a>
          <a href="#inventory">Inventory</a>
          <a href="#products">Products</a>
          <a href="#sales">Sales</a>
          <a href="#customers">Customers</a>
          <a href="#suppliers">Suppliers</a>
          <a href="#reports">Reports</a>
        </nav>

        <div className="sidebar-footer">
          <span>FreshMart Supermarket</span>
          <small>Kigali, Rwanda</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1>Dashboard</h1>
            <p>Welcome to FreshMart Management System</p>
          </div>
          <div className="admin">
            <span>Administrator</span>
            <div className="avatar">A</div>
          </div>
        </header>

        <section className="welcome">
          <div>
            <h2>Welcome to FreshMart!</h2>
            <p>Manage your supermarket operations in one place.</p>
          </div>
          <span className="welcome-icon">🛒</span>
        </section>

        <section className="stats">
          <div className="stat-card">
            <span>Total Products</span>
            <h2>{loading ? "..." : totalProducts}</h2>
            <small>Registered products</small>
          </div>

          <div className="stat-card">
            <span>Total Stock</span>
            <h2>{loading ? "..." : totalStock}</h2>
            <small>Units available</small>
          </div>

          <div className="stat-card">
            <span>Inventory Value</span>
            <h2>
              {loading
                ? "..."
                : `${inventoryValue.toLocaleString()} RWF`}
            </h2>
            <small>Current stock value</small>
          </div>

          <div className="stat-card">
            <span>Branches</span>
            <h2>3</h2>
            <small>Supermarket locations</small>
          </div>
        </section>

        <section className="content-grid">
          <div className="panel" id="products">
            <div className="panel-heading">
              <h2>Product Inventory</h2>
              <button onClick={loadProducts}>Refresh</button>
            </div>

            {loading && <p>Loading products...</p>}

            {error && <p className="error">{error}</p>}

            {!loading && !error && (
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Product</th>
                      <th>Price (RWF)</th>
                      <th>Quantity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((product) => (
                      <tr key={product.id}>
                        <td>{product.id}</td>
                        <td>{product.name}</td>
                        <td>{Number(product.price).toLocaleString()}</td>
                        <td>{product.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="panel" id="inventory">
            <h2>Add New Product</h2>

            {feedback && (
              <p className={feedback.type === "error" ? "error" : "success"}>
                {feedback.text}
              </p>
            )}

            <form onSubmit={addProduct} className="product-form">
              <label>Product Name</label>
              <input
                type="text"
                placeholder="Enter product name"
                value={form.name}
                onChange={(e) =>
                  setForm({ ...form, name: e.target.value })
                }
                required
              />

              <label>Price (RWF)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Enter price"
                value={form.price}
                onChange={(e) =>
                  setForm({ ...form, price: e.target.value })
                }
                required
              />

              <label>Quantity</label>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Enter quantity"
                value={form.quantity}
                onChange={(e) =>
                  setForm({ ...form, quantity: e.target.value })
                }
                required
              />

              <button type="submit">Add Product</button>
            </form>
          </div>
        </section>

        <footer>
          FreshMart Supermarket Management System © 2026
        </footer>
      </main>
    </div>
  );
}

export default App;
