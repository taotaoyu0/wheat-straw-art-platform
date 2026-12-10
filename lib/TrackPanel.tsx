'use client';

// A tracking panel that renders what the API actually returns.
//
// The payload names things by dictionary key, not by text: `shipment.status` is 'in_transit',
// `timeline[].key` is 'export_customs', `timeline[].placeKey` is 'linehaul', `condition.alerts[]`
// holds 'humidity_high'. So the page needs the matching subtrees of the backend's dictionaries -
// logistics.statuses|milestones|place|alerts|sections|fields, plus the four common.* failure strings.
//
// Kept in lib/ because that is where this folder's copy of the client lives; move it to components/
// if that is your convention - the three relative imports below are the only lines to touch.

import { useState } from 'react';
import { describeFailure } from './api';
import { TRACKING_RE, useTrackInfo } from './track';
import type { Locale } from './types';

interface Props {
  /** the app's translator for these keys: next-intl's useTranslations, or a plain lookup */
  t: (key: string) => string;
  lang: Locale;
}

// Built per render from the active lang: a module-level formatter pinned to one locale would show a
// Korean visitor Chinese currency grouping.
const money = (lang: Locale) =>
  new Intl.NumberFormat(lang, { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 });

export function TrackPanel({ t, lang }: Props) {
  const [input, setInput] = useState('');
  const [tracked, setTracked] = useState('');
  const { data, isPending, error } = useTrackInfo(tracked || undefined, lang);

  const shipment = data?.shipment;
  const formatMoney = money(lang);
  const format = (value: string | null) =>
    value ? new Date(value).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

  return (
    <section className="track-panel">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // Only submit something the API will accept; a 422 costs a slot in the throttle window.
          if (TRACKING_RE.test(input.trim())) setTracked(input.trim());
        }}
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={t('logistics.formPlaceholder')}
          pattern="WSA-\d{4}-\d{4}"
          aria-label={t('logistics.formLabel')}
        />
        <button type="submit" disabled={!TRACKING_RE.test(input.trim())}>
          {t('logistics.submit')}
        </button>
      </form>

      {isPending && tracked ? <p role="status">{t('logistics.loading')}</p> : null}
      {error ? (
        <p role="alert" className="is-error">
          {describeFailure(error, t)}
        </p>
      ) : null}

      {shipment ? (
        <div>
          <h3>
            {shipment.trackingNo} · {t(`logistics.statuses.${shipment.status}`)}
          </h3>
          <p>
            {shipment.origin.city} → {shipment.destination.city}（{shipment.destination.countryName}）
            {' · '}
            {shipment.carrier} {shipment.carrierService} · AWB {shipment.awb}
          </p>
          {shipment.sample ? <p className="is-note">{t('logistics.sampleBadge')}</p> : null}

          <ol className="timeline">
            {shipment.timeline.map((event) => (
              <li key={event.key} data-done={event.done} data-current={event.current}>
                <time dateTime={event.at ?? undefined}>{format(event.at)}</time>
                <strong>{t(`logistics.milestones.${event.key}`)}</strong>
                <span>{t(`logistics.place.${event.placeKey}`)}</span>
                {/* plannedAt is the forward-looking slot: set, not yet reached */}
                {!event.done && event.plannedAt ? <em>{format(event.plannedAt)}</em> : null}
              </li>
            ))}
          </ol>

          <h4>{t('logistics.sections.customs')}</h4>
          <p>
            HS {shipment.customs.hsCode} · {formatMoney.format(shipment.customs.declaredCny)} ·{' '}
            {shipment.customs.fumigation}
          </p>

          <h4>{t('logistics.sections.condition')}</h4>
          <p>
            {shipment.condition.temperatureC}℃ / {shipment.condition.humidityPct}% /{' '}
            {shipment.condition.peakShockG}g ·{' '}
            {t('logistics.fields.lastUpdate')}: {format(shipment.lastUpdate)}
          </p>
          <ul>
            {shipment.condition.alerts.map((alert) => (
              <li key={alert}>{t(`logistics.alerts.${alert}`)}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
