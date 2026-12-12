require("dotenv").config();
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
(async () => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    allowPublicKeyRetrieval: true,
    database: process.env.DB_NAME || "farm_to_firm"
  });
  const phone = process.env.ADMIN_PHONE;
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || "Farm to Firm Admin";
  if (!phone || !/^[0-9]{10}$/.test(phone) || !password || password.length < 12) {
    throw new Error("Set ADMIN_PHONE (10 digits) and ADMIN_PASSWORD (at least 12 characters) in .env first.");
  }
  const hash = await bcrypt.hash(password, 12);
  await db.execute(
    "INSERT INTO users (name, phone, password_hash, role, location) VALUES (?, ?, ?, 'ADMIN', 'Farm to Firm') ON DUPLICATE KEY UPDATE name=VALUES(name), password_hash=VALUES(password_hash), role='ADMIN'",
    [name, phone, hash]
  );
  console.log("Admin account created/updated. Keep the credentials private.");
  await db.end();
})().catch(e => { console.error(e); process.exit(1); });
