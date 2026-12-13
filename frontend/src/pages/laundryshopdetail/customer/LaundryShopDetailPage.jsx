import { useEffect, useState } from 'react';
import { ArrowLeft, Clock3, MapPin, Phone, Star } from 'lucide-react';
import { getLaundryShop } from '../../../services/api.js';

export default function LaundryShopDetailPage({ shopId }) {
  const [shop, setShop] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isActive = true;

    getLaundryShop(shopId)
      .then((response) => {
        if (!response.shop) {
          throw new Error('The backend returned invalid laundry shop details.');
        }
        if (isActive) setShop(response.shop);
      })
      .catch((requestError) => {
        if (isActive) setError(requestError.message);
      })
      .finally(() => {
        if (isActive) setIsLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, [shopId]);

  return (
    <main className="flex h-full flex-col bg-slate-50 font-sans text-slate-800">
      <header className="flex items-center gap-3 border-b border-slate-100 bg-white p-4">
        <a
          href="/"
          aria-label="Back to laundry shops"
          className="rounded-full p-2 text-slate-700 hover:bg-slate-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </a>
        <h1 className="font-semibold text-slate-900">Laundry shop details</h1>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {isLoading ? (
          <p className="py-8 text-center text-sm text-slate-500" role="status">
            Loading shop details...
          </p>
        ) : error ? (
          <div className="rounded-2xl bg-white p-5 text-center" role="alert">
            <p className="text-sm text-red-700">{error}</p>
            <a href="/" className="mt-4 inline-block text-sm font-semibold text-sky-700">
              Return to laundry shops
            </a>
          </div>
        ) : shop ? (
          <>
            <section className="overflow-hidden rounded-3xl bg-white shadow-sm">
              {shop.image && (
                <img
                  src={shop.image}
                  alt={shop.name}
                  className="h-48 w-full object-cover"
                />
              )}
              <div className="space-y-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-xl font-bold text-slate-900">{shop.name}</h2>
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-sm font-semibold text-slate-800">
                    {shop.rating ?? 'New'}
                    <Star className="h-4 w-4 fill-amber-400 stroke-amber-400" />
                  </span>
                </div>
                <p className="flex items-center gap-2 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 shrink-0 text-rose-500" />
                  {shop.address || 'Address unavailable'}
                </p>
                {shop.phone && (
                  <a
                    href={`tel:${shop.phone}`}
                    className="flex items-center gap-2 text-sm font-medium text-sky-700"
                  >
                    <Phone className="h-4 w-4" />
                    {shop.phone}
                  </a>
                )}
                {shop.description && (
                  <p className="text-sm leading-relaxed text-slate-600">
                    {shop.description}
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h2 className="mb-3 font-bold text-slate-900">Services and pricing</h2>
              {shop.servicePricing.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {shop.servicePricing.map((service) => (
                    <li key={service.id} className="flex justify-between gap-4 py-3 text-sm">
                      <span>
                        {service.name}
                        {service.unit && <span className="text-slate-500"> / {service.unit}</span>}
                      </span>
                      <span className="shrink-0 font-semibold">
                        PHP {service.price.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No service pricing available.</p>
              )}
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900">
                <Clock3 className="h-4 w-4 text-sky-600" />
                Operating hours
              </h2>
              {shop.operatingHours.length > 0 ? (
                <ul className="space-y-2 text-sm">
                  {shop.operatingHours.map((hours) => (
                    <li key={hours.dayOfWeek} className="flex justify-between gap-4">
                      <span>{hours.day}</span>
                      <span className="text-right text-slate-600">
                        {hours.isClosed ? 'Closed' : `${hours.opensAt} - ${hours.closesAt}`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">Operating hours unavailable.</p>
              )}
            </section>

            <section className="rounded-3xl bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="font-bold text-slate-900">Customer reviews</h2>
                <span className="text-xs text-slate-500">
                  {shop.reviewSummary.reviewCount} reviews
                </span>
              </div>
              {shop.reviews.length > 0 ? (
                <ul className="space-y-4">
                  {shop.reviews.map((review) => (
                    <li key={review.id} className="border-t border-slate-100 pt-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold">{review.reviewerName}</span>
                        <span className="flex items-center gap-1 text-sm">
                          {review.rating}
                          <Star className="h-3.5 w-3.5 fill-amber-400 stroke-amber-400" />
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">{review.comment}</p>
                      <time className="mt-1 block text-xs text-slate-400">
                        {new Date(review.createdAt).toLocaleDateString()}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No reviews yet.</p>
              )}
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
