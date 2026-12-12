# FARM TO FIRM — Full-stack website

This is a beginner-friendly Node.js + Express + MySQL full-stack MVP for a Farm-to-Firm food-commodity marketplace.

## What is included
- Farmer, Company and Admin roles
- Registration and login with hashed passwords and JWT sessions
- Food commodities only: Wheat, Soybean, Maize, Rice, Jowar, Bajra, Tur Dal, Chana (Gram), Groundnut, Sunflower Seed and Mustard Seed
- Farmer crop listings start as PENDING
- Admin verifies or rejects crop listings after the physical quality check
- Companies can browse only VERIFIED listings and send bulk order requests
- Admin manages order progress: REQUESTED, ACCEPTED, REJECTED, PICKUP_SCHEDULED, IN_TRANSIT, DELIVERED, RECEIPT_CONFIRMED, COMPLETED
- Admin can record an actual payment reference. This records payment information only; it does NOT transfer money or connect to a bank.

## Requirements
Install Node.js (LTS) and MySQL Server. VS Code is recommended.

## Step 1 — Create the database
1. Open MySQL Workbench.
2. Open `database.sql`.
3. Run the complete script (lightning icon).
4. It creates the `farm_to_firm` database and its tables.

## Step 2 — Configure the backend
1. Open this extracted folder in VS Code.
2. In the VS Code terminal, run: `npm install`
3. Copy `.env.example` and rename the copy to `.env`.
4. Open `.env` and set your real MySQL password in `DB_PASSWORD`.
5. Change `JWT_SECRET` to a long random secret (at least 32 characters).
6. Set `ADMIN_PHONE` to your own 10-digit admin login number.
7. Set `ADMIN_PASSWORD` to a private password of at least 12 characters. Do not share it.

Example (PowerShell):
`Copy-Item .env.example .env`

## Step 3 — Create the admin account
Run:
`npm run seed-admin`

This creates/updates the admin account using ADMIN_PHONE and ADMIN_PASSWORD in `.env`.

## Step 4 — Start the website
Run:
`npm start`

Open:
`http://localhost:3000`

Keep the terminal open while using the website. The backend serves the website and API from the same port.

## How to test the full flow
1. Register a Farmer account using a 10-digit mobile number and password of at least 8 characters.
2. Log out, then register a Company account using a different mobile number.
3. Log out and sign in using the ADMIN_PHONE and ADMIN_PASSWORD from `.env`.
4. Farmer logs in and adds a commodity listing. It will be PENDING.
5. Admin physically checks the crop, then approves it in Admin workspace.
6. Company logs in, explores verified commodities and submits an order.
7. Admin updates the order status as the real delivery progresses.

## Important real-world limitations
- This is an MVP, not a production-ready financial or logistics system.
- Admin must physically perform the quality inspection; the website does not test crop quality.
- Payment status is an admin record only. No bank transfer, UPI payment, escrow, or payment gateway is integrated.
- Transport is coordinated manually; no live vehicle tracking is included.
- Before public deployment, add HTTPS, backups, audit logs, stronger validation, privacy/consent wording, admin account recovery, and production security review.
- Do not upload your `.env` file or share your database password/JWT secret.
