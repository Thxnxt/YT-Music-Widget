const { CORNERS, THEMES, LANGUAGES } = require('./settings');
const { SIZE_RANGE, OPACITY_RANGE, snap } = require('./sizes');
const { statusCode } = require('./extension-status');
const { effectiveLanguage } = require('../settings/strings');

// What the settings window is allowed to know: plain values only, never the pairing token.
function buildUiState({ settings, version, packaged, ext, discord, discordLine, update, locale, moving }) {
  const d = discord && discord.code;
  const discordChip = !settings.discord ? 'off' : d === 'showing' ? 'showing' : d === 'ready' || d === 'idle' || d === 'connecting' ? 'ready' : 'problem';
  return {
    settings: {
      visible: settings.visible,
      corner: settings.corner,
      size: settings.size,
      hoverOpacity: settings.hoverOpacity,
      autoStart: settings.autoStart,
      discord: settings.discord,
      hasDiscordId: Boolean(settings.discordClientId),
      autoUpdate: settings.autoUpdate,
      controls: settings.controls,
      theme: settings.theme,
      language: effectiveLanguage(settings.language, locale),
    },
    status: {
      version,
      extension: statusCode(ext),
      discord: discordChip,
      discordLine: discordLine || '',
      update: { status: update.status, version: update.version, error: update.error },
      installed: Boolean(packaged),
      moving: Boolean(moving),
    },
  };
}

const BOOLEANS = new Set(['visible', 'autoStart', 'discord', 'autoUpdate', 'controls']);
const CHOICES = { corner: CORNERS, theme: THEMES, language: LANGUAGES };
const RANGES = { size: SIZE_RANGE, hoverOpacity: OPACITY_RANGE };

// The window asks to change a setting by name; anything unknown or out of range is refused.
function validateUiSet(key, value) {
  if (BOOLEANS.has(key)) return typeof value === 'boolean' ? { ok: true, value } : { ok: false };
  if (Object.prototype.hasOwnProperty.call(RANGES, key)) {
    const v = snap(value, RANGES[key]);
    return v === null ? { ok: false } : { ok: true, value: v };
  }
  if (Object.prototype.hasOwnProperty.call(CHOICES, key) && CHOICES[key].includes(value)) return { ok: true, value };
  return { ok: false };
}

const ACTIONS = ['copyToken', 'openExtensionFolder', 'saveDebugLog', 'pasteDiscordId', 'checkUpdates', 'restartToUpdate'];
const isUiAction = (name) => ACTIONS.includes(name);

module.exports = { buildUiState, validateUiSet, isUiAction, ACTIONS };
