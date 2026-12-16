
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { Pool } = require("pg");

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

// PostgreSQL connection
const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || "freshmart",
  password: process.env.DB_PASSWORD || "freshmart123",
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
    res.status(503).json({
      status: "Error",
      database: "Disconnected",
      message: error.message,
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
    res.status(500).json({ error: error.message });
  }
});

// Add a product
app.post("/api/products", async (req, res) => {
  try {
    const { name, price, quantity } = req.body;

    if (!name || price === undefined || quantity === undefined) {
      return res.status(400).json({
        error: "Name, price and quantity are required",
      });
    }

    if (
      typeof price !== "number" ||
      typeof quantity !== "number" ||
      price < 0 ||
      quantity < 0
    ) {
      return res.status(400).json({
        error: "Price and quantity must be non-negative numbers",
      });
    }

    const result = await pool.query(
      `INSERT INTO products (name, price, quantity)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [name, price, quantity]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = { app, pool };
