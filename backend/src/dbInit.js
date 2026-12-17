const { pool } = require("./app");
const { hashPassword } = require("./auth");

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(60) UNIQUE NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    role VARCHAR(40) NOT NULL DEFAULT 'Cashier',
    password_hash TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    loyalty_points INTEGER NOT NULL DEFAULT 0 CHECK (loyalty_points >= 0),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS suppliers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    contact VARCHAR(120) NOT NULL,
    category VARCHAR(100) NOT NULL DEFAULT 'General',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sales (
    id SERIAL PRIMARY KEY,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    product_name VARCHAR(150) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
    branch VARCHAR(80) NOT NULL DEFAULT 'Kigali Main',
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS supplier_orders (
    id SERIAL PRIMARY KEY,
    supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    status VARCHAR(30) NOT NULL DEFAULT 'Received',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

const SEED_SQL = `
INSERT INTO products (name, price, quantity)
SELECT v.name, v.price, v.quantity
FROM (
    VALUES
        ('Rice 5kg', 6500, 30),
        ('Cooking Oil 1L', 3500, 50),
        ('Sugar 1kg', 1800, 40),
        ('Milk 1L', 1500, 25),
        ('Bread', 1200, 35)
) AS v(name, price, quantity)
WHERE NOT EXISTS (SELECT 1 FROM products);

INSERT INTO customers (name, phone, loyalty_points)
SELECT v.name, v.phone, v.loyalty_points
FROM (
    VALUES
        ('Aline Uwimana', '+250 788 123 456', 140),
        ('Jean Claude Habimana', '+250 788 654 321', 85),
        ('Grace Mukamana', '+250 789 222 111', 210)
) AS v(name, phone, loyalty_points)
WHERE NOT EXISTS (SELECT 1 FROM customers);

INSERT INTO suppliers (name, contact, category)
SELECT v.name, v.contact, v.category
FROM (
    VALUES
        ('Kigali Agro Foods Ltd', '+250 788 300 400', 'Grains & Staples'),
        ('Rwanda Dairy Co.', '+250 788 500 600', 'Dairy & Beverages'),
        ('Inyange Bakery & Supply', '+250 788 700 800', 'Bakery & Pantry')
) AS v(name, contact, category)
WHERE NOT EXISTS (SELECT 1 FROM suppliers);
`;

async function ensureDefaultUsers() {
  const existing = await pool.query("SELECT id FROM users LIMIT 1");
  if (existing.rows.length > 0) return;

  const adminPass = process.env.DEFAULT_ADMIN_PASS || "admin123";
  const cashierPass = process.env.DEFAULT_CASHIER_PASS || "cashier123";

  await pool.query(
    `INSERT INTO users (username, full_name, role, password_hash)
     VALUES ($1, $2, $3, $4), ($5, $6, $7, $8)`,
    [
      "admin",
      "FreshMart Administrator",
      "Administrator",
      hashPassword(adminPass),
      "cashier",
      "Kigali Cashier",
      "Cashier",
      hashPassword(cashierPass),
    ]
  );
}

async function ensureSchema() {
  await pool.query(SCHEMA_SQL);
  await pool.query(SEED_SQL);
  await ensureDefaultUsers();
}

module.exports = { ensureSchema };
