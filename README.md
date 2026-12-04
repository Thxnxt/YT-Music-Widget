# YT Music Widget

วิดเจ็ตการ์ด "กำลังเล่น" สำหรับ YouTube Music บน Windows 10 ลอยอยู่บนเดสก์ท็อป เลือกมุมได้ ซ่อน/แสดงได้
A glass "now playing" card for YouTube Music on Windows 10. Pick a screen corner, show or hide it.

มี 2 ส่วน / Two parts:

- `widget/` แอป Electron (ตัววิดเจ็ต) / the Electron widget app
- `extension/` ส่วนขยาย Opera อ่านเพลงจากแท็บ music.youtube.com เท่านั้น / Opera extension that reads only the music.youtube.com tab

ส่วนขยายส่งข้อมูลเข้าแอปผ่านพอร์ตในเครื่อง (`127.0.0.1:47821`) เท่านั้น ต้องมี pairing token ตรงกันจึงรับข้อมูล
The extension talks to the app over `127.0.0.1:47821` only, and the pairing token must match.

## ติดตั้ง / Install

### 1. วิดเจ็ต / Widget

ดาวน์โหลด `YT-Music-Widget-Setup-<เวอร์ชัน>.exe` จากหน้า [Releases](https://github.com/Thxnxt/YT-Music-Widget/releases) แล้วดับเบิลคลิก (ติดตั้งให้ผู้ใช้ปัจจุบัน ไม่ต้องใช้สิทธิ์ admin) / Download the installer from the Releases page and run it. (ไฟล์ไม่ได้เซ็นชื่อ Windows SmartScreen อาจเตือน "unknown publisher" ให้กด More info → Run anyway)

รันจากซอร์สโค้ด / Run from source (ต้องมี [Node.js](https://nodejs.org) LTS) ในโฟลเดอร์ `widget`:

```
npm install
npm start
```

สร้างตัวติดตั้งเอง / Build yourself (บน Windows): `npm run dist` (installer) หรือ `npm run dist:portable` (portable exe — ไม่อัปเดตอัตโนมัติ / no auto-update)

เมื่อเปิดแล้วจะมีไอคอนที่ system tray (มุมล่างขวาข้างนาฬิกา อาจต้องกดลูกศรเพื่อขยาย)

### 2. ส่วนขยาย Opera / Opera extension

1. เปิด `opera://extensions`
2. เปิด **Developer mode** (โหมดนักพัฒนา)
3. คลิกขวาไอคอนวิดเจ็ตที่ tray → **Open extension folder** แล้วกด **Load unpacked** เลือกโฟลเดอร์ที่เปิดขึ้น (ทำครั้งเดียว วิดเจ็ตจะอัปเดตไฟล์ในโฟลเดอร์นี้ให้เอง) / Tray → **Open extension folder**, then **Load unpacked** and pick that folder (once; the widget keeps it up to date)
4. คลิกขวาไอคอนวิดเจ็ตที่ tray → **Copy pairing token**
5. เปิดหน้า Options ของส่วนขยาย (opera://extensions → รายละเอียดของ YT Music Widget Bridge → Extension options) วาง token แล้วกด **Save**

## อัปเดต / Updating

- ติดตั้ง v0.2 ครั้งแรกต้องทำเอง: ปิดโปรแกรม .exe แบบพกพาตัวเก่าและลบทิ้ง (ใช้พอร์ต 47821 และ single-instance lock ร่วมกัน) แล้วติดตั้งจากหน้า Releases — token เดิมยังใช้ได้ / First v0.2 install is manual: close and remove the old portable exe, then run the installer from Releases (your token is kept).
- เวอร์ชันถัดไปอัปเดตเอง: แอปเช็กใน GitHub Releases เป็นระยะ ดาวน์โหลดเบื้องหลัง และติดตั้งเมื่อปิดแอป หรือกด tray → **Restart to update** / Later versions update themselves; install happens when the app quits or from tray **Restart to update**. You can also use tray **Check for updates**.
- ส่วนขยายอัปเดตเอง: ตัวติดตั้งวิดเจ็ตมีส่วนขยายมาด้วย พออัปเดตวิดเจ็ตก็จะวางไฟล์ใหม่ในโฟลเดอร์เดิม แล้วส่วนขยายรีโหลดตัวเองเมื่อเชื่อมต่อกับวิดเจ็ต (ไม่ต้องคัดลอก token ใหม่ ไม่ต้องกดอัปเดตที่หน้า extensions) ข้อแม้: ต้องโหลดจากโฟลเดอร์ที่ tray → Open extension folder เปิดให้ / The extension ships inside the installer; each widget update refreshes that folder and the extension reloads itself. This only works if you loaded the extension from the folder that tray → Open extension folder opens.
- ถ้าเวลาแสดงผิด: tray → **Save debug log** แล้วส่งไฟล์ให้ผู้พัฒนา / If the time looks wrong, use tray **Save debug log** and send the file.

## ใช้งาน / Usage

- เมนู tray: **Show widget** (ติ๊กเพื่อแสดง/ซ่อน), **Corner** (บนซ้าย บนขวา ล่างซ้าย ล่างขวา), **Copy pairing token**, **Check for updates**, **Save debug log**, **Open extension folder**, **Quit**
- ปุ่มลัด `Ctrl+Alt+M` สลับแสดง/ซ่อน
- วิดเจ็ตซ่อนตัวเองเมื่อไม่มีแท็บเพลงที่รายงานอยู่ หรือส่วนขยายไม่ได้เชื่อมต่อ (ถ้าแค่หยุดเพลงชั่วคราว การ์ดจะยังอยู่และ equalizer หยุดขยับ) และคลิกทะลุได้ ไม่รบกวนหน้าต่างอื่น
- การตั้งค่า (มุม แสดง/ซ่อน token) เก็บไว้ในโฟลเดอร์ข้อมูลแอป (โฟลเดอร์ใน `%APPDATA%` ชื่อ `ytm-widget` หรือ `YT Music Widget` ไฟล์ `settings.json`)

## แก้ปัญหา / Troubleshooting

| อาการ | สิ่งที่ลอง |
|---|---|
| วิดเจ็ตไม่ขึ้นเลย | เปิดแอปวิดเจ็ตอยู่ไหม, วาง token ในส่วนขยายแล้วหรือยัง (ต้องตรงกับ tray → Copy pairing token), เล่นเพลงในแท็บ music.youtube.com หรือยัง |
| ขึ้นข้อความว่าพอร์ต 47821 ถูกใช้อยู่ | มีแอปอื่นใช้พอร์ตนี้ หรือเปิดวิดเจ็ตซ้อนสองตัว |
| token ถูกแต่ยังไม่ขึ้น | ลอง reload แท็บ YouTube Music หนึ่งครั้ง. ถ้ายังไม่ขึ้น อาจเป็นเพราะ Opera แจ้ง origin ของส่วนขยายต่างจาก `chrome-extension://` (ดู `widget/src/main/server.js`) หรือส่วนขยายอ่านข้อมูลเพลงไม่ได้ (ดูหมายเหตุด้านล่าง) กรุณารายงานกลับ |
| ชื่อเพลงภาษาไทยเป็นกล่อง | ฟอนต์ไทยของระบบ (Leelawadee UI / Tahoma) ไม่ถูกใช้ รายงานกลับพร้อมภาพหน้าจอ |

หมายเหตุสำหรับผู้พัฒนา: `extension/content.js` อ่าน `navigator.mediaSession` จาก isolated world ของ content script ถ้า Opera อ่าน metadata ไม่ได้ ให้ย้ายการอ่านไปไว้ใน content script แบบ `"world": "MAIN"` แล้วส่งต่อด้วย `window.postMessage`

## ทดสอบ / Tests

```
cd widget && npm test
node --test extension/tests/*.test.js
```

ดูหน้าตาโดยไม่ต้องมีส่วนขยาย: `npm start -- --mock` (หรือ `--mock=long` สำหรับชื่อเพลงยาว)

## เช็กลิสต์ทดสอบบน Windows 10 + Opera / Windows acceptance checklist

ลองตามลำดับแล้วรายงานข้อที่ไม่ผ่านกลับมา:

1. เปิดวิดเจ็ต ไอคอน tray ขึ้น คัดลอก token แล้ววางในตัวเลือกของส่วนขยาย
2. เล่นเพลงใน music.youtube.com: วิดเจ็ตขึ้นที่มุมล่างขวาภายในไม่กี่วินาที ภาพปก ชื่อเพลง ศิลปินถูกต้อง และเวลาเดินตามจริง
3. หยุดเพลง: แท่ง equalizer และเวลาหยุด เลื่อนตำแหน่งเพลง: เวลากระโดดตามภายใน ~2 วินาที
4. เปิดวิดีโอ YouTube ธรรมดาในอีกแท็บแล้วเล่น: วิดเจ็ตต้องไม่เปลี่ยน
5. เลือกแต่ละมุมจากเมนู tray: วิดเจ็ตย้ายตาม จำค่าหลังปิดเปิดใหม่ และไม่ทับแถบงาน (ลองย้ายแถบงานไปขอบอื่นด้วย)
6. `Ctrl+Alt+M` และ tray → Show widget ซ่อน/แสดงได้; คลิกทะลุวิดเจ็ตได้; ไม่โผล่ใน Alt-Tab หรือแถบงาน
7. ปิดแท็บ YouTube Music: วิดเจ็ตซ่อน. ปิดวิดเจ็ตแล้วเปิดใหม่ขณะเพลงเล่น: ขึ้นอีกครั้งภายใน ~15 วินาทีโดยไม่ต้อง reload หน้า
8. เล่นเพลงที่ชื่อเป็นภาษาไทย (หรือญี่ปุ่น): แสดงผลเป็นตัวอักษรปกติ ไม่เป็นกล่อง และชื่อยาวถูกตัดด้วย "…" ไม่ดันเลย์เอาต์
9. เล่นเพลงที่ชื่อหรือรายชื่อศิลปินยาวมาก (เกิน 1,500 ตัวอักษร เช่น พอดแคสต์หรืออัลบั้มรวม): วิดเจ็ตต้องยังแสดงผล ไม่หายไปหรือกระพริบ
10. ปิดแท็บ YouTube Music แบบบังคับ (Task Manager ของ Opera → End process) ขณะเพลงเล่น: วิดเจ็ตต้องซ่อนภายในประมาณ 90 วินาที ไม่ค้างเป็นเพลงเก่า
