# Portfolio Security Specification

## 1. Data Invariants
1. **Owner-Only Mutations**: Only an authenticated Google account with `email_verified == true` and an email matching Arjun Selvam's bootstrapped owner emails (`arjunselvam0618@gmail.com`, `arjun.selvam18@gmail.com`) or an existing `/admins/{uid}` document can create, update, or delete portfolio data (`portfolioProfile`, `skills`, `codingProfiles`, `projects`, `educationProfile`, `semesters`, `certificates`, `resumeDoc`).
2. **PII Isolation (`contactMessages`)**: Visitor contact inquiries can be created by visitors with strict field bounds, but `get`, `list`, and `delete` are strictly restricted to `isAdmin()`. Visitors cannot read other visitors' messages.
3. **Public List Enforcement**: Public collections (`skills`, `codingProfiles`, `projects`, `semesters`, `certificates`) enforce `resource.data.isPublic == true || isAdmin()` on `allow list` so unauthenticated list queries are bound to public records.
4. **URL Safety**: All URL fields (`githubUrl`, `liveUrl`, `imageUrl`, `fileUrl`, `marksheetUrl`, `certificateUrl`, `profileUrl`, `avatarUrl`) enforce length limits and allow only `https://`, `http://`, `/src/assets/`, or empty string `""` (blocking `javascript:` URI injection).
5. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on create and update.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/portfolioProfile/main` (`{ name: "Hacker" }`).
2. Signed-in non-admin user updating `/educationProfile/main` CGPA (`{ currentCgpa: "10.0" }`).
3. Admin email claim spoofed with `email_verified: false` creating `/projects/fake`.
4. Shadow field injection on `/projects/smartbus-ai` adding `{ isVerifiedAdmin: true }`.
5. Oversized ID poisoning on `/skills/{1500-char-id}` (`resource exhaustion`).
6. Oversized string payload (`200KB` bio) in `/portfolioProfile/main`.
7. Client-forged timestamp (`createdAt: "2020-01-01T00:00:00Z"`) on `/certificates/cert-1`.
8. Mutating immutable `createdAt` during update on `/projects/smartbus-ai`.
9. Unauthenticated `list` or `get` read on `/contactMessages` (PII leak).
10. Visitor attempting `update` or `delete` on `/contactMessages/{msgId}`.
11. XSS URI injection (`liveUrl: "javascript:alert(1)"`) on `/projects/smartbus-ai`.
12. Self-privilege escalation by a visitor writing `/admins/{uid}` (`{ role: "admin" }`).
