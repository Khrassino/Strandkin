import { useState } from 'react';
import {
  DEFAULT_SETTINGS,
  GameSettings,
  InventoryLayoutId,
} from '../game/settings';
import { LocaleId, LocaleTexts } from '../i18n/texts';

interface SettingsPanelProps {
  texts: LocaleTexts;
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onClose: () => void;
}

export function SettingsPanel({
  texts,
  settings,
  onUpdateSettings,
  onClose,
}: SettingsPanelProps) {
  const [draft, setDraft] = useState<GameSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);

  const t = texts.settings;

  const updateField = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    setSavedNotice(false);
    const next = { ...draft, [key]: value };
    setDraft(next);
    onUpdateSettings(next);
  };

  const handleSave = () => {
    onUpdateSettings(draft);
    setSavedNotice(true);
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_SETTINGS });
    onUpdateSettings({ ...DEFAULT_SETTINGS });
    setSavedNotice(true);
  };

  return (
    <section
      aria-labelledby="settings-heading"
      className="w-full max-w-2xl border border-white/12 bg-[#090A0C]/92 p-7 sm:p-10 max-h-[82vh] overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#9A9E9F]">
            {t.kicker}
          </p>
          <h2
            id="settings-heading"
            className="mt-2 font-display text-2xl font-semibold uppercase tracking-[0.16em] text-[#F1EDE4]"
          >
            {t.heading}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="border border-white/14 px-3.5 py-2 text-xs uppercase tracking-[0.16em] text-[#A2A5AA] transition-colors duration-150 hover:border-white/30 hover:text-[#ECE8DF] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#C85A46] cursor-pointer whitespace-nowrap"
        >
          {t.back}
        </button>
      </div>

      <div className="mt-7 space-y-7">
        {/* Map Section */}
        <div>
          <h3 className="text-xs font-medium uppercase tracking-[0.18em] text-[#9A9E9F]">
            {t.mapSection}
          </h3>
          <div className="mt-3 divide-y divide-white/8 border-y border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.map}</span>
              <div
                role="radiogroup"
                aria-label={t.map}
                className="flex border border-white/15 divide-x divide-white/15"
              >
                {(['zona1', 'testes'] as const).map((mapId) => {
                  const active = draft.mapId === mapId;
                  return (
                    <button
                      key={mapId}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => updateField('mapId', mapId)}
                      className={`px-3.5 py-1.5 text-xs tracking-[0.08em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#9E3B2B]/25 text-[#F1EDE4]'
                          : 'text-[#8E9196] hover:text-[#ECE8DF]'
                      }`}
                    >
                      {t.mapOptions[mapId]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Audio Section */}
        <div>
          <h3 className="text-xs font-medium uppercase tracking-[0.18em] text-[#9A9E9F]">
            {t.audioSection}
          </h3>
          <div className="mt-3 divide-y divide-white/8 border-y border-white/10">
            <label className="flex items-center justify-between gap-6 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.masterVolume}</span>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draft.masterVolume}
                  onChange={(e) => updateField('masterVolume', Number(e.target.value))}
                  className="strandkin-slider w-32 sm:w-44"
                />
                <span className="font-mono-tabular w-11 text-right text-xs text-[#A8A49B]">
                  {draft.masterVolume}%
                </span>
              </div>
            </label>

            <label className="flex items-center justify-between gap-6 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.ambientVolume}</span>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draft.ambientVolume}
                  onChange={(e) => updateField('ambientVolume', Number(e.target.value))}
                  className="strandkin-slider w-32 sm:w-44"
                />
                <span className="font-mono-tabular w-11 text-right text-xs text-[#A8A49B]">
                  {draft.ambientVolume}%
                </span>
              </div>
            </label>

            <label className="flex items-center justify-between gap-6 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.sfxVolume}</span>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draft.sfxVolume}
                  onChange={(e) => updateField('sfxVolume', Number(e.target.value))}
                  className="strandkin-slider w-32 sm:w-44"
                />
                <span className="font-mono-tabular w-11 text-right text-xs text-[#A8A49B]">
                  {draft.sfxVolume}%
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Language, Visual & Controls Section */}
        <div>
          <h3 className="text-xs font-medium uppercase tracking-[0.18em] text-[#9A9E9F]">
            {t.atmosphereSection}
          </h3>
          <div className="mt-3 divide-y divide-white/8 border-y border-white/10">
            <div className="flex items-center justify-between gap-4 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.language}</span>
              <div
                role="radiogroup"
                aria-label={t.language}
                className="flex border border-white/15 divide-x divide-white/15"
              >
                {(['pt-BR', 'en'] as const satisfies readonly LocaleId[]).map((locale) => {
                  const active = draft.language === locale;
                  return (
                    <button
                      key={locale}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => updateField('language', locale)}
                      className={`px-3.5 py-1.5 text-xs uppercase tracking-[0.12em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#9E3B2B]/25 text-[#F1EDE4]'
                          : 'text-[#8E9196] hover:text-[#ECE8DF]'
                      }`}
                    >
                      {t.languageOptions[locale]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.inventoryLayout}</span>
              <div
                role="radiogroup"
                aria-label={t.inventoryLayout}
                className="flex border border-white/15 divide-x divide-white/15"
              >
                {(['classic', 'docked'] as const satisfies readonly InventoryLayoutId[]).map(
                  (layoutId) => {
                    const active = draft.inventoryLayout === layoutId;
                    return (
                      <button
                        key={layoutId}
                        type="button"
                        role="radio"
                        data-testid={`settings-inventory-layout-${layoutId}`}
                        aria-checked={active}
                        onClick={() => updateField('inventoryLayout', layoutId)}
                        className={`px-3.5 py-1.5 text-xs tracking-[0.08em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#9E3B2B]/25 text-[#F1EDE4]'
                            : 'text-[#8E9196] hover:text-[#ECE8DF]'
                        }`}
                      >
                        {t.inventoryLayoutOptions[layoutId]}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.filmGrain}</span>
              <button
                type="button"
                role="switch"
                aria-checked={draft.filmGrain}
                onClick={() => updateField('filmGrain', !draft.filmGrain)}
                className={`border px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  draft.filmGrain
                    ? 'border-[#C85A46]/70 bg-[#9E3B2B]/20 text-[#F1EDE4]'
                    : 'border-white/15 text-[#8E9196] hover:text-[#ECE8DF]'
                }`}
              >
                {draft.filmGrain ? t.enabled : t.disabled}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.atmosphericParticles}</span>
              <button
                type="button"
                role="switch"
                aria-checked={draft.atmosphericParticles}
                onClick={() =>
                  updateField('atmosphericParticles', !draft.atmosphericParticles)
                }
                className={`border px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  draft.atmosphericParticles
                    ? 'border-[#C85A46]/70 bg-[#9E3B2B]/20 text-[#F1EDE4]'
                    : 'border-white/15 text-[#8E9196] hover:text-[#ECE8DF]'
                }`}
              >
                {draft.atmosphericParticles ? t.enabled : t.disabled}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.reducedMotion}</span>
              <button
                type="button"
                role="switch"
                aria-checked={draft.reducedMotion}
                onClick={() => updateField('reducedMotion', !draft.reducedMotion)}
                className={`border px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  draft.reducedMotion
                    ? 'border-[#C85A46]/70 bg-[#9E3B2B]/20 text-[#F1EDE4]'
                    : 'border-white/15 text-[#8E9196] hover:text-[#ECE8DF]'
                }`}
              >
                {draft.reducedMotion ? t.enabled : t.disabled}
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.controlHints}</span>
              <button
                type="button"
                role="switch"
                aria-checked={draft.showControlHints}
                onClick={() => updateField('showControlHints', !draft.showControlHints)}
                className={`border px-4 py-1.5 text-xs uppercase tracking-[0.14em] transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  draft.showControlHints
                    ? 'border-[#C85A46]/70 bg-[#9E3B2B]/20 text-[#F1EDE4]'
                    : 'border-white/15 text-[#8E9196] hover:text-[#ECE8DF]'
                }`}
              >
                {draft.showControlHints ? t.enabled : t.disabled}
              </button>
            </div>

            <label className="flex items-center justify-between gap-6 py-3.5 text-sm text-[#D6D2C9]">
              <span>{t.mouseSensitivity}</span>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.1}
                  value={draft.mouseSensitivity}
                  onChange={(e) =>
                    updateField('mouseSensitivity', Number(e.target.value))
                  }
                  className="strandkin-slider w-32 sm:w-44"
                />
                <span className="font-mono-tabular w-11 text-right text-xs text-[#A8A49B]">
                  {draft.mouseSensitivity.toFixed(1)}x
                </span>
              </div>
            </label>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={handleReset}
            className="border border-white/14 px-4 py-2.5 text-xs uppercase tracking-[0.15em] text-[#A2A5AA] transition-colors duration-150 hover:border-white/30 hover:text-[#ECE8DF] cursor-pointer whitespace-nowrap"
          >
            {t.resetDefaults}
          </button>
          {savedNotice && (
            <span role="status" className="text-xs text-[#C8C3B8]">
              {t.savedNotice}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="border border-[#C85A46] bg-[#9E3B2B]/25 px-6 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.18em] text-[#F4F1EA] transition-colors duration-150 hover:bg-[#9E3B2B]/45 cursor-pointer whitespace-nowrap"
        >
          {t.saveButton}
        </button>
      </div>
    </section>
  );
}
