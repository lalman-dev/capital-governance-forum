export function AdminServiceUnavailable({ message }: { message: string }) {
  return (
    <main id="main-content" className="min-h-screen bg-canvas px-5 py-16 text-ink">
      <div className="mx-auto max-w-xl border border-hairline bg-surface p-6">
        <p className="type-eyebrow text-ink-secondary">Admissions Console</p>
        <h1 className="type-h2 mt-2 text-ink">Service Unavailable</h1>
        <p className="mt-3 text-sm text-ink-secondary">{message}</p>
      </div>
    </main>
  );
}
