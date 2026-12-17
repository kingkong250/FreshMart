
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { Pool } = require("pg");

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
  methods: ["GET", "POST"],
  allowedHeaders: ["Content-Type"],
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
    const { name, price, quantity } = req.body;

    if (
      typeof name !== "string" ||
      price === undefined ||
      quantity === undefined
    ) {
      return res.status(400).json({
        error: "Name, price and quantity are required",
      });
    }

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 150) {
      return res.status(400).json({
        error: "Product name must be between 1 and 150 characters",
      });
    }

    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({
        error: "Price must be a non-negative finite number",
      });
    }

    if (!Number.isInteger(quantity) || quantity < 0) {
      return res.status(400).json({
        error: "Quantity must be a non-negative integer",
      });
    }

    const result = await pool.query(
      `INSERT INTO products (name, price, quantity)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [trimmedName, price, quantity]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("Create product failed:", error.message);
    res.status(500).json({ error: "Unable to create product" });
  }
});

module.exports = { app, pool };
