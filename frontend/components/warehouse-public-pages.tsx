import Link from 'next/link';
import { ArrowUpRight, Warehouse } from 'lucide-react';
import type {
  PortalQuery,
  WarehouseDirectoryViewModel,
  WarehousePublicViewModel,
} from '@shared/portal-view-contracts';
import { visuals } from '@shared/visuals';
import {
  buildOrderOrBookingWhatsAppMessage,
  buildWarehouseWhatsAppMessage,
} from '@shared/whatsapp-shared';
import { AnimatedCard, AnimatedCardBadge } from './animated-card';
import { EmptyState, ImageFrame } from './cinematic';
import { GatePassCard } from './gate-pass';
import { LazyFacilityTour, LazyHubNetworkMap } from './lazy-storefront';
import { LiveCapacityBar } from './live-capacity-bar';
import { CurtainImage, SpotlightCard, SpotlightCardGroup } from './motion-primitives';
import { BookingRecord } from './portal-shared-ui';
import { PageIntro } from './public';
import { SpaceCalculator } from './space-calculator';
import { SpaceCheckout, WarehouseCancel } from './space-checkout';
import { SpaceUnitSwitcher } from './unit-context';
import { BookingJourneyStepper, SpaceMapPicker, StorageLocationPreview } from './warehouse-map';
import { FacilityCapacityUnitBadge } from './warehouse-unit-readout';
import { WhatsAppButton } from './whatsapp-button';

function bookingHref(warehouse: string, query: PortalQuery = {}) {
  const fields = Object.entries(query).filter(
    ([key, value]) => ['start', 'end', 'quantity', 'type'].includes(key) && value,
  ) as [string, string][];
  return '/warehouse-booking/' + warehouse + '/map' + (fields.length ? '?' + new URLSearchParams(fields) : '');
}

export function WarehouseDirectory({ data }: { data: WarehouseDirectoryViewModel }) {
  const { facilities, booking, query, customHubs, volumetricBufferPct, waPhone, waEnabled } = data;
  return (
    <>
      <PageIntro
        label="Warehouse network"
        title={booking ? 'Book warehouse space' : 'Warehouses'}
        description="Choose a facility, check dates and see exactly which positions are available before you book."
      />
      <section className="shell section">
        <div style={{ marginBottom: 22, display: 'flex', justifyContent: 'flex-end' }}>
          <SpaceUnitSwitcher compact layoutId="dir-unit-pill" />
        </div>
        {!booking && (
          <div style={{ marginBottom: 42 }}>
            <LazyHubNetworkMap
              facilities={facilities.map(({ key, title }) => ({ key, title, mapped: true }))}
              customHubs={customHubs}
            />
          </div>
        )}
        {booking && (
          <div style={{ marginBottom: 20 }}>
            <BookingJourneyStepper currentStep={1} />
          </div>
        )}
        {booking && facilities.length > 0 && (
          <div style={{ marginBottom: 24 }}>
            <SpaceCalculator
              facilities={facilities.map((f) => ({ key: f.key, title: f.title }))}
              bufferPct={volumetricBufferPct}
            />
          </div>
        )}
        {facilities.length ? (
          <SpotlightCardGroup className="warehouse-directory">
            {facilities.map((facility) => (
              <SpotlightCard className="service-card image-card warehouse-facility-card" key={facility.key}>
                <div className="directory-photo">
                  <CurtainImage
                    aspectRatio="16 / 10"
                    overlay={
                      <AnimatedCardBadge className="image-card-icon" aria-hidden="true">
                        <Warehouse size={17} />
                      </AnimatedCardBadge>
                    }
                  >
                    <ImageFrame image={facility.image} sizes="(max-width: 650px) 100vw, 400px" />
                  </CurtainImage>
                </div>
                <div className="image-card-body">
                  <h3>{facility.title}</h3>
                  {facility.preview && (
                    <p className="warehouse-preview-label">
                      Local interactive preview. No real storage or payment.
                    </p>
                  )}
                  <p className="service-card-desc">
                    {facility.description ?? 'Check storage options on the published floor plan.'}
                  </p>
                  {facility.openingHours && <p className="muted">Hours: {facility.openingHours} IST</p>}
                  <FacilityCapacityUnitBadge
                    positionCount={facility.bayCount}
                    totalSqFt={facility.bayCount * 16}
                  />
                  <LiveCapacityBar warehouse={facility.key} compact />
                  <div className="actions card-actions">
                    <Link className="button small" href={bookingHref(facility.key, query)}>
                      Select warehouse &amp; map <ArrowUpRight size={15} />
                    </Link>
                    {!booking && (
                      <Link
                        className="text-link animated-link cta-learn-more"
                        href={'/warehouses/' + facility.key}
                      >
                        <span>Facility details</span> <ArrowUpRight size={15} />
                      </Link>
                    )}
                    <WhatsAppButton
                      phone={waPhone}
                      enabled={waEnabled}
                      message={buildWarehouseWhatsAppMessage({ warehouseTitle: facility.title })}
                      label="WhatsApp"
                      variant="compact"
                    />
                  </div>
                </div>
              </SpotlightCard>
            ))}
          </SpotlightCardGroup>
        ) : (
          <EmptyState
            title="No warehouse layouts are open yet"
            description="Send your storage requirements and the team can follow up."
            image={visuals.hero}
            action={
              <Link className="button secondary" href="/warehouse-booking?legacy=1">
                Book or send a storage enquiry
              </Link>
            }
          />
        )}
        {!booking && (
          <div style={{ marginTop: 48 }}>
            <LazyFacilityTour facilities={facilities.map((f) => ({ key: f.key, title: f.title }))} />
          </div>
        )}
        {booking && (
          <Link className="text-link" href="/warehouse-booking?legacy=1">
            Request another warehouse or custom storage <ArrowUpRight size={16} />
          </Link>
        )}
      </section>
    </>
  );
}

export function WarehousePublic({ data }: { data: WarehousePublicViewModel }) {
  if (data.kind === 'directory') {
    return <WarehouseDirectory data={data.dir} />;
  }
  if (data.kind === 'facility_detail') {
    const { id, facility, image, openPositionsCount, totalUnitsCount, totalSqFt, waPhone, waEnabled } = data;
    return (
      <>
        <PageIntro label="Warehouse network" title={facility.title} description={facility.description} />
        <section className="shell section two-col warehouse-detail-public">
          <div className="directory-photo">
            <CurtainImage aspectRatio="16 / 10" immediate>
              <ImageFrame image={image} sizes="(max-width: 700px) 100vw, 45vw" />
            </CurtainImage>
          </div>
          <AnimatedCard as="div" interactive={false} disableParallax className="panel form">
            <AnimatedCardBadge className="service-icon">
              <Warehouse size={21} />
            </AnimatedCardBadge>
            <h2>Warehouse information</h2>
            {facility.previewOnly && (
              <p className="warehouse-preview-label">
                Illustrative floor plan. No real storage or payment is offered.
              </p>
            )}
            <p>{facility.restrictions || 'Ask the warehouse team about permitted items.'}</p>
            {facility.openingHours && <p>Receiving hours: {facility.openingHours} IST</p>}
            {facility.contact && <p>Warehouse contact: {facility.contact}</p>}
            <p>{openPositionsCount} bookable positions on the floor plan.</p>
            <FacilityCapacityUnitBadge positionCount={totalUnitsCount} totalSqFt={totalSqFt} />
            <div className="actions">
              <Link href={bookingHref(id)} className="button">
                Check dates and positions <ArrowUpRight size={16} />
              </Link>
              <WhatsAppButton
                phone={waPhone}
                enabled={waEnabled}
                message={buildWarehouseWhatsAppMessage({ warehouseTitle: facility.title })}
                label="Inquire on WhatsApp"
                variant="secondary"
              />
            </div>
          </AnimatedCard>
        </section>
        <section className="shell section">
          <LazyFacilityTour facilities={[{ key: id, title: facility.title }]} />
        </section>
      </>
    );
  }
  if (data.kind === 'hold_expired') {
    return (
      <>
        <PageIntro title="Your position hold has ended" />
        <section className="shell section">
          <EmptyState
            title="Select your positions again"
            image={visuals.hero}
            action={
              <Link
                className="button"
                href={bookingHref(data.warehouse, { start: data.start, end: data.end })}
              >
                Return to map
              </Link>
            }
          />
        </section>
      </>
    );
  }
  if (data.kind === 'checkout') {
    return (
      <>
        <PageIntro label="Warehouse booking" title="Review and pay" />
        <section className="shell section space-page-body">
          <SpaceCheckout
            hold={data.hold}
            place={data.place}
            ready={data.ready}
            sandboxAllowed={data.sandboxAllowed}
            preview={data.preview}
            documents={data.documents}
            name={data.name}
            email={data.email}
            layout={data.layout}
            occupancy={data.occupancy}
          />
        </section>
      </>
    );
  }
  if (data.kind === 'confirmation') {
    const { booking, confirmed, mappedDesign, occupancy, gatePass, waPhone, waEnabled } = data;
    return (
      <>
        <PageIntro
          label="Warehouse booking"
          title={confirmed ? 'Booking confirmed' : 'Warehouse booking status'}
          description={confirmed ? 'Keep the confirmation handy for your receiving appointment.' : booking.note}
        />
        <section className="shell section">
          <div style={{ marginBottom: 20 }}>
            <BookingJourneyStepper currentStep={10} />
          </div>
          <AnimatedCard as="div" interactive={false} disableParallax className="receipt-sheet panel">
            <div className="record-title">
              <div>
                <small className="card-meta-inline">{booking.key}</small>
                <h2>
                  {booking.name} · {booking.facilityName}
                </h2>
              </div>
              <span
                data-status={confirmed ? 'paid' : booking.status}
                className={'status ' + (confirmed ? 'positive' : '')}
              >
                {confirmed ? 'Paid' : booking.status.replaceAll('_', ' ')}
              </span>
            </div>
            {booking.razorpayPaymentId && (
              <p className="muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
                Razorpay Payment ID: <strong>{booking.razorpayPaymentId}</strong>
                {booking.receipt ? ' · Receipt ' + booking.receipt : ''}
              </p>
            )}
            <BookingRecord row={booking} confirmationPage />
            {mappedDesign && !!booking.positionCodes?.length && (
              <StorageLocationPreview
                warehouse={booking.facility}
                title={booking.facilityName}
                layout={mappedDesign}
                selectedCodes={booking.positionCodes}
                occupancy={occupancy}
                dates={{ start: booking.start, end: booking.end }}
              />
            )}
            {confirmed && gatePass && (
              <div style={{ marginTop: 18 }}>
                <GatePassCard pass={gatePass} />
              </div>
            )}
            <div className="actions">
              {confirmed && booking.receipt && (
                <>
                  <a href={'/api/download/booking/' + booking.key} className="button">
                    Download confirmation
                  </a>
                  <a className="button secondary" href={'/api/download/invoice/' + booking.receipt}>
                    Download commercial invoice
                  </a>
                </>
              )}
              <WhatsAppButton
                phone={waPhone}
                enabled={waEnabled}
                message={buildOrderOrBookingWhatsAppMessage({
                  reference: booking.key,
                  kind: 'booking',
                  facilityOrSummary: booking.facilityName,
                })}
                label="Need help? WhatsApp Support"
                variant="secondary"
              />
              <Link href="/account/bookings" className="text-link">
                Your bookings <ArrowUpRight size={16} />
              </Link>
            </div>
            {confirmed && booking.facilityContact && <p>Warehouse contact: {booking.facilityContact}</p>}
            {confirmed && booking.received === undefined && booking.status !== 'completed' && (
              <WarehouseCancel warehouse={booking.facility} reference={booking.key} />
            )}
          </AnimatedCard>
        </section>
      </>
    );
  }
  return (
    <>
      <PageIntro title="Choose your warehouse positions" description={data.warehouseTitle} />
      <section className="shell section space-page-body">
        {data.preview && (
          <p className="warehouse-preview-label">
            Local interactive preview. Holds work here, but no real storage or payment is offered.
          </p>
        )}
        {!data.signedIn && (
          <p className="muted space-map-intro">
            Browse availability without an account. Sign in when you’re ready to hold a position.
          </p>
        )}
        <SpaceMapPicker
          warehouse={data.id}
          title={data.warehouseTitle}
          layout={data.layout}
          version={data.version}
          assets={data.assets}
          initial={data.initialHold}
          signedIn={data.signedIn}
          query={data.query}
        />
      </section>
    </>
  );
}
