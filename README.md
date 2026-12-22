# BIZCONNECT AI

**One Platform. Multiple Opportunities. Smarter Businesses.**

BIZCONNECT AI is a full-stack multi-role ecosystem connecting **Business Owners**, **Customers**, **Investors / Partners**, and **Job Seekers** through a unified Firebase Firestore backend, Firebase Authentication, persistent Express image storage (with optional Cloudinary CDN), Indian Rupee (`₹` / `INR`) currency standards, and the **BizTwin AI** business intelligence engine powered by Gemini (`@google/genai`).

## Upgraded Capabilities
- **Permanent Device Image Upload System**: Business Owners and Administrators can upload Business Logos, multiple Shop Images, and multiple Product Images directly from computer or mobile storage (`JPG`, `JPEG`, `PNG`, `WEBP`, up to 5 MB each). Files persist permanently on disk under `./uploads/` (or Cloudinary when configured) with metadata linked in Firestore (`business_images`, `product_images`), supporting previews, replacement, and deletion across refreshes and logins.
- **INR-Only Currency (`₹`, `en-IN`)**: All product pricing, price comparisons, job salary ranges, investor deal sizes, sales, expenses, inventory valuation, charts, CSV templates, and BizTwin AI reports format exclusively in Indian Rupees (`₹1,25,000`).
- **Real-Time Product & Directory Synchronization**: Active products (`In Stock` / `Low Stock`) created, edited, or deleted by Business Owners reflect dynamically in Customer Discovery and Public Explorer. Zero preloaded or hardcoded shop listings.
- **Customer Demand Tracking & BizTwin AI**: Tracks settled customer searches (`product_search_events`), deduplicated product views (`product_view_events`), and product contact inquiries (`product_contact_events`), fusing them with Business Owner sales/expense/inventory records inside BizTwin AI's **Customer Demand** and **AI Strategy** tabs with date presets (`Today`, `Last 7 Days`, `Last 30 Days`, `Last 3 Months`, `All Time`, `Custom Range`).
- **Admin Business Directory Management**: Add, edit, upload images for, hide/restore, and cascade-delete businesses cleanly while preserving historical analytics and applications.

## Environment Variables

Configure these in `.env` or runtime secrets (see `.env.example`):

- `GEMINI_API_KEY`: Required for BizTwin AI natural-language narratives and recommendations.
- `APP_URL`: Runtime URL of the hosted service.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` *(optional)*: When set, uploaded images are stored in Cloudinary instead of local `./uploads/` disk storage.

## Local Setup & Verification

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Run development server** (Express API + Vite frontend on port 3000):
   ```bash
   npm run dev
   ```
3. **Type-check & production build**:
   ```bash
   npm run lint
   npm run build
   npm run start
   ```
