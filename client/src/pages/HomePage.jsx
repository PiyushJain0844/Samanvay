export function HomePage() {
  const stages = [
    'Purchase Order',
    'Supplier Dispatch',
    'Vehicle Gate Arrival',
    'Warehouse Verification',
    'Goods Receipt',
    'Accepted Inventory',
    'Production Readiness',
  ];

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
          Repository Initialised
        </span>
        <h2 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">
          Project Structure Ready
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          The React, Vite, Tailwind CSS frontend and Node.js, Express, MongoDB backend foundations
          are configured. Operational modules will be implemented sequentially starting in Prompt 03.
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          {stages.map((stage, index) => (
            <div
              key={stage}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              {index + 1}. {stage}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
