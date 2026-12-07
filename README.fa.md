<p align="center">
  <img src="docs/banner.png" alt="Mailglass" width="100%">
</p>

<p align="center">
  <a href="https://github.com/hoseininjast/mailglass/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/hoseininjast/mailglass?style=flat-square&color=4338ca&label=release"></a>
  <a href="https://github.com/hoseininjast/mailglass/actions/workflows/ci.yml"><img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/hoseininjast/mailglass/ci.yml?branch=main&style=flat-square&label=tests"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/github/license/hoseininjast/mailglass?style=flat-square&color=0891b2"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/manifest-V3-0e7490?style=flat-square">
  <img alt="No tracking" src="https://img.shields.io/badge/tracking-none-15803d?style=flat-square">
</p>

<div dir="rtl">

# Mailglass — اعلان ایمیل‌های خوانده‌نشده برای Gmail

[دانلود](https://github.com/hoseininjast/mailglass/releases/latest) · [English](README.md) · [حریم خصوصی](PRIVACY.md) · [تغییرات](CHANGELOG.md) · [مجوز MIT](LICENSE)

**Mailglass** یک افزونه‌ی رایگان و متن‌باز برای کروم است که **همه‌ی** حساب‌های Gmail شما را هم‌زمان زیر نظر دارد: شمارنده‌ی ایمیل‌های خوانده‌نشده روی نوار ابزار، یک پنجره برای خواندن و مرتب کردن ایمیل‌ها، و اعلان دسکتاپ برای پیام‌های جدید. تعداد حساب‌ها نامحدود است، همه‌ی پوسته‌ها رایگان‌اند و هیچ ردیابی‌ای در کار نیست.

این افزونه جایگزینی رایگان برای ابزارهایی است که حساب‌های اضافه و پوسته‌هایشان را پولی کرده‌اند.

> Mailglass پروژه‌ای مستقل است و هیچ ارتباطی با Google ندارد. Gmail علامت تجاری Google LLC است.

<p align="center">
  <img src="docs/screenshots/popup-light.png" width="280" alt="پنجره‌ی Mailglass با پوسته‌ی روشن">
  <img src="docs/screenshots/popup-reader.png" width="280" alt="خواندن پیام داخل افزونه">
  <img src="docs/screenshots/compose.png" width="280" alt="نوشتن ایمیل جدید">
  <img src="docs/screenshots/side-panel.png" width="240" alt="حالت پنل کناری">
</p>

## امکانات

**بررسی و اعلان**
- همه‌ی حساب‌های Gmail که در این پروفایل کروم وارد شده‌اید خودکار پیدا می‌شوند. رمز عبور و تنظیمات لازم نیست.
- عدد خوانده‌نشده‌ها روی آیکون نوار ابزار (حداکثر ‎999+‎). هنگام خطا قرمز می‌شود و اگر وارد نشده باشید `?` خاکستری نمایش داده می‌شود.
- بررسی هر ۱ تا ۱۵ دقیقه، و هر بار که پنجره را باز می‌کنید.
- اعلان دسکتاپ برای ایمیل جدید. اولین بررسی بعد از نصب بی‌صداست تا سیل اعلان نیاید. اگر بیش از سه پیام با هم برسد، در یک اعلان جمع می‌شوند.
- دکمه‌های «خوانده شد» و «بایگانی» داخل اعلان.
- حالت «مزاحم نشوید» برای یک ساعت یا تا فردا.

**پنجره‌ی افزونه**
- حساب‌ها در یک ردیف قابل اسکرول نمایش داده می‌شوند، هر کدام با رنگ و تعداد خودش. به‌جای آدرس کامل فقط بخش قبل از `@` نمایش داده می‌شود، مگر اینکه برای حساب اسم بگذارید.
- با کلیک، پیام داخل همین پنجره باز و خودکار خوانده‌شده می‌شود. «علامت خوانده‌نشده» و «باز کردن در Gmail» یک کلیک فاصله دارند.
- عملیات روی هر پیام: خوانده‌شده، بایگانی، گزارش اسپم و حذف.
- «همه خوانده‌شده» برای هر حساب، با یک کلیک تأیید.
- اگر Gmail API را وصل کنید: متن کامل پیام و پاسخ سریع داخل همین پنجره.
- **نوشتن ایمیل جدید داخل خود افزونه:** انتخاب حساب فرستنده، گیرنده، رونوشت و رونوشت مخفی، موضوع و متن، با پیش‌نویسی که خودکار حفظ می‌شود. ارسال از طریق Gmail API انجام می‌شود؛ بدون آن، «ادامه در Gmail» صفحه‌ی نوشتن Gmail را با همه‌ی متن‌ها باز می‌کند.
- جست‌وجو در Gmail از پایین پنجره.
- **حالت پنل کناری:** همین رابط کنار صفحه باز می‌ماند و موقع گشت‌وگذار بسته نمی‌شود. از تنظیمات یا دکمه‌ی پنل کناری در پنجره فعال می‌شود.
- اندازه‌ی ثابت، قابل استفاده با کیبورد، فارسی و انگلیسی با راست‌به‌چپ کامل.

**ظاهر**
- طراحی شیشه‌ای با ۶ پوسته به‌اضافه‌ی «مطابق سیستم» (روشن، کاغذی، تیره، مشکی AMOLED، جنگلی، کنتراست بالا) و ۶ رنگ تأکیدی.
- روی سیستم‌های ضعیف هم روان است. کلید «افکت شیشه‌ای» همه‌چیز را ساده و یکدست می‌کند.
- کنتراست WCAG AA برای همه‌ی ترکیب‌ها با تست بررسی شده است.

## نصب

1. فایل `mailglass-vX.Y.Z.zip` را از [آخرین نسخه](https://github.com/hoseininjast/mailglass/releases/latest) دانلود کنید و در پوشه‌ای که نگه می‌دارید از حالت فشرده خارج کنید.
2. `chrome://extensions` را باز کنید و **Developer mode** را روشن کنید:

<img src="docs/screenshots/install-1-developer-mode.png" width="640" alt="کلید Developer mode">

3. روی **Load unpacked** بزنید و پوشه‌ای را که `manifest.json` دارد انتخاب کنید:

<img src="docs/screenshots/install-2-load-unpacked.png" width="640" alt="دکمه‌ی Load unpacked">

4. Mailglass در لیست ظاهر می‌شود. روشن بماند:

<img src="docs/screenshots/install-3-loaded.png" width="640" alt="کارت Mailglass">

5. از آیکون پازل در نوار ابزار کروم، کنار Mailglass روی سنجاق بزنید.

برای نصب از سورس: ریپو را clone کنید و در مرحله‌ی ۳ پوشه‌ی `extension` را انتخاب کنید.

**به‌روزرسانی:** فایل‌ها را جایگزین کنید و در `chrome://extensions` دکمه‌ی **Reload** را بزنید. افزونه را حذف نکنید، چون حذف همه‌ی داده‌هایش را پاک می‌کند.

## شروع به کار

1. در همین پروفایل کروم وارد همه‌ی حساب‌های Gmail که می‌خواهید شوید.
2. روی آیکون Mailglass بزنید. حساب‌ها ظرف چند ثانیه نمایش داده می‌شوند.
3. اختیاری: در تنظیمات (آیکون چرخ‌دنده) پوسته را انتخاب کنید، برای حساب‌ها اسم و رنگ بگذارید، یا Gmail API را راه بیندازید.

## دو روش انجام عملیات

| | روش سریع (پیش‌فرض، بدون تنظیمات) | Gmail API (اختیاری) |
| --- | --- | --- |
| چطور | همان نوع درخواستی که صفحه‌ی خود Gmail می‌فرستد | API رسمی گوگل با Client ID خودتان |
| خوانده‌شده، بایگانی، اسپم، حذف | بله | بله |
| همه خوانده‌شده | فقط پیام‌های داخل فید (حداکثر ۲۰) | همه‌ی خوانده‌نشده‌های inbox |
| متن کامل و پاسخ | خیر (فقط پیش‌نمایش) | بله |
| پایداری | **غیررسمی**؛ در تست خود ما روی Gmail فعلی کار نکرد | پایدار و رسمی |

در حالت **خودکار** اول روش سریع امتحان می‌شود و نتیجه با فید بررسی می‌شود. اگر کار نکرده باشد و حساب وصل باشد، از Gmail API استفاده می‌شود. «حذف» پیام را به سطل زباله می‌برد و تا ۳۰ روز قابل برگشت است.

## راه‌اندازی Gmail API (اختیاری، حدود ۵ دقیقه)

1. در [Google Cloud](https://console.cloud.google.com/projectcreate) یک پروژه با نام `Mailglass` بسازید.
2. [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) را Enable کنید.
3. در [Google Auth Platform](https://console.cloud.google.com/auth/overview) روی Get started بزنید:
   - نام اپ `Mailglass` باشد. Gmail یا Google در اسم نباشد.
   - ایمیل پشتیبانی و تماس: ایمیل خودتان.
   - Audience را روی **External** بگذارید.
   - لوگو را خالی بگذارید.
4. در [Data Access](https://console.cloud.google.com/auth/scopes) دسترسی `https://www.googleapis.com/auth/gmail.modify` را اضافه و ذخیره کنید.
5. در [Audience](https://console.cloud.google.com/auth/audience) یکی از این دو را انتخاب کنید:
   - **Testing:** ایمیل‌هایتان را در Test users اضافه کنید. هر ۷ روز یک تأیید لازم است.
   - **Publish:** لینک صفحه‌ی اصلی و سیاست حریم خصوصی را از GitHub Pages همین ریپو در Branding بگذارید. وقتی گوگل گفت بازبینی لازم است، **چیزی نفرستید**. برای استفاده‌ی شخصی کافی است و فقط بار اول هشدار «unverified app» می‌آید (Advanced و بعد ادامه).
6. در [Clients](https://console.cloud.google.com/auth/clients) یک کلاینت **Web application** بسازید با آدرس بازگشت:

<div dir="ltr">

```
https://plcmjlfgdnbjeholilecojpfmfkkhpde.chromiumapp.org/
```

</div>

7. Client ID را در تنظیمات Mailglass، بخش عملیات، وارد و ذخیره کنید. حساب‌هایی که قبلاً تأیید کرده بودید خودکار وصل می‌شوند. برای بقیه «وصل کردن برای عملیات» را بزنید.

<img src="docs/screenshots/setup-client-id.png" width="600" alt="بخش عملیات در تنظیمات">

## تنظیمات

- **حساب‌ها:** روشن/خاموش، نام نمایشی، رنگ، اتصال به Gmail API، فراموش کردن حساب خارج‌شده.
- **عملیات:** باز کردن پیام داخل افزونه، خوانده‌شده هنگام باز کردن، روش انجام عملیات، Client ID.
- **ظاهر:** پوسته، رنگ تأکیدی، باز شدن به‌صورت پاپ‌آپ یا پنل کناری، افکت شیشه‌ای.
- **بررسی:** فاصله‌ی بررسی و اعلان دسکتاپ.
- **پشتیبان:** خروجی و ورودی همه‌ی تنظیمات در یک فایل.
- **گزارش بررسی‌ها:** ۳۰ بررسی آخر، برای پیدا کردن علت دیر رسیدن ایمیل.

## حریم خصوصی و مجوزها

- **داده‌ها:** هیچ داده‌ای جز درخواست به سرورهای خود گوگل از مرورگر خارج نمی‌شود: `mail.google.com`، و فقط در صورت اتصال API، `accounts.google.com` و `gmail.googleapis.com`. آمارگیری، تله‌متری و ردیابی در کار نیست. جزئیات در [PRIVACY.md](PRIVACY.md).
- **`alarms`، `notifications` و `storage`:** برای بررسی دوره‌ای، اعلان، و ذخیره‌ی تنظیمات روی همین دستگاه.
- **`cookies`:** فقط برای روش سریع، و فقط برای `mail.google.com`.
- **`sidePanel`:** برای حالت پنل کناری.
- **`identity` و دسترسی به `gmail.googleapis.com`:** فقط برای Gmail API اختیاری.

## رفع مشکل

| مشکل | راه حل |
| --- | --- |
| حسابی نمایش داده نمی‌شود | در همین پروفایل کروم وارد Gmail شوید. |
| ایمیل جدید دیر نمایش داده می‌شود | در تنظیمات «گزارش بررسی‌ها» را ببینید. |
| «روش سریع کار نکرد» | Gmail API را راه بیندازید و حساب را وصل کنید. |
| «ورود منقضی شده» | دوباره «وصل کردن برای عملیات» را بزنید. در حالت Testing هر ۷ روز لازم است. |
| تنظیمات بعد از نصب دوباره پاک شد | فایل پشتیبان را وارد کنید، یا فقط Client ID را دوباره وارد کنید. |

## محدودیت‌ها

- فید Atom جیمیل API رسمی نیست و گوگل ممکن است عوضش کند.
- فقط inbox و حداکثر ۲۰ گفت‌وگوی اخیر را نشان می‌دهد. Gmail گفت‌وگوها را می‌شمارد، نه تک‌تک پیام‌ها.
- روش سریع غیررسمی است.
- Snooze امکان‌پذیر نیست، چون API ندارد.

## توسعه

ابزار build و وابستگی ندارد. با `npm test` تست‌ها اجرا می‌شوند و با `sh scripts/pack.sh` فایل zip ساخته می‌شود. جزئیات کامل در [README انگلیسی](README.md#development) آمده است.

## مجوز

[MIT](LICENSE)

</div>
