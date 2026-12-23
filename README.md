# IT Assist Bot

> **ลิงก์เข้าใช้งานเว็บไซต์จริง (Live Demo):** https://chat-bot.deratik3.workers.dev
> **ผู้จัดทำ / แอดมิน / ผู้ดูแลระบบ:** นายเสกสรร คงมี

Responsive Web Chatbot สำหรับช่วยตอบคำถามทั่วไปและแก้ปัญหาด้านเทคโนโลยี/ไอทีภายในองค์กร ขับเคลื่อนด้วย **Google Gemini API** และออกแบบมาให้เก็บโค้ดบน **GitHub** พร้อม Deploy บน **Cloudflare Workers (Static Assets)** โดยซ่อน `GEMINI_API_KEY` ไว้ฝั่งเซิร์ฟเวอร์อย่างปลอดภัย

## ฟีเจอร์หลัก

- **ไม่ต้องล็อกอิน:** เปิดใช้งานได้ทันทีทั้งบนคอมพิวเตอร์ แท็บเล็ต และสมาร์ทโฟน
- **แชทโต้ตอบต่อเนื่อง (Multi-turn):** จำบริบทการคุยในรอบปัจจุบัน พร้อมปุ่มเริ่มแชทใหม่
- **ตอบแบบไหลต่อเนื่อง (Streaming):** แสดงข้อความทีละส่วนแบบเรียลไทม์, ปุ่มหยุดการตอบ, จัดรูปแบบ Markdown / โค้ด และปุ่มคัดลอกคำตอบ/โค้ด
- **หมวดหมู่คำถามแนะนำ:** Wi-Fi, Printer, Email และ Software (ปรับแก้ไขได้ที่ `worker/config.ts`)
- **แนบรูปภาพหน้าจอ Error:** รองรับอัปโหลดและวางภาพจาก Clipboard (PNG, JPEG, WebP) พร้อมย่อขนาดและล้างข้อมูล EXIF อัตโนมัติฝั่งเบราว์เซอร์
- **ประวัติแชทในเครื่องผู้ใช้:** เก็บไว้ใน `localStorage` ของเบราว์เซอร์ ไม่บันทึกแชทบนเซิร์ฟเวอร์
- **ธีมองค์กร Light / Dark Mode:** โทนสีน้ำเงิน-ขาวสุภาพ พร้อมปุ่มสลับโหมด

## มาตรการลดความเสี่ยงด้านความปลอดภัย

- **ซ่อน API Key ฝั่งเซิร์ฟเวอร์ 100%:** ส่งผ่าน header `x-goog-api-key` บน Cloudflare Worker เท่านั้น ไม่ส่งไปยังหน้าเว็บ และไม่ commit ลง GitHub
- **ตรวจสอบไฟล์รูปภาพจริง (Magic Bytes):** ยอมรับเฉพาะ PNG, JPEG และ WebP จริง จำกัดขนาดสูงสุด 4 MB ต่อภาพ
- **จำกัดอัตราการใช้งาน & ขนาดข้อมูล:** Rate Limit ต่อ IP/นาที, จำกัดความยาวข้อความ, จำกัดจำนวนประวัติแชท และจำกัดขนาด Request Body แบบอ่านทีละ chunk
- **ตรวจสอบ Origin / CORS & Security Headers:** `CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`
- **ป้องกัน XSS ใน Markdown:** ไม่เปิดใช้ raw HTML และกรองเฉพาะลิงก์ `http:`, `https:`, `mailto:`
- **ไม่บันทึกแชทลง Server Log:** ปิด `observability` เป็นค่าเริ่มต้น และมีแถบคำเตือนไม่ให้ผู้ใช้ส่งรหัสผ่าน/OTP/ข้อมูลความลับลงในแชท

> **ข้อควรทราบด้านความเป็นส่วนตัว:** Gemini API แบบฟรีเหมาะสำหรับการทดลองใช้งานกับข้อมูลทั่วไปที่ไม่ใช่ความลับ หากต้องการใช้งานจริงกับข้อมูลอ่อนไหวขององค์กร แนะนำให้อัปเกรดเป็น Paid Tier ใน Google AI Studio และเปิดใช้ **Cloudflare Access** (ฟรีสูงสุด 50 ผู้ใช้)

---

## การเตรียมเครื่องและทดสอบในเครื่อง (Local Development)

ต้องติดตั้ง **Node.js LTS (แนะนำ v22+)** และ **Git** ก่อนเริ่มใช้งาน

```bash
# 1. ติดตั้ง Dependencies
npm install

# 2. สร้างไฟล์ Secrets สำหรับรัน Worker ในเครื่อง (ห้าม commit ไฟล์นี้!)
copy .dev.vars.example .dev.vars
# เปิดไฟล์ .dev.vars แล้วใส่ GEMINI_API_KEY จาก Google AI Studio

# 3. ตรวจสอบ Type, Unit Tests และ Build
npm run check

# 4. รันฝั่ง Backend Worker (พอร์ต 8787)
npm run dev:worker

# 5. เปิดอีกเทอร์มินัลแล้วรันฝั่ง Frontend (พอร์ต 5173)
npm run dev
```

หรือหากต้องการทดสอบแบบรวมทั้งหน้าเว็บและ API บนพอร์ตเดียว:

```bash
npm run build
npm run dev:worker
```

---

## การอัปโหลดขึ้น GitHub

Repository ปลายทาง: `https://github.com/Ulf-01/chat-bot.git`

```bash
git init
git branch -M main
git remote add origin https://github.com/Ulf-01/chat-bot.git

# ตรวจสอบก่อน commit ว่าไม่มีไฟล์ .env หรือ .dev.vars ติดไป
git status

git add .
git commit -m "feat: initial IT Assist Bot for Cloudflare Workers"
git push -u origin main
```

---

## การ Deploy ขึ้น Cloudflare Workers (ฟรี)

1. สร้าง **Gemini API Key** ที่ [Google AI Studio](https://aistudio.google.com/apikey)
2. สมัครและเข้าสู่ระบบ [Cloudflare Dashboard](https://dash.cloudflare.com/) (แพ็กเกจฟรี ไม่ต้องผูกบัตรเครดิต)
3. ไปที่ **Workers & Pages → Create → Connect to Git** แล้วเลือก Repo `Ulf-01/chat-bot`
4. ตั้งค่า Build:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
5. หลังสร้างเสร็จ ไปที่ **Settings → Variables and Secrets** แล้วเพิ่ม:
   - `GEMINI_API_KEY` — เลือกประเภท **Secret** (เข้ารหัสและซ่อนจากหน้าเว็บ)
   - *(ไม่บังคับ)* `GEMINI_MODEL` — ค่าเริ่มต้นคือ `gemini-3.8-flash` (เปลี่ยนรุ่นโมเดลได้ตลอดโดยไม่ต้องแก้โค้ด)
   - *(ไม่บังคับ)* `IT_SUPPORT_CONTACT` — ใส่เบอร์ภายใน/อีเมล/LINE ของทีม IT Support
   - *(ไม่บังคับ)* `RATE_LIMIT_PER_MIN` — ค่าเริ่มต้น `15`
6. *(แนะนำเพื่อลดความเสี่ยงเพิ่ม)* ใน Cloudflare Dashboard สามารถตั้งค่า **Security → WAF → Rate limiting rules** สำหรับ path `/api/chat` และเปิดใช้ **Zero Trust → Access** หากต้องการจำกัดการเข้าถึงเฉพาะอีเมลองค์กร (ฟรีสูงสุด 50 คน)

---

## ตัวแปรตั้งค่าที่สำคัญ

| ตัวแปร | ค่าเริ่มต้น | คำอธิบาย |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(จำเป็น)* | Secret API Key จาก Google AI Studio |
| `GEMINI_MODEL` | `gemini-3.8-flash` | รุ่นโมเดล Gemini |
| `APP_NAME` | `IT Assist Bot` | ชื่อแชทบอทบนหน้าเว็บ |
| `IT_SUPPORT_CONTACT` | *(ว่าง)* | ข้อความช่องทางติดต่อทีม IT Support |
| `ALLOWED_ORIGINS` | *(same-origin)* | รายชื่อ Origin เพิ่มเติมที่อนุญาต (คั่นด้วย `,`) |
| `RATE_LIMIT_PER_MIN` | `15` | จำนวนคำขอสูงสุดต่อ IP ต่อนาที (ต่อ Worker isolate) |
| `MAX_MESSAGE_LENGTH` | `4000` | จำนวนตัวอักษรสูงสุดต่อข้อความ |
| `MAX_HISTORY_MESSAGES` | `12` | จำนวนข้อความย้อนหลังสูงสุดต่อรอบ |
| `MAX_IMAGE_BYTES` | `4194304` (4 MB) | ขนาดรูปภาพสูงสุดที่รับได้ |

---

## โครงสร้างโปรเจกต์

```text
├── public/               # Static headers (CSP/Security) และ favicon
├── shared/               # Types และ Validation (MIME + Magic bytes + XSS URL check)
├── src/                  # React + Vite + Tailwind CSS Frontend
│   ├── components/       # Sidebar, MessageBubble, MarkdownContent, SuggestedPrompts, Composer
│   ├── hooks/            # useChatStorage (localStorage), useTheme (Light/Dark)
│   └── lib/              # SSE client, Image resize & EXIF stripping
├── worker/               # Cloudflare Worker (Hono API + Gemini SSE stream + Security)
├── tests/                # Validation & security unit tests (node --test)
└── wrangler.jsonc        # การตั้งค่า Cloudflare Workers + Static Assets
```
