// Mock data. Correlation-id-keyed event→jobs→children→deliveries graphs
// so we can show "one thing propagating through the system".

window.DATA = (() => {
  const T = window.T;

  // Short id helper
  const id = (prefix, n) =>
    `${prefix}_${n.toString(36).padStart(6, '0')}`;

  // Times (relative to now, for rendering)
  const now = new Date('2025-03-11T14:32:18Z').getTime();
  const ago = (s) => new Date(now - s * 1000);

  // ── Handlers (code that runs in response to events / job triggers) ──
  const handlers = [
    { name: 'on_customer_created',      event_type: 'customer.created',      pool: 'onboarding',  enqueues: ['send_welcome', 'provision_workspace'], p50: 42,  p95: 180, runs_1h: 214, failed_1h: 0 },
    { name: 'on_customer_updated',      event_type: 'customer.updated',      pool: 'events_change', enqueues: ['sync_crm'], p50: 18, p95: 74, runs_1h: 1820, failed_1h: 2 },
    { name: 'on_invoice_finalized',     event_type: 'invoice.finalized',     pool: 'billing',     enqueues: ['charge_invoice', 'email_invoice'], p50: 95, p95: 320, runs_1h: 41, failed_1h: 1 },
    { name: 'on_invoice_paid',          event_type: 'invoice.paid',          pool: 'billing',     enqueues: ['fulfill_order'], p50: 62, p95: 240, runs_1h: 38, failed_1h: 0 },
    { name: 'on_webhook_stripe',        event_type: 'stripe.webhook',        pool: 'events_inbound', enqueues: ['emit_invoice_paid', 'emit_subscription_updated'], p50: 12, p95: 48, runs_1h: 402, failed_1h: 0 },
    { name: 'on_job_completed_billing', event_type: '*.job_completed',       pool: 'billing',     enqueues: ['reconcile'], p50: 8, p95: 22, runs_1h: 78, failed_1h: 0 },
  ];

  // ── Pools, with capacity + live snapshot ──
  const pools = [
    { name: 'events_inbound',  cap: 20, reserved: 4,  active: 14, queued: 3,  lag_p50: 42,  lag_p95: 180, failed_15m: 0 },
    { name: 'events_change',   cap: 30, reserved: 6,  active: 22, queued: 8,  lag_p50: 18,  lag_p95: 74,  failed_15m: 2 },
    { name: 'events_outbound', cap: 10, reserved: 2,  active:  7, queued: 1,  lag_p50: 33,  lag_p95: 120, failed_15m: 0 },
    { name: 'interactive',     cap: 50, reserved: 0,  active: 48, queued: 12, lag_p50: 8,   lag_p95: 24,  failed_15m: 0, hot: true },
    { name: 'batch',           cap:  8, reserved: 0,  active:  3, queued: 0,  lag_p50: 1200, lag_p95: 5400, failed_15m: 1 },
    { name: 'onboarding',      cap: 12, reserved: 0,  active:  2, queued: 0,  lag_p50: 410, lag_p95: 1200, failed_15m: 0 },
    { name: 'billing',         cap: 16, reserved: 0,  active:  6, queued: 1,  lag_p50: 95,  lag_p95: 320, failed_15m: 1 },
  ];

  // ── Workers (each attached to one pool) ──
  const workers = [];
  let widx = 0;
  for (const p of pools) {
    for (let i = 0; i < p.cap; i++) {
      widx++;
      const active = i < p.active;
      const stuck = p.name === 'interactive' && i === 47; // one 2.4s-long job
      workers.push({
        id: id('wrk', widx),
        pool: p.name,
        idx: i,
        state: active ? 'busy' : 'idle',
        reserved: i < p.reserved,
        job: active ? `run_${(widx * 7 % 9999).toString(36)}` : null,
        handler: active ? ['on_customer_updated', 'on_invoice_paid', 'on_webhook_stripe', 'on_invoice_finalized'][i % 4] : null,
        age_ms: active ? (stuck ? 2400 : 20 + (widx * 13) % 200) : 0,
        stuck,
      });
    }
  }

  // ── Events (recent) ──
  // Build a chain: ev_stripe → ev_invoice_paid → ev_invoice_paid_change → jobs
  const events = [
    {
      id: 'evt_01HZ7K9Q',
      corr_id: 'cor_01HZ7K9Q',
      type: 'stripe.webhook',
      pool_entered: 'events_inbound',
      tenant: 'acme',
      scope: 'cus_4kP',
      emitted_at: ago(4),
      source: 'inbound',
      parent_event: null,
      parent_job: null,
      handlers_triggered: ['on_webhook_stripe'],
      jobs_enqueued: ['run_0a21f', 'run_0a220'],
      body: { stripe_event_id: 'evt_1NxK...', type: 'invoice.paid', livemode: true },
    },
    {
      id: 'evt_01HZ7K9P',
      corr_id: 'cor_01HZ7K9Q',
      type: 'invoice.paid',
      pool_entered: 'events_change',
      tenant: 'acme',
      scope: 'inv_8823',
      emitted_at: ago(3.6),
      source: 'emitted',
      parent_event: 'evt_01HZ7K9Q',
      parent_job: 'run_0a21f',
      handlers_triggered: ['on_invoice_paid', 'on_job_completed_billing'],
      jobs_enqueued: ['run_0a222', 'run_0a223'],
      body: { invoice_id: 'inv_8823', amount: 12000, currency: 'usd' },
    },
    {
      id: 'evt_01HZ7K9M',
      corr_id: 'cor_01HZ7K9Q',
      type: 'order.fulfilled',
      pool_entered: 'events_outbound',
      tenant: 'acme',
      scope: 'ord_442',
      emitted_at: ago(1.8),
      source: 'emitted',
      parent_event: 'evt_01HZ7K9P',
      parent_job: 'run_0a222',
      handlers_triggered: [],
      jobs_enqueued: [],
      deliveries: [
        { endpoint: 'https://api.acme.com/webhooks/hooks', status: 'completed', attempt: 1, latency_ms: 183 },
        { endpoint: 'https://audit.internal/sink',          status: 'completed', attempt: 1, latency_ms: 42 },
        { endpoint: 'https://legacy.partner.io/hook',       status: 'failed',    attempt: 3, latency_ms: 8100, error: 'HTTP 503 after 8.1s' },
      ],
      body: { order_id: 'ord_442', status: 'fulfilled' },
    },
    // Unrelated chatter
    { id: 'evt_01HZ7K7A', corr_id: 'cor_01HZ7K7A', type: 'customer.updated', pool_entered: 'events_change',   tenant: 'globex', scope: 'cus_9aX', emitted_at: ago(2.2), source: 'emitted', handlers_triggered: ['on_customer_updated'], jobs_enqueued: ['run_0a21c'] },
    { id: 'evt_01HZ7K65', corr_id: 'cor_01HZ7K65', type: 'customer.updated', pool_entered: 'events_change',   tenant: 'acme',   scope: 'cus_4kP', emitted_at: ago(5.1), source: 'emitted', handlers_triggered: ['on_customer_updated'], jobs_enqueued: ['run_0a219'] },
    { id: 'evt_01HZ7K53', corr_id: 'cor_01HZ7K53', type: 'stripe.webhook',    pool_entered: 'events_inbound',  tenant: 'initech', scope: 'cus_7aQ', emitted_at: ago(7.0), source: 'inbound',  handlers_triggered: ['on_webhook_stripe'], jobs_enqueued: ['run_0a218'] },
    { id: 'evt_01HZ7K48', corr_id: 'cor_01HZ7K48', type: 'customer.created',  pool_entered: 'events_change',  tenant: 'globex', scope: 'cus_9aY', emitted_at: ago(11.1), source: 'emitted', handlers_triggered: ['on_customer_created'], jobs_enqueued: ['run_0a217', 'run_0a216'] },
    { id: 'evt_01HZ7K41', corr_id: 'cor_01HZ7K41', type: 'customer.updated', pool_entered: 'events_change',   tenant: 'acme',   scope: 'cus_11m', emitted_at: ago(13.2), source: 'emitted', handlers_triggered: ['on_customer_updated'], jobs_enqueued: ['run_0a215'] },
    { id: 'evt_01HZ7K3F', corr_id: 'cor_01HZ7K3F', type: 'invoice.finalized', pool_entered: 'events_change',   tenant: 'acme',   scope: 'inv_8824', emitted_at: ago(16.8), source: 'emitted', handlers_triggered: ['on_invoice_finalized'], jobs_enqueued: ['run_0a214', 'run_0a213'] },
    { id: 'evt_01HZ7K39', corr_id: 'cor_01HZ7K39', type: 'customer.updated', pool_entered: 'events_change',   tenant: 'globex', scope: 'cus_22x', emitted_at: ago(20.2), source: 'emitted', handlers_triggered: ['on_customer_updated'], jobs_enqueued: ['run_0a212'] },
    { id: 'evt_01HZ7K32', corr_id: 'cor_01HZ7K32', type: 'stripe.webhook',    pool_entered: 'events_inbound',  tenant: 'acme',   scope: 'cus_44y', emitted_at: ago(24.4), source: 'inbound',  handlers_triggered: ['on_webhook_stripe'], jobs_enqueued: ['run_0a211'] },
    { id: 'evt_01HZ7K2B', corr_id: 'cor_01HZ7K2B', type: 'customer.updated', pool_entered: 'events_change',   tenant: 'acme',   scope: 'cus_91v', emitted_at: ago(28.2), source: 'emitted', handlers_triggered: ['on_customer_updated'], jobs_enqueued: ['run_0a210'] },
    { id: 'evt_01HZ7K25', corr_id: 'cor_01HZ7K25', type: 'invoice.paid',      pool_entered: 'events_change',   tenant: 'initech', scope: 'inv_553', emitted_at: ago(33.1), source: 'emitted', handlers_triggered: ['on_invoice_paid'], jobs_enqueued: ['run_0a20f'] },
    { id: 'evt_01HZ7K1Q', corr_id: 'cor_01HZ7K1Q', type: 'customer.updated', pool_entered: 'events_change',   tenant: 'globex', scope: 'cus_0aa', emitted_at: ago(40.0), source: 'emitted', handlers_triggered: ['on_customer_updated'], jobs_enqueued: ['run_0a20e'] },
  ];

  // ── Jobs / runs ──
  // Give each event's jobs some status + timing
  const jobs = [
    // The featured correlation chain
    { id: 'run_0a21f', corr_id: 'cor_01HZ7K9Q', handler: 'on_webhook_stripe', pool: 'events_inbound', tenant: 'acme', scope: 'cus_4kP', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K9Q' }, enqueued_at: ago(4.0), started_at: ago(3.95), completed_at: ago(3.78), duration_ms: 172, attempt: 1, emitted_events: ['evt_01HZ7K9P'], child_jobs: [] },
    { id: 'run_0a220', corr_id: 'cor_01HZ7K9Q', handler: 'on_webhook_stripe', pool: 'events_inbound', tenant: 'acme', scope: 'cus_4kP', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K9Q' }, enqueued_at: ago(4.0), started_at: ago(3.9),  completed_at: ago(3.87), duration_ms: 30,  attempt: 1 },
    { id: 'run_0a222', corr_id: 'cor_01HZ7K9Q', handler: 'on_invoice_paid',   pool: 'billing', tenant: 'acme', scope: 'inv_8823', status: 'running',   trigger: { type: 'event', event_id: 'evt_01HZ7K9P' }, enqueued_at: ago(3.6), started_at: ago(2.1),  completed_at: null, duration_ms: null, attempt: 1, emitted_events: ['evt_01HZ7K9M'], child_jobs: ['run_0a224'] },
    { id: 'run_0a223', corr_id: 'cor_01HZ7K9Q', handler: 'on_job_completed_billing', pool: 'billing', tenant: 'acme', scope: 'inv_8823', status: 'pending', trigger: { type: 'event', event_id: 'evt_01HZ7K9P' }, enqueued_at: ago(3.6), started_at: null, completed_at: null, duration_ms: null, attempt: 1 },
    { id: 'run_0a224', corr_id: 'cor_01HZ7K9Q', handler: 'fulfill_order',     pool: 'batch',   tenant: 'acme', scope: 'ord_442', status: 'running',   trigger: { type: 'parent_job', parent_job: 'run_0a222' }, enqueued_at: ago(1.9), started_at: ago(1.5), completed_at: null, duration_ms: null, attempt: 1 },
    // Other recent runs
    { id: 'run_0a21c', corr_id: 'cor_01HZ7K7A', handler: 'on_customer_updated', pool: 'events_change', tenant: 'globex', scope: 'cus_9aX', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K7A' }, enqueued_at: ago(2.2), started_at: ago(2.18), completed_at: ago(2.12), duration_ms: 62, attempt: 1 },
    { id: 'run_0a21e', corr_id: 'cor_01HZ7K7B', handler: 'on_customer_updated', pool: 'events_change', tenant: 'acme',   scope: 'cus_22m', status: 'failed',    trigger: { type: 'event', event_id: 'evt_01HZ7K7B' }, enqueued_at: ago(5.5), started_at: ago(5.4), completed_at: ago(5.2),  duration_ms: 208, attempt: 3, error: 'CrmSyncError: upstream 500 after 3 retries' },
    { id: 'run_0a219', corr_id: 'cor_01HZ7K65', handler: 'on_customer_updated', pool: 'events_change', tenant: 'acme',   scope: 'cus_4kP', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K65' }, enqueued_at: ago(5.1), started_at: ago(5.08), completed_at: ago(5.05), duration_ms: 29, attempt: 1 },
    { id: 'run_0a218', corr_id: 'cor_01HZ7K53', handler: 'on_webhook_stripe',   pool: 'events_inbound', tenant: 'initech', scope: 'cus_7aQ', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K53' }, enqueued_at: ago(7.0), started_at: ago(6.98), completed_at: ago(6.95), duration_ms: 30, attempt: 1 },
    { id: 'run_0a217', corr_id: 'cor_01HZ7K48', handler: 'send_welcome',         pool: 'onboarding', tenant: 'globex', scope: 'cus_9aY', status: 'running', trigger: { type: 'event', event_id: 'evt_01HZ7K48' }, enqueued_at: ago(11.1), started_at: ago(10.9), completed_at: null, duration_ms: null, attempt: 1 },
    { id: 'run_0a216', corr_id: 'cor_01HZ7K48', handler: 'provision_workspace', pool: 'onboarding', tenant: 'globex', scope: 'cus_9aY', status: 'waiting', trigger: { type: 'event', event_id: 'evt_01HZ7K48' }, enqueued_at: ago(11.0), started_at: ago(10.8), completed_at: null, duration_ms: null, attempt: 1, wait_reason: 'locked(cus_9aY)' },
    { id: 'run_0a215', corr_id: 'cor_01HZ7K41', handler: 'on_customer_updated', pool: 'events_change', tenant: 'acme',   scope: 'cus_11m', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K41' }, enqueued_at: ago(13.2), started_at: ago(13.18), completed_at: ago(13.14), duration_ms: 42, attempt: 1 },
    { id: 'run_0a214', corr_id: 'cor_01HZ7K3F', handler: 'charge_invoice',       pool: 'billing', tenant: 'acme', scope: 'inv_8824', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K3F' }, enqueued_at: ago(16.8), started_at: ago(16.6), completed_at: ago(16.4), duration_ms: 210, attempt: 1 },
    { id: 'run_0a213', corr_id: 'cor_01HZ7K3F', handler: 'email_invoice',        pool: 'billing', tenant: 'acme', scope: 'inv_8824', status: 'failed',    trigger: { type: 'event', event_id: 'evt_01HZ7K3F' }, enqueued_at: ago(16.8), started_at: ago(16.1), completed_at: ago(15.9), duration_ms: 180, attempt: 2, error: 'SMTPTempFail 451' },
    { id: 'run_0a212', corr_id: 'cor_01HZ7K39', handler: 'on_customer_updated', pool: 'events_change', tenant: 'globex', scope: 'cus_22x', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K39' }, enqueued_at: ago(20.2), started_at: ago(20.18), completed_at: ago(20.14), duration_ms: 42, attempt: 1 },
    { id: 'run_0a211', corr_id: 'cor_01HZ7K32', handler: 'on_webhook_stripe',   pool: 'events_inbound', tenant: 'acme', scope: 'cus_44y', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K32' }, enqueued_at: ago(24.4), started_at: ago(24.38), completed_at: ago(24.35), duration_ms: 30, attempt: 1 },
    { id: 'run_0a210', corr_id: 'cor_01HZ7K2B', handler: 'on_customer_updated', pool: 'events_change', tenant: 'acme', scope: 'cus_91v', status: 'timed_out', trigger: { type: 'event', event_id: 'evt_01HZ7K2B' }, enqueued_at: ago(28.2), started_at: ago(28.1), completed_at: ago(28.0), duration_ms: 5000, attempt: 1, error: 'Timeout after 5s' },
    { id: 'run_0a20f', corr_id: 'cor_01HZ7K25', handler: 'on_invoice_paid',     pool: 'billing', tenant: 'initech', scope: 'inv_553', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K25' }, enqueued_at: ago(33.1), started_at: ago(33.0), completed_at: ago(32.8), duration_ms: 180, attempt: 1 },
    { id: 'run_0a20e', corr_id: 'cor_01HZ7K1Q', handler: 'on_customer_updated', pool: 'events_change', tenant: 'globex', scope: 'cus_0aa', status: 'completed', trigger: { type: 'event', event_id: 'evt_01HZ7K1Q' }, enqueued_at: ago(40.0), started_at: ago(39.98), completed_at: ago(39.95), duration_ms: 30, attempt: 1 },
  ];

  // ── Schedules ──
  const schedules = [
    { name: 'nightly_invoice_sweep', cron: '0 2 * * *', handler: 'sweep_invoices', pool: 'batch', next_at: ago(-3600*6), last_at: ago(3600*18), last_status: 'completed', enabled: true },
    { name: 'reconcile_stripe_5m',   cron: '*/5 * * * *', handler: 'reconcile',    pool: 'billing', next_at: ago(-42), last_at: ago(258), last_status: 'completed', enabled: true },
    { name: 'health_ping',           cron: '* * * * *',   handler: 'ping',         pool: 'interactive', next_at: ago(-18), last_at: ago(42), last_status: 'completed', enabled: true },
    { name: 'warm_cache',            cron: '0 */1 * * *', handler: 'warm_cache',   pool: 'interactive', next_at: ago(-2700), last_at: ago(900), last_status: 'completed', enabled: true },
    { name: 'trial_expiry_check',    cron: '0 9 * * *',   handler: 'expire_trials', pool: 'onboarding', next_at: ago(-3600*20), last_at: ago(3600*4), last_status: 'failed', enabled: true, last_error: 'DB deadlock' },
    { name: 'archive_old_events',    cron: '0 3 * * 0',   handler: 'archive_events', pool: 'batch', next_at: ago(-86400*3), last_at: ago(86400*4), last_status: 'completed', enabled: false },
  ];

  // ── Bridge deliveries (outbound) ──
  const deliveries = [];
  let dix = 0;
  const endpoints = [
    { url: 'https://api.acme.com/webhooks/hooks',      tenant: 'acme',   name: 'acme prod' },
    { url: 'https://legacy.partner.io/hook',           tenant: 'acme',   name: 'legacy partner' },
    { url: 'https://audit.internal/sink',              tenant: null,     name: 'audit sink' },
    { url: 'https://analytics.globex.com/ingest',      tenant: 'globex', name: 'globex analytics' },
    { url: 'https://initech.dev/wh',                   tenant: 'initech', name: 'initech staging' },
  ];
  const delStatuses = ['completed','completed','completed','completed','completed','completed','failed','pending','running','completed'];
  for (const ev of events.filter(e => e.pool_entered === 'events_outbound' || e.type === 'order.fulfilled' || e.type === 'invoice.paid')) {
    for (let i = 0; i < 2 + (dix % 3); i++) {
      dix++;
      const ep = endpoints[dix % endpoints.length];
      const st = delStatuses[dix % delStatuses.length];
      deliveries.push({
        id: id('dlv', dix),
        event_id: ev.id,
        event_type: ev.type,
        corr_id: ev.corr_id,
        endpoint: ep.url,
        endpoint_name: ep.name,
        tenant: ep.tenant || ev.tenant,
        status: st,
        attempt: st === 'failed' ? (1 + (dix % 3)) : 1,
        emitted_at: ev.emitted_at,
        latency_ms: st === 'failed' ? 8100 : 40 + (dix * 13) % 300,
        http_status: st === 'failed' ? 503 : (st === 'completed' ? 200 : null),
        error: st === 'failed' ? 'HTTP 503 Service Unavailable (after 8.1s)' : null,
        next_retry_in_s: st === 'failed' ? 30 + dix*2 : null,
      });
    }
  }

  // Sparkline-able series (last 60 min, per-minute count)
  const series = (seed, floor = 5, amp = 20) => {
    const out = [];
    for (let i = 0; i < 60; i++) {
      out.push(floor + Math.max(0, Math.round(amp * (0.5 + 0.5 * Math.sin((i + seed) * 0.7)) + ((seed * 13 + i * 7) % 5))));
    }
    return out;
  };

  return {
    now,
    handlers,
    pools,
    workers,
    events,
    jobs,
    schedules,
    deliveries,
    series: {
      events_total: series(3, 80, 60),
      jobs_completed: series(7, 120, 80),
      jobs_failed: series(2, 0, 3),
    },

    // ─── selectors ───
    eventsByCorr: (cid) => events.filter(e => e.corr_id === cid),
    jobsByCorr:   (cid) => jobs.filter(j => j.corr_id === cid),
    jobById:      (id)  => jobs.find(j => j.id === id),
    eventById:    (id)  => events.find(e => e.id === id),
    handlerByName:(n)   => handlers.find(h => h.name === n),
  };
})();
