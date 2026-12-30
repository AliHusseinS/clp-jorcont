# لوحة التحكم المركزية — منصة فضاء الباحث العراقي

واجهة لوحة التحكم الإدارية المعزولة المستضافة على GitHub Pages عبر النطاق `jorcpl.physplan.com`.

## الأمان والعزل
- هذا المستودع يحتوي **فقط** على ملفات الواجهة الثابتة (`index.html`, `styles.css`, `admin.js`, `CNAME`, `robots.txt`).
- لا يحتوي هذا المستودع على أي كلمات مرور أو مفاتيح API أو بيانات قواعد بيانات أو أسرار.
- جميع عمليات المصادقة، التشفير (`PBKDF2-SHA256` و `AES-256-GCM`)، المصادقة الثنائية (`Google Authenticator 2FA`)، الجلسات (`HttpOnly; Secure; SameSite=Strict`)، وقواعد بيانات **Cloudflare D1** تعمل بالكامل في الخلفية المعزولة عبر مسار Cloudflare Worker المحمي `jorcpl.physplan.com/api/*`.
