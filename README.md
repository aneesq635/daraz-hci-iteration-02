# Human-Centered Redesign of the Daraz Shopping App (HCI Project Iteration 02)

Full-stack working prototype built with **Node.js + Express**, **MongoDB Atlas (Mongoose)**, and a **mobile-first HTML/CSS/JS SPA**, implementing all five usability improvements from Iteration 01:

1. **Cleaner Home Screen (Simplicity):** Search bar and five categories first, a single hero offer banner, and one dedicated **Deals** page.
2. **Consistent Filters (Consistency & Feedback):** Identical persistent filter bar (`Filter`, `Price`, `Brand`, `Rating`) across Search and Deals, with tick-labeled active chips (`✓`) and a one-tap **Clear all** button.
3. **Clear Upfront Checkout Price (Simplicity):** Delivery fees appear early on product cards and product details, with an always-visible summary (`Items`, `Delivery`, `Voucher`, `Total`).
4. **Proper Order Confirmation (Feedback):** Dedicated confirmation view showing Order Number, Total Amount, Expected Delivery Date, and **Track Order** timeline.
5. **Final Check & Safety Net (Error Prevention):** **Review your order** screen with inline `Edit` dialogs for delivery address, item size/color/quantity, and payment method, plus a live **30-minute cancel window** backed by MongoDB.

## Setup & Run

1. Install dependencies:
   ```bash
   npm install
   ```
2. Open `.env` (or copy `.env.example` to `.env`) and paste your MongoDB Atlas connection string after `MONGODB_URI=`:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/daraz_hci?retryWrites=true&w=majority
   JWT_SECRET=<your_secret>
   PORT=3000
   ```
3. Seed products, vouchers, and Iteration 01 personas into MongoDB Atlas:
   ```bash
   npm run seed
   ```
4. Start the application:
   ```bash
   npm start
   ```
5. Open `http://localhost:3000` in your browser.

## Pre-Seeded Iteration 01 Demo Accounts

Password for all demo accounts: `password123`

- **Ali Naseem:** `ali@numls.edu.pk` (Budget COD persona + sample order)
- **Raaid Malik:** `raaid@numls.edu.pk` (Fast search & voucher persona)
- **Faiz Jaffery:** `faiz@numls.edu.pk` (Multiple hostel addresses persona)

## Active Voucher Codes

- `SAVE10` — 10% off on orders above Rs 400 (max Rs 300)
- `WELCOME100` — Rs 100 flat off on orders above Rs 500
- `STUDENT15` — 15% off on orders above Rs 1,000 (max Rs 500)
