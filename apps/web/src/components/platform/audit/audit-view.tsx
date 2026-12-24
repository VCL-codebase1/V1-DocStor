'use client';

import { Card, Select } from 'antd';
import { AuditEventsTable } from '@/components/platform/audit/audit-events-table';
import { AuditPayloadModal } from '@/components/platform/audit/audit-payload-modal';
import { PlatformFilterBar } from '@/components/platform/platform-filter-bar';
import { PlatformPageHeader } from '@/components/platform/platform-page-header';
import { useAuditController } from '@/hooks/platform/use-audit-controller';

export function AuditView() {
  const {
    page,
    pageSize,
    setPage,
    setPageSize,
    search,
    handleSearchChange,
    outcome,
    handleOutcomeChange,
    selectedEvent,
    setSelectedEvent,
    items,
    total,
    query,
  } = useAuditController();

  return (
    <div className="space-y-5">
      <PlatformPageHeader
        refresh={[query]}
        title="Platform Audit & Security Log"
        subtitle="Immutable record of administrative operations, security denials, and invitation dispatches. Document-level tenant business events remain isolated."
      />

      <Card className="border-[#E8E4DD]">
        <PlatformFilterBar
          searchValue={search}
          searchPlaceholder="Search event type, target, or correlation ID"
          onSearchChange={handleSearchChange}
        >
          <Select
            allowClear
            placeholder="Outcome"
            className="w-40"
            value={outcome}
            onChange={handleOutcomeChange}
            options={[
              { value: 'success', label: 'Success' },
              { value: 'denied', label: 'Denied' },
              { value: 'failure', label: 'Failure' },
            ]}
          />
        </PlatformFilterBar>

        <AuditEventsTable
          items={items}
          loading={query.isLoading}
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={(nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          }}
          onInspect={setSelectedEvent}
        />
      </Card>

      <AuditPayloadModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </div>
  );
}
