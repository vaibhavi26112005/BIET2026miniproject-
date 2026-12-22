# BIZCONNECT AI Security Specification

## 1. Data Invariants
1. **User & Role Isolation**: A user can only read/write their own `/users/{userId}` PII document (`email`, `mobile`); non-admin users cannot set `status: "suspended"` or `activeRole: "admin"` on registration or update.
2. **Business Ownership**: Products (`/products`), Jobs (`/jobs`), Opportunities (`/opportunities`), Sales (`/sales_records`), Expenses (`/expense_records`), and Inventory (`/inventory_records`) must reference an existing business owned by `request.auth.uid`, and `ownerId` is immutable after creation.
3. **Application Integrity**: Job applications must be created with `applicantId == request.auth.uid` and initial `status == "Submitted"`. Only the vacancy's `businessOwnerId` (or admin) can transition `status`, and terminal states (`Accepted`, `Rejected`) are locked for non-admins.
4. **Networking & Messaging**: Connection requests can only be resolved (`accepted` / `rejected`) by the `receiverId`. Direct messages in `/messages` require `senderId == request.auth.uid` AND proof via `exists()` + `get()` that a connection document exists between `senderId` and `receiverId`.
5. **Duplicate Review Prevention**: Reviews in `/reviews/{reviewId}` must use deterministic document ID `${targetType}_${targetId}_${reviewerId}` and `reviewerId == request.auth.uid`.
6. **Confidential Opportunity Protection**: Confidential deal notes in `/opportunities/{opportunityId}/private/{docId}` are strictly restricted to the business owner, admins, or users with a verified connection.

## 2. The "Dirty Dozen" Payloads (Adversarial Tests)
1. **Self-Suspension / Admin Escalation on Signup**: Creating `/users/attacker` with `status: "suspended"` or `activeRole: "admin"`. -> **PERMISSION_DENIED**
2. **Shadow Field Injection**: Creating `/products/p1` with an extra undeclared field `featuredOverride: true`. -> **PERMISSION_DENIED**
3. **ID Poisoning**: Reading or creating `/businesses/<1500-char-junk-string>`. -> **PERMISSION_DENIED**
4. **PII Blanket Read**: Signed-in user `u2` attempting `get` or `list` on `/users/u1` containing email/mobile. -> **PERMISSION_DENIED**
5. **Fake Owner Spoofing**: User `u2` creating a product claiming `ownerId: "u1"` for `u1`'s business. -> **PERMISSION_DENIED**
6. **Orphan Product Creation**: Creating `/products/p2` referencing non-existent `businessId: "nonexistent_biz"`. -> **PERMISSION_DENIED**
7. **Status Shortcutting on Job Application**: Applicant creating `/job_applications/a1` with `status: "Accepted"`. -> **PERMISSION_DENIED**
8. **Terminal State Tampering**: Business owner attempting to change a job application from `"Accepted"` back to `"Rejected"`. -> **PERMISSION_DENIED**
9. **Unauthorized Messaging**: User `u3` sending a message in `/messages/m1` referencing a fake `connectionId` where `u3` is not a participant. -> **PERMISSION_DENIED**
10. **Duplicate Review Bypass**: User `u1` creating `/reviews/random_id_123` instead of deterministic `product_p1_u1`. -> **PERMISSION_DENIED**
11. **Timestamp Forgery**: Creating a sales record with backdated `createdAt` instead of `request.time`. -> **PERMISSION_DENIED**
12. **Unverified Email Admin Spoof**: Calling an admin action with `email_verified: false`. -> **PERMISSION_DENIED**
