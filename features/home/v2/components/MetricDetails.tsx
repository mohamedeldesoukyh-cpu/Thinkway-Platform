/* ==========================================================================
   MetricDetails — "How these figures are calculated".

   The reference carries this as a permanently open card of three
   paragraphs. Reducing its visual weight must not erase the financial
   context, so it becomes a real disclosure: closed by default, complete
   when open, and keyboard-operable as a native <details>.
   ========================================================================== */
import React from 'react';
import { Chevron } from './icons';

export interface MetricDefinition {
  key: string;
  label: string;
  basis: string;
  detail: string;
}

export function MetricDetails({ definitions }: { definitions: MetricDefinition[] }) {
  return (
    <details className="thw-defs">
      <summary>
        How these figures are calculated <Chevron />
      </summary>
      <div className="thw-defs__b">
        <dl>
          {definitions.map(d => (
            <React.Fragment key={d.key}>
              <dt>{d.label}</dt>
              <dd><em>{d.basis}.</em> {d.detail}</dd>
            </React.Fragment>))}
        </dl>
        {/* the distinction the reference spells out, kept verbatim in
            substance because conflating the two misstates the business */}
        <p className="thw-defs__note">
          <b>Not yet live (Acc.)</b> in Reports Overview means total campaign
          value minus went-live value. It is not earned-but-unbilled revenue.
          Total = went live + not yet live.
        </p>
      </div>
    </details>
  );
}
