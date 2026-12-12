// Words shown in the settings window, Thai and English. Product and technical names (Discord, Extension,
// Application ID, Windows, tray, pairing token, debug log) stay in English in both languages.
(function () {
  const th = {
    title: 'YT Music Widget',
    langButton: 'เปลี่ยนภาษา',
    themeButton: 'เปลี่ยนธีม',
    chipExtOk: 'Extension เชื่อมต่อแล้ว',
    chipExtNo: 'Extension ยังไม่เชื่อมต่อ',
    chipExtOld: 'Extension เป็นรุ่นเก่า',
    chipExtRejected: 'pairing token ไม่ตรง',
    chipDiscordShowing: 'Discord กำลังแสดง',
    chipDiscordReady: 'Discord เชื่อมต่อแล้ว',
    chipDiscordOff: 'Discord ปิดอยู่',
    chipDiscordProblem: 'Discord มีปัญหา',
    chipUpToDate: 'v{v} ล่าสุด',
    chipUpdateReady: 'v{v} พร้อมอัปเดต',
    chipUpdateDownloading: 'กำลังดาวน์โหลด v{v}',
    chipVersion: 'v{v}',
    secWidget: 'วิดเจ็ต',
    showWidget: 'แสดงวิดเจ็ต',
    corner: 'มุมจอ',
    cornerCustom: 'กำหนดเอง',
    moveHint: 'ลากการ์ดบนจอเพื่อย้าย',
    size: 'ขนาด',
    hoverOpacity: 'ความโปร่งใสเมื่อเมาส์ผ่าน',
    secStartup: 'เริ่มต้นใช้งาน',
    autoStart: 'เปิดพร้อม Windows',
    autoStartHint: 'เริ่มเงียบๆ ใน tray ไม่เด้งหน้าต่าง',
    secDiscord: 'Discord',
    discordShow: 'แสดงเพลงที่ฟังอยู่',
    discordIdSet: 'Application ID ตั้งแล้ว',
    discordIdUnset: 'ยังไม่ได้ตั้ง Application ID',
    discordPaste: 'วางจากคลิปบอร์ด',
    discordIdSaved: 'บันทึก Application ID แล้ว',
    discordIdBad: 'ในคลิปบอร์ดไม่ใช่ Application ID (ตัวเลข 17-20 หลัก)',
    discordNeedsId: 'ตั้ง Application ID ก่อน',
    discordHelp: 'ใช้ได้ทันทีโดยไม่ต้องตั้งอะไร อยากใช้แอปของตัวเอง (ตั้งชื่อเอง) ให้สร้างแอปฟรีที่ discord.com/developers/applications แล้วคัดลอก Application ID มาวาง',
    secUpdates: 'อัปเดต',
    autoUpdate: 'อัปเดตอัตโนมัติ',
    autoUpdateHint: 'ติดตั้งและรีสตาร์ตเอง',
    checkUpdates: 'ตรวจสอบอัปเดต',
    restartToUpdate: 'รีสตาร์ตเพื่ออัปเดต',
    updChecking: 'กำลังตรวจสอบ…',
    updDownloading: 'กำลังดาวน์โหลดอัปเดต…',
    updUnsupported: 'รุ่นที่ไม่ได้ติดตั้ง (อัปเดตไม่ได้)',
    updError: 'อัปเดตไม่สำเร็จ: {e}',
    current: '{v} (ใช้อยู่)',
    showControls: 'ปุ่มควบคุมเพลง',
    showControlsHint: 'ย้อนกลับ หยุด/เล่น ถัดไป บนการ์ด',
    copyToken: 'คัดลอก pairing token',
    tokenCopied: 'คัดลอกแล้ว',
    openExtFolder: 'เปิดโฟลเดอร์ Extension',
    saveLog: 'บันทึก debug log',
  };
  const en = {
    title: 'YT Music Widget',
    langButton: 'Change language',
    themeButton: 'Change theme',
    chipExtOk: 'Extension connected',
    chipExtNo: 'Extension not connected',
    chipExtOld: 'Extension is outdated',
    chipExtRejected: 'pairing token mismatch',
    chipDiscordShowing: 'Discord showing',
    chipDiscordReady: 'Discord connected',
    chipDiscordOff: 'Discord off',
    chipDiscordProblem: 'Discord problem',
    chipUpToDate: 'v{v} up to date',
    chipUpdateReady: 'v{v} ready to install',
    chipUpdateDownloading: 'Downloading v{v}',
    chipVersion: 'v{v}',
    secWidget: 'Widget',
    showWidget: 'Show widget',
    corner: 'Corner',
    cornerCustom: 'Custom',
    moveHint: 'Drag the card on screen to move it',
    size: 'Size',
    hoverOpacity: 'Opacity when hovered',
    secStartup: 'Startup',
    autoStart: 'Start with Windows',
    autoStartHint: 'Starts quietly in the tray, no window',
    secDiscord: 'Discord',
    discordShow: "Show what I'm playing",
    discordIdSet: 'Application ID is set',
    discordIdUnset: 'Application ID not set',
    discordPaste: 'Paste from clipboard',
    discordIdSaved: 'Application ID saved',
    discordIdBad: 'The clipboard does not hold an Application ID (17-20 digits)',
    discordNeedsId: 'Set the Application ID first',
    discordHelp: 'Works as it is, nothing to set. To use your own app (and its name), create a free app at discord.com/developers/applications and paste its Application ID',
    secUpdates: 'Updates',
    autoUpdate: 'Update automatically',
    autoUpdateHint: 'Installs and restarts by itself',
    checkUpdates: 'Check for updates',
    restartToUpdate: 'Restart to update',
    updChecking: 'Checking…',
    updDownloading: 'Downloading update…',
    updUnsupported: 'Not an installed build (cannot update)',
    updError: 'Update failed: {e}',
    current: '{v} (current)',
    showControls: 'Playback buttons',
    showControlsHint: 'Previous, pause and next on the card',
    copyToken: 'Copy pairing token',
    tokenCopied: 'Copied',
    openExtFolder: 'Open Extension folder',
    saveLog: 'Save debug log',
  };
  const STRINGS = { th, en };

  // 'th' or 'en': the saved choice, else Thai on a Thai Windows and English everywhere else.
  function effectiveLanguage(saved, locale) {
    if (saved === 'th' || saved === 'en') return saved;
    return String(locale || '').toLowerCase().startsWith('th') ? 'th' : 'en';
  }

  function t(lang, key, vars) {
    const table = STRINGS[lang] || STRINGS.en;
    let s = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : key;
    for (const [k, v] of Object.entries(vars || {})) s = s.split(`{${k}}`).join(String(v));
    return s;
  }

  const api = { STRINGS, effectiveLanguage, t };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.YtmStrings = api;
})();
