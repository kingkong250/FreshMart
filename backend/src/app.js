const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { Pool } = require("pg");
const { signToken, verifyPassword, verifyToken } = require("./auth");

dotenv.config();

const app = express();

// Hide Express version information
app.disable("x-powered-by");

// Secure CORS configuration
const allowedOrigins = (
  process.env.FRONTEND_URL || "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(express.json());

// PostgreSQL connection - no hard-coded password
const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || "freshmart",
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "freshmart_db",
});

function parsePositiveId(rawId) {
  const id = Number(rawId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function validateNonEmptyString(value, maxLength) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  return trimmed;
}

function validateProductPayload(body) {
  const { name, price, quantity } = body;

  if (
    typeof name !== "string" ||
    price === undefined ||
    quantity === undefined
  ) {
    return { error: "Name, price and quantity are required" };
  }

  const trimmedName = validateNonEmptyString(name, 150);
  if (!trimmedName) {
    return { error: "Product name must be between 1 and 150 characters" };
  }

  if (!Number.isFinite(price) || price < 0) {
    return { error: "Price must be a non-negative finite number" };
  }

  if (!Number.isInteger(quantity) || quantity < 0) {
    return { error: "Quantity must be a non-negative integer" };
  }

  return { value: { name: trimmedName, price, quantity } };
}

async function runInTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: "Invalid or expired session" });
  }

  req.user = payload;
  return next();
}

// Welcome route
app.get("/", (req, res) => {
  res.json({
    message: "Welcome to FreshMart Management System",
    status: "Running",
  });
});

// Database health check
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "OK",
      database: "Connected",
    });
  } catch (error) {
    console.error("Database health check failed:", error.message);

    res.status(503).json({
      status: "Error",
      database: "Disconnected",
    });
  }
});

// User login
app.post("/api/auth/login", async (req, res) => {
  try {
    const username = validateNonEmptyString(req.body.username, 60);
    const password = typeof req.body.password === "string" ? req.body.password : "";

    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required" });
    }

    const result = await pool.query(
      "SELECT id, username, full_name, role, password_hash FROM users WHERE username = $1",
      [username.toLowerCase()]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    const account = result.rows[0];
    if (!verifyPassword(password, account.password_hash)) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    const user = {
      id: account.id,
      username: account.username,
      fullName: account.full_name,
      role: account.role,
    };

    const token = signToken(user);
    return res.json({ token, user });
  } catch (error) {
    console.error("Login failed:", error.message);
    return res.status(500).json({ error: "Unable to sign in" });
  }
});

// Current authenticated user
app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      username: req.user.username,
      fullName: req.user.fullName,
      role: req.user.role,
    },
  });
});

// Logout endpoint
app.post("/api/auth/logout", (req, res) => {
  res.json({ loggedOut: true });
});

app.use("/api/products", requireAuth);
app.use("/api/sales", requireAuth);
app.use("/api/customers", requireAuth);
app.use("/api/suppliers", requireAuth);
app.use("/api/supplier-orders", requireAuth);
app.use("/api/reports", requireAuth);

// Get all products
app.get("/api/products", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM products ORDER BY id DESC"
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Get products failed:", error.message);
    res.status(500).json({ error: "Unable to retrieve products" });
  }
});

// Add a product
app.post("/api/products", async (req, res) => {
  try {
    const validation = validateProductPayload(req.body);
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    const { name, price, quantity } = validation.value;
    const result = await pool.query(
      `INSERT INTO products (name, price, quantity)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [name, price, quantity]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("Create product failed:", error.message);
    res.status(500).json({ error: "Unable to create product" });
  }
});

// Update product stock or pricing
app.put("/api/products/:id", async (req, res) => {
  try {
    const productId = parsePositiveId(req.params.id);
    if (!productId) {
      return res.status(400).json({ error: "Invalid product ID" });
    }

    const validation = validateProductPayload(req.body);
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    const { name, price, quantity } = validation.value;
    const result = await pool.query(
      `UPDATE products
       SET name = $1, price = $2, quantity = $3
       WHERE id = $4
       RETURNING *`,
      [name, price, quantity, productId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Product not found" });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error("Update product failed:", error.message);
    res.status(500).json({ error: "Unable to update product" });
  }
});

// Delete a product
app.delete("/api/products/:id", async (req, res) => {
  try {
    const productId = parsePositiveId(req.params.id);
    if (!productId) {
      return res.status(400).json({ error: "Invalid product ID" });
    }

    const result = await pool.query(
      "DELETE FROM products WHERE id = $1 RETURNING id",
      [productId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Product not found" });
    }

    res.json({ deleted: true, id: productId });
  } catch (error) {
    console.error("Delete product failed:", error.message);
    res.status(500).json({ error: "Unable to delete product" });
  }
});

// Get recent POS sales
app.get("/api/sales", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT s.*, c.name AS customer_name
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       ORDER BY s.id DESC
       LIMIT 50`
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Get sales failed:", error.message);
    res.status(500).json({ error: "Unable to retrieve sales" });
  }
});

// Record a POS sale and decrement inventory
app.post("/api/sales", async (req, res) => {
  try {
    const productId = parsePositiveId(req.body.productId);
    const quantity = Number(req.body.quantity);
    const branch = validateNonEmptyString(req.body.branch || "Kigali Main", 80);
    const customerId = req.body.customerId
      ? parsePositiveId(req.body.customerId)
      : null;

    if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({
        error: "Valid product and positive integer quantity are required",
      });
    }

    if (!branch) {
      return res.status(400).json({ error: "Branch name is invalid" });
    }

    if (req.body.customerId && !customerId) {
      return res.status(400).json({ error: "Invalid customer ID" });
    }

    const outcome = await runInTransaction(async (client) => {
      const prodRes = await client.query(
        "SELECT id, name, price, quantity FROM products WHERE id = $1 FOR UPDATE",
        [productId]
      );

      if (prodRes.rows.length === 0) {
        return { status: 404, body: { error: "Product not found" } };
      }

      const product = prodRes.rows[0];
      if (product.quantity < quantity) {
        return {
          status: 400,
          body: { error: `Insufficient stock (${product.quantity} available)` },
        };
      }

      const unitPrice = Number(product.price);
      const totalAmount = unitPrice * quantity;

      await client.query(
        "UPDATE products SET quantity = quantity - $1 WHERE id = $2",
        [quantity, productId]
      );

      const saleRes = await client.query(
        `INSERT INTO sales (product_id, product_name, quantity, unit_price, total_amount, branch, customer_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [productId, product.name, quantity, unitPrice, totalAmount, branch, customerId]
      );

      if (customerId) {
        const earnedPoints = Math.max(1, Math.floor(totalAmount / 1000));
        await client.query(
          "UPDATE customers SET loyalty_points = loyalty_points + $1 WHERE id = $2",
          [earnedPoints, customerId]
        );
      }

      return { status: 201, body: saleRes.rows[0] };
    });

    res.status(outcome.status).json(outcome.body);
  } catch (error) {
    console.error("Create sale failed:", error.message);
    res.status(500).json({ error: "Unable to complete sale" });
  }
});

// Get customers
app.get("/api/customers", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM customers ORDER BY loyalty_points DESC, id DESC"
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Get customers failed:", error.message);
    res.status(500).json({ error: "Unable to retrieve customers" });
  }
});

// Register a loyalty customer
app.post("/api/customers", async (req, res) => {
  try {
    const name = validateNonEmptyString(req.body.name, 150);
    const phone = validateNonEmptyString(req.body.phone, 40);
    const initialPoints = req.body.loyalty_points ?? 0;

    if (!name || !phone) {
      return res.status(400).json({
        error: "Customer name and phone number are required",
      });
    }

    if (!Number.isInteger(initialPoints) || initialPoints < 0) {
      return res.status(400).json({
        error: "Loyalty points must be a non-negative integer",
      });
    }

    const result = await pool.query(
      `INSERT INTO customers (name, phone, loyalty_points)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [name, phone, initialPoints]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("Create customer failed:", error.message);
    res.status(500).json({ error: "Unable to register customer" });
  }
});

// Get suppliers
app.get("/api/suppliers", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM suppliers ORDER BY id DESC"
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Get suppliers failed:", error.message);
    res.status(500).json({ error: "Unable to retrieve suppliers" });
  }
});

// Add a supplier
app.post("/api/suppliers", async (req, res) => {
  try {
    const name = validateNonEmptyString(req.body.name, 150);
    const contact = validateNonEmptyString(req.body.contact, 120);
    const category = validateNonEmptyString(req.body.category || "General", 100);

    if (!name || !contact || !category) {
      return res.status(400).json({
        error: "Supplier name, contact and category are required",
      });
    }

    const result = await pool.query(
      `INSERT INTO suppliers (name, contact, category)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [name, contact, category]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("Create supplier failed:", error.message);
    res.status(500).json({ error: "Unable to create supplier" });
  }
});

// Get supplier restock orders
app.get("/api/supplier-orders", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT o.*, s.name AS supplier_name, p.name AS product_name
       FROM supplier_orders o
       JOIN suppliers s ON s.id = o.supplier_id
       JOIN products p ON p.id = o.product_id
       ORDER BY o.id DESC
       LIMIT 50`
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Get supplier orders failed:", error.message);
    res.status(500).json({ error: "Unable to retrieve supplier orders" });
  }
});

// Place a supplier restock order and increment stock
app.post("/api/supplier-orders", async (req, res) => {
  try {
    const supplierId = parsePositiveId(req.body.supplierId);
    const productId = parsePositiveId(req.body.productId);
    const quantity = Number(req.body.quantity);

    if (!supplierId || !productId || !Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({
        error: "Valid supplier, product and positive integer quantity are required",
      });
    }

    const outcome = await runInTransaction(async (client) => {
      const supRes = await client.query(
        "SELECT id FROM suppliers WHERE id = $1",
        [supplierId]
      );
      if (supRes.rows.length === 0) {
        return { status: 404, body: { error: "Supplier not found" } };
      }

      const prodRes = await client.query(
        "UPDATE products SET quantity = quantity + $1 WHERE id = $2 RETURNING id",
        [quantity, productId]
      );
      if (prodRes.rows.length === 0) {
        return { status: 404, body: { error: "Product not found" } };
      }

      const orderRes = await client.query(
        `INSERT INTO supplier_orders (supplier_id, product_id, quantity, status)
         VALUES ($1, $2, $3, 'Received')
         RETURNING *`,
        [supplierId, productId, quantity]
      );

      return { status: 201, body: orderRes.rows[0] };
    });

    res.status(outcome.status).json(outcome.body);
  } catch (error) {
    console.error("Create supplier order failed:", error.message);
    res.status(500).json({ error: "Unable to place supplier order" });
  }
});

// Sales & inventory report summary
app.get("/api/reports/summary", async (req, res) => {
  try {
    const [totalsRes, branchRes, lowStockRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total_transactions,
                COALESCE(SUM(total_amount), 0)::numeric AS total_revenue,
                COALESCE(SUM(quantity), 0)::int AS total_units_sold
         FROM sales`
      ),
      pool.query(
        `SELECT branch,
                COUNT(*)::int AS transactions,
                COALESCE(SUM(total_amount), 0)::numeric AS revenue
         FROM sales
         GROUP BY branch
         ORDER BY revenue DESC`
      ),
      pool.query(
        `SELECT id, name, quantity, price
         FROM products
         WHERE quantity <= 15
         ORDER BY quantity ASC`
      ),
    ]);

    res.json({
      totals: totalsRes.rows[0],
      byBranch: branchRes.rows,
      lowStock: lowStockRes.rows,
    });
  } catch (error) {
    console.error("Get report summary failed:", error.message);
    res.status(500).json({ error: "Unable to generate report summary" });
  }
});

module.exports = { app, pool };
