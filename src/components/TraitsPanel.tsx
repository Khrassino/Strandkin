import { DifficultyId } from '../data/difficulties';
import {
  CharacterProfile,
  buildCharacterFlags,
  computeTotalPointBalance,
  findPresetOrDefault,
  getClothingPointCost,
  getConflictingSelectedTraits,
  toggleProfileTraitWithFlags,
} from '../game/characterProfile';
import { ContentRegistry, TraitDef, getLocalizedText } from '../game/dataValidator';
import type { SettingsMapId } from '../game/settings';
import { LocaleId, LocaleTexts } from '../i18n/texts';

interface TraitsPanelProps {
  texts: LocaleTexts;
  locale: LocaleId;
  registry: ContentRegistry;
  profile: CharacterProfile;
  selectedDifficulty: DifficultyId;
  selectedMapId?: SettingsMapId;
  onChangeProfile: (next: CharacterProfile) => void;
  onEnterWorld: (profile: CharacterProfile) => void;
  onBack: () => void;
}

export function TraitsPanel({
  texts,
  locale,
  registry,
  profile,
  selectedDifficulty,
  selectedMapId,
  onChangeProfile,
  onEnterWorld,
  onBack,
}: TraitsPanelProps) {
  const t = texts.character;
  const tt = t.traits;
  const diffName = texts.difficulty.presets[selectedDifficulty].name;
  const isSevero = selectedDifficulty === 'severo';

  const clothingCost = getClothingPointCost(profile.appearance, registry.appearance);
  const balance = computeTotalPointBalance(profile, registry.traits, registry.appearance);
  const canAdvance = balance >= 0;

  const positiveTraits = registry.traits.traits.filter((tr) => tr.category === 'positive');
  const negativeTraits = registry.traits.traits.filter((tr) => tr.category === 'negative');

  const handleToggle = (traitId: string) => {
    const updated = toggleProfileTraitWithFlags(
      profile,
      traitId,
      registry.presets,
      registry.traits
    );
    if (updated !== profile) {
      onChangeProfile(updated);
    }
  };

  const handleClear = () => {
    const preset = findPresetOrDefault(registry.presets, profile.presetId);
    onChangeProfile({
      ...profile,
      traits: [],
      flags: buildCharacterFlags(
        preset,
        profile.presetExtraOptionId,
        [],
        registry.traits
      ),
    });
  };

  const renderTraitCard = (trait: TraitDef) => {
    const selected = profile.traits.includes(trait.id);
    const conflicts = selected
      ? []
      : getConflictingSelectedTraits(trait.id, profile.traits, registry.traits);
    const blocked = conflicts.length > 0;
    const pointsText = trait.points > 0 ? `+${trait.points}` : `${trait.points}`;

    return (
      <button
        key={trait.id}
        type="button"
        disabled={blocked}
        aria-pressed={selected}
        data-testid={`trait-${trait.id}`}
        data-blocked={blocked ? 'true' : 'false'}
        data-selected={selected ? 'true' : 'false'}
        onClick={() => handleToggle(trait.id)}
        className={`w-full border px-3 py-2 text-left transition-colors duration-150 ${
          selected
            ? trait.category === 'positive'
              ? 'border-[#8FB59B] border-l-2 bg-[#35523E]/30 text-[#F4F1EA] cursor-pointer'
              : 'border-[#D99B5A] border-l-2 bg-[#6B3F1B]/30 text-[#F4F1EA] cursor-pointer'
            : blocked
            ? 'border-white/6 bg-[#0B0C0E]/70 text-[#5C5F64] cursor-not-allowed'
            : 'border-white/12 bg-[#0D0E10] text-[#D6D2C9] hover:border-white/28 cursor-pointer'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-semibold uppercase tracking-[0.14em]">
            {getLocalizedText(trait.label, locale)}
          </span>
          <span
            className={`font-mono-tabular text-xs font-medium ${
              blocked
                ? 'text-[#5C5F64]'
                : trait.points > 0
                ? 'text-[#E0AE72]'
                : 'text-[#9CC0A7]'
            }`}
          >
            {pointsText}
          </span>
        </div>
        <p
          className={`mt-0.5 text-[11px] leading-snug ${
            blocked ? 'text-[#5C5F64]' : 'text-[#9A9E9F]'
          }`}
        >
          {getLocalizedText(trait.description, locale)}
        </p>
        {blocked && (
          <p className="mt-1 text-[10px] uppercase tracking-[0.1em] text-[#C85A46]">
            {tt.incompatiblePrefix}:{' '}
            {conflicts.map((c) => getLocalizedText(c.label, locale)).join(', ')}
          </p>
        )}
      </button>
    );
  };

  return (
    <section
      aria-labelledby="traits-panel-heading"
      data-testid="traits-panel"
      className={`w-full max-w-6xl border bg-[#090A0C]/94 p-4 sm:p-5 ${
        isSevero ? 'border-[#C84232]/45' : 'border-white/12'
      }`}
    >
      {/* Header + Real-time Point Balance */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs uppercase tracking-[0.2em] text-[#9A9E9F]">{tt.kicker}</p>
            <span className="text-white/20" aria-hidden="true">
              /
            </span>
            <span
              className={`text-xs uppercase tracking-[0.16em] ${
                isSevero ? 'text-[#E85D4A]' : 'text-[#B8B4AA]'
              }`}
            >
              {texts.difficulty.readyLabel}: {diffName}
            </span>
          </div>
          <h2
            id="traits-panel-heading"
            className="mt-0.5 font-display text-lg sm:text-xl font-semibold uppercase tracking-[0.16em] text-[#F1EDE4]"
          >
            {tt.heading}
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <div
            data-testid="traits-balance-box"
            className={`border px-4 py-1.5 text-right ${
              canAdvance
                ? 'border-white/20 bg-[#0D0E10]'
                : 'border-[#C84232]/70 bg-[#9E2A20]/20'
            }`}
          >
            <span className="block text-[10px] uppercase tracking-[0.16em] text-[#8E9196]">
              {tt.balanceLabel}
              {clothingCost < 0 && (
                <span className="ml-2 text-[#E0AE72]">
                  ({tt.clothingModifierLabel}: {clothingCost})
                </span>
              )}
            </span>
            <span
              data-testid="traits-balance-value"
              className={`font-mono-tabular text-base font-semibold ${
                balance > 0
                  ? 'text-[#9CC0A7]'
                  : balance === 0
                  ? 'text-[#F1EDE4]'
                  : 'text-[#E85D4A]'
              }`}
            >
              {balance > 0 ? `+${balance}` : balance}
            </span>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="border border-white/14 px-4 py-2 text-xs uppercase tracking-[0.16em] text-[#A2A5AA] transition-colors duration-150 hover:border-white/30 hover:text-[#ECE8DF] cursor-pointer whitespace-nowrap"
          >
            {t.back}
          </button>
        </div>
      </div>

      <p className="mt-2.5 text-xs leading-snug text-[#9A9E9F]">{tt.helper}</p>

      {/* Two Columns: Positivas (-) and Negativas (+) */}
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <div className="flex items-baseline justify-between border-b border-white/10 pb-1.5">
            <h3 className="font-display text-xs font-semibold uppercase tracking-[0.18em] text-[#9CC0A7]">
              {tt.positiveGroupTitle}
            </h3>
            <span className="text-[11px] text-[#7F8287]">{tt.positiveHint}</span>
          </div>
          <div className="mt-2 space-y-1.5">{positiveTraits.map(renderTraitCard)}</div>
        </div>

        <div>
          <div className="flex items-baseline justify-between border-b border-white/10 pb-1.5">
            <h3 className="font-display text-xs font-semibold uppercase tracking-[0.18em] text-[#E0AE72]">
              {tt.negativeGroupTitle}
            </h3>
            <span className="text-[11px] text-[#7F8287]">{tt.negativeHint}</span>
          </div>
          <div className="mt-2 space-y-1.5">{negativeTraits.map(renderTraitCard)}</div>
        </div>
      </div>

      {/* Live Dynamic Flags Preview */}
      <div className="mt-3 border border-white/10 bg-[#0D0E10]/90 px-3 py-2.5">
        <span className="block text-[10px] uppercase tracking-[0.18em] text-[#8E9196]">
          {tt.activeFlagsTitle}
        </span>
        <div
          data-testid="traits-active-flags"
          className="mt-1.5 flex flex-wrap gap-1.5"
        >
          {Object.entries(profile.flags).map(([key, val]) => (
            <span
              key={key}
              className="border border-white/12 bg-[#090A0C] px-2 py-0.5 font-mono-tabular text-[10px] text-[#B6B2A8]"
            >
              {key}: {String(val)}
            </span>
          ))}
        </div>
      </div>

      {!canAdvance && (
        <p
          role="alert"
          data-testid="traits-negative-balance-warning"
          className="mt-2.5 text-xs text-[#E85D4A]"
        >
          {tt.negativeBalanceWarning}
        </p>
      )}

      {/* Footer */}
      <div className="mt-3.5 flex flex-wrap items-center justify-end gap-3 border-t border-white/10 pt-3">
        <button
          type="button"
          onClick={handleClear}
          className="border border-white/14 px-3.5 py-2 text-xs uppercase tracking-[0.14em] text-[#A2A5AA] transition-colors duration-150 hover:border-white/30 hover:text-[#ECE8DF] cursor-pointer whitespace-nowrap"
        >
          {tt.clearSelection}
        </button>

        <button
          type="button"
          data-start="true"
          disabled={!canAdvance}
          onClick={() => onEnterWorld(profile)}
          className={`border px-5 py-2 font-display text-xs font-semibold uppercase tracking-[0.16em] transition-colors duration-150 whitespace-nowrap ${
            !canAdvance
              ? 'border-white/10 bg-white/[0.02] text-[#5C5F64] cursor-not-allowed'
              : isSevero
              ? 'border-[#D94B38] bg-[#A82B1E]/35 text-[#FCEEEC] hover:bg-[#A82B1E]/55 cursor-pointer'
              : 'border-white/35 bg-white/[0.08] text-[#F4F1EA] hover:bg-white/[0.15] cursor-pointer'
          }`}
        >
          {selectedMapId ? tt.enterZoneActions[selectedMapId] : tt.continueAction}
        </button>
      </div>
    </section>
  );
}
