require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mysql = require("mysql2/promise");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error("Set a JWT_SECRET of at least 32 characters in .env");
  process.exit(1);
}
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "farm_to_firm",
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

const COMMODITIES = {
  "Food grains": ["Wheat", "Maize", "Rice", "Jowar", "Bajra"],
  "Pulses": ["Tur Dal", "Chana (Gram)"],
  "Oilseeds": ["Soybean", "Groundnut", "Sunflower Seed", "Mustard Seed"]
};
const CROP_STATUSES = ["PENDING", "VERIFIED", "REJECTED"];
const ORDER_STATUSES = ["REQUESTED", "ACCEPTED", "REJECTED", "PICKUP_SCHEDULED", "IN_TRANSIT", "DELIVERED", "RECEIPT_CONFIRMED", "COMPLETED"];

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(",") : true }));
app.use(express.json({ limit: "1mb" }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }));
app.use(express.static(path.join(__dirname, "public")));

function asyncRoute(fn) { return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next); }
function clean(value) { return String(value ?? "").trim(); }
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ message: "Please log in." });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { return res.status(401).json({ message: "Session expired. Please log in again." }); }
}
function allow(...roles) {
  return (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ message: "You do not have permission for this action." });
}
function issueToken(user) {
  return jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: "12h" });
}
function publicUser(user) {
  return { id: user.id, name: user.name, phone: user.phone, email: user.email, role: user.role, location: user.location };
}

app.get("/api/health", asyncRoute(async (req, res) => {
  await pool.query("SELECT 1");
  res.json({ success: true, message: "Farm to Firm API and database are connected." });
}));

app.get("/api/commodities", (req, res) => res.json(COMMODITIES));

app.post("/api/auth/register", asyncRoute(async (req, res) => {
  const { name, phone, email, password, location, extra, role } = req.body || {};
  if (!clean(name) || !/^[0-9]{10}$/.test(clean(phone)) || !clean(password) || clean(password).length < 8 || !clean(location)) {
    return res.status(400).json({ message: "Enter name, a 10-digit mobile number, location and a password of at least 8 characters." });
  }
  if (!["FARMER", "COMPANY"].includes(role)) return res.status(400).json({ message: "Choose Farmer or Company. Admin accounts are created separately." });
  const [existing] = await pool.query("SELECT id FROM users WHERE phone = ?", [clean(phone)]);
  if (existing.length) return res.status(409).json({ message: "This mobile number is already registered." });
  const hash = await bcrypt.hash(password, 12);
  const [result] = await pool.query(
    "INSERT INTO users (name, phone, email, password_hash, role, location, extra_details) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [clean(name), clean(phone), clean(email) || null, hash, role, clean(location), clean(extra)]
  );
  const user = { id: result.insertId, name: clean(name), phone: clean(phone), email: clean(email), role, location: clean(location) };
  res.status(201).json({ token: issueToken(user), user });
}));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const phone = clean(req.body?.phone), password = String(req.body?.password || "");
  const [rows] = await pool.query("SELECT * FROM users WHERE phone = ? LIMIT 1", [phone]);
  if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
    return res.status(401).json({ message: "Incorrect mobile number or password." });
  }
  const user = publicUser(rows[0]);
  res.json({ token: issueToken(user), user });
}));

app.get("/api/auth/me", auth, asyncRoute(async (req, res) => {
  const [rows] = await pool.query("SELECT id, name, phone, email, role, location FROM users WHERE id = ?", [req.user.id]);
  if (!rows.length) return res.status(404).json({ message: "Account not found." });
  res.json({ user: rows[0] });
}));

app.get("/api/crops", asyncRoute(async (req, res) => {
  const params = [];
  let sql = `SELECT c.id, c.commodity, c.category, c.quantity_kg, c.price_per_kg, c.location, c.availability_date, c.description, c.status, u.name AS farmer_name
             FROM crop_listings c JOIN users u ON u.id = c.farmer_id WHERE c.status = 'VERIFIED'`;
  if (req.query.category && Object.keys(COMMODITIES).includes(req.query.category)) { sql += " AND c.category = ?"; params.push(req.query.category); }
  if (req.query.search) { sql += " AND (c.commodity LIKE ? OR c.location LIKE ?)"; params.push(`%${clean(req.query.search)}%`, `%${clean(req.query.search)}%`); }
  sql += " ORDER BY c.created_at DESC";
  const [rows] = await pool.query(sql, params);
  res.json({ crops: rows });
}));

app.post("/api/crops", auth, allow("FARMER"), asyncRoute(async (req, res) => {
  const { commodity, category, quantityKg, pricePerKg, location, availabilityDate, description } = req.body || {};
  const allowed = COMMODITIES[category] || [];
  if (!allowed.includes(commodity)) return res.status(400).json({ message: "Choose a supported food commodity and its correct category." });
  if (!(Number(quantityKg) > 0) || !(Number(pricePerKg) > 0) || !clean(location)) return res.status(400).json({ message: "Enter a valid quantity, expected price and farm location." });
  const [result] = await pool.query(
    "INSERT INTO crop_listings (farmer_id, commodity, category, quantity_kg, price_per_kg, location, availability_date, description, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')",
    [req.user.id, commodity, category, Number(quantityKg), Number(pricePerKg), clean(location), availabilityDate || null, clean(description)]
  );
  res.status(201).json({ message: "Listing submitted. It will appear to companies after admin quality verification.", cropId: result.insertId });
}));

app.get("/api/my/crops", auth, allow("FARMER"), asyncRoute(async (req, res) => {
  const [rows] = await pool.query("SELECT id, commodity, category, quantity_kg, price_per_kg, location, status, created_at FROM crop_listings WHERE farmer_id = ? ORDER BY created_at DESC", [req.user.id]);
  res.json({ crops: rows });
}));

app.post("/api/orders", auth, allow("COMPANY"), asyncRoute(async (req, res) => {
  const cropId = Number(req.body?.cropId), quantity = Number(req.body?.quantityKg);
  const deliveryLocation = clean(req.body?.deliveryLocation), notes = clean(req.body?.notes);
  if (!Number.isInteger(cropId) || !(quantity > 0) || !deliveryLocation) return res.status(400).json({ message: "Select a crop, enter a valid quantity and delivery location." });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [crops] = await conn.query("SELECT * FROM crop_listings WHERE id = ? AND status = 'VERIFIED' FOR UPDATE", [cropId]);
    if (!crops.length) { await conn.rollback(); return res.status(404).json({ message: "This crop is not available for ordering." }); }
    if (quantity > Number(crops[0].quantity_kg)) { await conn.rollback(); return res.status(400).json({ message: "Requested quantity is greater than the listed quantity." }); }
    const crop = crops[0];
    const [result] = await conn.query(
      "INSERT INTO orders (crop_id, farmer_id, company_id, quantity_kg, agreed_price_per_kg, delivery_location, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'REQUESTED')",
      [crop.id, crop.farmer_id, req.user.id, quantity, crop.price_per_kg, deliveryLocation, notes]
    );
    await conn.commit();
    res.status(201).json({ message: "Order request sent to Farm to Firm for coordination.", orderId: result.insertId });
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}));

app.get("/api/my/orders", auth, asyncRoute(async (req, res) => {
  let sql = `SELECT o.id, o.quantity_kg, o.agreed_price_per_kg, o.delivery_location, o.status, o.created_at,
             c.commodity, f.name AS farmer_name, co.name AS company_name
             FROM orders o JOIN crop_listings c ON c.id=o.crop_id
             JOIN users f ON f.id=o.farmer_id JOIN users co ON co.id=o.company_id`;
  const params = [];
  if (req.user.role === "FARMER") { sql += " WHERE o.farmer_id = ?"; params.push(req.user.id); }
  else if (req.user.role === "COMPANY") { sql += " WHERE o.company_id = ?"; params.push(req.user.id); }
  else return res.status(403).json({ message: "Use admin order management." });
  sql += " ORDER BY o.created_at DESC";
  const [rows] = await pool.query(sql, params);
  res.json({ orders: rows });
}));

// Admin-only operations
app.get("/api/admin/crops", auth, allow("ADMIN"), asyncRoute(async (req, res) => {
  const status = CROP_STATUSES.includes(req.query.status) ? req.query.status : null;
  const params = [];
  let sql = `SELECT c.*, u.name AS farmer_name, u.phone AS farmer_phone FROM crop_listings c JOIN users u ON u.id=c.farmer_id`;
  if (status) { sql += " WHERE c.status = ?"; params.push(status); }
  sql += " ORDER BY c.created_at DESC";
  const [rows] = await pool.query(sql, params);
  res.json({ crops: rows });
}));

app.patch("/api/admin/crops/:id/status", auth, allow("ADMIN"), asyncRoute(async (req, res) => {
  const status = clean(req.body?.status).toUpperCase();
  if (!["VERIFIED", "REJECTED"].includes(status)) return res.status(400).json({ message: "Status must be VERIFIED or REJECTED." });
  const [result] = await pool.query("UPDATE crop_listings SET status = ?, verified_by = ?, verified_at = NOW() WHERE id = ? AND status = 'PENDING'", [status, req.user.id, Number(req.params.id)]);
  if (!result.affectedRows) return res.status(404).json({ message: "Pending crop listing not found." });
  res.json({ message: `Crop listing ${status.toLowerCase()}.` });
}));

app.get("/api/admin/orders", auth, allow("ADMIN"), asyncRoute(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT o.*, c.commodity, f.name AS farmer_name, f.phone AS farmer_phone, co.name AS company_name
     FROM orders o JOIN crop_listings c ON c.id=o.crop_id JOIN users f ON f.id=o.farmer_id JOIN users co ON co.id=o.company_id
     ORDER BY o.created_at DESC`
  );
  res.json({ orders: rows });
}));

app.patch("/api/admin/orders/:id/status", auth, allow("ADMIN"), asyncRoute(async (req, res) => {
  const status = clean(req.body?.status).toUpperCase();
  if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ message: "Invalid order status." });
  const [result] = await pool.query("UPDATE orders SET status = ? WHERE id = ?", [status, Number(req.params.id)]);
  if (!result.affectedRows) return res.status(404).json({ message: "Order not found." });
  res.json({ message: "Order status updated." });
}));

app.post("/api/admin/orders/:id/payment", auth, allow("ADMIN"), asyncRoute(async (req, res) => {
  const amount = Number(req.body?.amount);
  const reference = clean(req.body?.reference);
  if (!(amount > 0) || !reference) return res.status(400).json({ message: "Enter the amount and actual payment reference." });
  const [orders] = await pool.query("SELECT id FROM orders WHERE id = ?", [Number(req.params.id)]);
  if (!orders.length) return res.status(404).json({ message: "Order not found." });
  await pool.query("INSERT INTO payments (order_id, amount, reference, recorded_by, status) VALUES (?, ?, ?, ?, 'RECORDED') ON DUPLICATE KEY UPDATE amount=VALUES(amount), reference=VALUES(reference), recorded_by=VALUES(recorded_by), status='RECORDED'", [Number(req.params.id), amount, reference, req.user.id]);
  await pool.query("UPDATE orders SET status='COMPLETED' WHERE id=? AND status IN ('DELIVERED','RECEIPT_CONFIRMED')", [Number(req.params.id)]);
  res.json({ message: "Payment record saved. This does not transfer money; confirm the bank transfer separately." });
}));

app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "That detail is already registered." });
  res.status(500).json({ message: "Server error. Check the backend terminal for details." });
});

app.listen(PORT, () => console.log(`Farm to Firm server running at http://localhost:${PORT}`));
