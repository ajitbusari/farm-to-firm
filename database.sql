CREATE DATABASE IF NOT EXISTS farm_to_firm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE farm_to_firm;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  phone CHAR(10) NOT NULL UNIQUE,
  email VARCHAR(190) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('FARMER','COMPANY','ADMIN') NOT NULL,
  location VARCHAR(255) NOT NULL,
  extra_details TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS crop_listings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  farmer_id BIGINT UNSIGNED NOT NULL,
  commodity ENUM('Wheat','Soybean','Maize','Rice','Jowar','Bajra','Tur Dal','Chana (Gram)','Groundnut','Sunflower Seed','Mustard Seed') NOT NULL,
  category ENUM('Food grains','Pulses','Oilseeds') NOT NULL,
  quantity_kg DECIMAL(12,2) NOT NULL,
  price_per_kg DECIMAL(12,2) NOT NULL,
  location VARCHAR(255) NOT NULL,
  availability_date DATE NULL,
  description TEXT NULL,
  status ENUM('PENDING','VERIFIED','REJECTED') NOT NULL DEFAULT 'PENDING',
  verified_by BIGINT UNSIGNED NULL,
  verified_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_crop_farmer FOREIGN KEY (farmer_id) REFERENCES users(id),
  CONSTRAINT fk_crop_verifier FOREIGN KEY (verified_by) REFERENCES users(id),
  INDEX idx_crop_status (status),
  INDEX idx_crop_commodity (commodity)
);

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  crop_id BIGINT UNSIGNED NOT NULL,
  farmer_id BIGINT UNSIGNED NOT NULL,
  company_id BIGINT UNSIGNED NOT NULL,
  quantity_kg DECIMAL(12,2) NOT NULL,
  agreed_price_per_kg DECIMAL(12,2) NOT NULL,
  delivery_location VARCHAR(255) NOT NULL,
  notes TEXT NULL,
  status ENUM('REQUESTED','ACCEPTED','REJECTED','PICKUP_SCHEDULED','IN_TRANSIT','DELIVERED','RECEIPT_CONFIRMED','COMPLETED') NOT NULL DEFAULT 'REQUESTED',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_order_crop FOREIGN KEY (crop_id) REFERENCES crop_listings(id),
  CONSTRAINT fk_order_farmer FOREIGN KEY (farmer_id) REFERENCES users(id),
  CONSTRAINT fk_order_company FOREIGN KEY (company_id) REFERENCES users(id),
  INDEX idx_order_status (status)
);

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL UNIQUE,
  amount DECIMAL(12,2) NOT NULL,
  reference VARCHAR(190) NOT NULL,
  recorded_by BIGINT UNSIGNED NOT NULL,
  status ENUM('RECORDED') NOT NULL DEFAULT 'RECORDED',
  recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payment_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_payment_admin FOREIGN KEY (recorded_by) REFERENCES users(id)
);
