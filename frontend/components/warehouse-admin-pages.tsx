import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Bell, Box, CalendarDays, Grid3X3, Package, Warehouse } from 'lucide-react';
import type {
  WarehouseAdminOverviewModel,
  WarehouseAdminViewModel,
} from '@shared/portal-view-contracts';
import { inr } from '@shared/space-utils';
import { visuals } from '@shared/visuals';
import { AnimatedCard, AnimatedCardGrid } from './animated-card';
import { DockTimelineBoard } from './booking-calendar';
import { EmptyState } from './cinematic';
import { InfoTip } from './dashboard-clarity';
import { LayoutBuilder } from './layout-builder';
import { AnimatedChart, OperationsShell, PremiumMetricCard } from './operations';
import { BookingRecord, Denied } from './portal-shared-ui';
import { FloorAreas } from './warehouse-map';
import {
  AdminChannelSyncPanel,
  AsnReceivingOps,
  AvailabilityOps,
  BookingSpaceActions,
  GateVerificationPanel,
} from './warehouse-ops';
import { WarehousePricingManager } from './warehouse-pricing';

const operationalLinks = (warehouse: string) =>
  [
    ['', 'Overview'],
    ['layout', 'Layout editor'],
    ['availability', 'Availability'],
    ['bookings', 'Bookings and stock'],
    ['logistics', 'ASNs, Docks & Gate'],
    ['pricing', 'Position pricing'],
  ].map(([path, label]) => [label, '/admin/warehouses/' + warehouse + (path ? '/' + path : '')]);

function WarehouseTabs({ warehouse, view }: { warehouse: string; view: string }) {
  return (
    <nav aria-label="Warehouse operations" className="warehouse-tabs">
      {operationalLinks(warehouse).map(([label, href]) => (
        <Link key={href} aria-current={href.endsWith('/' + (view || warehouse)) ? 'page' : undefined} href={href}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

function WarehouseOverviewView({ model }: { model: WarehouseAdminOverviewModel }) {
  const {
    id,
    today,
    layout,
    states,
    previewScale,
    background,
    metrics,
    dates,
    confirmed,
    activeHoldsCount,
    typeSummary,
    zones,
    customerList,
    inventory,
    recentActivity,
  } = model;
  return (
    <div className="warehouse-admin-page">
      <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">
        {metrics.map(([label, value, sub, tipKey]) => (
          <AnimatedCard variant="portal" interactive disableParallax className="panel ops-kpi-card" key={label}>
            <span className="kpi-label-inline">
              {label} <InfoTip tipKey={tipKey} />
            </span>
            <strong>{value}</strong>
            <small className="muted">{sub}</small>
          </AnimatedCard>
        ))}
      </AnimatedCardGrid>
      <div className="chart-grid">
        <PremiumMetricCard title="Live warehouse map preview" icon={<Grid3X3 size={18} />} tipKey="admin.wh.states">
          <div
            className="mini-map-preview"
            style={{
              height: Math.round(layout.height * previewScale) + 4,
              overflowX: 'auto',
              overflowY: 'hidden',
              position: 'relative',
              borderRadius: 10,
              border: '1px solid var(--ops-border,var(--layer-edge))',
              background: 'var(--layer-canvas)',
            }}
          >
            <div
              style={{
                width: layout.width,
                height: layout.height,
                transform: 'scale(' + previewScale + ')',
                transformOrigin: 'top left',
                position: 'relative',
              }}
            >
              {background && <img className="floor-plan-image" src={background.src} alt={background.alt} />}
              <FloorAreas layout={layout} />
              {layout.units.map((u) => (
                <div
                  key={u.code}
                  className={'floor-unit state-' + (states[u.code] ?? 'unavailable')}
                  style={{ left: u.x, top: u.y, width: u.w, height: u.h, fontSize: 9 }}
                >
                  {u.code}
                </div>
              ))}
            </div>
          </div>
          <Link className="text-link" href={'/admin/warehouses/' + id + '/availability'}>
            Manage availability &amp; blocks <ArrowUpRight size={16} />
          </Link>
        </PremiumMetricCard>
        <PremiumMetricCard title="Occupancy trend" icon={<Warehouse size={18} />}>
          <AnimatedChart
            label="Confirmed positions"
            data={dates.map((date) => ({
              date,
              value: confirmed
                .filter((row) => row.start <= date && row.end > date)
                .reduce((sum, row) => sum + row.positionCodes.length, 0),
            }))}
          />
        </PremiumMetricCard>
        <PremiumMetricCard title="Revenue by storage type" icon={<Box size={18} />}>
          {typeSummary.length ? (
            <dl className="space-review-list">
              {typeSummary.map(([type, amount]) => (
                <div key={type}>
                  <dt>{type}</dt>
                  <dd>{inr(amount)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="muted">No captured revenue.</p>
          )}
          {zones.length > 0 && (
            <>
              <hr style={{ border: 0, borderTop: '1px solid var(--ops-border)' }} />
              <dl className="space-review-list">
                {zones.slice(0, 4).map(([zone, count]) => (
                  <div key={zone}>
                    <dt>{zone}</dt>
                    <dd>{count} positions</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </PremiumMetricCard>
        <PremiumMetricCard title="Upcoming bookings &amp; holds" icon={<CalendarDays size={18} />}>
          {confirmed
            .filter((row) => row.end >= today)
            .sort((a, b) => a.start.localeCompare(b.start))
            .slice(0, 4)
            .map((row) => (
              <Link
                key={row.key}
                className="text-link"
                href={'/admin/warehouses/' + id + '/bookings?record=' + row.key}
              >
                {row.start} &rarr; {row.end} · {row.company} ({row.positionCodes.join(', ')})
              </Link>
            ))}
          {!confirmed.some((row) => row.end >= today) && <p className="muted">No active or upcoming bookings.</p>}
          {activeHoldsCount > 0 && <p className="muted">{activeHoldsCount} active hold(s) expiring soon.</p>}
        </PremiumMetricCard>
        <PremiumMetricCard title="Stored inventory &amp; customers" icon={<Package size={18} />}>
          {customerList.length > 0 && (
            <div className="customer-avatars">
              {customerList.map((c) => (
                <span key={c.id} title={c.name} className="ops-avatar" aria-label={c.name}>
                  {c.avatar ? <img src={c.avatar} alt={c.name} /> : c.name.slice(0, 2).toUpperCase()}
                </span>
              ))}
            </div>
          )}
          {inventory.length ? (
            <ul className="ops-activity">
              {inventory.map((item) => (
                <li key={item.id}>
                  {item.img && (
                    <img
                      src={item.img.src}
                      alt={item.img.alt}
                      style={{ width: 32, height: 32, borderRadius: 6, objectFit: 'cover' }}
                    />
                  )}
                  <div>
                    <a href={'/admin/warehouses/' + id + '/bookings?record=' + item.bookingKey}>{item.title}</a>
                    <small>
                      {item.sku} · {item.position} · {item.avail} avail
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No inventory recorded yet.</p>
          )}
        </PremiumMetricCard>
        <PremiumMetricCard title="Recent activity" icon={<Bell size={18} />}>
          {recentActivity.length ? (
            <ol className="ops-activity">
              {recentActivity.map((item) => (
                <li key={item.key}>
                  <span className="activity-dot booking" />
                  <div>
                    <strong>{item.action}</strong>
                    <small>
                      {item.actor} · {item.booking ?? item.reference}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No recent warehouse changes.</p>
          )}
        </PremiumMetricCard>
      </div>
    </div>
  );
}

export function WarehouseAdmin({ data }: { data: WarehouseAdminViewModel }) {
  if (data.denied) return <Denied admin />;
  const { branch } = data;
  let content: React.ReactNode;

  if (branch.kind === 'layouts_root') {
    content = (
      <section className="panel form">
        <h2>Warehouse layouts</h2>
        <Link href="/admin/warehouses?mode=new" className="button secondary">
          Create warehouse
        </Link>
        {!branch.records.length ? (
          <p>Create a warehouse to draw its floor plan and publish positions.</p>
        ) : (
          branch.records.map((row) => (
            <div className="warehouse-layout-row" key={row.key}>
              <strong>{row.title}</strong>
              <Link className="text-link" href={'/admin/warehouses/' + row.key + '/layout'}>
                Open layout editor <ArrowUpRight size={16} />
              </Link>
            </div>
          ))
        )}
      </section>
    );
  } else {
    let inner: React.ReactNode;
    if (branch.kind === 'layout_editor') {
      inner = <LayoutBuilder warehouse={branch.id} initial={branch.initial} />;
    } else if (branch.kind === 'pricing') {
      inner = <WarehousePricingManager warehouse={branch.id} initial={branch.initial} />;
    } else if (branch.kind === 'empty_layout') {
      inner = (
        <EmptyState
          title="Publish your first floor plan"
          description="Add the warehouse’s zones and storage positions, then set prices and publish the layout."
          image={visuals.hero}
          action={
            <Link className="button" href={'/admin/warehouses/' + branch.id + '/layout'}>
              Open layout editor
            </Link>
          }
        />
      );
    } else if (branch.kind === 'availability') {
      inner = (
        <AvailabilityOps
          warehouse={branch.id}
          layout={branch.layout}
          start={branch.start}
          end={branch.end}
          states={branch.states}
          version={branch.version}
          blocks={branch.blocks}
          holds={branch.holds}
          bookings={branch.bookings}
          background={branch.background}
        />
      );
    } else if (branch.kind === 'booking_detail') {
      inner = (
        <div className="warehouse-admin-page">
          <Link href={'/admin/warehouses/' + branch.id + '/bookings'} className="text-link">
            <ArrowLeft size={16} /> All warehouse bookings
          </Link>
          <BookingRecord row={branch.chosen} staff />
          <BookingSpaceActions
            warehouse={branch.id}
            booking={branch.chosen}
            layout={branch.layout}
            inventory={branch.inventory}
            slots={branch.slots}
            media={branch.media}
          />
          <section className="panel">
            <h3>Internal notes</h3>
            {branch.notes.map((row) => (
              <p key={row.key}>
                {row.text} · {row.actor}
              </p>
            ))}
          </section>
        </div>
      );
    } else if (branch.kind === 'bookings_list') {
      inner = (
        <section className="panel">
          <h2>Warehouse bookings</h2>
          {!branch.rows.length ? (
            <p>No bookings have been made for this warehouse.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Booking</th>
                    <th>Customer</th>
                    <th>Positions</th>
                    <th>Receiving</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {branch.rows.map((row) => (
                    <tr key={row.key}>
                      <td>
                        <Link
                          className="text-link"
                          href={'/admin/warehouses/' + branch.id + '/bookings?record=' + row.key}
                        >
                          {row.key}
                        </Link>
                      </td>
                      <td>{row.company}</td>
                      <td>{row.positionCodes.join(', ')}</td>
                      <td>
                        {row.appointmentDate} · {row.time} IST
                      </td>
                      <td>{row.status.replaceAll('_', ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      );
    } else if (branch.kind === 'logistics') {
      inner = (
        <div className="warehouse-admin-page">
          <AsnReceivingOps warehouse={branch.id} initialAsns={branch.asns} />
          <DockTimelineBoard
            warehouses={[{ key: branch.id, title: branch.facilityTitle }]}
            initialDocks={branch.docks}
            defaultWarehouse={branch.id}
          />
          <div className="two-col">
            <GateVerificationPanel />
            <AdminChannelSyncPanel
              warehouse={branch.id}
              restockAlerts={branch.restockAlerts}
              capacityAlerts={branch.capacityAlerts}
            />
          </div>
        </div>
      );
    } else {
      inner = <WarehouseOverviewView model={branch.overview} />;
    }
    content = (
      <>
        <WarehouseTabs warehouse={branch.id} view={branch.view} />
        {inner}
      </>
    );
  }

  return (
    <OperationsShell
      entries={data.eligible}
      area={data.layoutsRoot ? 'warehouse-layout-editor' : 'warehouses'}
      guideId={data.whGuideId}
      title={data.title}
      brand={data.brand}
      account={data.accountName}
      noticeCount={0}
    >
      {content}
    </OperationsShell>
  );
}
