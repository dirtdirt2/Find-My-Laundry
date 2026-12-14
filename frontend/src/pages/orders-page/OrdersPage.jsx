import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ClipboardList, RefreshCw } from 'lucide-react';
import { getMyLaundryOrders } from '../../services/api.js';

const ORDER_STEPS = [
  { value: 'pending', label: 'Pending' },
  { value: 'washing', label: 'Washing' },
  { value: 'ready_for_pickup', label: 'Ready for Pickup' },
];

const STATUS_STYLES = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  washing: 'bg-sky-50 text-sky-800 ring-sky-200',
  ready_for_pickup: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
};

function formatSubmittedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function LaundryOrderCard({ order }) {
  const activeStep = ORDER_STEPS.findIndex((step) => step.value === order.status);

  return (
    <article className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Transaction
          </p>
          <h2 className="mt-1 break-all text-lg font-bold text-slate-900">
            {order.orderNumber}
          </h2>
        </div>
        <span
          className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset ${
            STATUS_STYLES[order.status] || 'bg-slate-100 text-slate-700 ring-slate-200'
          }`}
        >
          {ORDER_STEPS.find((step) => step.value === order.status)?.label || order.status}
        </span>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium text-slate-500">Laundry shop</dt>
          <dd className="mt-0.5 font-semibold text-slate-800">{order.shopName}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-slate-500">Submitted</dt>
          <dd className="mt-0.5 font-semibold text-slate-800">
            {formatSubmittedAt(order.submittedAt)}
          </dd>
        </div>
      </dl>

      <ol
        className="mt-5 grid grid-cols-3 gap-2"
        aria-label={`Laundry progress: ${ORDER_STEPS[activeStep]?.label || order.status}`}
      >
        {ORDER_STEPS.map((step, index) => {
          const isComplete = index <= activeStep;
          return (
            <li
              key={step.value}
              aria-current={index === activeStep ? 'step' : undefined}
              className="min-w-0"
            >
              <span
                className={`mb-2 block h-1.5 rounded-full ${
                  isComplete ? 'bg-sky-500' : 'bg-slate-200'
                }`}
              />
              <span
                className={`block text-center text-[11px] leading-tight ${
                  index === activeStep
                    ? 'font-bold text-sky-800'
                    : isComplete
                      ? 'font-medium text-slate-700'
                      : 'text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </article>
  );
}

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const refreshOrders = useCallback(async () => {
    const response = await getMyLaundryOrders();
    if (!Array.isArray(response.orders)) {
      throw new Error('The backend returned an invalid laundry order list.');
    }

    return response.orders;
  }, []);

  useEffect(() => {
    let isActive = true;
    let isRefreshing = false;

    const loadOrders = async () => {
      if (isRefreshing) return;
      isRefreshing = true;

      try {
        const nextOrders = await refreshOrders();
        if (isActive) {
          setOrders(nextOrders);
          setLastUpdated(new Date());
          setError('');
        }
      } catch (requestError) {
        if (!isActive) return;
        if (requestError.status === 401) {
          window.location.replace('/login');
          return;
        }
        if (isActive) setError(requestError.message);
      } finally {
        isRefreshing = false;
        if (isActive) setIsLoading(false);
      }
    };

    loadOrders();
    const refreshInterval = window.setInterval(loadOrders, 30000);

    return () => {
      isActive = false;
      window.clearInterval(refreshInterval);
    };
  }, [refreshOrders]);

  return (
    <main className="min-h-screen bg-slate-50 font-sans text-slate-800">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-100 bg-white px-4 py-4 sm:px-6">
        <a
          href="/"
          aria-label="Back to laundry shops"
          className="rounded-full p-2 text-slate-700 hover:bg-slate-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </a>
        <div className="min-w-0 flex-1">
          <h1 className="font-bold text-slate-900">My Laundry Status</h1>
          <p className="text-xs text-slate-500">Your orders and pickup progress</p>
        </div>
        <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <RefreshCw className="h-3.5 w-3.5" />
          Auto-refreshes
        </span>
      </header>

      <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        {lastUpdated && !isLoading && !error && (
          <p className="text-right text-[11px] text-slate-500" aria-live="polite">
            Updated {lastUpdated.toLocaleTimeString()}
          </p>
        )}

        {isLoading ? (
          <p className="rounded-2xl bg-white py-10 text-center text-sm text-slate-500" role="status">
            Loading your laundry orders...
          </p>
        ) : error ? (
          <div className="rounded-2xl bg-white p-6 text-center" role="alert">
            <p className="text-sm text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => {
                setIsLoading(true);
                refreshOrders()
                  .then((nextOrders) => {
                    setOrders(nextOrders);
                    setLastUpdated(new Date());
                    setError('');
                  })
                  .catch((requestError) => {
                    if (requestError.status === 401) {
                      window.location.replace('/login');
                      return;
                    }
                    setError(requestError.message);
                  })
                  .finally(() => setIsLoading(false));
              }}
              className="mt-4 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
            >
              Try again
            </button>
          </div>
        ) : orders.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {orders.map((order) => (
              <LaundryOrderCard key={order.id} order={order} />
            ))}
          </div>
        ) : (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <ClipboardList className="mx-auto h-9 w-9 text-slate-400" />
            <h2 className="mt-3 font-semibold text-slate-800">No laundry orders yet</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              Orders linked to your account will appear here once they are added by the laundry shop.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
