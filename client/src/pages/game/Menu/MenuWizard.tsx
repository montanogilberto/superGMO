import { arrowBack, arrowForward, play } from 'ionicons/icons';
import { useEffect, useRef } from 'react';
import { BusyButton } from '../../../components/BusyButton';
import { CharacterPicker } from '../../../components/CharacterPicker';
import { ChoicePicker } from '../../../components/ChoicePicker';
import { WeaponPicker } from '../../../components/WeaponPicker';
import { WIZARD_STEPS, type MenuVM } from './MenuLogic';

/** Prepares a match one decision at a time. Every step already has a choice made, so Next always works. */
export function MenuWizard({ vm, wizard }: { vm: MenuVM; wizard: NonNullable<MenuVM['wizard']> }) {
  const { t } = vm;
  const busy = vm.busy !== null;
  const { players, step } = wizard;
  const last = step === WIZARD_STEPS.length - 1;
  const progress = useRef<HTMLParagraphElement>(null);
  // Screen readers announce the new step, and the keyboard continues from its top.
  useEffect(() => { progress.current?.focus({ preventScroll: true }); }, [step]);

  return (
    <section className="wizard" data-testid="wizard" data-step={WIZARD_STEPS[step]}>
      <header className="wizard-head">
        <h1>{t(players === 'solo' ? 'single' : 'online')}</h1>
        <p ref={progress} className="muted" tabIndex={-1}>{t('step')} {step + 1} {t('of')} {WIZARD_STEPS.length}</p>
        <div className="wizard-bar" aria-hidden="true">{WIZARD_STEPS.map((s, i) => <i key={s} className={i <= step ? 'is-done' : ''} />)}</div>
      </header>
      {WIZARD_STEPS[step] === 'character' && <CharacterPicker label={t('chooseCharacter')} value={vm.character} disabled={busy} onChange={vm.setCharacter} />}
      {WIZARD_STEPS[step] === 'weapon' && <WeaponPicker value={vm.loadout} disabled={busy} onChange={vm.setLoadout} />}
      {WIZARD_STEPS[step] === 'mission' && <>
        <ChoicePicker label={t('chooseMission')} testId="level" value={vm.goal} disabled={busy} onChange={vm.setGoal}
          options={[{ value: 'campaign', name: t('level_campaign'), detail: t('level_campaign_d') }, { value: 'map', name: t('worldMap'), detail: t('worldMap_d') }, { value: 'bootcamp', name: t('level_bootcamp'), detail: t('level_bootcamp_d') }]} />
        <ChoicePicker label={t('chooseMode')} testId="mode" value={vm.mode} disabled={busy} onChange={vm.setMode}
          options={[{ value: 'side', name: t('mode_side'), detail: t('mode_side_d') }, { value: 'shoulder', name: t('mode_shoulder'), detail: t('mode_shoulder_d') }]} />
      </>}
      <div className="wizard-nav">
        <BusyButton size="large" fill="outline" icon={arrowBack} disabled={busy} onClick={vm.previousStep} testId="wizard-back">{t('back')}</BusyButton>
        {last
          ? <BusyButton key="start" size="large" icon={vm.picksLevel ? arrowForward : play} busy={busy} onClick={vm.play} testId="wizard-start">{t(vm.picksLevel ? 'chooseLevel' : players === 'solo' ? 'play' : 'createRoom')}</BusyButton>
          : <BusyButton key="next" size="large" icon={arrowForward} onClick={vm.nextStep} testId="wizard-next">{t('next')}</BusyButton>}
      </div>
    </section>
  );
}
