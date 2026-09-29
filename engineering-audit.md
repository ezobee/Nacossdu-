# Critical Engineering Analysis & Architecture Audit
## NACOS SDU Web Platform & Student Portal

---

## 1. Executive Technical Summary
This audit provides an unvarnished engineering review of the current NACOS SDU production codebase. It pinpoints failure modes under high concurrent load, identifies unhandled edge cases during campus-wide clearance periods, and highlights architectural components that require refactoring or simplification.

---

## 2. What Will Break Under Real-World Campus Usage

### 2.1 Password Security & Plaintext Fallbacks in `public.students`
- **Failure Mode**: Student passwords are currently stored in `public.students` with plaintext or simple hash fallbacks without dedicated server-side bcrypt / argon2 salting on insert.
- **Risk & Impact**: If a malicious actor inspects network payloads or leverages open client-side database queries, student passwords could be compromised across the university.
- **Remediation**: Migrate student authentication entirely to Supabase Auth (`supabase.auth.signUp` / `signInWithPassword`) using email or synthetic emails (e.g. `matric@student.nacossdu.org`) to benefit from GoTrue's built-in bcrypt hashing and rate limiting.

### 2.2 Client-Side FinSec Code Validation Exposure
- **Failure Mode**: Verification codes (`finsec_verification_codes`) are currently selected and verified on the client side via public anon keys.
- **Risk & Impact**: Any student with basic browser DevTools knowledge can query the `finsec_verification_codes` table (`supabaseClient.from('finsec_verification_codes').select('*')`) and obtain the active authorization code (`FINSEC2026`), bypassing the Financial Secretary entirely.
- **Remediation**: 
  - Restrict `finsec_verification_codes` RLS policy to `TO authenticated` only.
  - Execute dues verification via a Postgres Database Function (RPC) with `SECURITY DEFINER`:
    ```sql
    CREATE OR REPLACE FUNCTION verify_dues_payment(p_payment_id UUID, p_code TEXT)
    RETURNS BOOLEAN
    LANGUAGE plpgsql
    SECURITY DEFINER
    AS $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM finsec_verification_codes WHERE code = p_code AND is_active = true) THEN
        RAISE EXCEPTION 'Invalid authorization code';
      END IF;
      UPDATE dues_payments 
      SET status = 'VERIFIED', verified_by_code = p_code, verified_at = NOW() 
      WHERE id = p_payment_id;
      RETURN true;
    END;
    $$;
    ```

### 2.3 `visibilitychange` Auto-Logout Frustration
- **Failure Mode**: The dashboard currently calls `logoutStudent()` immediately whenever `document.visibilityState === 'hidden'`.
- **Risk & Impact**: On mobile devices, switching apps to check a bank transfer reference number or taking a phone call triggers `visibilitychange === 'hidden'`, immediately wiping the student's session and forcing them to re-login.
- **Remediation**: Replace immediate tab-switching logout with an inactivity timeout (e.g., 15–30 minutes) using timestamp diffs in `sessionStorage`.

### 2.4 Lack of Connection Pooling During Peak Clearance Rush
- **Failure Mode**: During the final week of exam clearance, hundreds of students concurrently upload receipts and poll the dashboard.
- **Risk & Impact**: Direct REST requests against Postgres without Supabase Supavisor connection pooling or CDN caching may exhaust connection limits and return HTTP 503 errors.

---

## 3. Missing Edge Cases

| Area | Missing Edge Case | Impact | Solution |
| :--- | :--- | :--- | :--- |
| **Dues Submission** | Multiple pending submissions for the same session. | A student can spam multiple transfer proofs for the same academic session, bloating the FinSec review queue. | Add a unique composite constraint on `(student_id, session)` for non-rejected payments or query existing `PENDING` states before insert. |
| **Receipt Upload** | Uploading oversized or corrupted files (>10MB). | Mobile browser memory crash or Supabase storage rejection without clear user feedback. | Add strict client-side validation for file size (`file.size <= 10 * 1024 * 1024`) and MIME types before dispatching to storage. |
| **Matric Number Mutation** | Student edits `matric_no` in profile after submitting payment. | FinSec verifies old matric number, causing discrepancy with university exam clearance rosters. | Lock the `matric_no` input field in profile editing once the student account is created. |
| **Network Drops During PDF Synthesis** | Network drop or font load failure while executing `html2pdf.js`. | PDF renders with blank text or broken layout. | Pre-load fonts and asset images as base64 data URIs before passing the DOM node to `html2pdf()`. |
| **Academic Session Formatting** | Students inputting unstructured custom sessions (e.g., `25/26` or `2025-2026`). | Inconsistent session filtering in administrative tables. | Normalize session strings with regex validation (`^\d{4}\/\d{4}$`) on submit. |

---

## 4. Components That Are Over-Engineered

1. **Dual Session Caches (`sessionStorage` + `localStorage` + Memory)**:
   - *Issue*: Synchronizing across `sessionStorage`, `localStorage`, and multiple fallback array keys (`nacos_demo_dues_...`, `nacos_avatar_...`) introduces state desynchronization bugs.
   - *Fix*: Standardize on Supabase Auth session tokens with a single `nacos_student_session` key.

2. **Client-Side Fallback Credential Arrays**:
   - *Issue*: Embedding extensive arrays of hardcoded mock admins, excos, and fallback passwords inside JavaScript files increases bundle size and leaks administrative email conventions.
   - *Fix*: Rely solely on Supabase database tables with structured offline error toast notifications.

3. **Multiple Fragmented Table Schemas for Minor UI Settings**:
   - *Issue*: Having separate ad-hoc storage structures for social media handles and contacts creates redundant network requests.
   - *Fix*: Store association settings inside a single structured `website_settings` JSONB key-value table.
