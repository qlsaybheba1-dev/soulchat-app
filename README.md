# سول شات — الحزمة الكاملة (خادم Render + تطبيق أندرويد APK / AAB لمتجر Google Play)

تحتوي هذه الحزمة على كل ما تحتاجه لتشغيل التطبيق عبر الإنترنت وتحويله إلى تطبيق أندرويد جاهز للتثبيت والنشر:

## 1. رفع المشروع على GitHub
1. أنشئ مستودعاً (Repository) جديداً على [GitHub](https://github.com) باسم `soulchat-app`.
2. ارفع **جميع** ملفات ومجلدات `soulchat-app` (تأكد من تضمين مجلد `.github` المخفي).

## 2. تشغيل الخادم أونلاين مجاناً عبر Render
1. ادخل إلى [Render](https://render.com) وسجّل الدخول بحساب GitHub.
2. اختر **New +** -> **Web Service** واربطه بمستودع `soulchat-app` (سيقرأ إعدادات `render.yaml` و`package.json` تلقائياً).
3. (اختياري لتسجيل الدخول بجوجل) أضف متغير البيئة `GOOGLE_CLIENT_ID` في إعدادات Render، وأضف رابط Render النهائي داخل **Google Cloud Console**.
4. بعد اكتمال النشر، انسخ رابط موقعك الجديد (مثل `https://soulchat-voice-app.onrender.com`).

## 3. تحديث رابط الخادم وبناء ملف الأندرويد (`.apk` و `.aab`) تلقائياً
1. افتح ملف `capacitor.config.json` في المستودع وعدّل قيمة `"url"` لتطابق رابط Render الخاص بك.
2. في مستودعك على GitHub، افتح تبويب **Actions** ثم اختر **Build Android APK & AAB** واضغط **Run workflow**.
3. بعد انتهاء البناء (حوالي دقيقتين)، ستجد في أسفل الصفحة ملفين جاهزين للتنزيل:
   - `soulchat-android-apk`: ملف `.apk` لتجربته وتثبيته مباشرة على أي هاتف أندرويد.
   - `soulchat-google-play-aab`: ملف `.aab` المخصص للرفع على **Google Play Console** (بعد توقيعه بمفتاح النشر الخاص بك في Android Studio أو Play App Signing).
